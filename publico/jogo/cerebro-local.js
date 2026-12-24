// @ts-check
import { PAPO_LIVRE, TEMAS } from './conteudo/temas.js';
import { REPLICAS } from './conteudo/replicas.js';
import { CRITERIOS, desconfiar, suspeita } from './desconfianca.js';
import { humanizar } from './estilo.js';
import { nomeDa } from './identidades.js';
import { semAcento } from './texto.js';

/** @typedef {import('./tipos.js').Cerebro} Cerebro */
/** @typedef {import('./tipos.js').Contexto} Contexto */
/** @typedef {import('./tipos.js').Criterio} Criterio */
/** @typedef {import('./tipos.js').FalaContada} FalaContada */
/** @typedef {import('./tipos.js').Sorteio} Sorteio */

export const ORIGEM_LOCAL = 'frases prontas';

/**
 * As frases já usadas na partida. Todos os agentes tiram do mesmo monte, para
 * dois jogadores não aparecerem com a mesma resposta.
 * @param {Sorteio} sorteio
 */
export function criarMonte(sorteio) {
  /** @type {Map<string, number>} */
  const usos = new Map();
  const vezes = (/** @type {string} */ f) => usos.get(f) ?? 0;
  return {
    /**
     * Uma frase inédita. Se as preferidas acabaram, serve uma das outras. Se todas
     * acabaram, volta a que saiu menos vezes: as repetidas ficam longe umas das outras.
     * @param {readonly string[]} preferidas
     * @param {readonly string[]} [outras]
     */
    tirar(preferidas, outras = []) {
      const inedita = (/** @type {readonly string[]} */ frases) => frases.some((f) => vezes(f) === 0);
      const frases = !inedita(preferidas) && inedita(outras) ? outras : preferidas;
      const menos = Math.min(...frases.map(vezes));
      const frase = sorteio.escolher(frases.filter((f) => vezes(f) === menos));
      usos.set(frase, menos + 1);
      return frase;
    },
  };
}

/** @typedef {ReturnType<typeof criarMonte>} Monte */

/**
 * Joga com frases prontas, sem modelo de linguagem. Faz dois papéis: os
 * jogadores simulados e a reserva da IA, quando o Claude não responde.
 *
 * @param {object} o
 * @param {Sorteio} o.sorteio
 * @param {Monte} o.monte
 * @param {number} o.imitacao de 0 a 1, quanto gosta de soar como IA
 * @param {Criterio} [o.criterio] por que vota em alguém; sem ele, muda a cada voto
 * @returns {Cerebro}
 */
export function criarCerebroLocal({ sorteio, monte, imitacao, criterio }) {
  /** @param {Contexto} ctx */
  function abrir(ctx) {
    const tema = TEMAS.find((t) => t.pergunta === ctx.pergunta) ?? PAPO_LIVRE;
    const { naturais, roboticas } = tema;
    return sorteio.chance(imitacao) ? monte.tirar(roboticas, naturais) : monte.tirar(naturais, roboticas);
  }

  /** @param {Contexto} ctx */
  function replicar(ctx) {
    if (ctx.outros.length === 0 || sorteio.chance(0.12)) return monte.tirar(REPLICAS.soltas);
    const ultima = ctx.falas.at(-1) ?? [];
    const citaram = ultima.filter((f) => f.quem !== 'voce' && /@você/iu.test(f.texto));
    if (citaram.length > 0 && sorteio.chance(0.75)) {
      return comAlvo(monte.tirar(REPLICAS.defender), sorteio.escolher(citaram));
    }
    const falaram = ultima.filter((f) => f.quem !== 'voce' && f.texto !== '');
    const alvo =
      falaram.length > 0
        ? sorteio.escolher(falaram)
        : { quem: sorteio.escolher(ctx.outros).identidade, texto: '' };
    if (sorteio.chance(imitacao * 0.6)) return comAlvo(monte.tirar(REPLICAS.roboticas), alvo);
    if (ctx.anteriores.some((r) => r.ias.length > 0) && sorteio.chance(0.18)) {
      return comAlvo(monte.tirar(REPLICAS.lembrar), alvo);
    }
    if (trechoDe(alvo.texto) && sorteio.chance(0.35)) {
      return comAlvo(monte.tirar(REPLICAS.citar), alvo);
    }
    // Quem soou artificial leva acusação; quem soou normal, conversa.
    const tipo = sorteio.chance(suspeita(alvo.texto) + 0.15)
      ? REPLICAS.acusar
      : sorteio.chance(0.5)
        ? REPLICAS.perguntar
        : REPLICAS.comentar;
    return comAlvo(monte.tirar(tipo), alvo);
  }

  return {
    async escrever(ctx) {
      const frase = ctx.fala === 0 ? abrir(ctx) : replicar(ctx);
      return {
        mensagem: humanizar(frase, ctx.jeito, sorteio),
        incompleta: frase.length > 45 && sorteio.chance(0.15),
        origem: ORIGEM_LOCAL,
      };
    },

    async votar(ctx) {
      if (ctx.semIaPossivel && sorteio.chance(0.2)) return { voto: 'nenhuma' };
      const notas = desconfiar(ctx, criterio ?? sorteio.escolher(CRITERIOS));
      const [primeiro] = [...notas]
        // Gente também vota por palpite: o indício pesa pouco mais que o acaso.
        .map(([quem, nota]) => ({ quem, nota: nota + sorteio.entre(0, 0.4) }))
        .sort((a, b) => b.nota - a.nota);
      return { voto: primeiro?.quem ?? 'nenhuma' };
    },
  };
}

/** @param {string} frase @param {Pick<FalaContada, 'quem' | 'texto'>} alvo */
function comAlvo(frase, { quem, texto }) {
  return frase.replace('{trecho}', trechoDe(texto) ?? '').replace('{alvo}', `@${nomeDa(quem)}`);
}

/**
 * Um pedaço curto do que alguém escreveu, em volta da palavra mais comprida, que
 * costuma ser a mais marcante.
 * @param {string} texto
 */
export function trechoDe(texto) {
  const palavras = texto.match(/(?<![@\p{L}])\p{L}[\p{L}-]*/gu) ?? [];
  if (palavras.length < 4) return null;
  const maior = palavras.reduce((i, p, j) => (p.length > palavras[i].length ? j : i), 0);
  const inicio = Math.max(0, Math.min(maior - 1, palavras.length - 3));
  const juntas = palavras.slice(inicio, inicio + 3);
  // "no mercado e" ficaria pendurado: a citação não acaba numa palavrinha.
  while (juntas.length > 2 && /** @type {string} */ (juntas.at(-1)).length < 4) juntas.pop();
  const trecho = juntas.join(' ').toLowerCase();
  // Só vale se as palavras estavam mesmo juntas, sem vírgula nem menção no meio.
  return trecho.length <= 34 && texto.toLowerCase().includes(trecho) ? trecho : null;
}

/**
 * Traduz o nome que um modelo devolveu ("@Raposa", "a raposa") para a chave da
 * lista, ou null se não for ninguém dali.
 * @param {string} nome
 * @param {Contexto['outros']} outros
 */
export function acharIdentidade(nome, outros) {
  /** @type {string[]} */
  const palavras = semAcento(nome).match(/\p{L}+/gu) ?? [];
  return outros.find((o) => palavras.includes(semAcento(o.nome)))?.identidade ?? null;
}
