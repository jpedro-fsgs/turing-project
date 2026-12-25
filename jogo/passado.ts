import { identidadeDe, lerComo, traduzirTrecho, verComo } from './identidades.ts';
import type {
  Config,
  IdJogador,
  MapaObservador,
  Mensagem,
  MensagemVista,
  ResultadoRodada,
  RodadaLembrada,
  RodadaPassada,
} from './tipos.ts';

/**
 * A memória das rodadas que já acabaram. Vale para gente e para agentes, e só
 * guarda o que cada um viu na hora: os nomes eram outros em cada rodada, e
 * juntar a Raposa de uma com a Coruja da outra é trabalho de quem joga.
 */

/** @returns null para quem ainda não estava lá */
export function lembrar(
  r: ResultadoRodada,
  observador: IdJogador,
  modo: Config['modo'],
): RodadaPassada | null {
  const mapa = r.mapas.get(observador);
  if (!mapa || r.interrompida) return null;
  const ver = (id: IdJogador) => verComo(mapa, observador, id);
  // Na eliminação só se sabe das IAs que a sala achou.
  const achadas =
    modo === 'classico' ? r.ias : r.ias.filter((ia) => ia === r.eliminado || ia === r.poupada);
  const voto = r.votos.get(observador);
  return {
    numero: r.numero,
    pergunta: r.tema?.pergunta ?? null,
    falas: r.falas.map((fala) =>
      naOrdem(fala, mapa, observador).map((m) => ({
        autor: ver(m.autor),
        trechos: m.trechos.map((t) => traduzirTrecho(mapa, observador, t)),
        estado: estadoDe(m),
      })),
    ),
    ias: achadas.map(ver),
    todasReveladas: achadas.length === r.ias.length,
    recebidos: r.escritores
      .map((id) => ({ autor: ver(id), votos: r.recebidos.get(id) ?? 0 }))
      .sort((a, b) => b.votos - a.votos || a.autor.localeCompare(b.autor)),
    voto: voto === undefined ? null : voto === 'nenhuma' ? voto : identidadeDe(mapa, voto),
    eliminado: r.eliminado === null ? null : ver(r.eliminado),
  };
}

/**
 * A mesma memória, em texto corrido, para quem joga por um agente.
 * @param personagens só para quem escreve pelos simulados
 */
export function lembrarComoAgente(
  r: ResultadoRodada,
  observador: IdJogador,
  modo: Config['modo'],
  personagens?: ReadonlyMap<IdJogador, number>,
): RodadaLembrada | null {
  const mapa = r.mapas.get(observador);
  const passada = lembrar(r, observador, modo);
  if (!mapa || !passada) return null;
  return {
    ...passada,
    falas: r.falas.map((fala) =>
      naOrdem(fala, mapa, observador).map((m) => ({
        quem: verComo(mapa, observador, m.autor),
        texto: lerComo(mapa, observador, m.trechos),
        ...(personagens?.has(m.autor) && { personagem: personagens.get(m.autor) }),
      })),
    ),
    plano: r.planos.get(observador) ?? '',
  };
}

function naOrdem(fala: readonly Mensagem[], mapa: MapaObservador, observador: IdJogador) {
  return [...mapa.ordem, observador].flatMap((autor) => fala.find((m) => m.autor === autor) ?? []);
}

function estadoDe(m: Pick<Mensagem, 'removida' | 'silencio'>): MensagemVista['estado'] {
  return m.removida ? 'removida' : m.silencio ? 'silencio' : 'encerrada';
}
