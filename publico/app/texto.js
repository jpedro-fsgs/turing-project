// @ts-check
/** Pedaços de frase que várias telas montam. */

/** "1 voto", "3 votos". @param {number} n @param {string} um @param {string} varios */
export const contar = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/** "Ana, Beto e Caio". @param {string[]} nomes */
export const juntarNomes = (nomes) => new Intl.ListFormat('pt-BR').format(nomes);

/** 01, 02, 03. @param {number} n */
export const indice = (n) => String(n).padStart(2, '0');
