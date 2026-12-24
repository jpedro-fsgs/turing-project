import { nomeDa } from './identidades.ts';
import { semAcento } from './texto.ts';
import type { Identidade } from './tipos.ts';

type Segmento =
  | { tipo: 'texto'; inicio: number; fim: number }
  | { tipo: 'mencao'; inicio: number; fim: number; identidade: Identidade };

/**
 * Separa o texto em trechos comuns e menções. Só vira menção o "@" colado a um
 * nome da lista de quem escreve. "raposa" sem "@" fica como texto, e cada
 * observador lê o nome cru, que para ele é outra pessoa.
 * @param identidades as que o autor enxerga
 */
export function separarMencoes(texto: string, identidades: readonly Identidade[]): Segmento[] {
  const segmentos: Segmento[] = [];
  const nomes = new Map(identidades.map((chave) => [semAcento(nomeDa(chave)), chave]));
  let inicio = 0;
  for (const achado of texto.matchAll(/@(\p{L}+)/gu)) {
    const identidade = nomes.get(semAcento(achado[1]));
    if (!identidade) continue;
    const em = achado.index;
    if (em > inicio) segmentos.push({ tipo: 'texto', inicio, fim: em });
    inicio = em + achado[0].length;
    segmentos.push({ tipo: 'mencao', inicio: em, fim: inicio, identidade });
  }
  if (inicio < texto.length) segmentos.push({ tipo: 'texto', inicio, fim: texto.length });
  return segmentos;
}

/**
 * A menção que está sendo escrita antes do cursor, para abrir a lista de nomes.
 * O "@" precisa estar no começo do texto ou depois de algo que não seja letra,
 * para um e-mail não abrir a lista.
 */
export function mencaoEmAndamento(
  texto: string,
  cursor: number,
): { inicio: number; busca: string } | null {
  const achado = /(?:^|[^\p{L}\p{N}])@(\p{L}*)$/u.exec(texto.slice(0, cursor));
  if (!achado) return null;
  return { inicio: cursor - achado[1].length - 1, busca: semAcento(achado[1]) };
}

export function filtrarIdentidades(busca: string, identidades: readonly Identidade[]) {
  return identidades.filter((chave) => semAcento(nomeDa(chave)).startsWith(busca));
}

/** Acrescenta um trecho, emendando texto com texto. */
export function juntar<T extends { texto: string } | { mencao: string }>(trechos: T[], novo: T) {
  const ultimo = trechos.at(-1);
  if (ultimo && 'texto' in ultimo && 'texto' in novo) {
    trechos[trechos.length - 1] = { ...ultimo, texto: ultimo.texto + novo.texto };
  } else {
    trechos.push({ ...novo });
  }
}
