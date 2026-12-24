// @ts-check
/**
 * @typedef {import('./tipos.js').Cerebro} Cerebro
 * @typedef {import('./tipos.js').Elenco} Elenco
 * @typedef {import('./tipos.js').Pedido} Pedido
 * @typedef {import('./tipos.js').Relogio} Relogio
 */

/** @typedef {{ relogio: Relogio, aoFalhar: (erro: unknown) => void }} Casa */

/**
 * Tenta até o prazo e, se falhar ou demorar, desiste. A partida nunca espera
 * por um modelo que não responde.
 * @param {Casa} casa
 */
function dentroDoPrazo({ relogio, aoFalhar }) {
  /**
   * @template T
   * @param {Pedido} pedido
   * @param {(pedido: Pedido) => Promise<T>} tentar
   * @param {() => T | Promise<T>} desistir
   */
  return async function comPrazo(pedido, tentar, desistir) {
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
  };
}

/**
 * Um cérebro que tenta o principal e, se ele não der conta, usa a reserva.
 * @param {Casa & { principal: Cerebro, reserva: Cerebro }} o
 * @returns {Cerebro}
 */
export function comReserva({ principal, reserva, ...casa }) {
  const comPrazo = dentroDoPrazo(casa);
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

/**
 * Um elenco que, sem resposta, não escreve por ninguém: cada simulado fica com
 * as frases prontas dele.
 * @param {Casa & { principal: Elenco }} o
 * @returns {Elenco}
 */
export function elencoComPrazo({ principal, ...casa }) {
  const comPrazo = dentroDoPrazo(casa);
  return {
    escrever: (ctx, pedido) =>
      comPrazo(
        pedido,
        (p) => principal.escrever(ctx, p),
        () => new Map(),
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
