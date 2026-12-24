// @ts-check
import { PONTOS, pontosPorAcerto } from './regras.js';

/** @typedef {import('./tipos.js').IdJogador} IdJogador */
/** @typedef {import('./tipos.js').Alvo} Alvo */
/** @typedef {import('./tipos.js').PontosRodada} PontosRodada */

/** @returns {PontosRodada} */
const semPontos = () => ({ acerto: 0, votosRecebidos: 0, enganados: 0, total: 0 });

/**
 * @param {object} rodada
 * @param {readonly IdJogador[]} rodada.escritores quem podia receber voto
 * @param {readonly IdJogador[]} rodada.votantes quem podia votar
 * @param {ReadonlySet<IdJogador>} rodada.ias
 * @param {ReadonlyMap<IdJogador, Alvo>} rodada.votos
 */
export function pontuarRodada({ escritores, votantes, ias, votos }) {
  const recebidos = contarVotos(escritores, votos);
  const humanos = votantes.filter((id) => !ias.has(id));
  const acerto = pontosPorAcerto(escritores.length);

  /** @type {Map<IdJogador, PontosRodada>} */
  const pontos = new Map();
  for (const id of new Set([...escritores, ...votantes])) {
    const p = semPontos();
    if (ias.has(id)) {
      // Quem não votou também não apontou a IA, então conta a favor dela.
      const enganados = humanos.filter((h) => votos.get(h) !== id).length;
      p.enganados = enganados * PONTOS.enganado;
    } else {
      const voto = votos.get(id);
      const acertou = voto === 'nenhuma' ? ias.size === 0 : voto !== undefined && ias.has(voto);
      p.acerto = acertou ? acerto : 0;
      p.votosRecebidos = Math.min((recebidos.get(id) ?? 0) * PONTOS.votoRecebido, acerto);
    }
    p.total = p.acerto + p.votosRecebidos + p.enganados;
    pontos.set(id, p);
  }
  return { pontos, recebidos };
}

/**
 * @param {readonly IdJogador[]} escritores
 * @param {ReadonlyMap<IdJogador, Alvo>} votos
 */
export function contarVotos(escritores, votos) {
  /** @type {Map<IdJogador, number>} */
  const recebidos = new Map(escritores.map((id) => [id, 0]));
  for (const alvo of votos.values()) {
    const atual = recebidos.get(alvo);
    if (atual !== undefined) recebidos.set(alvo, atual + 1);
  }
  return recebidos;
}

/**
 * O mais votado, ou null se ninguém recebeu voto ou se houve empate no topo.
 * @param {ReadonlyMap<IdJogador, number>} recebidos
 * @returns {IdJogador | null}
 */
export function maisVotado(recebidos) {
  let topo = 0;
  /** @type {IdJogador | null} */
  let quem = null;
  for (const [id, votos] of recebidos) {
    if (votos > topo) {
      topo = votos;
      quem = id;
    } else if (votos === topo) {
      quem = null;
    }
  }
  return quem;
}
