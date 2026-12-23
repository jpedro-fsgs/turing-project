// @ts-check
import { resolve } from 'node:path';

const ESFORCOS = /** @type {const} */ (['low', 'medium', 'high']);

/**
 * Lê a configuração do ambiente. Valor inválido derruba o servidor na partida,
 * com o nome da variável: melhor que rodar com um padrão que ninguém pediu.
 *
 * @param {NodeJS.ProcessEnv} env
 */
export function lerConfig(env) {
  /** @param {string} nome @param {number} padrao @param {number} min @param {number} max */
  const inteiro = (nome, padrao, min, max) => {
    const bruto = env[nome];
    if (bruto === undefined || bruto === '') return padrao;
    const valor = Number(bruto);
    if (!Number.isInteger(valor) || valor < min || valor > max) {
      throw new Error(`${nome} precisa ser um número inteiro de ${min} a ${max}. Veio "${bruto}".`);
    }
    return valor;
  };

  const esforco = env.ESFORCO_IA || 'low';
  if (!ESFORCOS.includes(/** @type {any} */ (esforco))) {
    throw new Error(`ESFORCO_IA precisa ser ${ESFORCOS.join(', ')}. Veio "${esforco}".`);
  }
  const modelo = env.MODELO_IA || 'claude-opus-5-6';
  return {
    porta: inteiro('PORT', 3000, 0, 65_535),
    endereco: env.ENDERECO || undefined,
    maxSalas: inteiro('MAX_SALAS', 50, 1, 10_000),
    /** null joga sempre com frases prontas, sem chamar a API. */
    modelo: modelo === 'nenhum' ? null : modelo,
    esforco: /** @type {typeof ESFORCOS[number]} */ (esforco),
    /** null não grava nada, e a opção some da sala. */
    pastaDados: env.PASTA_DADOS === 'nenhuma' ? null : resolve(env.PASTA_DADOS || 'dados'),
  };
}

/** @typedef {ReturnType<typeof lerConfig>} ConfigServidor */
