/** Pedaços de frase que várias telas montam. */

/** "1 voto", "3 votos". */
export const contar = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** "Ana, Beto e Caio". */
export const juntarNomes = (nomes: string[]) => new Intl.ListFormat('pt-BR').format(nomes);

/** 01, 02, 03. */
export const indice = (n: number) => String(n).padStart(2, '0');
