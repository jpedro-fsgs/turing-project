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

/** De quantas salas este navegador lembra. */
const MAX_CADEIRAS = 5;

/**
 * O lugar na sala, guardado em dois cantos. Na aba, para voltar a ele depois de
 * recarregar. No navegador, para a mesma sala aberta em outra aba cair no mesmo
 * lugar, em vez de criar uma segunda pessoa.
 *
 * @param {ReturnType<typeof criarMemoria>} daAba
 * @param {ReturnType<typeof criarMemoria>} doNavegador
 * @param {(codigo: string | null) => void} [aoMudar]
 * @returns {Guarda}
 */
export function criarGuarda(daAba, doNavegador, aoMudar) {
  // Cópia na mão, para voltar à sala mesmo com a memória do navegador bloqueada.
  /** @type {import('./loja.js').Lugar | null} */
  let lugar = lerJson(daAba.ler('lugar'));
  /** @returns {import('./loja.js').Lugar[]} */
  const cadeiras = () => {
    const lidas = lerJson(doNavegador.ler('cadeiras'));
    return Array.isArray(lidas) ? lidas : [];
  };
  return {
    ler: () => lugar,
    gravar(novo) {
      lugar = novo;
      daAba.gravar('lugar', novo && JSON.stringify(novo));
      if (novo) {
        const outras = cadeiras().filter((c) => c.codigo !== novo.codigo);
        doNavegador.gravar('cadeiras', JSON.stringify([novo, ...outras].slice(0, MAX_CADEIRAS)));
      }
      aoMudar?.(novo?.codigo ?? null);
    },
    cadeira: (codigo) => cadeiras().find((c) => c.codigo === codigo)?.ficha,
  };
}

/** @param {string | null} texto */
function lerJson(texto) {
  try {
    return JSON.parse(texto ?? 'null');
  } catch {
    return null;
  }
}
