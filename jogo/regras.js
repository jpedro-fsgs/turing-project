// @ts-check
/**
 * Números do jogo num lugar só. A pontuação é a do rascunho original; os tempos
 * foram escolhidos para uma partida padrão ficar perto de dez minutos.
 */

/** @typedef {import('./tipos.js').Config} Config */

export const LIMITE_TEXTO = 200;
export const LIMITE_NOME = 20;

export const MIN_HUMANOS = 3;
export const MAX_HUMANOS = 10;

export const PONTOS = Object.freeze({
  /** Votou numa IA (ou em "nenhuma IA" quando não havia). */
  acerto: 3,
  /** Por voto que um humano recebe. */
  votoRecebido: 1,
  tetoVotosRecebidos: 3,
  /** Para a IA, por humano que não votou nela. */
  enganado: 2,
});

/**
 * `escrita`: tempo antes do stream começar. `token`: intervalo médio entre dois
 * tokens. Quem digita devagar precisa dos dois maiores.
 */
export const RITMOS = Object.freeze({
  rapido: Object.freeze({ escrita: 18_000, token: 280 }),
  normal: Object.freeze({ escrita: 26_000, token: 360 }),
  calmo: Object.freeze({ escrita: 40_000, token: 460 }),
});

export const TEMPOS = Object.freeze({
  abertura: 4_500,
  /** Da segunda fala em diante há mensagens para ler antes de responder. */
  leituraPorMensagem: 900,
  leituraMaxima: 9_000,
  entreFalas: 2_200,
  votacao: 35_000,
  revelacao: 16_000,
  passoStream: 40,
  /** Folga entre "todos terminaram" e o começo do stream. */
  adiantar: 500,
});

/** @type {Readonly<Config>} */
export const CONFIG_PADRAO = Object.freeze({
  modo: 'classico',
  ias: 1,
  rodadas: 5,
  falas: 2,
  ritmo: 'normal',
  tema: 'pergunta',
  estilo: 'livre',
  sugestoes: true,
  registrar: true,
});

export const OPCOES = Object.freeze({
  modo: /** @type {const} */ (['classico', 'eliminacao']),
  ias: /** @type {const} */ ([1, 2, 'surpresa']),
  rodadas: /** @type {const} */ ([3, 5, 7]),
  falas: /** @type {const} */ ([1, 2, 3]),
  ritmo: /** @type {const} */ (['rapido', 'normal', 'calmo']),
  tema: /** @type {const} */ (['pergunta', 'livre']),
  estilo: /** @type {const} */ (['livre', 'normalizado']),
  sugestoes: /** @type {const} */ ([true, false]),
  registrar: /** @type {const} */ ([true, false]),
});

/**
 * Aplica uma mudança de configuração vinda de fora. Chave ou valor desconhecido
 * é ignorado, e combinações que não fazem sentido são desfeitas a favor da
 * escolha mais recente.
 *
 * @param {Config} atual
 * @param {unknown} mudanca
 * @returns {Config}
 */
export function aplicarConfig(atual, mudanca) {
  /** @type {any} */
  const nova = { ...atual };
  const pedido = /** @type {Record<string, unknown>} */ (
    mudanca && typeof mudanca === 'object' ? mudanca : {}
  );
  for (const [chave, valores] of Object.entries(OPCOES)) {
    if (!Object.hasOwn(pedido, chave)) continue;
    if (/** @type {readonly unknown[]} */ (valores).includes(pedido[chave])) {
      nova[chave] = pedido[chave];
    }
  }
  // Eliminação precisa saber quantas IAs procurar; surpresa esconde justamente isso.
  if (nova.modo === 'eliminacao' && nova.ias === 'surpresa') {
    if (pedido.ias === 'surpresa') nova.modo = 'classico';
    else nova.ias = 1;
  }
  return nova;
}

/**
 * Com surpresa, as IAs tomam lugares de humanos, e com duas IAs a eliminação
 * acaba cedo: as duas precisam de mais gente na mesa.
 * @param {Config} config
 */
export function minimoHumanos(config) {
  if (config.ias === 'surpresa') return MIN_HUMANOS + 1;
  if (config.ias === 2) return config.modo === 'eliminacao' ? MIN_HUMANOS + 2 : MIN_HUMANOS + 1;
  return MIN_HUMANOS;
}

/** Sugestões por partida: uma por rodada e uma de sobra. @param {Config} config */
export function sugestoesPorPartida(config) {
  return config.sugestoes ? config.rodadas + 1 : 0;
}

/**
 * Tempo de escrita de uma fala, em ms.
 * @param {Config} config
 * @param {number} fala índice a partir de 0
 * @param {number} mensagens quantas mensagens novas há para ler
 */
export function tempoEscrita(config, fala, mensagens) {
  const leitura =
    fala === 0 ? 0 : Math.min(mensagens * TEMPOS.leituraPorMensagem, TEMPOS.leituraMaxima);
  return RITMOS[config.ritmo].escrita + leitura;
}

/**
 * Duração provável da partida em minutos, para o anfitrião decidir antes de começar.
 * @param {Config} config
 * @param {number} escritores
 */
export function duracaoEstimada(config, escritores) {
  const stream = 26 * RITMOS[config.ritmo].token;
  let rodada = TEMPOS.abertura + TEMPOS.votacao * 0.8 + TEMPOS.revelacao * 0.8;
  for (let fala = 0; fala < config.falas; fala++) {
    rodada += tempoEscrita(config, fala, escritores) + stream + TEMPOS.entreFalas;
  }
  return Math.max(1, Math.round((rodada * config.rodadas) / 60_000));
}
