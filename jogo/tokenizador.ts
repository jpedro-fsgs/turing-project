/**
 * Tokenizador BPE de verdade, com o vocabulário o200k_base.
 *
 * Como funciona, em quatro passos:
 *
 * 1. O texto é cortado em "palavras" por uma expressão regular (`pat_str`). O
 *    espaço vai junto da palavra seguinte: "eu gosto" vira "eu" e " gosto".
 * 2. Cada palavra vira bytes UTF-8. Letra com acento ocupa dois bytes, emoji
 *    ocupa quatro ou mais.
 * 3. Cada byte começa como um token. A cada volta, junta-se o par vizinho que
 *    aparece mais cedo no vocabulário (o de menor posto), até nenhum par
 *    existir lá. O posto é a ordem em que o par foi aprendido no treino, então
 *    par frequente tem posto baixo.
 * 4. O que sobrou são os tokens, e o posto de cada um é o seu número.
 *
 * O vocabulário foi aprendido num corpus com muito mais inglês. Palavra comum
 * em inglês tem token só dela; em português é mais comum a palavra se montar
 * com dois ou três pedaços (" ress" + "altar"). Por isso o mesmo recado gasta
 * mais tokens em português, e aqui isso aparece no ritmo do stream.
 *
 * O arquivo de postos vem do pacote js-tiktoken. A fusão é feita aqui para o
 * mesmo código rodar no servidor e no navegador, e para devolver pedaços que
 * respeitam caractere inteiro. Os testes comparam o resultado com o do pacote.
 */

import type { Pedaco, Tokenizador } from './tipos.ts';

export interface Vocabulario {
  pat_str: string;
  bpe_ranks: string;
}

const codificador = new TextEncoder();
const decodificador = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** Bytes guardados numa string, um por caractere, para servirem de chave no Map. */
function paraBytes(texto: string) {
  let bytes = '';
  for (const byte of codificador.encode(texto)) bytes += String.fromCharCode(byte);
  return bytes;
}

/** O texto, ou null se os bytes terminam no meio de um caractere. */
function paraTexto(bytes: string) {
  const vetor = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) vetor[i] = bytes.charCodeAt(i);
  try {
    return decodificador.decode(vetor);
  } catch {
    return null;
  }
}

export function criarTokenizador(
  vocabulario: Vocabulario,
): Tokenizador & { codificar(texto: string): number[] } {
  const postos = new Map<string, number>();
  // Cada linha é "! <primeiro posto> <token em base64> <token em base64> ...".
  for (const linha of vocabulario.bpe_ranks.split('\n')) {
    if (!linha) continue;
    const [, primeiro, ...tokens] = linha.split(' ');
    const base = Number.parseInt(primeiro, 10);
    for (let i = 0; i < tokens.length; i++) postos.set(atob(tokens[i]), base + i);
  }
  const padrao = new RegExp(vocabulario.pat_str, 'ug');

  function fundir(bytes: string) {
    if (postos.has(bytes)) return [bytes];
    const partes = bytes.split('');
    for (;;) {
      let menor = Infinity;
      let onde = -1;
      for (let i = 0; i < partes.length - 1; i++) {
        const posto = postos.get(partes[i] + partes[i + 1]);
        if (posto !== undefined && posto < menor) {
          menor = posto;
          onde = i;
        }
      }
      if (onde < 0) return partes;
      partes.splice(onde, 2, partes[onde] + partes[onde + 1]);
    }
  }

  const numero = (token: string) => postos.get(token) as number;

  return {
    codificar(texto) {
      const ids = [];
      for (const palavra of texto.match(padrao) ?? []) {
        for (const token of fundir(paraBytes(palavra))) ids.push(numero(token));
      }
      return ids;
    },

    contar(texto) {
      let total = 0;
      for (const palavra of texto.match(padrao) ?? []) total += fundir(paraBytes(palavra)).length;
      return total;
    },

    /**
     * Tokens agrupados até fechar um caractere. Um emoji partido em dois tokens
     * sai como um pedaço só que custou dois.
     */
    pedacos(texto) {
      const saida: Pedaco[] = [];
      for (const palavra of texto.match(padrao) ?? []) {
        let bytes = '';
        let ids: number[] = [];
        for (const token of fundir(paraBytes(palavra))) {
          bytes += token;
          ids.push(numero(token));
          const pronto = paraTexto(bytes);
          if (pronto === null) continue;
          saida.push({ texto: pronto, ids });
          bytes = '';
          ids = [];
        }
      }
      return saida;
    },
  };
}
