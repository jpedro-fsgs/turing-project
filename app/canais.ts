import { abrirWebSocket } from './conexao.ts';
import { abrirQuandoDer } from './espera.ts';
import type { MensagemCliente } from '../jogo/tipos.ts';
import type { Avisos, Canal } from './loja.ts';

/** O que roda o treino chega à parte: quem joga com os outros não precisa dele. */
const treinarAqui = (avisos: Avisos) =>
  abrirQuandoDer(async () => (await import('./treino.ts')).prepararTreino(), avisos);

/**
 * O caminho de quem joga pelo site: o servidor. Só o treino se vira sem ele, porque um
 * celular nem sempre tem internet, e às vezes pensa que tem.
 */
export function abrirCanal(avisos: Avisos, primeira: MensagemCliente): Canal {
  if (primeira.tipo !== 'treinar') return abrirWebSocket(avisos);
  if (!navigator.onLine) return treinarAqui(avisos);
  let abriu = false;
  let canal = abrirWebSocket({
    ...avisos,
    aoAbrir() {
      abriu = true;
      avisos.aoAbrir();
    },
    aoFechar(codigo) {
      if (abriu) avisos.aoFechar(codigo);
      else canal = treinarAqui(avisos);
    },
  });
  return {
    get aqui() {
      return canal.aqui;
    },
    enviar: (msg) => canal.enviar(msg),
    fechar: () => canal.fechar(),
  };
}
