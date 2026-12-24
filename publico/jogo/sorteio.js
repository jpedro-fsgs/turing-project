// @ts-check
/** @typedef {import('./tipos.js').Sorteio} Sorteio */

/**
 * @param {() => number} fonte devolve um real em [0, 1)
 * @returns {Sorteio}
 */
function criarSorteio(fonte) {
  /** @type {Sorteio} */
  const sorteio = {
    real: fonte,
    inteiro: (min, max) => min + Math.floor(fonte() * (max - min + 1)),
    entre: (min, max) => min + fonte() * (max - min),
    chance: (p) => fonte() < p,
    escolher(itens) {
      if (itens.length === 0) throw new RangeError('Não há o que escolher numa lista vazia');
      return itens[Math.floor(fonte() * itens.length)];
    },
    embaralhar(itens) {
      const copia = [...itens];
      for (let i = copia.length - 1; i > 0; i--) {
        const j = Math.floor(fonte() * (i + 1));
        [copia[i], copia[j]] = [copia[j], copia[i]];
      }
      return copia;
    },
    lognormal(sigma) {
      // Box-Muller. O 1 - x evita log(0).
      const normal = Math.sqrt(-2 * Math.log(1 - fonte())) * Math.cos(2 * Math.PI * fonte());
      // Desconta sigma²/2 para a média ficar em 1, e não a mediana.
      return Math.exp(sigma * normal - (sigma * sigma) / 2);
    },
  };
  return sorteio;
}

/**
 * Sorteio de produção. Há informação escondida em jogo (quem é quem), então a
 * fonte é a criptográfica, que não se prevê a partir de sorteios anteriores.
 */
export function sorteioSeguro() {
  const lote = new Uint32Array(256);
  let i = lote.length;
  return criarSorteio(() => {
    if (i === lote.length) {
      globalThis.crypto.getRandomValues(lote);
      i = 0;
    }
    return lote[i++] / 2 ** 32;
  });
}

/** Sorteio repetível para testes (mulberry32). @param {number} semente */
export function sorteioComSemente(semente) {
  let a = semente >>> 0;
  return criarSorteio(() => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  });
}

/**
 * Um código para ler em voz alta: sem vogais, para não formar palavra.
 * @param {Sorteio} sorteio
 * @param {string} simbolos
 * @param {number} tamanho
 */
export function sortearCodigo(sorteio, simbolos, tamanho) {
  return Array.from({ length: tamanho }, () => sorteio.escolher([...simbolos])).join('');
}
