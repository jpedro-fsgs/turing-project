/**
 * Números do jogo num lugar só. Os tempos foram escolhidos para uma partida
 * padrão ficar perto de dez minutos.
 */

import type { Config } from './tipos.ts';

export const LIMITE_TEXTO = 200;
export const LIMITE_NOME = 20;

/** O código da sala é para ditar: consoantes, sem formar palavra e sem 0 nem O. */
export const CODIGO = Object.freeze({ letras: 'BCDFGHJKLMNPQRSTVWXZ', tamanho: 5 });

const MIN_HUMANOS = 3;
export const MAX_HUMANOS = 10;

export const PONTOS = Object.freeze({
  /** Por voto que um humano recebe, até o que vale achar a IA. */
  votoRecebido: 1,
  /** Para a IA, por humano que não votou nela. */
  enganado: 2,
});

/** Do menor ao maior número de suspeitos, e quanto vale achar a IA entre eles. */
const ACERTOS = Object.freeze([
  Object.freeze({ ate: 5, pontos: 3 }),
  Object.freeze({ ate: 8, pontos: 4 }),
  Object.freeze({ ate: Infinity, pontos: 5 }),
]);

/**
 * Quanto vale votar numa IA (ou em "nenhuma IA" quando não havia). Com mais
 * suspeitos é mais difícil, e vale mais. É também o teto de quem se passa por
 * IA: os dois jeitos de jogar valem o mesmo em qualquer mesa.
 * @param escritores quantos escreveram na rodada
 */
export function pontosPorAcerto(escritores: number) {
  const faixa = ACERTOS.find((f) => escritores - 1 <= f.ate);
  return (faixa as { pontos: number }).pontos;
}

/** O menor e o maior valor de um acerto. */
export const FAIXA_ACERTO = Object.freeze([ACERTOS[0].pontos, ACERTOS.at(-1)?.pontos ?? 0]);

/**
 * `escrita`: tempo antes do stream começar. `token`: intervalo médio entre dois
 * tokens. Quem digita devagar precisa dos dois maiores. "Sem pressa" é para quem
 * lê com leitor de tela, usa tradutor ou só quer pensar: a conversa anda antes
 * se todos terminarem.
 */
export const RITMOS = Object.freeze({
  rapido: Object.freeze({ escrita: 18_000, token: 280, votacao: 35_000, revelacao: 16_000 }),
  normal: Object.freeze({ escrita: 26_000, token: 360, votacao: 35_000, revelacao: 16_000 }),
  calmo: Object.freeze({ escrita: 40_000, token: 460, votacao: 45_000, revelacao: 20_000 }),
  'sem-pressa': Object.freeze({
    escrita: 120_000,
    token: 560,
    votacao: 120_000,
    revelacao: 60_000,
  }),
});

export const TEMPOS = Object.freeze({
  abertura: 4_500,
  /** Da segunda fala em diante há mensagens para ler antes de responder. */
  leituraPorMensagem: 900,
  leituraMaxima: 9_000,
  entreFalas: 2_200,
  passoStream: 40,
  /** Folga entre "todos terminaram" e o começo do stream. */
  adiantar: 500,
  /**
   * No modo surpresa ninguém pode saber pela demora se há IA na rodada. Escrita e
   * votação têm um mínimo, com ou sem IA, e a IA responde dentro dele.
   */
  minimoEscrita: 9_000,
  minimoVotacao: 8_000,
});

/**
 * Na eliminação a sala precisa achar IA duas vezes: a mesma, se for uma só, ou as
 * duas. Sem isto, um palpite certo na primeira rodada acabaria a partida.
 */
export function vidasExtras(config: Config) {
  return config.modo === 'eliminacao' && config.ias === 1 ? 1 : 0;
}

export const CONFIG_PADRAO: Readonly<Config> = Object.freeze({
  modo: 'classico',
  ias: 1,
  rodadas: 5,
  falas: 2,
  ritmo: 'normal',
  tema: 'pergunta',
  estilo: 'livre',
  sugestoes: true,
  registrar: true,
  umPorNavegador: true,
});

export const OPCOES = Object.freeze({
  modo: ['classico', 'eliminacao'] as const,
  ias: [1, 2, 'surpresa'] as const,
  rodadas: [3, 5, 7] as const,
  falas: [1, 2, 3] as const,
  ritmo: ['rapido', 'normal', 'calmo', 'sem-pressa'] as const,
  tema: ['pergunta', 'livre'] as const,
  estilo: ['livre', 'normalizado'] as const,
  sugestoes: [true, false] as const,
  registrar: [true, false] as const,
  umPorNavegador: [true, false] as const,
});

/**
 * Aplica uma mudança de configuração vinda de fora. Chave ou valor desconhecido
 * é ignorado, e combinações que não fazem sentido são desfeitas a favor da
 * escolha mais recente.
 */
export function aplicarConfig(atual: Config, mudanca: unknown): Config {
  const pedido = (mudanca && typeof mudanca === 'object' ? mudanca : {}) as Record<string, unknown>;
  const aceitas = Object.entries(OPCOES)
    .filter(([chave]) => Object.hasOwn(pedido, chave))
    .filter(([chave, valores]) => (valores as readonly unknown[]).includes(pedido[chave]))
    .map(([chave]) => [chave, pedido[chave]]);
  const nova: Config = { ...atual, ...(Object.fromEntries(aceitas) as Partial<Config>) };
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
 */
export function minimoHumanos(config: Config) {
  if (config.ias === 'surpresa') return MIN_HUMANOS + 1;
  if (config.ias === 2) return config.modo === 'eliminacao' ? MIN_HUMANOS + 2 : MIN_HUMANOS + 1;
  return MIN_HUMANOS;
}

/** Sugestões por partida: uma por rodada e uma de sobra. */
export function sugestoesPorPartida(config: Config) {
  return config.sugestoes ? config.rodadas + 1 : 0;
}

/**
 * Tempo de escrita de uma fala, em ms.
 * @param fala índice a partir de 0
 * @param mensagens quantas mensagens novas há para ler
 */
export function tempoEscrita(config: Config, fala: number, mensagens: number) {
  const leitura =
    fala === 0 ? 0 : Math.min(mensagens * TEMPOS.leituraPorMensagem, TEMPOS.leituraMaxima);
  return RITMOS[config.ritmo].escrita + leitura;
}

/**
 * Duração provável da partida em minutos, para o anfitrião decidir antes de
 * começar. Sem pressa, a maioria termina bem antes do tempo.
 */
export function duracaoEstimada(config: Config, escritores: number) {
  const { token, votacao, revelacao } = RITMOS[config.ritmo];
  const usado = config.ritmo === 'sem-pressa' ? 0.5 : 0.8;
  const escrita = config.ritmo === 'sem-pressa' ? 0.6 : 1;
  let rodada = TEMPOS.abertura + (votacao + revelacao) * usado;
  for (let fala = 0; fala < config.falas; fala++) {
    rodada += tempoEscrita(config, fala, escritores) * escrita + 26 * token + TEMPOS.entreFalas;
  }
  return Math.max(1, Math.round((rodada * config.rodadas) / 60_000));
}
