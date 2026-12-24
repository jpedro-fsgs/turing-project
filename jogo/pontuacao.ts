import { PONTOS, pontosPorAcerto } from './regras.ts';
import type { Alvo, IdJogador, PontosRodada } from './tipos.ts';

const semPontos = (): PontosRodada => ({ acerto: 0, votosRecebidos: 0, enganados: 0, total: 0 });

export function pontuarRodada({
  escritores,
  votantes,
  ias,
  votos,
}: {
  /** Quem podia receber voto. */
  escritores: readonly IdJogador[];
  /** Quem podia votar. */
  votantes: readonly IdJogador[];
  ias: ReadonlySet<IdJogador>;
  votos: ReadonlyMap<IdJogador, Alvo>;
}) {
  const recebidos = contarVotos(escritores, votos);
  const humanos = votantes.filter((id) => !ias.has(id));
  const acerto = pontosPorAcerto(escritores.length);

  const pontos = new Map<IdJogador, PontosRodada>();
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

export function contarVotos(escritores: readonly IdJogador[], votos: ReadonlyMap<IdJogador, Alvo>) {
  const recebidos = new Map<IdJogador, number>(escritores.map((id) => [id, 0]));
  for (const alvo of votos.values()) {
    const atual = recebidos.get(alvo);
    if (atual !== undefined) recebidos.set(alvo, atual + 1);
  }
  return recebidos;
}

/** O mais votado, ou null se ninguém recebeu voto ou se houve empate no topo. */
export function maisVotado(recebidos: ReadonlyMap<IdJogador, number>): IdJogador | null {
  let topo = 0;
  let quem: IdJogador | null = null;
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
