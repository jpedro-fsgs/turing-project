import type { Guarda, Lugar } from './loja.ts';

const PREFIXO = 'turing.';

export interface Memoria {
  ler: (chave: string) => string | null;
  /** @param valor null apaga */
  gravar: (chave: string, valor: string | null) => void;
}

/** A memória do navegador, que pode estar bloqueada: sem ela o jogo só esquece. */
export function criarMemoria(
  abrir: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
): Memoria {
  return {
    ler(chave) {
      try {
        return abrir().getItem(PREFIXO + chave);
      } catch {
        return null;
      }
    },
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
 */
export function criarGuarda(
  daAba: Memoria,
  doNavegador: Memoria,
  aoMudar?: (codigo: string | null) => void,
): Guarda {
  // Cópia na mão, para voltar à sala mesmo com a memória do navegador bloqueada.
  const guardado = lerJson(daAba.ler('lugar'));
  let lugar = ehLugar(guardado) ? guardado : null;
  const cadeiras = () => {
    const lidas = lerJson(doNavegador.ler('cadeiras'));
    return Array.isArray(lidas) ? lidas.filter(ehLugar) : [];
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

/** O que está guardado pode ser de outra versão, ou ter sido mexido. */
function ehLugar(guardado: unknown): guardado is Lugar {
  if (guardado === null || typeof guardado !== 'object') return false;
  const { codigo, ficha } = guardado as Partial<Lugar>;
  return typeof codigo === 'string' && typeof ficha === 'string';
}

function lerJson(texto: string | null): unknown {
  try {
    return JSON.parse(texto ?? 'null');
  } catch {
    return null;
  }
}
