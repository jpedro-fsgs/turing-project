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
    /** Por onde as pessoas chegam, com https:// e sem barra no fim. null se não foi dito. */
    enderecoPublico: lerEndereco(env.ENDERECO_PUBLICO),
    /** Quantos proxies de confiança há na frente do servidor. */
    proxies: inteiro('PROXIES', 1, 0, 10),
    maxSalas: inteiro('MAX_SALAS', 50, 1, 10_000),
    /** 0 não limita. */
    salasPorEndereco: inteiro('MAX_SALAS_POR_ENDERECO', 10, 0, 10_000),
    /** Vazia, qualquer um abre sala. */
    senhaSalas: env.SENHA_SALAS || null,
    /** Sem ela, os números do servidor não saem por HTTP. */
    senhaAdmin: env.SENHA_ADMIN || null,
    minutosParaDesligar: inteiro('MINUTOS_PARA_DESLIGAR', 10, 0, 120),
    /** null joga sempre com frases prontas, sem chamar a API. */
    modelo: modelo === 'nenhum' ? null : modelo,
    esforco: /** @type {typeof ESFORCOS[number]} */ (esforco),
    /** 0 não limita. */
    chamadasPorDia: inteiro('MAX_CHAMADAS_DIA', 1_000, 0, 10_000_000),
    /** null não grava nada, e a opção some da sala. */
    pastaDados: env.PASTA_DADOS === 'nenhuma' ? null : resolve(env.PASTA_DADOS || 'dados'),
    /** 0 guarda para sempre. */
    diasDados: inteiro('DIAS_DADOS', 180, 0, 36_500),
  };
}

/** @param {string | undefined} bruto */
function lerEndereco(bruto) {
  if (!bruto) return null;
  try {
    const url = new URL(bruto);
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
    }
  } catch {
    // Cai no aviso abaixo.
  }
  throw new Error(
    `ENDERECO_PUBLICO precisa ser um endereço completo, como https://jogo.exemplo.org. Veio "${bruto}".`,
  );
}

/** @typedef {ReturnType<typeof lerConfig>} ConfigServidor */
