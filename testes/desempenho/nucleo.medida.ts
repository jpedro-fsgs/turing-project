// O núcleo do jogo, que roda no servidor e também dentro da página de quem treina.
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { montarVocabulario } from '../../ferramentas/vocabulario.ts';
import { criarDestinatario } from '../../jogo/correio.ts';
import { LIMITE_TEXTO, MAX_HUMANOS } from '../../jogo/regras.ts';
import { RelogioFalso } from '../../jogo/relogio.ts';
import { sorteioComSemente } from '../../jogo/sorteio.ts';
import { criarTokenizador } from '../../jogo/tokenizador.ts';
import { Limites } from '../../servidor/limites.ts';
import { Salas } from '../../servidor/salas.ts';
import { existe, tokenizador } from '../apoio.ts';
import { cronometrar, medir } from './medida.ts';
import type { WebSocket } from 'ws';
import type { MensagemCliente, VistaPartida } from '../../jogo/tipos.ts';

setFlagsFromString('--expose-gc');
const recolher = runInNewContext('gc') as () => void;

const COMUM =
  'olha, eu penso que essa pergunta tem muitas respostas e nenhuma me convence de verdade';

/** Mensagens que obrigam o tokenizador a tentar mais junções. */
const DIFICEIS = ['a', '!', '😀', 'ﷺ', 'kk', 'ção'].map((parte) =>
  parte.repeat(LIMITE_TEXTO).slice(0, LIMITE_TEXTO),
);

test('cortar mensagens em tokens não se percebe', async () => {
  const vocabulario = montarVocabulario();
  const preparar = await cronometrar(9, () => criarTokenizador(vocabulario));
  medir('preparar o vocabulário', preparar, 'ms', 80);
  medir('uma mensagem comum', await cronometrar(999, () => tokenizador.pedacos(COMUM)), 'ms', 0.3);
  const piores = DIFICEIS.map((texto) => cronometrar(99, () => tokenizador.pedacos(texto)));
  medir('a pior mensagem', Math.max(...(await Promise.all(piores))), 'ms', 4);
});

/** Alguém ligado ao servidor por um fio de mentira, que faz a sua parte e segue adiante. */
class Pessoa extends EventEmitter {
  readyState = 1;
  readonly bufferedAmount = 0;
  codigo = '';
  partida: VistaPartida | null = null;
  readonly #ler = criarDestinatario();
  readonly #relogio: RelogioFalso;
  #vez = '';

  constructor({ salas, relogio }: Casa) {
    super();
    this.#relogio = relogio;
    salas.atender(this as unknown as WebSocket, null);
  }

  mandar(msg: MensagemCliente) {
    this.emit('message', JSON.stringify(msg), false);
  }

  send(texto: string) {
    const msg = this.#ler(texto);
    if (msg.tipo === 'ficha') this.codigo = msg.codigo;
    if (msg.tipo !== 'sala' || !msg.partida) return;
    this.partida = msg.partida;
    const { fase, rodada, fala, outros } = msg.partida;
    const vez = `${rodada} ${fala} ${fase}`;
    if (vez === this.#vez) return;
    this.#vez = vez;
    const jogada = (
      {
        escrita: { tipo: 'terminar', texto: COMUM },
        votacao: { tipo: 'votar', em: outros[0] },
        revelacao: { tipo: 'continuar' },
      } satisfies Partial<Record<VistaPartida['fase'], MensagemCliente>> as Partial<
        Record<VistaPartida['fase'], MensagemCliente>
      >
    )[fase];
    if (jogada) this.#relogio.depois(1_000, () => this.mandar(jogada));
  }

  close() {
    this.readyState = 3;
    this.emit('close');
  }
}

type Casa = ReturnType<typeof montarCasa>;

function montarCasa() {
  const relogio = new RelogioFalso();
  const salas = new Salas({
    maximo: 100,
    limites: new Limites({ salasPorEndereco: 0, relogio }),
    senha: null,
    relogio,
    sorteio: sorteioComSemente(1),
    tokenizador,
    ia: { modelo: null },
    criarIA: (reserva) => reserva,
    criarElenco: () => null,
    registro: null,
    avisar(texto) {
      throw new Error(texto);
    },
  });
  return { relogio, salas };
}

/** Uma sala lotada joga uma partida inteira, e todos vão embora. */
async function jogarPartida(casa: Casa) {
  const pessoas = Array.from({ length: MAX_HUMANOS }, () => new Pessoa(casa));
  const [dono, ...outros] = pessoas;
  dono.mandar({ tipo: 'criar', nome: 'Ana' });
  for (const pessoa of outros) pessoa.mandar({ tipo: 'entrar', codigo: dono.codigo, nome: 'Beto' });
  dono.mandar({ tipo: 'config', config: { rodadas: 3, falas: 2 } });
  dono.mandar({ tipo: 'iniciar' });
  await casa.relogio.ate(() => existe(dono.partida).fase === 'fim');
  for (const pessoa of pessoas) pessoa.close();
  await casa.relogio.ate(() => casa.salas.resumo.salas === 0);
}

test('uma partida de sala cheia cabe em pouco processador, e não deixa nada na memória', async () => {
  const casa = montarCasa();
  medir('uma partida inteira', await cronometrar(9, () => jogarPartida(casa)), 'ms', 800);
  const pesar = () => {
    recolher();
    return process.memoryUsage().heapUsed / 1e6;
  };
  const antes = pesar();
  for (let i = 0; i < 40; i++) await jogarPartida(casa);
  // Uma sala esquecida por partida passaria de 4 MB. O que o motor guarda para si varia menos.
  medir('memória a mais em 40 partidas', pesar() - antes, 'MB', 3);
});
