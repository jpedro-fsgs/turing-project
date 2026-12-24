import type { Cerebro, Elenco, Pedido, Relogio } from './tipos.ts';

interface Casa {
  relogio: Relogio;
  aoFalhar: (erro: unknown) => void;
}

/**
 * Tenta até o prazo e, se falhar ou demorar, desiste. A partida nunca espera
 * por um modelo que não responde.
 */
function dentroDoPrazo({ relogio, aoFalhar }: Casa) {
  return async function comPrazo<T>(
    pedido: Pedido,
    tentar: (pedido: Pedido) => Promise<T>,
    desistir: () => T | Promise<T>,
  ) {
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

/** Um cérebro que tenta o principal e, se ele não der conta, usa a reserva. */
export function comReserva({
  principal,
  reserva,
  ...casa
}: Casa & { principal: Cerebro; reserva: Cerebro }): Cerebro {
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
 */
export function elencoComPrazo({ principal, ...casa }: Casa & { principal: Elenco }): Elenco {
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

function quandoAbortar(sinal: AbortSignal): Promise<never> {
  return new Promise((_, rejeitar) => {
    if (sinal.aborted) rejeitar(sinal.reason);
    else sinal.addEventListener('abort', () => rejeitar(sinal.reason), { once: true });
  });
}
