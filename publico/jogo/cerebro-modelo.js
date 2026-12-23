// @ts-check
import { acharIdentidade } from './cerebro-local.js';
import { humanizar } from './estilo.js';
import {
  FORMATO_MENSAGEM,
  FORMATO_VOTO,
  arrumarMensagem,
  pedirMensagem,
  pedirVoto,
} from './prompt.js';

/**
 * @typedef {import('./tipos.js').Cerebro} Cerebro
 * @typedef {import('./tipos.js').Pedido} Pedido
 * @typedef {import('./tipos.js').Sorteio} Sorteio
 */

/**
 * Faz uma pergunta ao modelo e devolve o objeto que ele respondeu, no formato
 * pedido, com o nome de quem respondeu.
 * @typedef {(conteudo: string, formato: Record<string, unknown>, pedido: Pedido) =>
 *   Promise<{ dados: unknown, modelo: string }>} Perguntar
 */

/** O modelo respondeu, mas não com algo que sirva para jogar. */
export class RespostaInutil extends Error {}

/**
 * A IA do jogo, jogada por um modelo de linguagem. O servidor e a demonstração
 * chegam ao modelo por caminhos diferentes, e cada um traz o seu `perguntar`.
 * Falha com exceção: quem decide o que fazer sem resposta é `comReserva`.
 *
 * @param {{ perguntar: Perguntar, sorteio: Sorteio }} o
 * @returns {Cerebro}
 */
export function criarCerebroDeModelo({ perguntar, sorteio }) {
  return {
    async escrever(ctx, pedido) {
      const { dados, modelo } = await perguntar(pedirMensagem(ctx), FORMATO_MENSAGEM, pedido);
      const { mensagem: bruta, deixar_incompleta } = comoObjeto(dados);
      const mensagem = arrumarMensagem(bruta, ctx);
      if (mensagem === '') throw new RespostaInutil('A mensagem veio vazia');
      return {
        mensagem: humanizar(mensagem, ctx.medidas, sorteio),
        incompleta: deixar_incompleta === true,
        origem: modelo,
      };
    },

    async votar(ctx, pedido) {
      const { dados } = await perguntar(pedirVoto(ctx), FORMATO_VOTO, pedido);
      const { voto: bruto } = comoObjeto(dados);
      const voto = typeof bruto === 'string' ? bruto : '';
      if (ctx.semIaPossivel && /nenhuma/i.test(voto)) return { voto: 'nenhuma' };
      const identidade = acharIdentidade(voto, ctx.outros);
      if (!identidade) throw new RespostaInutil(`Voto em quem não está na sala: ${voto}`);
      return { voto: identidade };
    },
  };
}

/** @param {unknown} dados @returns {Record<string, unknown>} */
function comoObjeto(dados) {
  if (dados === null || typeof dados !== 'object') {
    throw new RespostaInutil('A resposta não é um objeto JSON');
  }
  return /** @type {Record<string, unknown>} */ (dados);
}
