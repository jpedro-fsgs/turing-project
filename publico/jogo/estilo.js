// @ts-check
import { errarTecla, temErro } from './erros.js';

/** @typedef {import('./tipos.js').Jeito} Jeito */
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

export const comecaEmMinuscula = (/** @type {string} */ t) => /^\P{L}*\p{Ll}/u.test(t);
export const terminaEmPonto = (/** @type {string} */ t) => /[^.]\.$/.test(t);
export const temGiria = (/** @type {string} */ t) => GIRIAS.test(t);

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
  // Um erro que ninguém mais comete chamaria atenção: só depois que alguém errar.
  erros: 0,
  silencio: 0.035,
});
const PESO_PALPITE = 4;

/**
 * @param {readonly string[]} textos um por vez que alguém pôde falar; vazio é silêncio
 * @returns {Medidas}
 */
export function medirEstilo(textos) {
  const uteis = textos.filter((t) => t.trim() !== '');
  /** @param {number} palpite @param {number} soma @param {number} de */
  const pesar = (palpite, soma, de) => (palpite * PESO_PALPITE + soma) / (PESO_PALPITE + de);
  /** @param {number} palpite @param {(t: string) => number | boolean} medir */
  const media = (palpite, medir) =>
    pesar(
      palpite,
      uteis.reduce((soma, t) => soma + Number(medir(t)), 0),
      uteis.length,
    );
  return {
    amostras: uteis.length,
    tamanhoMedio: Math.round(media(PALPITE.tamanhoMedio, (t) => t.length)),
    minusculaInicial: media(PALPITE.minusculaInicial, comecaEmMinuscula),
    pontoFinal: media(PALPITE.pontoFinal, terminaEmPonto),
    semAcento: media(PALPITE.semAcento, (t) => ACENTO_PERDIDO.test(t)),
    girias: media(PALPITE.girias, temGiria),
    emoji: media(PALPITE.emoji, (t) => EMOJI.test(t)),
    erros: media(PALPITE.erros, (t) => temErro(t)),
    silencio: pesar(PALPITE.silencio, textos.length - uteis.length, textos.length),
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

/**
 * Tira do jeito da sala um jeito só, para usar em todas as mensagens da rodada.
 * Sortear a cada mensagem faria alguém começar em minúscula, pôr ponto e
 * abreviar numa, e nada disso na seguinte: ninguém escreve assim.
 *
 * @param {Pick<Medidas, 'minusculaInicial' | 'pontoFinal' | 'girias' | 'semAcento' | 'emoji' | 'erros'>} m
 * @param {Sorteio} sorteio
 * @returns {Jeito}
 */
export function sortearJeito(m, sorteio) {
  return {
    minuscula: sorteio.chance(m.minusculaInicial),
    ponto: sorteio.chance(m.pontoFinal),
    girias: sorteio.chance(m.girias),
    semAcento: sorteio.chance(m.semAcento),
    emoji: sorteio.chance(m.emoji),
    erros: Math.min(0.3, m.erros),
  };
}

/** O jeito de quem ainda não viu ninguém escrever. @param {Sorteio} sorteio */
export function jeitoQualquer(sorteio) {
  return { ...sortearJeito(PALPITE, sorteio), erros: sorteio.escolher([0, 0, 0.1, 0.2]) };
}

/** O jeito em palavras, para um prompt. @param {Jeito} j */
export function descreverJeito(j) {
  return [
    j.minuscula ? 'começa em minúscula' : 'começa em maiúscula',
    j.ponto ? 'põe ponto no fim' : 'não põe ponto no fim',
    j.girias ? 'abrevia (vc, tb, pq, tá)' : 'escreve as palavras inteiras',
    j.semAcento ? 'não põe acento' : 'põe acento',
    j.emoji ? 'usa um emoji de vez em quando' : 'não usa emoji',
  ].join(', ');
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
 * Passa um texto para o jeito de quem escreve. O mesmo jeito dá sempre as mesmas
 * marcas, e só o erro de digitação é sorteado a cada mensagem.
 *
 * @param {string} texto
 * @param {Jeito} jeito
 * @param {Sorteio} sorteio
 */
export function humanizar(texto, jeito, sorteio) {
  let saida = texto.trim();
  saida = jeito.minuscula
    ? saida.replace(/^\P{L}*\p{Lu}(?!\p{Lu})/u, (c) => c.toLowerCase())
    : saida.replace(/^\P{L}*\p{Ll}/u, (c) => c.toUpperCase());
  if (!jeito.ponto) saida = saida.replace(/([^.])\.$/, '$1');
  // Ninguém põe ponto depois da risada.
  else if (/[\p{L}\p{N}]$/u.test(saida) && !/(k{2,}|rs+|(ha){2,})$/iu.test(saida)) saida += '.';
  if (jeito.girias) for (const [padrao, curta] of ABREVIACOES) saida = saida.replace(padrao, curta);
  if (jeito.semAcento) {
    saida = foraDasMencoes(saida, (trecho) => trecho.normalize('NFD').replace(/\p{M}/gu, ''));
  }
  if (sorteio.chance(jeito.erros)) saida = errarTecla(saida, sorteio);
  return saida;
}

/** @param {string} texto @param {(trecho: string) => string} mudar */
function foraDasMencoes(texto, mudar) {
  return texto
    .split(/(@\p{L}+)/u)
    .map((parte) => (parte.startsWith('@') ? parte : mudar(parte)))
    .join('');
}
