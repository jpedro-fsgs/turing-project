// @ts-check
import Anthropic from '@anthropic-ai/sdk';
import { RespostaInutil } from '../publico/jogo/cerebro-modelo.js';

/**
 * O que já se gastou, em tokens. `lidos` e `gravados` são da memória de prompt da
 * API: lidos custam uma fração do preço, gravados um pouco mais que ele.
 * @typedef {{ chamadas: number, entrada: number, saida: number, lidos: number, gravados: number }} Uso
 */

const CURTO_PRAZO = Object.freeze({ type: /** @type {const} */ ('ephemeral') });

/**
 * Leva as perguntas do jogo ao Claude, pela API da Anthropic.
 *
 * @param {object} o
 * @param {Anthropic} o.cliente
 * @param {string} o.modelo
 * @param {'low' | 'medium' | 'high'} o.esforco
 * @param {Uso} o.uso somado a cada chamada
 * @returns {import('../publico/jogo/cerebro-modelo.js').Perguntar}
 */
export function perguntarAoClaude({ cliente, modelo, esforco, uso }) {
  return async function perguntar({ sistema, memoria, agora }, formato, { sinal, prazo }) {
    uso.chamadas += 1;
    const resposta = await cliente.beta.messages.create(
      {
        model: modelo,
        // O raciocínio do modelo sai daqui também; as mensagens em si são curtas.
        max_tokens: 8_000,
        betas: ['server-side-fallback-2026-07-01'],
        // Se o modelo recusar por engano, outro responde na mesma chamada.
        fallbacks: 'default',
        output_config: { effort: esforco, format: { type: 'json_schema', schema: formato } },
        system: [{ type: 'text', text: sistema, cache_control: CURTO_PRAZO }],
        messages: [
          {
            role: 'user',
            content: [
              // As rodadas passadas não mudam mais: a próxima chamada aproveita a leitura.
              ...memoria.map((text, i) => ({
                type: /** @type {const} */ ('text'),
                text,
                ...(i === memoria.length - 1 && { cache_control: CURTO_PRAZO }),
              })),
              { type: 'text', text: agora },
            ],
          },
        ],
      },
      { timeout: Math.max(1_000, prazo), maxRetries: 1, signal: sinal },
    );
    uso.entrada += resposta.usage.input_tokens;
    uso.saida += resposta.usage.output_tokens;
    uso.lidos += resposta.usage.cache_read_input_tokens ?? 0;
    uso.gravados += resposta.usage.cache_creation_input_tokens ?? 0;
    if (resposta.stop_reason !== 'end_turn') {
      throw new RespostaInutil(`O modelo parou com ${resposta.stop_reason}`);
    }
    const bloco = resposta.content.find((b) => b.type === 'text');
    if (!bloco) throw new RespostaInutil('A resposta veio sem texto');
    return { dados: lerJson(bloco.text), modelo: resposta.model };
  };
}

/** @param {string} texto @returns {unknown} */
function lerJson(texto) {
  try {
    return JSON.parse(texto);
  } catch {
    throw new RespostaInutil('A resposta não é JSON');
  }
}

/**
 * Descobre se dá para jogar com o Claude. Consultar o modelo não gasta tokens.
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
