// @ts-check
import { lerComo, traduzirTrecho, verComo } from './identidades.js';

/**
 * A memória das rodadas que já acabaram. Vale para gente e para agentes, e só
 * guarda o que cada um viu na hora: os nomes eram outros em cada rodada, e
 * juntar a Raposa de uma com a Coruja da outra é trabalho de quem joga.
 *
 * @typedef {import('./tipos.js').Config} Config
 * @typedef {import('./tipos.js').IdJogador} IdJogador
 * @typedef {import('./tipos.js').MapaObservador} MapaObservador
 * @typedef {import('./tipos.js').Mensagem} Mensagem
 * @typedef {import('./tipos.js').MensagemVista} MensagemVista
 * @typedef {import('./tipos.js').ResultadoRodada} ResultadoRodada
 * @typedef {import('./tipos.js').RodadaLembrada} RodadaLembrada
 * @typedef {import('./tipos.js').RodadaPassada} RodadaPassada
 */

/**
 * @param {ResultadoRodada} r
 * @param {IdJogador} observador
 * @param {Config['modo']} modo
 * @returns {RodadaPassada | null} null para quem ainda não estava lá
 */
export function lembrar(r, observador, modo) {
  const mapa = r.mapas.get(observador);
  if (!mapa || r.interrompida) return null;
  const ver = (/** @type {IdJogador} */ id) => verComo(mapa, observador, id);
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
    voto: voto === undefined ? null : voto === 'nenhuma' ? voto : ver(voto),
    eliminado: r.eliminado && ver(r.eliminado),
  };
}

/**
 * A mesma memória, em texto corrido, para quem joga por um agente.
 * @param {ResultadoRodada} r
 * @param {IdJogador} observador
 * @param {Config['modo']} modo
 * @param {ReadonlyMap<IdJogador, number>} [personagens] só para quem escreve pelos simulados
 * @returns {RodadaLembrada | null}
 */
export function lembrarComoAgente(r, observador, modo, personagens) {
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

/** @param {readonly Mensagem[]} fala @param {MapaObservador} mapa @param {IdJogador} observador */
function naOrdem(fala, mapa, observador) {
  return [...mapa.ordem, observador].flatMap((autor) => fala.find((m) => m.autor === autor) ?? []);
}

/** @param {Pick<Mensagem, 'removida' | 'silencio'>} m @returns {MensagemVista['estado']} */
function estadoDe(m) {
  return m.removida ? 'removida' : m.silencio ? 'silencio' : 'encerrada';
}
