/**
 * A demonstração: o jogo inteiro numa página, sem servidor. Uma pessoa joga com
 * simulados. Publicada como artifact, a IA é o Claude de quem abriu a página;
 * em qualquer outro lugar, usa frases prontas.
 */
import {
  RespostaInutil,
  criarCerebroDeModelo,
  criarElencoDeModelo,
} from '../jogo/cerebro-modelo.ts';
import { comReserva, elencoComPrazo } from '../jogo/cerebro-reserva.ts';
import { relogioReal } from '../jogo/relogio.ts';
import { sorteioSeguro } from '../jogo/sorteio.ts';
import { criarTokenizador } from '../jogo/tokenizador.ts';
import { montar } from './app.tsx';
import { criarCanalLocal } from './local.ts';
import { Loja } from './loja.ts';
import { criarMemoria } from './memoria.ts';
import type { Cerebro, InfoIA } from '../jogo/tipos.ts';
import type { Perguntar } from '../jogo/cerebro-modelo.ts';
import type { Vocabulario } from '../jogo/tokenizador.ts';
import type { Avisos, Canal } from './loja.ts';

interface Opcoes {
  signal?: AbortSignal;
  cache?: boolean;
  modelTier?: 'quick' | 'default';
}
type Sample = ((texto: string, opcoes?: Opcoes) => Promise<{ text: string }>) & {
  json(texto: string, opcoes?: Opcoes): Promise<unknown>;
};
interface Guardado {
  nome?: string;
}
/** O que a página leva de uma versão para a outra. */
interface Troca {
  snapshot: (tirar: () => Guardado) => void;
  ready?: (comecar: (guardado: Guardado | null) => void) => void;
  data?: Guardado;
}
interface ClaudeNaPagina {
  use(nome: 'sample'): Promise<Sample | null>;
  hot?: Troca;
}

/** Depois destes erros, insistir só gastaria o tempo da rodada. */
const SEM_VOLTA = new Set([
  'not_granted',
  'sampling_disabled',
  'not_declared',
  'capability_disabled',
  'capability_removed',
  'rate_limited',
  'session_expired',
]);

/** O mesmo vocabulário do servidor. São 2 MB, então fica fora do repositório. */
const VOCABULARIO = 'js-tiktoken@1.0.21/dist/ranks/o200k_base.js';

const sorteio = sorteioSeguro();
const ia: InfoIA = { modelo: null };

let vocabulario: Promise<{ default: Vocabulario }> | null = null;
let falhas = 0;

/**
 * Há redes que bloqueiam um dos endereços, então são dois. Se ambos falharem, a
 * próxima chamada tenta de novo, com outro endereço, porque alguns navegadores
 * não repetem um import que já falhou.
 */
function buscarVocabulario() {
  const arquivo = falhas ? `${VOCABULARIO}?${falhas}` : VOCABULARIO;
  const baixar = (de: string): Promise<{ default: Vocabulario }> => import(`${de}/${arquivo}`);
  vocabulario ??= baixar('https://cdn.jsdelivr.net/npm')
    .catch(() => baixar('https://unpkg.com'))
    .catch((erro: unknown) => {
      vocabulario = null;
      falhas += 1;
      throw erro;
    });
  return vocabulario;
}

const { claude } = window as unknown as { claude?: ClaudeNaPagina };
const sampleProvavel = Promise.resolve(claude?.use('sample')).catch(() => null);

/**
 * A primeira chamada faz o claude.ai pedir licença. Ela vem antes da partida,
 * para a pergunta não aparecer com o relógio da rodada correndo.
 */
async function pedirClaude(): Promise<Sample | null> {
  try {
    // Fora do claude.ai, a resposta pode levar mais de um minuto para vir vazia.
    const demorou = new Promise<null>((resolver) => setTimeout(resolver, 10_000, null));
    const sample = await Promise.race([sampleProvavel, demorou]);
    if (!sample) return null;
    await sample('Responda só com a palavra "pronto".', { modelTier: 'quick' });
    return sample;
  } catch {
    return null;
  }
}

const perguntarPor =
  (sample: Sample): Perguntar =>
  async ({ sistema, memoria, agora }, formato, { sinal }) => {
    if (!ia.modelo) throw new RespostaInutil('O Claude não está disponível');
    const formatoPedido = `Responda logo, sem análise longa: o tempo da rodada está correndo. Responda só com um objeto JSON que siga este esquema:\n${JSON.stringify(formato)}`;
    const dados = await sample.json([sistema, ...memoria, agora, formatoPedido].join('\n\n'), {
      signal: sinal,
      cache: false,
    });
    return { dados, modelo: ia.modelo };
  };

/** Tudo de que uma sala precisa para funcionar nesta página. */
async function preparar() {
  const [{ default: ranks }, sample] = await Promise.all([buscarVocabulario(), pedirClaude()]);
  ia.modelo = sample && 'claude';
  const casa = {
    relogio: relogioReal,
    aoFalhar(erro: unknown) {
      const { code } = erro as { code?: string };
      if (code && SEM_VOLTA.has(code)) ia.modelo = null;
    },
  };
  const modelo = sample && { perguntar: perguntarPor(sample), sorteio };
  return {
    relogio: relogioReal,
    sorteio,
    tokenizador: criarTokenizador(ranks),
    ia,
    criarIA: (reserva: Cerebro) =>
      modelo ? comReserva({ principal: criarCerebroDeModelo(modelo), reserva, ...casa }) : reserva,
    criarElenco: () =>
      modelo ? elencoComPrazo({ principal: criarElencoDeModelo(modelo), ...casa }) : null,
  };
}

/**
 * O canal da página só existe depois do vocabulário e da licença. Até lá, a loja
 * vê uma conexão que ainda não abriu.
 */
function abrirCanal(avisos: Avisos): Canal {
  let canal: Canal | null = null;
  let desistiu = false;
  preparar().then(
    (casa) => {
      if (!desistiu) canal = criarCanalLocal(casa)(avisos);
    },
    () => avisos.aoFechar(1006),
  );
  return {
    enviar: (msg) => canal?.enviar(msg),
    fechar() {
      desistiu = true;
      canal?.fechar();
    },
  };
}

// Começa a vir já, enquanto a pessoa lê as regras. Quem avisa da falha é o `preparar`.
buscarVocabulario().catch(() => {});

// O iOS só aplica :active com um ouvinte de toque na página.
document.addEventListener('touchstart', () => {}, { passive: true });

function comecar(guardado: Guardado | null | undefined) {
  const memoria = criarMemoria(() => localStorage);
  if (guardado?.nome) memoria.gravar('nome', guardado.nome);
  montar(document.querySelector('#app') as Element, {
    loja: new Loja({
      abrirCanal,
      guarda: { ler: () => null, gravar() {}, cadeira: () => undefined },
    }),
    memoria,
    convite: '',
    soTreino: claude
      ? 'A IA é o Claude, pelo seu plano, se você permitir. Senão, ela usa frases prontas.'
      : 'Aqui a IA usa frases prontas, sem modelo de linguagem.',
  });
}

// Uma versão nova do artifact recarrega a página de quem está com ela aberta. O
// apelido que a pessoa estava digitando volta.
const hot = claude?.hot;
hot?.snapshot(() => ({
  nome: document.querySelector<HTMLInputElement>('#nome')?.value,
}));
if (hot?.ready) hot.ready(comecar);
else comecar(hot?.data);
