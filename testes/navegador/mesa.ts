// Uma mesa de jogo no navegador com o tempo na mão do teste: o servidor é o de
// verdade, mas o relógio só anda quando mandam e o sorteio sai sempre igual.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test as base } from 'playwright/test';
import { RAIZ } from '../../ferramentas/construir.ts';
import { criarDestinatario } from '../../jogo/correio.ts';
import { RelogioFalso } from '../../jogo/relogio.ts';
import { sorteioComSemente } from '../../jogo/sorteio.ts';
import { lerConfig } from '../../servidor/config.ts';
import { subir } from '../../servidor/index.ts';
import { Salas } from '../../servidor/salas.ts';
import { existe, ligar } from '../apoio.ts';
import type Anthropic from '@anthropic-ai/sdk';
import type { Browser, BrowserContext, BrowserContextOptions, Page } from 'playwright/test';
import type { WebSocket } from 'ws';
import type { Fase, MensagemCrua, VistaPartida } from '../../jogo/tipos.ts';

const INICIO = Date.UTC(2026, 11, 24, 12);

/** Os prazos vêm no horário do servidor: a página precisa estar no mesmo instante. */
export const pararRelogio = (aba: Page) => aba.clock.setFixedTime(INICIO);

/**
 * O Safari registra como erro que não conhece esta parte do viewport, e a ignora. Ela
 * serve ao teclado do Android.
 */
const AVISO_DO_SAFARI = 'Viewport argument key "interactive-widget" not recognized and ignored.';

/** Reclama de erro na página e de conversa com outro endereço. */
export function vigiar(aba: Page, endereco: string, problemas: string[]) {
  aba.on('pageerror', (erro) => problemas.push(erro.message));
  aba.on('console', (m) => {
    if (m.type() === 'error' && m.text() !== AVISO_DO_SAFARI) problemas.push(m.text());
  });
  aba.on('request', (r) => {
    if (!r.url().startsWith(endereco) && !r.url().startsWith('data:')) problemas.push(r.url());
  });
}

/** Medir o que cada página rodou, para `npm run cobertura:navegador`. Só o Chromium sabe. */
const MEDIR = process.env.COBERTURA === 'sim';

export class Mesa {
  readonly relogio = new RelogioFalso(INICIO);
  /** As conexões que o servidor atendeu, da mais antiga à mais nova. */
  readonly conexoes: WebSocket[] = [];
  /** O que o servidor recebeu, na ordem. */
  readonly recebidas: MensagemCrua[] = [];
  /** Tudo o que as páginas registraram como erro. */
  readonly #problemas: string[] = [];
  #foraDoAr = false;
  /** Se o servidor deixou de atender em algum momento do teste. */
  #jaCaiu = false;
  /** Nada do que o servidor manda chega, como numa rede que some sem fechar a conexão. */
  mudo = false;
  /** A partida como o servidor a contou por último, a quem quer que seja. */
  partida: VistaPartida | null = null;
  /** Quanto do texto de cada pessoa já saiu, pelo próprio texto. */
  readonly #saiu = new Map<string, number>();
  readonly #navegador: Browser;
  readonly #pessoas: BrowserContext[] = [];
  /** Em cada página medida, o que falta para guardar a medida. */
  readonly #medidas = new Map<Page, () => Promise<void>>();
  #servidor: Awaited<ReturnType<typeof subir>> | null = null;

  constructor(navegador: Browser) {
    this.#navegador = navegador;
  }

  async subir({ ambiente, semente, cliente }: Opcoes) {
    this.#servidor = await subir(
      lerConfig({ PORT: '0', MODELO_IA: 'nenhum', PASTA_DADOS: 'nenhuma', ...ambiente }),
      { avisar: () => {}, relogio: this.relogio, sorteio: sorteioComSemente(semente), cliente },
    );
  }

  /** Quem chega é desligado na hora, como num servidor que não responde. */
  get foraDoAr() {
    return this.#foraDoAr;
  }

  set foraDoAr(fora) {
    this.#foraDoAr = fora;
    this.#jaCaiu ||= fora;
  }

  /** Desliga o servidor no meio do teste, e ninguém mais responde naquele endereço. */
  desligar() {
    this.#jaCaiu = true;
    return this.servidor.desligar();
  }

  /**
   * O que deu errado nas páginas. Tem de acabar vazio. Se o servidor saiu do ar, cada
   * conexão que não abriu também é um erro para o navegador, e aí é o esperado.
   */
  get problemas() {
    return this.#problemas.filter((p) => !this.#jaCaiu || !/WebSocket|\bws:\/\//.test(p));
  }

  get servidor() {
    return existe(this.#servidor);
  }

  get endereco() {
    return `http://localhost:${this.servidor.porta}/`;
  }

  /** Ouve o que passa por uma conexão, do lado do servidor. */
  ouvir(ws: WebSocket) {
    this.conexoes.push(ws);
    if (this.foraDoAr) ws.terminate();
    ws.on('message', (dados: Buffer) => {
      this.recebidas.push(JSON.parse(dados.toString()) as MensagemCrua);
    });
    const mandar = ws.send.bind(ws) as (dados: string) => void;
    const ler = criarDestinatario();
    ws.send = (dados: unknown) => {
      const msg = ler(String(dados));
      if (msg.tipo === 'sala' && msg.partida) this.partida = msg.partida;
      if (msg.tipo === 'meu-stream') this.#saiu.set(msg.texto, msg.publicado);
      if (!this.mudo) mandar(String(dados));
    };
  }

  // ─── Quem joga ──────────────────────────────────────────────────────────

  /**
   * Abre o jogo no navegador de uma pessoa nova.
   * @param opcoes sem `serviceWorkers: 'allow'`, nada fica guardado no aparelho
   * @param preparar o que fazer com a aba antes de a página abrir
   */
  async abrir(caminho = '', opcoes: BrowserContextOptions = {}, preparar = pararRelogio) {
    const pessoa = await this.#navegador.newContext({ serviceWorkers: 'block', ...opcoes });
    this.#pessoas.push(pessoa);
    return this.abrirAba(pessoa, caminho, preparar);
  }

  /** Abre o jogo em mais uma aba do navegador de alguém. */
  async abrirAba(pessoa: BrowserContext, caminho = '', preparar = pararRelogio) {
    const aba = await pessoa.newPage();
    vigiar(aba, this.endereco, this.#problemas);
    if (MEDIR) await this.#medir(aba);
    await preparar(aba);
    await aba.goto(this.endereco + caminho);
    return aba;
  }

  /** Fecha uma aba no meio do teste, como a pessoa ou o celular fariam. */
  async fecharAba(aba: Page) {
    await this.#medidas.get(aba)?.();
    this.#medidas.delete(aba);
    await aba.close();
  }

  async #medir(aba: Page) {
    await aba.coverage.startJSCoverage({ resetOnNavigation: false });
    this.#medidas.set(aba, async () => {
      const medidas = await aba.coverage.stopJSCoverage();
      const pasta = join(RAIZ, 'dist', 'cobertura');
      await mkdir(pasta, { recursive: true });
      const trechos = medidas.map(({ url, functions }) => ({ url, functions }));
      await writeFile(join(pasta, `${crypto.randomUUID()}.json`), JSON.stringify(trechos));
    });
  }

  /** Abre uma sala pela tela, e devolve o código dela. */
  async abrirSala(aba: Page, nome: string) {
    await aba.getByLabel('Seu apelido').fill(nome);
    await aba.getByRole('button', { name: 'Criar sala' }).click();
    const titulo = aba.getByRole('heading', { name: /^Sala [A-Z]{5}$/ });
    return (await titulo.innerText()).slice(-5);
  }

  /** Alguém que entra sem navegador, só para fazer número. */
  async sentar(codigo: string, nome: string) {
    const pessoa = await ligar(this.servidor.porta, { tipo: 'entrar', codigo, nome });
    await pessoa.tipo('sala');
    return pessoa;
  }

  /** Derruba as conexões, como uma rede que caiu. */
  derrubar() {
    for (const ws of this.conexoes) ws.terminate();
  }

  // ─── O tempo ────────────────────────────────────────────────────────────

  andar(ms: number) {
    return this.relogio.avancar(ms);
  }

  /** Anda até a partida chegar a uma fase. */
  ate(fase: Fase) {
    return this.relogio.ate(() => this.partida?.fase === fase);
  }

  /** Anda até a partida deixar uma fase. */
  passar(fase: Fase) {
    return this.relogio.ate(() => this.partida?.fase !== fase);
  }

  /** Anda até o stream publicar o começo de um texto. */
  ateSair(comeco: string, texto: string) {
    return this.relogio.ate(() => (this.#saiu.get(texto) ?? 0) >= comeco.length);
  }

  /** Faz uma coisa e espera o servidor receber o que ela manda. */
  async receber(parte: MensagemCrua, acao: () => unknown) {
    const antes = this.recebidas.length;
    await acao();
    await expect
      .poll(() => this.recebidas.slice(antes))
      .toContainEqual(expect.objectContaining(parte));
  }

  async fechar() {
    for (const guardar of this.#medidas.values()) await guardar();
    for (const pessoa of this.#pessoas) await pessoa.close();
    await this.#servidor?.desligar();
  }
}

/** Sobe uma mesa, empresta, e desmonta tudo no fim. */
export async function comMesa(
  navegador: Browser,
  opcoes: Opcoes,
  usar: (mesa: Mesa) => Promise<void>,
) {
  const mesa = new Mesa(navegador);
  // oxlint-disable-next-line typescript/unbound-method
  const { atender } = Salas.prototype;
  Salas.prototype.atender = function (ws, endereco) {
    mesa.ouvir(ws);
    atender.call(this, ws, endereco);
  };
  try {
    await mesa.subir(opcoes);
    await usar(mesa);
  } finally {
    await mesa.fechar();
    Salas.prototype.atender = atender;
  }
  return mesa;
}

interface Opcoes {
  /** Variáveis de ambiente do servidor. */
  ambiente: NodeJS.ProcessEnv;
  semente: number;
  /** Quem responde pela API da IA, se o servidor tiver modelo. */
  cliente: Anthropic | undefined;
}

export const test = base.extend<Opcoes & { mesa: Mesa }>({
  ambiente: [{}, { option: true }],
  semente: [1, { option: true }],
  cliente: [undefined, { option: true }],
  mesa: async ({ browser, ambiente, semente, cliente }, usar) => {
    const { problemas } = await comMesa(browser, { ambiente, semente, cliente }, usar);
    expect(problemas).toEqual([]);
  },
});

export { expect };
