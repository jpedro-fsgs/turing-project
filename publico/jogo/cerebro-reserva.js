// @ts-check
/**
 * @typedef {import('./tipos.js').Cerebro} Cerebro
 * @typedef {import('./tipos.js').Pedido} Pedido
 * @typedef {import('./tipos.js').Relogio} Relogio
 */

/**
 * Um cérebro que tenta o principal e, se ele falha ou demora, usa a reserva. A
 * partida nunca espera além do prazo por um modelo que não responde.
 *
 * @param {object} o
 * @param {Cerebro} o.principal
 * @param {Cerebro} o.reserva
 * @param {Relogio} o.relogio
 * @param {(erro: unknown) => void} o.aoFalhar
 * @returns {Cerebro}
 */
export function comReserva({ principal, reserva, relogio, aoFalhar }) {
  /**
   * @template T
   * @param {Pedido} pedido
   * @param {(pedido: Pedido) => Promise<T>} tentar
   * @param {() => Promise<T>} desistir
   */
  async function comPrazo(pedido, tentar, desistir) {
    const controle = new AbortController();
    const sinal = AbortSignal.any([pedido.sinal, controle.signal]);
    const cancelar = relogio.depois(pedido.prazo, () =>
      controle.abort(new Error(`Sem resposta em ${pedido.prazo} ms`)),
    );
    try {
      return await Promise.race([tentar({ sinal, prazo: pedido.prazo }), quandoAbortar(sinal)]);
    } catch (erro) {
      // Partida encerrada não é falha do modelo.
      if (!pedido.sinal.aborted) aoFalhar(erro);
      return desistir();
    } finally {
      cancelar();
    }
  }

  return {
    escrever: (ctx, pedido) =>
      comPrazo(
        pedido,
        (p) => principal.escrever(ctx, p),
        () => reserva.escrever(ctx, pedido),
      ),
    votar: (ctx, pedido) =>
      comPrazo(
        pedido,
        (p) => principal.votar(ctx, p),
        () => reserva.votar(ctx, pedido),
      ),
  };
}

/** @param {AbortSignal} sinal @returns {Promise<never>} */
function quandoAbortar(sinal) {
  return new Promise((_, rejeitar) => {
    if (sinal.aborted) rejeitar(sinal.reason);
    else sinal.addEventListener('abort', () => rejeitar(sinal.reason), { once: true });
  });
}
