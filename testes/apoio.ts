import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { montarVocabulario } from '../ferramentas/vocabulario.ts';
import { criarDestinatario } from '../jogo/correio.ts';
import { medirEstilo } from '../jogo/estilo.ts';
import { CONFIG_PADRAO } from '../jogo/regras.ts';
import { criarTokenizador } from '../jogo/tokenizador.ts';
import type {
  Autor,
  Cerebro,
  Contexto,
  Escolha,
  Identidade,
  Jeito,
  MensagemCliente,
  MensagemServidor,
  Participante,
  Relogio,
  RodadaLembrada,
  TrechoVisto,
} from '../jogo/tipos.ts';

/** A criatura por trás de um autor que não é quem olha. */
export function criatura(autor: Autor): Identidade {
  assert.ok(autor !== 'voce');
  return autor;
}

export const tokenizador = criarTokenizador(montarVocabulario());

/** O número de cada token de um texto. */
export const idsDe = (texto: string) => tokenizador.pedacos(texto).flatMap((p) => p.ids);

/** Devolve o valor, e falha se ele não existe. */
export function existe<T>(valor: T, recado = 'era para existir'): NonNullable<T> {
  assert.ok(valor !== null && valor !== undefined, recado);
  return valor;
}

/** Um cérebro que diz sempre o que mandarem, e guarda o que perguntaram a ele. */
export function cerebroFixo({
  mensagem = 'uma resposta qualquer',
  incompleta = false,
  voto,
  plano,
}: {
  mensagem?: string;
  incompleta?: boolean;
  voto?: Escolha;
  plano?: string;
} = {}): Cerebro & { contextos: Contexto[] } {
  const contextos: Contexto[] = [];
  return {
    contextos,
    async escrever(ctx) {
      contextos.push(ctx);
      return { mensagem, incompleta, origem: 'teste', plano };
    },
    async votar(ctx) {
      contextos.push(ctx);
      return { voto: voto ?? ctx.outros[0].identidade };
    },
  };
}

export const humano = (id: string, nome = `Pessoa ${id}`): Participante => ({
  id,
  nome,
  tipo: 'humano',
  presente: true,
});
export const simulado = (id: string, nome = `Bot ${id}`): Participante => ({
  id,
  nome,
  tipo: 'simulado',
  presente: true,
});

/** Um jeito de escrever sem nada de especial. */
export const JEITO: Readonly<Jeito> = Object.freeze({
  minuscula: true,
  ponto: false,
  girias: false,
  semAcento: false,
  emoji: false,
  erros: 0,
});

/** O que um agente sabe no começo de uma partida, e o que o teste mudar. */
export const contexto = (mudanca: Partial<Contexto> = {}): Contexto => ({
  rodada: 1,
  totalRodadas: 5,
  fala: 1,
  totalFalas: 2,
  pergunta: null,
  outros: [],
  falas: [[]],
  config: { ...CONFIG_PADRAO },
  medidas: medirEstilo([]),
  caracteres: 115,
  semIaPossivel: false,
  jeito: JEITO,
  plano: '',
  anteriores: [],
  ...mudanca,
});

/** Uma rodada que já acabou, como um agente a guarda. */
export const lembrada = (mudanca: Partial<RodadaLembrada> = {}): RodadaLembrada => ({
  numero: 1,
  pergunta: null,
  falas: [[]],
  ias: [],
  todasReveladas: true,
  recebidos: [],
  voto: null,
  eliminado: null,
  plano: '',
  ...mudanca,
});

/** O texto de um trecho, ou nada se ele for uma menção. */
export const textoDoTrecho = (t: object) => ('texto' in t ? String(t.texto) : '');

/** O texto de uma mensagem como alguém a vê. */
export const textoDe = ({ trechos }: { trechos: readonly TrechoVisto[] }) =>
  trechos.map((t) => ('texto' in t ? t.texto : `@${t.mencao}`)).join('');

/** O relógio de verdade, só que mais depressa. */
export const relogioRapido = (vezes: number): Relogio => ({
  agora: () => performance.now() * vezes,
  depois(ms, tarefa) {
    const id = setTimeout(tarefa, Math.max(0, ms) / vezes);
    return () => clearTimeout(id);
  },
});

/** O que o /saude responde. Fora o `ok`, só vem a quem dá a senha. */
interface Saude {
  ok: boolean;
  salas: number;
  partidas: number;
  pessoas: number;
  conexoes: number;
  ia: { modelo: string | null; chamadas: number; falhas: number };
}

export async function pedirSaude(porta: number, authorization = '') {
  const resposta = await fetch(`http://127.0.0.1:${porta}/saude`, { headers: { authorization } });
  return (await resposta.json()) as Saude;
}

/** Um defeito do jogo, no meio de um teste, é um teste que não passou. */
export function semDefeito(erro: unknown): never {
  throw erro;
}

export type DoTipo<T extends MensagemServidor['tipo']> = Extract<MensagemServidor, { tipo: T }>;

/**
 * Um navegador sem tela, ligado a um servidor de verdade: guarda o que chega e
 * espera pelo que interessa.
 * @param primeira mensagem que vai assim que a conexão abre
 */
export async function ligar(
  porta: number,
  primeira?: MensagemCliente | null,
  cabecalhos: Record<string, string> = {},
) {
  const ws = new WebSocket(`ws://127.0.0.1:${porta}/ws`, { headers: cabecalhos });
  const recebidas: MensagemServidor[] = [];
  const ler = criarDestinatario();
  const espera = new Set<() => void>();
  let fechamento: number | null = null;
  const conferirTodas = () => {
    for (const conferir of espera) conferir();
  };
  ws.on('message', (dados) => {
    recebidas.push(ler((dados as Buffer).toString()));
    conferirTodas();
  });
  ws.on('close', (codigo) => {
    fechamento = codigo;
    conferirTodas();
  });
  await new Promise((ok, erro) => ws.once('open', ok).once('error', erro));

  /** Espera até a condição devolver alguma coisa, e devolve isso. */
  const ate = <T>(
    condicao: (recebidas: MensagemServidor[], fechamento: number | null) => T,
    ms = 5_000,
  ) =>
    new Promise<NonNullable<T>>((ok, erro) => {
      const limite = setTimeout(() => {
        const tipos = recebidas.map(resumir).join(' ');
        erro(new Error(`demorou demais; chegou: ${tipos}; fechou: ${fechamento}`));
      }, ms);
      const conferir = () => {
        const achado = condicao(recebidas, fechamento);
        if (!achado) return;
        clearTimeout(limite);
        espera.delete(conferir);
        ok(achado);
      };
      espera.add(conferir);
      conferir();
    });

  const mandar = (msg: MensagemCliente) => ws.send(JSON.stringify(msg));
  if (primeira) mandar(primeira);
  return {
    ws,
    recebidas,
    mandar,
    ate,
    /** A última mensagem deste tipo. */
    tipo: <T extends MensagemServidor['tipo']>(tipo: T) =>
      ate((r) => r.findLast((m): m is DoTipo<T> => m.tipo === tipo)),
    /** A primeira resposta a um pedido de entrar ou de abrir sala. */
    resposta: () =>
      ate((r) =>
        r.find((m): m is DoTipo<'ficha' | 'erro'> => m.tipo === 'ficha' || m.tipo === 'erro'),
      ),
    fechou: (codigo: number) => ate((_, fim) => fim === codigo),
  };
}

function resumir(msg: MensagemServidor) {
  if (msg.tipo === 'erro') return msg.codigo;
  return msg.tipo === 'sala' ? (msg.partida?.fase ?? msg.tipo) : msg.tipo;
}

export type Ligacao = Awaited<ReturnType<typeof ligar>>;
