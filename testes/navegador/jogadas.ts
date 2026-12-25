// O que uma pessoa faz numa partida, para os testes que precisam chegar até um ponto dela.
import { existe } from '../apoio.ts';
import { pararRelogio } from './mesa.ts';
import type { BrowserContextOptions, Locator, Page } from 'playwright/test';
import type { VistaPartida } from '../../jogo/tipos.ts';
import type { Ligacao } from '../apoio.ts';
import type { Mesa } from './mesa.ts';

export const campo = (aba: Page) => aba.getByRole('textbox', { name: 'Sua mensagem' });
export const terminar = (aba: Page) => aba.getByRole('button', { name: /^Termina/ });
export const situacao = (aba: Page) => aba.locator('#situacao');
/** O que a tela pergunta ou conta quando as cartas estão na mesa. */
export const titulo = (aba: Page) => aba.locator('.rodada__virada');
export const votar = (aba: Page) => aba.getByRole('button', { name: /^(Votar|Voto|Trocar)/ });
/** As mensagens desta rodada, na conversa ou nas cartas. */
export const mensagens = (aba: Page) => aba.locator('.conversa .mensagem, .carta-caixa');
export const votosNa = async (carta: Locator) =>
  Number.parseInt(await carta.locator('.carta__votos').innerText(), 10);

// ─── No celular ───────────────────────────────────────────────────────────

export const CELULAR = { viewport: { width: 390, height: 844 }, hasTouch: true };

/** Vale para esta aba e para as próximas deste aparelho. */
const dizerQue = (instalado: boolean) => async (aba: Page) => {
  await pararRelogio(aba);
  await aba.context().addInitScript((standalone) => {
    Object.defineProperty(navigator, 'standalone', { value: standalone });
  }, instalado);
};
export const PELA_TELA_INICIAL = dizerQue(true);
export const NO_SAFARI = dizerQue(false);

/** O navegador se oferece para instalar. Devolve se a página guardou a oferta para depois. */
export const oferecerInstalacao = (aba: Page) =>
  aba.evaluate(() => {
    const pedido = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: () => Promise.resolve(void (document.title = 'perguntou')),
    });
    return !dispatchEvent(pedido);
  });

/** Para o servidor, uma página velha é a que veio com um script que ele não tem mais. */
export const envelhecer = (aba: Page) =>
  aba.evaluate(() => {
    document
      .querySelector('script[type="module"]')
      ?.setAttribute('src', 'ativos/principal-VELHA.js');
  });

// ─── Na partida ───────────────────────────────────────────────────────────

/** Ana manda pela tela. Os outros jogam sem navegador, para o teste ser curto. */
export async function jogar(
  mesa: Mesa,
  regras: Record<string, string> = {},
  quantos = 2,
  opcoes: BrowserContextOptions = {},
  preparar?: (aba: Page) => Promise<void>,
) {
  const ana = await mesa.abrir('', opcoes, preparar);
  const sala = await mesa.abrirSala(ana, 'Ana');
  const outros: Ligacao[] = [];
  for (let i = 1; i <= quantos; i++) outros.push(await mesa.sentar(sala, `Pessoa ${i}`));
  for (const [nome, valor] of Object.entries(regras)) {
    await ana.getByLabel(nome, { exact: true }).selectOption(valor);
  }
  await mesa.receber({ tipo: 'iniciar' }, () =>
    ana.getByRole('button', { name: 'Começar partida' }).click(),
  );
  return { ana, sala, outros };
}

/** Os outros terminam cada um a sua frase. */
export async function falar(mesa: Mesa, outros: Ligacao[], fala = '') {
  for (const [i, pessoa] of outros.entries()) {
    const texto = `frase${fala} da pessoa ${i + 1}`;
    await mesa.receber({ tipo: 'terminar', texto }, () =>
      pessoa.mandar({ tipo: 'terminar', texto }),
    );
  }
}

/** A pessoa escreve e termina. */
export async function dizer(mesa: Mesa, aba: Page, texto: string) {
  await campo(aba).fill(texto);
  await mesa.receber({ tipo: 'terminar', texto }, () => campo(aba).press('Enter'));
}

/** A votação de uma rodada, como alguém sem navegador a vê. */
async function votacao(pessoa: Ligacao, rodada: number): Promise<VistaPartida> {
  const { partida } = await pessoa.ate((recebidas) =>
    recebidas
      .filter((m) => m.tipo === 'sala')
      .findLast((m) => m.partida?.fase === 'votacao' && m.partida.rodada === rodada),
  );
  return existe(partida);
}

/** Todos menos Ana votam em quem disse uma coisa. */
export async function votarem(
  mesa: Mesa,
  outros: Ligacao[],
  rodada: number,
  disse: (mensagem: string) => boolean,
) {
  for (const pessoa of outros) {
    const { falas } = await votacao(pessoa, rodada);
    const em = falas.flat().find((m) => disse(JSON.stringify(m.trechos)))?.autor;
    if (!em || em === 'voce') continue;
    await mesa.receber({ tipo: 'votar', em }, () => pessoa.mandar({ tipo: 'votar', em }));
  }
}

/** Joga rodadas de uma fala até o placar, todos votando em Ana quando podem. */
export async function irAoPlacar(mesa: Mesa, ana: Page, outros: Ligacao[], rodadas = 3) {
  for (let rodada = 1; rodada <= rodadas; rodada++) {
    await mesa.relogio.ate(
      () => mesa.partida?.rodada === rodada && mesa.partida.fase === 'escrita',
    );
    await dizer(mesa, ana, 'sou a ana');
    await falar(mesa, outros);
    await mesa.ate('votacao');
    await votarem(mesa, outros, rodada, (m) => m.includes('sou a ana'));
    await mensagens(ana).filter({ hasNotText: 'da pessoa' }).getByRole('radio').check();
    await mesa.receber({ tipo: 'votar' }, () => votar(ana).click());
  }
  await mesa.ate('fim');
  await ana.getByRole('heading', { name: 'Placar' }).waitFor();
}
