// @ts-check
/** @typedef {import('./loja.js').Guarda} Guarda */

const PREFIXO = 'turing.';

/**
 * A memória do navegador, que pode estar bloqueada: sem ela o jogo só esquece.
 * @param {() => Storage} abrir
 */
export function criarMemoria(abrir) {
  return {
    /** @param {string} chave */
    ler(chave) {
      try {
        return abrir().getItem(PREFIXO + chave);
      } catch {
        return null;
      }
    },
    /** @param {string} chave @param {string | null} valor null apaga */
    gravar(chave, valor) {
      try {
        if (valor === null) abrir().removeItem(PREFIXO + chave);
        else abrir().setItem(PREFIXO + chave, valor);
      } catch {
        // Nada a fazer: o jogo segue sem lembrar.
      }
    },
  };
}

/**
 * O lugar na sala, guardado por aba para dar para jogar com duas pessoas no
 * mesmo navegador.
 *
 * @param {ReturnType<typeof criarMemoria>} memoria
 * @param {(codigo: string | null) => void} [aoMudar]
 * @returns {Guarda}
 */
export function criarGuarda(memoria, aoMudar) {
  // Cópia na mão, para voltar à sala mesmo com a memória do navegador bloqueada.
  /** @type {import('./loja.js').Lugar | null} */
  let lugar = null;
  try {
    lugar = JSON.parse(memoria.ler('lugar') ?? 'null');
  } catch {
    lugar = null;
  }
  return {
    ler: () => lugar,
    gravar(novo) {
      lugar = novo;
      memoria.gravar('lugar', novo && JSON.stringify(novo));
      aoMudar?.(novo?.codigo ?? null);
    },
  };
}
