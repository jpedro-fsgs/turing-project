// @ts-check
import { RespostaInutil, criarCerebroDeModelo, criarElencoDeModelo } from '../jogo/cerebro-modelo.js';
import { comReserva, elencoComPrazo } from '../jogo/cerebro-reserva.js';
import { relogioReal } from '../jogo/relogio.js';
import { sorteioSeguro } from '../jogo/sorteio.js';
import { criarTokenizador } from '../jogo/tokenizador.js';
import { montar } from './app.js';
import { criarCanalLocal } from './local.js';
import { Loja } from './loja.js';
import { criarMemoria } from './memoria.js';

/**
 * A demonstração: o jogo inteiro numa página, sem servidor. Uma pessoa joga com
 * simulados. Publicada como artifact, a IA é o Claude de quem abriu a página;
 * em qualquer outro lugar, usa frases prontas.
 *
 * @typedef {{ signal?: AbortSignal, cache?: boolean, modelTier?: 'quick' | 'default' }} Opcoes
 * @typedef {((texto: string, opcoes?: Opcoes) => Promise<{ text: string }>) &
 *   { json(texto: string, opcoes?: Opcoes): Promise<unknown> }} Sample
 * @typedef {{ nome?: string }} Guardado
 * @typedef {object} Troca o que a página leva de uma versão para a outra
 * @property {(tirar: () => Guardado) => void} snapshot
 * @property {(comecar: (guardado: Guardado | null) => void) => void} [ready]
 * @property {Guardado} [data]
 * @typedef {{ use(nome: 'sample'): Promise<Sample | null>, hot?: Troca }} ClaudeNaPagina
 */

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
/** @type {import('../jogo/tipos.js').InfoIA} */
const ia = { modelo: null };

/** @type {Promise<{ default: any }> | null} */
let vocabulario = null;
let falhas = 0;

/**
 * Há redes que bloqueiam um dos endereços, então são dois. Se ambos falharem, a
 * próxima chamada tenta de novo, com outro endereço, porque alguns navegadores
 * não repetem um import que já falhou.
 */
function buscarVocabulario() {
  const arquivo = falhas ? `${VOCABULARIO}?${falhas}` : VOCABULARIO;
  vocabulario ??= import(`https://cdn.jsdelivr.net/npm/${arquivo}`)
    .catch(() => import(`https://unpkg.com/${arquivo}`))
    .catch((erro) => {
      vocabulario = null;
      falhas += 1;
      throw erro;
    });
  return vocabulario;
}

const { claude } = /** @type {{ claude?: ClaudeNaPagina }} */ (/** @type {unknown} */ (window));
const sampleProvavel = Promise.resolve(claude?.use('sample')).catch(() => null);

/**
 * A primeira chamada faz o claude.ai pedir licença. Ela vem antes da partida,
 * para a pergunta não aparecer com o relógio da rodada correndo.
 * @returns {Promise<Sample | null>}
 */
async function pedirClaude() {
  try {
    // Fora do claude.ai, a resposta pode levar mais de um minuto para vir vazia.
    const demorou = new Promise((resolver) => setTimeout(resolver, 10_000, null));
    const sample = await Promise.race([sampleProvavel, demorou]);
    if (!sample) return null;
    await sample('Responda só com a palavra "pronto".', { modelTier: 'quick' });
    return sample;
  } catch {
    return null;
  }
}

/** @param {Sample} sample @returns {import('../jogo/cerebro-modelo.js').Perguntar} */
const perguntarPor = (sample) => async ({ sistema, memoria, agora }, formato, { sinal }) => {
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
    aoFalhar(/** @type {unknown} */ erro) {
      const { code } = /** @type {{ code?: string }} */ (erro);
      if (code && SEM_VOLTA.has(code)) ia.modelo = null;
    },
  };
  const modelo = sample && { perguntar: perguntarPor(sample), sorteio };
  return {
    relogio: relogioReal,
    sorteio,
    tokenizador: criarTokenizador(ranks),
    ia,
    /** @param {import('../jogo/tipos.js').Cerebro} reserva */
    criarIA: (reserva) =>
      modelo ? comReserva({ principal: criarCerebroDeModelo(modelo), reserva, ...casa }) : reserva,
    criarElenco: () =>
      modelo ? elencoComPrazo({ principal: criarElencoDeModelo(modelo), ...casa }) : null,
  };
}

/**
 * O canal da página só existe depois do vocabulário e da licença. Até lá, a loja
 * vê uma conexão que ainda não abriu.
 * @param {import('./loja.js').Avisos} avisos
 * @returns {import('./loja.js').Canal}
 */
function abrirCanal(avisos) {
  /** @type {import('./loja.js').Canal | null} */
  let canal = null;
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

/** @param {Guardado | null | undefined} guardado */
function comecar(guardado) {
  const memoria = criarMemoria(() => localStorage);
  if (guardado?.nome) memoria.gravar('nome', guardado.nome);
  montar(/** @type {Element} */ (document.querySelector('#app')), {
    loja: new Loja({ abrirCanal, guarda: { ler: () => null, gravar() {}, cadeira: () => undefined } }),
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
  nome: /** @type {HTMLInputElement | null} */ (document.querySelector('#nome'))?.value,
}));
if (hot?.ready) hot.ready(comecar);
else comecar(hot?.data);
