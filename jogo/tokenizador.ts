/**
 * Tokenizador BPE de verdade, com o vocabulário o200k_base.
 *
 * Como funciona, em quatro passos:
 *
 * 1. O texto é cortado em "palavras" por uma expressão regular. O espaço vai
 *    junto da palavra seguinte: "eu gosto" vira "eu" e " gosto".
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
 * São 200 mil tokens. Num `Map` de textos eles ocupariam 23 MB, demais para um
 * celular. Aqui ficam como vieram do arquivo, um atrás do outro, e o que acha
 * cada um é uma tabela de espalhamento só de números: 4 MB ao todo.
 */

import type { Pedaco, Tokenizador } from './tipos.ts';

/**
 * Os tokens em ordem de posto, num pacote só: quantos são, em 4 bytes; o comprimento de
 * cada um, em 1 byte; e os bytes de todos.
 */
export type Vocabulario = Uint8Array;

const codificador = new TextEncoder();

/** @param tokens o texto de cada um, ou os bytes, se não formam um texto */
export function empacotar(tokens: readonly (string | ArrayLike<number>)[]): Vocabulario {
  const partes = tokens.map((t) => (typeof t === 'string' ? codificador.encode(t) : t));
  let fim = 4 + partes.length;
  const pacote = new Uint8Array(partes.reduce((soma, parte) => soma + parte.length, fim));
  new DataView(pacote.buffer).setUint32(0, partes.length, true);
  for (const [posto, parte] of partes.entries()) {
    pacote[4 + posto] = parte.length;
    pacote.set(parte, fim);
    fim += parte.length;
  }
  return pacote;
}

/** Onde o o200k_base corta as palavras. */
export const CORTE =
  /[^\r\n\p{L}\p{N}]?[\p{Lu}\p{Lt}\p{Lm}\p{Lo}\p{M}]*[\p{Ll}\p{Lm}\p{Lo}\p{M}]+('s|'S|'t|'T|'re|'rE|'Re|'RE|'ve|'vE|'Ve|'VE|'m|'M|'ll|'lL|'Ll|'LL|'d|'D)?|[^\r\n\p{L}\p{N}]?[\p{Lu}\p{Lt}\p{Lm}\p{Lo}\p{M}]+[\p{Ll}\p{Lm}\p{Lo}\p{M}]*('s|'S|'t|'T|'re|'rE|'Re|'RE|'ve|'vE|'Ve|'VE|'m|'M|'ll|'lL|'Ll|'LL|'d|'D)?|\p{N}{1,3}| ?[^\s\p{L}\p{N}]+[\r\n/]*|\s*[\r\n]+|\s+(?!\S)|\s+/gu;

/** Potência de 2 com mais que o dobro dos tokens: quase toda busca acerta na primeira casa. */
const CASAS = 2 ** 19;
const NENHUM = Infinity;

/** FNV-1a: espalha bem com uma multiplicação por byte. */
function espalhar(bytes: Uint8Array, de: number, ate: number) {
  let soma = 0x811c9dc5;
  for (let i = de; i < ate; i++) soma = Math.imul(soma ^ bytes[i], 0x01000193);
  return (soma ^ (soma >>> 15)) & (CASAS - 1);
}

/** O posto de cada sequência de bytes. */
function criarIndice(vocabulario: Vocabulario) {
  const total = new DataView(vocabulario.buffer, vocabulario.byteOffset).getUint32(0, true);
  const comprimentos = vocabulario.subarray(4, 4 + total);
  const tokens = vocabulario.subarray(4 + total);
  const inicios = new Uint32Array(total + 1);
  /** Em cada casa, um posto mais 1. Zero é casa vazia. */
  const tabela = new Uint32Array(CASAS);
  for (let posto = 0; posto < total; posto++) {
    const fim = inicios[posto] + comprimentos[posto];
    inicios[posto + 1] = fim;
    let casa = espalhar(tokens, inicios[posto], fim);
    while (tabela[casa] !== 0) casa = (casa + 1) % CASAS;
    tabela[casa] = posto + 1;
  }

  function igual(posto: number, bytes: Uint8Array, de: number, ate: number) {
    if (comprimentos[posto] !== ate - de) return false;
    for (let i = de, j = inicios[posto]; i < ate; i++, j++) {
      if (bytes[i] !== tokens[j]) return false;
    }
    return true;
  }

  return (bytes: Uint8Array, de: number, ate: number) => {
    let casa = espalhar(bytes, de, ate);
    while (tabela[casa] !== 0) {
      const posto = tabela[casa] - 1;
      if (igual(posto, bytes, de, ate)) return posto;
      casa = (casa + 1) % CASAS;
    }
    return NENHUM;
  };
}

export function criarTokenizador(vocabulario: Vocabulario): Tokenizador {
  const postoDe = criarIndice(vocabulario);

  /** Onde cada token da palavra começa, e no fim o comprimento dela. */
  function fundir(bytes: Uint8Array) {
    if (postoDe(bytes, 0, bytes.length) !== NENHUM) return [0, bytes.length];
    const cortes = Array.from({ length: bytes.length + 1 }, (_, i) => i);
    /** O posto do token que sairia de juntar o que começa num corte com o seguinte. */
    const juntos = (i: number) =>
      i + 2 < cortes.length ? postoDe(bytes, cortes[i], cortes[i + 2]) : NENHUM;
    const postos = cortes.map((_, i) => juntos(i));
    for (;;) {
      let onde = 0;
      for (let i = 1; i < postos.length; i++) if (postos[i] < postos[onde]) onde = i;
      if (postos[onde] === NENHUM) return cortes;
      cortes.splice(onde + 1, 1);
      postos.splice(onde + 1, 1);
      postos[onde] = juntos(onde);
      if (onde > 0) postos[onde - 1] = juntos(onde - 1);
    }
  }

  return {
    /**
     * Tokens agrupados até fechar um caractere. Um emoji partido em dois tokens
     * sai como um pedaço só que custou dois.
     */
    pedacos(texto) {
      const saida: Pedaco[] = [];
      for (const palavra of texto.match(CORTE) ?? []) {
        const bytes = codificador.encode(palavra);
        const cortes = fundir(bytes);
        let ids: number[] = [];
        /** Até onde da palavra já saiu, e até onde vai o que está para sair. */
        let inicio = 0;
        let fim = 0;
        for (let i = 1; i < cortes.length; i++) {
          ids.push(postoDe(bytes, cortes[i - 1], cortes[i]));
          for (let b = cortes[i - 1]; b < cortes[i]; b++) fim += unidadesDe(bytes[b]);
          if (cortes[i] < bytes.length && continua(bytes[cortes[i]])) continue;
          saida.push({ texto: palavra.slice(inicio, fim), ids });
          inicio = fim;
          ids = [];
        }
      }
      return saida;
    },
  };
}

/** O byte está no meio de um caractere, e não no começo. */
const continua = (byte: number) => (byte & 0xc0) === 0x80;

/** Quantas posições de uma string do JavaScript ocupa o caractere que começa neste byte. */
function unidadesDe(byte: number) {
  if (continua(byte)) return 0;
  return byte >= 0xf0 ? 2 : 1;
}
