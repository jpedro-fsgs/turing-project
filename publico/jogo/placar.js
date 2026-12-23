// @ts-check
import { ORIGEM_LOCAL } from './cerebro-local.js';

/**
 * O fim da partida: placar e replay, já com os nomes de verdade.
 *
 * @typedef {import('./tipos.js').Fim} Fim
 * @typedef {import('./tipos.js').IdJogador} IdJogador
 * @typedef {import('./tipos.js').LinhaPlacar} LinhaPlacar
 * @typedef {import('./tipos.js').MotivoFim} MotivoFim
 * @typedef {import('./tipos.js').Participante} Participante
 * @typedef {import('./tipos.js').ResultadoRodada} ResultadoRodada
 * @typedef {import('./tipos.js').RodadaAberta} RodadaAberta
 */

/** @param {readonly ResultadoRodada[]} historico @param {IdJogador} id */
export function totalDe(historico, id) {
  return historico.reduce((soma, r) => soma + (r.pontos.get(id)?.total ?? 0), 0);
}

/**
 * @param {readonly Participante[]} participantes
 * @param {readonly ResultadoRodada[]} historico
 * @param {MotivoFim} motivo
 * @param {IdJogador} observador
 * @returns {Fim}
 */
export function montarFim(participantes, historico, motivo, observador) {
  const mensagens = historico.flatMap((r) => r.falas.flat());
  const { votosNaIa, votosPossiveis } = contarAcertos(historico);
  return {
    motivo,
    veredito: darVeredito(motivo, votosNaIa, votosPossiveis),
    votosNaIa,
    votosPossiveis,
    placar: montarPlacar(participantes, historico, observador),
    ias: participantes
      .filter((p) => p.tipo === 'ia' && historico.some((r) => r.ias.includes(p.id)))
      .map((p) => {
        const dela = mensagens.filter((m) => m.autor === p.id && !m.silencio);
        return {
          nome: p.nome,
          pontos: totalDe(historico, p.id),
          blefes: dela.filter((m) => m.blefe && m.cortada).length,
          votosContra: votosEm(historico, p.id),
          mensagens: dela.length,
          reservas: dela.filter((m) => m.origem === ORIGEM_LOCAL).length,
        };
      }),
    rodadas: historico.map((r) => abrirRodada(r, participantes, observador)),
    tokens: mensagens.reduce((soma, m) => soma + m.tokens, 0),
    palavras: mensagens.reduce((soma, m) => soma + (m.texto.match(/\S+/g)?.length ?? 0), 0),
  };
}

/** @param {readonly ResultadoRodada[]} historico @param {IdJogador} id */
function votosEm(historico, id) {
  return historico.reduce((soma, r) => soma + (r.recebidos.get(id) ?? 0), 0);
}

/**
 * Nas rodadas em que havia IA, quantos humanos a apontaram e quantos poderiam.
 * @param {readonly ResultadoRodada[]} historico
 */
function contarAcertos(historico) {
  let votosNaIa = 0;
  let votosPossiveis = 0;
  for (const r of historico) {
    if (r.ias.length === 0) continue;
    for (const eleitor of r.votantes) {
      if (r.ias.includes(eleitor)) continue;
      votosPossiveis += 1;
      const alvo = r.votos.get(eleitor);
      if (alvo !== undefined && r.ias.includes(alvo)) votosNaIa += 1;
    }
  }
  return { votosNaIa, votosPossiveis };
}

/**
 * Por pontos a comparação não é justa: a IA soma por humano enganado, e o teto
 * dela cresce com a sala. O veredito olha os votos: a sala leva se a maioria
 * deles foi na IA.
 *
 * @param {MotivoFim} motivo
 * @param {number} votosNaIa
 * @param {number} votosPossiveis
 * @returns {Fim['veredito']}
 */
function darVeredito(motivo, votosNaIa, votosPossiveis) {
  if (motivo === 'ia-fora') return 'sala';
  if (motivo === 'ia-venceu') return 'ia';
  if (votosPossiveis === 0) return null;
  return votosNaIa * 2 > votosPossiveis ? 'sala' : 'ia';
}

/**
 * @param {readonly Participante[]} participantes
 * @param {readonly ResultadoRodada[]} historico
 * @param {IdJogador} observador
 * @returns {LinhaPlacar[]}
 */
function montarPlacar(participantes, historico, observador) {
  const mensagens = historico.flatMap((r) => r.falas.flat());
  const placar = participantes
    .filter((p) => p.tipo !== 'ia')
    .map((p) => {
      const minhas = mensagens.filter((m) => m.autor === p.id);
      return {
        nome: p.nome,
        tipo: p.tipo,
        voce: p.id === observador,
        posicao: 0,
        pontos: totalDe(historico, p.id),
        acertos: historico.filter((r) => (r.pontos.get(p.id)?.acerto ?? 0) > 0).length,
        votosRecebidos: votosEm(historico, p.id),
        cortes: minhas.filter((m) => m.cortada).length,
        sugestoes: minhas.reduce((soma, m) => soma + m.sugestoes.length, 0),
      };
    })
    .sort((a, b) => b.pontos - a.pontos || a.nome.localeCompare(b.nome));
  // Mesma pontuação, mesma posição.
  for (const [i, linha] of placar.entries()) {
    const acima = placar[i - 1];
    linha.posicao = acima && acima.pontos === linha.pontos ? acima.posicao : i + 1;
  }
  return placar;
}

/**
 * @param {ResultadoRodada} r
 * @param {readonly Participante[]} participantes
 * @param {IdJogador} observador
 * @returns {RodadaAberta}
 */
function abrirRodada(r, participantes, observador) {
  const porId = new Map(participantes.map((p) => [p.id, p]));
  const quem = (/** @type {IdJogador} */ id) => /** @type {Participante} */ (porId.get(id));
  const nome = (/** @type {IdJogador} */ id) => quem(id).nome;
  return {
    numero: r.numero,
    pergunta: r.tema?.pergunta ?? null,
    ias: r.ias.map(nome),
    banco: r.banco.map(nome),
    eliminado: r.eliminado === null ? null : nome(r.eliminado),
    falas: r.falas.map((fala) =>
      fala.map((m) => ({
        nome: nome(m.autor),
        tipo: quem(m.autor).tipo,
        voce: m.autor === observador,
        trechos: m.trechos.map((t) => ('texto' in t ? t : { mencao: nome(t.mencao) })),
        tokens: m.tokens,
        cortada: m.cortada,
        blefe: m.blefe && m.cortada,
        silencio: m.silencio,
        sugestoes: m.sugestoes,
      })),
    ),
    votos: r.votantes.map((eleitor) => {
      const alvo = r.votos.get(eleitor);
      return {
        de: nome(eleitor),
        tipo: quem(eleitor).tipo,
        em: alvo === undefined ? null : alvo === 'nenhuma' ? 'Nenhuma IA' : nome(alvo),
        certo: (r.pontos.get(eleitor)?.acerto ?? 0) > 0,
      };
    }),
  };
}
