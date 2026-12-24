/**
 * O jogo nunca chama setTimeout direto: recebe um relógio. Em produção é o do
 * sistema; nos testes é um relógio falso que anda quando mandam.
 */

import type { Relogio } from './tipos.ts';

export const relogioReal: Relogio = {
  agora: () => Date.now(),
  depois(ms, tarefa) {
    const id = setTimeout(tarefa, Math.max(0, ms));
    return () => clearTimeout(id);
  },
};

/**
 * Um relógio em que uma tarefa com defeito não derruba o processo: o erro vai
 * para quem cuida dela.
 */
export function relogioProtegido(relogio: Relogio, aoFalhar: (erro: unknown) => void): Relogio {
  return {
    agora: () => relogio.agora(),
    depois: (ms, tarefa) =>
      relogio.depois(ms, () => {
        try {
          tarefa();
        } catch (erro) {
          aoFalhar(erro);
        }
      }),
  };
}

interface Marcada {
  quando: number;
  /** Desempata as que vencem no mesmo instante. */
  ordem: number;
  tarefa: () => void;
}

export class RelogioFalso implements Relogio {
  #agora: number;
  #ordem = 0;
  readonly #fila: Marcada[] = [];

  constructor(inicio = 1_000_000) {
    this.#agora = inicio;
  }

  agora() {
    return this.#agora;
  }

  depois(ms: number, tarefa: () => void) {
    const item = { quando: this.#agora + Math.max(0, ms), ordem: this.#ordem++, tarefa };
    this.#fila.push(item);
    return () => {
      const i = this.#fila.indexOf(item);
      if (i >= 0) this.#fila.splice(i, 1);
    };
  }

  get pendentes() {
    return this.#fila.length;
  }

  /**
   * Anda o tempo e roda o que vencer, em ordem. Entre uma tarefa e outra cede a
   * vez, para as promessas dos agentes resolverem como resolveriam de verdade.
   */
  async avancar(ms: number) {
    const ate = this.#agora + ms;
    await ceder();
    for (;;) {
      const proxima = this.#proxima(ate);
      if (!proxima) break;
      this.#fila.splice(this.#fila.indexOf(proxima), 1);
      this.#agora = Math.max(this.#agora, proxima.quando);
      proxima.tarefa();
      await ceder();
    }
    this.#agora = ate;
  }

  /** Anda de tarefa em tarefa até a condição valer. */
  async ate(condicao: () => boolean, limiteMs = 3_600_000) {
    const fim = this.#agora + limiteMs;
    await ceder();
    while (!condicao()) {
      const proxima = this.#proxima(fim);
      if (!proxima) throw new Error('O relógio falso chegou ao limite sem a condição valer');
      this.#fila.splice(this.#fila.indexOf(proxima), 1);
      this.#agora = Math.max(this.#agora, proxima.quando);
      proxima.tarefa();
      await ceder();
    }
  }

  #proxima(ate: number) {
    let melhor: Marcada | null = null;
    for (const item of this.#fila) {
      if (item.quando > ate) continue;
      if (
        !melhor ||
        item.quando < melhor.quando ||
        (item.quando === melhor.quando && item.ordem < melhor.ordem)
      ) {
        melhor = item;
      }
    }
    return melhor;
  }
}

/** Algumas voltas de microtarefas bastam para as cadeias curtas dos cérebros locais. */
async function ceder() {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}
