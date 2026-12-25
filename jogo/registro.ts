/**
 * Transforma uma partida em linhas de dataset: como humanos imitam uma IA, e
 * quem engana quem. Puro, sem disco: quem grava é o servidor.
 *
 * Nenhum apelido entra. Cada pessoa vira j1, j2..., e o número vale só dentro
 * da partida: não dá para seguir alguém de uma para outra.
 */

import type {
  Config,
  IdJogador,
  MotivoFim,
  Participante,
  ResultadoRodada,
  Trecho,
} from './tipos.ts';

const VERSAO_REGISTRO = 2;

function criarPseudonimos(participantes: readonly Pick<Participante, 'id' | 'tipo'>[]) {
  const mapa = new Map<IdJogador, { nome: string; tipo: string }>();
  let humanos = 0;
  let ias = 0;
  for (const { id, tipo } of participantes) {
    mapa.set(id, { nome: tipo === 'ia' ? `ia${++ias}` : `j${++humanos}`, tipo });
  }
  return mapa;
}

export function montarRegistro({
  partida,
  quando,
  config,
  participantes,
  historico,
  motivo,
}: {
  /** Número sorteado da partida, o mesmo que os jogadores veem no fim. */
  partida: string;
  /** Data e hora em ISO 8601. */
  quando: string;
  config: Config;
  participantes: readonly Pick<Participante, 'id' | 'tipo'>[];
  historico: readonly ResultadoRodada[];
  motivo: MotivoFim | 'interrompida';
}) {
  const quem = criarPseudonimos(participantes);
  const nome = (id: IdJogador) => quem.get(id)?.nome ?? '?';
  const tipo = (id: IdJogador) => quem.get(id)?.tipo ?? '?';
  const texto = (trechos: readonly Trecho[]) =>
    trechos.map((t) => ('texto' in t ? t.texto : `@${nome(t.mencao)}`)).join('');

  const mensagens = historico.flatMap((r) =>
    r.falas.flatMap((fala, i) =>
      fala.map((m) => ({
        versao: VERSAO_REGISTRO,
        partida,
        rodada: r.numero,
        fala: i + 1,
        pergunta: r.tema?.pergunta ?? null,
        autor: nome(m.autor),
        tipo: tipo(m.autor),
        origem: m.origem,
        texto: texto(m.trechos),
        tokens: m.tokens,
        cortada: m.cortada,
        blefe: m.blefe,
        silencio: m.silencio,
        removida: m.removida,
        sugestoes: m.sugestoes,
        votos_recebidos: r.recebidos.get(m.autor) ?? 0,
        votos_possiveis: r.votantes.filter((v) => v !== m.autor).length,
      })),
    ),
  );

  const resumo = {
    versao: VERSAO_REGISTRO,
    partida,
    quando,
    motivo,
    config,
    jogadores: [...quem.values()].map(({ nome: id, tipo: t }) => ({ id, tipo: t })),
    rodadas: historico.map((r) => ({
      numero: r.numero,
      tema: r.tema?.id ?? null,
      interrompida: r.interrompida,
      ias: r.ias.map(nome),
      banco: r.banco.map(nome),
      eliminado: r.eliminado === null ? null : nome(r.eliminado),
      poupada: r.poupada === null ? null : nome(r.poupada),
      votos: r.votantes.map((v) => {
        const alvo = r.votos.get(v);
        return {
          de: nome(v),
          em: alvo === undefined ? null : alvo === 'nenhuma' ? 'nenhuma' : nome(alvo),
        };
      }),
      pontos: Object.fromEntries([...r.pontos].map(([id, p]) => [nome(id), p.total])),
    })),
  };
  return { mensagens, resumo };
}

export type Registro = ReturnType<typeof montarRegistro>;
