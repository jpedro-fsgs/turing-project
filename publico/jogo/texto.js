// @ts-check
import { CODIGO, LIMITE_NOME, LIMITE_TEXTO } from './regras.js';

/**
 * Corta sem partir um par substituto (emoji) ao meio.
 * @param {string} texto
 * @param {number} limite
 */
function cortar(texto, limite) {
  if (texto.length <= limite) return texto;
  const ultimo = texto.charCodeAt(limite - 1);
  const partiu = ultimo >= 0xd800 && ultimo <= 0xdbff;
  return texto.slice(0, partiu ? limite - 1 : limite);
}

/**
 * Controles, separadores de linha e marcas invisíveis: as de direção do texto
 * embaralhariam a tela dos outros, e os caracteres "tag" (U+E0000) serviriam
 * para mandar recado escondido à IA. Ficam o ZWJ e o seletor de variação, que
 * fazem parte de muitos emojis.
 */
const INVISIVEIS =
  /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb\u{e0000}-\u{e007f}]/gu;

/** Metade de um emoji cortado. O toWellFormed() faria isto, mas falta em navegador de antes de 2023. */
const METADES = /\p{Surrogate}/gu;

/**
 * Deixa o rascunho no formato que cliente e servidor comparam. Precisa dar o
 * mesmo resultado dos dois lados, porque o stream conta posições no texto. O
 * espaço do fim fica: ele diz que a palavra anterior acabou.
 * @param {unknown} bruto
 */
export function limparRascunho(bruto) {
  if (typeof bruto !== 'string') return '';
  const texto = bruto
    .slice(0, LIMITE_TEXTO * 4)
    .replace(METADES, '\ufffd')
    .normalize('NFC')
    .replace(/[\t\n\r]/g, ' ')
    .replace(INVISIVEIS, '')
    .replace(/\s+/g, ' ')
    .trimStart();
  return cortar(texto, LIMITE_TEXTO);
}

/** @param {unknown} bruto */
export function limparNome(bruto) {
  if (typeof bruto !== 'string') return '';
  const texto = bruto
    .slice(0, LIMITE_NOME * 4)
    .replace(METADES, '\ufffd')
    .normalize('NFC')
    .replace(INVISIVEIS, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cortar(texto, LIMITE_NOME).trim();
}

/**
 * O código da sala dentro do que a pessoa digitou ou colou, que pode ser o convite
 * inteiro. Aceita um código incompleto, para servir enquanto se digita.
 * @param {unknown} bruto
 */
export function limparCodigo(bruto) {
  if (typeof bruto !== 'string') return '';
  const colado = bruto.match(/[?&]sala=([a-z]+)/i)?.[1] ?? bruto;
  return colado.toUpperCase().replace(/[^A-Z]/g, '').slice(0, CODIGO.tamanho);
}

/** Minúsculas e sem acento, para comparar palavras. @param {string} texto */
export function semAcento(texto) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/**
 * Minúsculas e sem acento sem mudar o comprimento, caractere a caractere: as
 * posições do texto continuam valendo depois.
 * @param {string} texto
 */
export function achatar(texto) {
  let saida = '';
  for (const c of texto) {
    const plano = semAcento(c);
    saida += plano.length === c.length ? plano : c;
  }
  return saida;
}

/**
 * Onde começa a palavra que está sendo escrita. Depois de um espaço ainda não
 * há palavra, então é o fim do texto.
 * @param {string} texto
 */
export function inicioDaPalavra(texto) {
  let i = texto.length;
  while (i > 0 && !/\s/.test(texto[i - 1])) i--;
  return i;
}
