// @ts-check
import { semAcento } from './texto.js';

/** @typedef {import('./tipos.js').Medidas} Medidas */
/** @typedef {import('./tipos.js').Sorteio} Sorteio */

/**
 * Como a sala escreve, e como fazer a IA escrever parecido. Sem isto a IA se
 * entregaria pela pontuação caprichada antes de se entregar pelo assunto.
 */

const GIRIAS =
  /(^|[^\p{L}])(vc|vcs|tb|tbm|pq|q|mto|mt|blz|vlw|n|né|ne|tá|ta|tô|to|pra|pro|mano|véi|vei|cara|sla|slk|rs+|k{2,}|(?:ha){2,}|aff|oxe|eita|tipo)(?=$|[^\p{L}])/iu;
/** Palavras que perdem o acento quando se digita com pressa. */
const ACENTO_PERDIDO =
  /(^|[^\p{L}])(nao|voce|ja|tambem|so|ate|sao|esta|entao|ninguem|alguem|musica|serio|proximo|ultimo|unico)(?=$|[^\p{L}])/iu;
const EMOJI = /\p{Extended_Pictographic}/u;

/**
 * Antes de a sala falar, vale um palpite de como se escreve em chat. Ele pesa
 * como quatro mensagens e some conforme aparecem mensagens de verdade.
 */
const PALPITE = Object.freeze({
  tamanhoMedio: 62,
  minusculaInicial: 0.55,
  pontoFinal: 0.3,
  semAcento: 0.15,
  girias: 0.35,
  emoji: 0.05,
});
const PESO_PALPITE = 4;

/**
 * @param {readonly string[]} textos
 * @returns {Medidas}
 */
export function medirEstilo(textos) {
  const uteis = textos.filter((t) => t.trim() !== '');
  /** @param {number} palpite @param {(t: string) => number} medir */
  const media = (palpite, medir) =>
    (palpite * PESO_PALPITE + uteis.reduce((soma, t) => soma + medir(t), 0)) /
    (PESO_PALPITE + uteis.length);
  return {
    amostras: uteis.length,
    tamanhoMedio: Math.round(media(PALPITE.tamanhoMedio, (t) => t.length)),
    minusculaInicial: media(PALPITE.minusculaInicial, (t) => Number(/^\P{L}*\p{Ll}/u.test(t))),
    pontoFinal: media(PALPITE.pontoFinal, (t) => Number(/[^.]\.$/.test(t))),
    semAcento: media(PALPITE.semAcento, (t) => Number(ACENTO_PERDIDO.test(t))),
    girias: media(PALPITE.girias, (t) => Number(GIRIAS.test(t))),
    emoji: media(PALPITE.emoji, (t) => Number(EMOJI.test(t))),
  };
}

/** @param {number} fracao */
const quanto = (fracao) =>
  fracao > 0.8 ? 'quase sempre' : fracao > 0.5 ? 'na maioria' : fracao > 0.2 ? 'às vezes' : 'raro';

/** Resumo para o prompt da IA. @param {Medidas} m */
export function descreverEstilo(m) {
  return [
    `tamanho médio: ${m.tamanhoMedio} caracteres`,
    `começa em minúscula: ${quanto(m.minusculaInicial)}`,
    `ponto no fim: ${quanto(m.pontoFinal)}`,
    `gírias e abreviações: ${quanto(m.girias)}`,
    `acento esquecido: ${quanto(m.semAcento)}`,
    `emoji: ${quanto(m.emoji)}`,
  ].join('; ');
}

/** @type {readonly [RegExp, string][]} */
const ABREVIACOES = [
  [/(?<!\p{L})você(?!\p{L})/giu, 'vc'],
  [/(?<!\p{L})vocês(?!\p{L})/giu, 'vcs'],
  [/(?<!\p{L})também(?!\p{L})/giu, 'tb'],
  [/(?<!\p{L})porque(?!\p{L})/giu, 'pq'],
  [/(?<!\p{L})muito(?!\p{L})/giu, 'mto'],
  [/(?<!\p{L})está(?!\p{L})/giu, 'tá'],
  [/(?<!\p{L})estou(?!\p{L})/giu, 'tô'],
  [/(?<!\p{L})para(?!\p{L})/giu, 'pra'],
];

/**
 * Aproxima um texto do jeito da sala. Cada traço entra com a frequência em que
 * aparece nas mensagens dos outros, e de vez em quando escapa um erro de
 * digitação. As menções passam intactas: um "@Copruja" não chegaria a ninguém.
 *
 * @param {string} texto
 * @param {Medidas} medidas
 * @param {Sorteio} sorteio
 */
export function humanizar(texto, medidas, sorteio) {
  let saida = texto.trim();
  if (sorteio.chance(medidas.minusculaInicial)) {
    saida = saida.replace(/^\P{L}*\p{Lu}(?!\p{Lu})/u, (c) => c.toLowerCase());
  }
  if (!sorteio.chance(medidas.pontoFinal)) saida = saida.replace(/([^.])\.$/, '$1');
  if (sorteio.chance(medidas.girias)) {
    for (const [padrao, curta] of ABREVIACOES) {
      saida = saida.replace(padrao, (inteira) => (sorteio.chance(0.7) ? curta : inteira));
    }
  }
  if (sorteio.chance(medidas.semAcento)) {
    saida = foraDasMencoes(saida, (trecho) => trecho.normalize('NFD').replace(/\p{M}/gu, ''));
  }
  if (sorteio.chance(0.14)) saida = errarTecla(saida, sorteio);
  return saida;
}

/** @param {string} texto @param {(trecho: string) => string} mudar */
function foraDasMencoes(texto, mudar) {
  return texto
    .split(/(@\p{L}+)/u)
    .map((parte) => (parte.startsWith('@') ? parte : mudar(parte)))
    .join('');
}

/** Um erro de digitação plausível numa palavra comprida. @param {string} texto @param {Sorteio} sorteio */
function errarTecla(texto, sorteio) {
  const palavras = [...texto.matchAll(/(?<![@\p{L}])\p{L}{5,}/gu)];
  if (palavras.length === 0) return texto;
  const alvo = sorteio.escolher(palavras);
  const palavra = alvo[0];
  const i = sorteio.inteiro(1, palavra.length - 3);
  const errada = sorteio.escolher([
    // Duas letras trocadas de lugar.
    palavra.slice(0, i) + palavra[i + 1] + palavra[i] + palavra.slice(i + 2),
    // Uma letra que não saiu.
    palavra.slice(0, i) + palavra.slice(i + 1),
    // Uma letra que saiu duas vezes.
    palavra.slice(0, i) + palavra[i] + palavra.slice(i),
  ]);
  return texto.slice(0, alvo.index) + errada + texto.slice(alvo.index + palavra.length);
}

/** Traços que um eleitor apressado associa a uma IA. */
const JEITO_DE_IA = [
  /modelo de linguagem/i,
  /\b(certamente|compreendo|ademais|outrossim|em suma|contudo|todavia)\b/i,
  /(importante|vale) (ressaltar|destacar|mencionar)/i,
  /(ó|o)tima pergunta/i,
  /(fundamental|crucial|enriquecedor|fascinante|multifacetad|intrinsecamente|profundamente)/i,
  /;/,
];

/**
 * Quanto uma mensagem parece de IA à primeira vista, de 0 a 1. Serve aos
 * votos dos jogadores simulados e às estatísticas, não à regra do jogo.
 * @param {string} texto
 */
export function suspeita(texto) {
  if (texto.trim() === '') return 0.2;
  let pontos = JEITO_DE_IA.filter((padrao) => padrao.test(texto)).length * 0.22;
  if (/^\p{Lu}/u.test(texto) && /[.!]$/.test(texto)) pontos += 0.18;
  if (texto.length > 110) pontos += 0.12;
  if (GIRIAS.test(texto)) pontos -= 0.18;
  if (semAcento(texto) === texto && texto.length > 25) pontos -= 0.08;
  return Math.max(0, Math.min(1, 0.2 + pontos));
}
