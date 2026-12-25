// O servidor de produção com a casa cheia: todas as salas que ele aceita, todas lotadas e
// jogando ao mesmo tempo.
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { WebSocket } from 'ws';
import { RAIZ } from '../../ferramentas/construir.ts';
import { criarDestinatario } from '../../jogo/correio.ts';
import { MAX_HUMANOS } from '../../jogo/regras.ts';
import { sorteioComSemente } from '../../jogo/sorteio.ts';
import { existe } from '../apoio.ts';
import { medir } from './medida.ts';
import type { MensagemCliente, VistaPartida } from '../../jogo/tipos.ts';
import type { Gasto } from './sonda.ts';

const SALAS = 50;

const FRASES = [
  'olha, eu penso que essa pergunta tem muitas respostas e nenhuma me convence de verdade',
  'sei lá, depende do dia',
  'vale ressaltar que é uma questão bem interessante, cheia de nuances',
  'kkkk eu nem sei o que dizer disso, mas acho que sim',
  'pra mim é o cheiro de café de manhã, sem dúvida nenhuma',
];

async function subirServidor() {
  const inicio = performance.now();
  const processo = fork('dist/servidor.js', {
    cwd: RAIZ,
    execArgv: ['--import', new URL('sonda.ts', import.meta.url).href],
    env: { ...process.env, PORT: '0', MODELO_IA: 'nenhum', PASTA_DADOS: 'nenhuma' },
    stdio: ['ignore', 'pipe', 'inherit', 'ipc'],
  });
  const [linha] = (await once(createInterface(existe(processo.stdout)), 'line')) as [string];
  return {
    porta: Number(linha.split(':').at(-1)),
    demora: performance.now() - inicio,
    async gasto() {
      processo.send('quanto?');
      const [gasto] = (await once(processo, 'message')) as [Gasto];
      return gasto;
    },
    matar: () => processo.kill('SIGKILL'),
  };
}

/** Alguém que joga sem parar: digita, termina, vota e segue em frente. */
class Pessoa {
  bytes = 0;
  codigo = '';
  rodada = 0;
  readonly #ws: WebSocket;
  readonly #sorteio;
  #vez = '';

  constructor(porta: number, numero: number, primeira: MensagemCliente) {
    this.#sorteio = sorteioComSemente(numero);
    this.#ws = new WebSocket(`ws://127.0.0.1:${porta}/ws`);
    this.#ws.on('open', () => this.mandar(primeira));
    const ler = criarDestinatario();
    this.#ws.on('message', (dados: Buffer) => {
      this.bytes += dados.length;
      const msg = ler(dados.toString());
      if (msg.tipo === 'ficha') this.codigo = msg.codigo;
      if (msg.tipo === 'erro') throw new Error(msg.mensagem);
      if (msg.tipo === 'sala' && msg.partida) this.#jogar(msg.partida);
    });
  }

  mandar(msg: MensagemCliente) {
    this.#ws.send(JSON.stringify(msg));
  }

  /** Espera uma coisa acontecer com esta pessoa. */
  async ate(condicao: () => boolean) {
    while (!condicao()) await once(this.#ws, 'message');
  }

  sair() {
    this.#ws.terminate();
  }

  #jogar({ fase, rodada, outros }: VistaPartida) {
    this.rodada = rodada;
    const vez = `${rodada} ${fase}`;
    if (vez === this.#vez) return;
    this.#vez = vez;
    const daqui = (ms: number, msg: MensagemCliente) => setTimeout(() => this.mandar(msg), ms);
    if (fase === 'escrita') {
      const texto = this.#sorteio.escolher(FRASES);
      for (let i = 1; i < 12; i++)
        daqui(i * 300, { tipo: 'rascunho', texto: texto.slice(0, i * 7) });
      daqui(this.#sorteio.entre(3_600, 5_000), { tipo: 'terminar', texto });
    }
    if (fase === 'votacao') {
      daqui(this.#sorteio.entre(500, 5_000), { tipo: 'votar', em: this.#sorteio.escolher(outros) });
    }
    if (fase === 'revelacao') daqui(this.#sorteio.entre(500, 3_000), { tipo: 'continuar' });
  }
}

test(`${SALAS} salas lotadas jogando ao mesmo tempo`, async (t) => {
  const servidor = await subirServidor();
  const pessoas: Pessoa[] = [];
  t.after(() => {
    for (const pessoa of pessoas) pessoa.sair();
    servidor.matar();
  });
  medir('servidor no ar em', servidor.demora, 'ms', 1_500);
  medir('memória vazio', (await servidor.gasto()).memoria, 'MB', 160);

  const entrar = async (primeira: MensagemCliente) => {
    const pessoa = new Pessoa(servidor.porta, pessoas.length, primeira);
    pessoas.push(pessoa);
    await pessoa.ate(() => pessoa.codigo !== '');
    return pessoa;
  };
  const donos: Pessoa[] = [];
  for (let sala = 0; sala < SALAS; sala++) {
    donos.push(await entrar({ tipo: 'criar', nome: 'Ana' }));
  }
  for (let i = 1; i < MAX_HUMANOS; i++) {
    await Promise.all(
      donos.map(({ codigo }) => entrar({ tipo: 'entrar', codigo, nome: `Pessoa ${i}` })),
    );
  }
  for (const dono of donos) {
    dono.mandar({ tipo: 'config', config: { ritmo: 'rapido', falas: 1, rodadas: 3 } });
    dono.mandar({ tipo: 'iniciar' });
  }
  const chegarem = (rodada: number) =>
    Promise.all(pessoas.map((p) => p.ate(() => p.rodada === rodada)));
  await chegarem(1);
  await servidor.gasto();
  const antes = pessoas.reduce((soma, p) => soma + p.bytes, 0);
  await chegarem(2);
  const { processador, espera, memoria } = await servidor.gasto();
  const bytes = pessoas.reduce((soma, p) => soma + p.bytes, 0) - antes;
  medir('processador ocupado', processador, '%', 40);
  medir('99% das esperas em até', espera, 'ms', 50);
  medir('memória cheio', memoria, 'MB', 250);
  medir('rede por pessoa e rodada', bytes / pessoas.length / 1000, 'KB', 30);
});
