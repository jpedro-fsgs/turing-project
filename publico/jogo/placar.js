// @ts-check
import { ORIGEM_LOCAL } from './cerebro-local.js';

/**
 * O fim da partida: placar e replay, já com os nomes de verdade.
 *
 * @typedef {import('./tipos.js').Desempenho} Desempenho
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
  // A rodada em que a partida foi encerrada aparece no replay, mas não teve votação.
  const votadas = historico.filter((r) => !r.interrompida);
  const pessoas = participantes.filter((p) => p.tipo === 'humano');
  const desempenhos = new Map(pessoas.map((p) => [p.id, avaliar(votadas, p.id)]));
  const { votosNaIa, votosPossiveis } = contarAcertos([...desempenhos.values()]);
  const impostores = pessoas.filter((p) => {
    const d = /** @type {Desempenho} */ (desempenhos.get(p.id));
    return d.outrosNela > d.outrosNaIa;
  });
  return {
    motivo,
    veredito: darVeredito(motivo, votosNaIa, votosPossiveis, impostores.length > 0),
    impostores: impostores.map((p) => ({ nome: p.nome, voce: p.id === observador })),
    pessoas: pessoas.length,
    voce: desempenhos.get(observador) ?? null,
    votosNaIa,
    votosPossiveis,
    placar: montarPlacar(participantes, votadas, observador),
    ias: participantes
      .filter((p) => p.tipo === 'ia' && historico.some((r) => r.ias.includes(p.id)))
      .map((p) => {
        const dela = mensagens.filter((m) => m.autor === p.id);
        const faladas = dela.filter((m) => !m.silencio);
        return {
          nome: p.nome,
          pontos: totalDe(historico, p.id),
          blefes: faladas.filter((m) => m.blefe).length,
          silencios: dela.filter((m) => m.blefe && m.silencio).length,
          votosContra: votosEm(historico, p.id),
          mensagens: faladas.length,
          reservas: faladas.filter((m) => m.origem === ORIGEM_LOCAL).length,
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
 * As duas coisas que o jogo pede a uma pessoa: achar a IA e passar por ela. A
 * segunda se mede contra a própria IA: nas rodadas em que as duas escreveram,
 * em quem os outros votaram mais? Com duas IAs, vale a que mais recebeu votos.
 *
 * @param {readonly ResultadoRodada[]} historico
 * @param {IdJogador} id
 * @returns {Desempenho}
 */
function avaliar(historico, id) {
  const comIa = historico.filter((r) => r.ias.length > 0);
  const votou = comIa.filter((r) => r.votantes.includes(id));
  const escreveu = historico.filter((r) => r.escritores.includes(id));
  const alheios = comIa
    .filter((r) => r.escritores.includes(id))
    .flatMap((r) =>
      [...r.votos]
        .filter(([eleitor]) => eleitor !== id)
        .map(([eleitor, alvo]) => ({ alvo, daIa: r.ias.includes(eleitor) })),
    );
  // A IA não vota em si mesma: contar o voto dela daria vantagem a quem se disfarça.
  const votosDeles = (/** @type {IdJogador} */ em) =>
    alheios.filter((v) => v.alvo === em && !v.daIa).length;
  const ias = [...new Set(comIa.flatMap((r) => r.ias))];
  return {
    rodadas: votou.length,
    achou: votou.filter((r) => r.ias.includes(r.votos.get(id) ?? '')).length,
    votos: votosEm(historico, id),
    escreveu: escreveu.length,
    confundida: escreveu.filter((r) => (r.recebidos.get(id) ?? 0) > 0).length,
    outrosNela: votosDeles(id),
    outrosNaIa: Math.max(0, ...ias.map(votosDeles)),
    daIa: alheios.filter((v) => v.alvo === id && v.daIa).length,
    saiuNa: historico.find((r) => r.eliminado === id)?.numero ?? null,
  };
}

/**
 * Quantos votos de gente foram na IA, e quantos poderiam ter ido. Os simulados
 * ficam de fora: eles chutam, e quem treina não perde por causa deles.
 * @param {readonly Desempenho[]} pessoas
 */
function contarAcertos(pessoas) {
  return {
    votosNaIa: pessoas.reduce((soma, d) => soma + d.achou, 0),
    votosPossiveis: pessoas.reduce((soma, d) => soma + d.rodadas, 0),
  };
}

/**
 * Por pontos a comparação não é justa: a IA soma por humano enganado, e o teto
 * dela cresce com a sala. O veredito olha os votos: a sala leva se a maioria
 * deles foi na IA. Se não foi, alguém enganou a sala, e pode ter sido gente.
 *
 * @param {MotivoFim} motivo
 * @param {number} votosNaIa
 * @param {number} votosPossiveis
 * @param {boolean} haImpostor
 * @returns {Fim['veredito']}
 */
function darVeredito(motivo, votosNaIa, votosPossiveis, haImpostor) {
  if (motivo === 'ia-fora') return 'sala';
  if (motivo === 'ia-venceu') return 'ia';
  if (votosPossiveis === 0) return null;
  if (votosNaIa * 2 > votosPossiveis) return 'sala';
  return haImpostor ? 'impostor' : 'ia';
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
    interrompida: r.interrompida,
    ias: r.ias.map(nome),
    banco: r.banco.map(nome),
    eliminado: r.eliminado === null ? null : nome(r.eliminado),
    poupada: r.poupada === null ? null : nome(r.poupada),
    falas: r.falas.map((fala) =>
      fala.map((m) => ({
        nome: nome(m.autor),
        tipo: quem(m.autor).tipo,
        voce: m.autor === observador,
        trechos: m.trechos.map((t) => ('texto' in t ? t : { mencao: nome(t.mencao) })),
        tokens: m.tokens,
        cortada: m.cortada,
        blefe: m.blefe,
        silencio: m.silencio,
        removida: m.removida,
        sugestoes: m.sugestoes,
      })),
    ),
    votos: (r.interrompida ? [] : r.votantes).map((eleitor) => {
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
