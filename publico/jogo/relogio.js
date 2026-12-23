// @ts-check
/**
 * O jogo nunca chama setTimeout direto: recebe um relógio. Em produção é o do
 * sistema; nos testes é um relógio falso que anda quando mandam.
 */

/** @typedef {import('./tipos.js').Relogio} Relogio */

/** @type {Relogio} */
export const relogioReal = {
  agora: () => Date.now(),
  depois(ms, tarefa) {
    const id = setTimeout(tarefa, Math.max(0, ms));
    return () => clearTimeout(id);
  },
};

/**
 * Um relógio em que uma tarefa com defeito não derruba o processo: o erro vai
 * para quem cuida dela.
 * @param {Relogio} relogio
 * @param {(erro: unknown) => void} aoFalhar
 * @returns {Relogio}
 */
export function relogioProtegido(relogio, aoFalhar) {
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

/** @implements {Relogio} */
export class RelogioFalso {
  #agora;
  #ordem = 0;
  /** @type {{ quando: number, ordem: number, tarefa: () => void }[]} */
  #fila = [];

  constructor(inicio = 1_000_000) {
    this.#agora = inicio;
  }

  agora() {
    return this.#agora;
  }

  /** @param {number} ms @param {() => void} tarefa */
  depois(ms, tarefa) {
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
   * @param {number} ms
   */
  async avancar(ms) {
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

  /**
   * Anda de tarefa em tarefa até a condição valer.
   * @param {() => boolean} condicao
   * @param {number} [limiteMs]
   */
  async ate(condicao, limiteMs = 3_600_000) {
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

  /** @param {number} ate */
  #proxima(ate) {
    let melhor = null;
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
