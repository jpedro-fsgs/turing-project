// @ts-check
import Anthropic from '@anthropic-ai/sdk';
import { acharIdentidade } from '../publico/jogo/cerebro-local.js';
import { humanizar } from '../publico/jogo/estilo.js';
import {
  FORMATO_MENSAGEM,
  FORMATO_VOTO,
  SISTEMA,
  arrumarMensagem,
  pedirMensagem,
  pedirVoto,
} from '../publico/jogo/prompt.js';

/**
 * @typedef {import('../publico/jogo/tipos.js').Cerebro} Cerebro
 * @typedef {import('../publico/jogo/tipos.js').Pedido} Pedido
 * @typedef {import('../publico/jogo/tipos.js').Sorteio} Sorteio
 * @typedef {{ chamadas: number, entrada: number, saida: number, cache: number }} Uso
 */

/** O modelo respondeu, mas não com algo que sirva para jogar. */
export class RespostaInutil extends Error {}

/**
 * A IA do jogo, jogada pelo Claude. Falha com exceção: quem decide o que fazer
 * quando ela não responde é `comReserva`.
 *
 * @param {object} o
 * @param {Anthropic} o.cliente
 * @param {string} o.modelo
 * @param {'low' | 'medium' | 'high'} o.esforco
 * @param {Sorteio} o.sorteio
 * @param {Uso} o.uso somado a cada chamada
 * @returns {Cerebro}
 */
export function criarCerebroClaude({ cliente, modelo, esforco, sorteio, uso }) {
  /**
   * @param {string} conteudo
   * @param {Record<string, unknown>} formato
   * @param {Pedido} pedido
   */
  async function perguntar(conteudo, formato, { sinal, prazo }) {
    uso.chamadas += 1;
    const resposta = await cliente.beta.messages.create(
      {
        model: modelo,
        // O raciocínio do modelo sai daqui também; a mensagem em si é curta.
        max_tokens: 4_000,
        betas: ['server-side-fallback-2026-07-01'],
        // Se o modelo recusar por engano, outro responde na mesma chamada.
        fallbacks: 'default',
        output_config: { effort: esforco, format: { type: 'json_schema', schema: formato } },
        system: [{ type: 'text', text: SISTEMA, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: conteudo }],
      },
      { timeout: Math.max(1_000, prazo), maxRetries: 1, signal: sinal },
    );
    uso.entrada += resposta.usage.input_tokens;
    uso.saida += resposta.usage.output_tokens;
    uso.cache += resposta.usage.cache_read_input_tokens ?? 0;
    if (resposta.stop_reason !== 'end_turn') {
      throw new RespostaInutil(`O modelo parou com ${resposta.stop_reason}`);
    }
    const bloco = resposta.content.find((b) => b.type === 'text');
    if (!bloco) throw new RespostaInutil('A resposta veio sem texto');
    return { dados: lerJson(bloco.text), modelo: resposta.model };
  }

  return {
    async escrever(ctx, pedido) {
      const r = await perguntar(pedirMensagem(ctx), FORMATO_MENSAGEM, pedido);
      const mensagem = arrumarMensagem(r.dados.mensagem, ctx);
      if (mensagem === '') throw new RespostaInutil('A mensagem veio vazia');
      return {
        mensagem: humanizar(mensagem, ctx.medidas, sorteio),
        incompleta: r.dados.deixar_incompleta === true,
        origem: r.modelo,
      };
    },

    async votar(ctx, pedido) {
      const { dados } = await perguntar(pedirVoto(ctx), FORMATO_VOTO, pedido);
      const voto = typeof dados.voto === 'string' ? dados.voto : '';
      if (ctx.semIaPossivel && /nenhuma/i.test(voto)) return { voto: 'nenhuma' };
      const identidade = acharIdentidade(voto, ctx.outros);
      if (!identidade) throw new RespostaInutil(`Voto em quem não está na sala: ${voto}`);
      return { voto: identidade };
    },
  };
}

/** @param {string} texto @returns {Record<string, unknown>} */
function lerJson(texto) {
  try {
    const dados = JSON.parse(texto);
    if (dados && typeof dados === 'object') return dados;
  } catch {
    // Cai no erro abaixo, que diz o que aconteceu sem repetir a resposta.
  }
  throw new RespostaInutil('A resposta não é um objeto JSON');
}

/**
 * Descobre, na partida do servidor, se dá para jogar com o Claude. Consultar o
 * modelo não gasta tokens.
 *
 * @param {Anthropic} cliente
 * @param {string} modelo
 * @returns {Promise<{ ok: true } | { ok: false, motivo: string }>}
 */
export async function conferirAcesso(cliente, modelo) {
  try {
    await cliente.models.retrieve(modelo, {}, { timeout: 10_000, maxRetries: 1 });
    return { ok: true };
  } catch (erro) {
    return { ok: false, motivo: explicar(erro) };
  }
}

/** Uma linha que diz o que houve e o que fazer. @param {unknown} erro */
export function explicar(erro) {
  if (erro instanceof Anthropic.CredentialsError) {
    return 'nenhuma credencial encontrada; ponha ANTHROPIC_API_KEY no .env ou rode "ant auth login"';
  }
  if (erro instanceof Anthropic.AuthenticationError) return 'credencial recusada pela API';
  if (erro instanceof Anthropic.PermissionDeniedError) return 'a credencial não tem acesso a isto';
  if (erro instanceof Anthropic.NotFoundError) return 'modelo não encontrado; confira MODELO_IA';
  if (erro instanceof Anthropic.RateLimitError) return 'limite de uso da API atingido';
  if (erro instanceof Anthropic.APIConnectionTimeoutError) return 'a API demorou demais';
  if (erro instanceof Anthropic.APIConnectionError) return 'não foi possível conectar à API';
  if (erro instanceof Anthropic.APIError) return `a API devolveu ${erro.status}: ${erro.message}`;
  return erro instanceof Error ? erro.message : String(erro);
}

/** Erro que não vai passar sozinho: insistir só atrasaria o jogo. @param {unknown} erro */
export function semVolta(erro) {
  return (
    erro instanceof Anthropic.CredentialsError ||
    erro instanceof Anthropic.AuthenticationError ||
    erro instanceof Anthropic.PermissionDeniedError ||
    erro instanceof Anthropic.NotFoundError
  );
}
