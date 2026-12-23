// @ts-check
import { PAPO_LIVRE, TEMAS } from './conteudo/temas.js';
import { REPLICAS } from './conteudo/replicas.js';
import { humanizar, suspeita } from './estilo.js';
import { nomeDa } from './identidades.js';
import { semAcento } from './texto.js';

/** @typedef {import('./tipos.js').Cerebro} Cerebro */
/** @typedef {import('./tipos.js').Contexto} Contexto */
/** @typedef {import('./tipos.js').Sorteio} Sorteio */

export const ORIGEM_LOCAL = 'frases prontas';

/**
 * As frases já usadas na partida. Todos os agentes tiram do mesmo monte, para
 * dois jogadores não aparecerem com a mesma resposta.
 * @param {Sorteio} sorteio
 */
export function criarMonte(sorteio) {
  /** @type {Set<string>} */
  const usadas = new Set();
  return {
    /** @param {readonly string[]} frases */
    tirar(frases) {
      const novas = frases.filter((f) => !usadas.has(f));
      const frase = sorteio.escolher(novas.length > 0 ? novas : frases);
      usadas.add(frase);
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
 * @returns {Cerebro}
 */
export function criarCerebroLocal({ sorteio, monte, imitacao }) {
  /** @param {Contexto} ctx */
  function abrir(ctx) {
    const tema = TEMAS.find((t) => t.pergunta === ctx.pergunta) ?? PAPO_LIVRE;
    return monte.tirar(sorteio.chance(imitacao) ? tema.roboticas : tema.naturais);
  }

  /** @param {Contexto} ctx */
  function replicar(ctx) {
    if (ctx.outros.length === 0 || sorteio.chance(0.12)) return monte.tirar(REPLICAS.soltas);
    const ultima = ctx.falas.at(-1) ?? [];
    const citaram = ultima.filter((f) => f.quem !== 'voce' && /@você/iu.test(f.texto));
    if (citaram.length > 0 && sorteio.chance(0.75)) {
      return comAlvo(monte.tirar(REPLICAS.defender), sorteio.escolher(citaram).quem);
    }
    const falaram = ultima.filter((f) => f.quem !== 'voce' && f.texto !== '');
    const alvo =
      falaram.length > 0
        ? sorteio.escolher(falaram)
        : { quem: sorteio.escolher(ctx.outros).identidade, texto: '' };
    if (sorteio.chance(imitacao * 0.7)) return comAlvo(monte.tirar(REPLICAS.roboticas), alvo.quem);
    // Quem soou artificial leva acusação; quem soou normal, conversa.
    const tipo = sorteio.chance(suspeita(alvo.texto) + 0.15)
      ? REPLICAS.acusar
      : sorteio.chance(0.5)
        ? REPLICAS.perguntar
        : REPLICAS.comentar;
    return comAlvo(monte.tirar(tipo), alvo.quem);
  }

  return {
    async escrever(ctx) {
      const frase = ctx.fala === 0 ? abrir(ctx) : replicar(ctx);
      return {
        mensagem: humanizar(frase, ctx.medidas, sorteio),
        incompleta: frase.length > 45 && sorteio.chance(0.15),
        origem: ORIGEM_LOCAL,
      };
    },

    async votar(ctx) {
      if (ctx.semIaPossivel && sorteio.chance(0.2)) return { voto: 'nenhuma' };
      /** @type {{ quem: string, nota: number }[]} */
      const notas = ctx.outros.map(({ identidade }) => {
        const textos = ctx.falas.flat().filter((f) => f.quem === identidade);
        const media =
          textos.reduce((soma, f) => soma + suspeita(f.texto), 0) / Math.max(1, textos.length);
        // O ruído pesa mais que o indício: gente também vota por palpite.
        return { quem: identidade, nota: media + sorteio.entre(0, 0.6) };
      });
      notas.sort((a, b) => b.nota - a.nota);
      return { voto: notas[0]?.quem ?? 'nenhuma' };
    },
  };
}

/** @param {string} frase @param {string} identidade */
function comAlvo(frase, identidade) {
  return frase.replace('{alvo}', `@${nomeDa(identidade)}`);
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
