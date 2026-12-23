// @ts-check
import { contar, juntarNomes } from './texto.js';

/**
 * O fim da partida em palavras. O jogo tem dois objetivos, achar a IA e ser
 * confundido com ela, e o texto reconhece os dois.
 *
 * @typedef {import('../jogo/tipos.js').Desempenho} Desempenho
 * @typedef {import('../jogo/tipos.js').Fim} Fim
 */

/** Fins que só a eliminação tem, e que dão o título. @type {readonly Fim['motivo'][]} */
const DA_ELIMINACAO = Object.freeze(['ia-fora', 'ia-venceu']);

/** A pessoa votou certo na maioria das rodadas. @param {Desempenho} d */
const achouAIa = (d) => d.achou * 2 > d.rodadas;

/** Os outros votaram mais nela do que na própria IA. @param {Fim} fim */
const passouPelaIa = (fim) => fim.impostores.some((i) => i.voce);

/** @param {Fim} fim */
export function intitular(fim) {
  const { motivo, veredito, ias, pessoas, voce } = fim;
  const varias = ias.length > 1;
  if (veredito === null) {
    return motivo === 'rodadas' ? 'Nenhuma IA apareceu nesta partida' : 'A partida acabou antes da hora';
  }
  if (motivo === 'ia-fora') return varias ? 'A sala tirou as IAs da mesa' : 'A sala tirou a IA da mesa';
  if (motivo === 'ia-venceu') return varias ? 'As IAs ficaram até o fim' : 'A IA ficou até o fim';
  if (pessoas === 1 && voce) {
    if (passouPelaIa(fim)) return achouAIa(voce) ? 'Você achou a IA e ainda passou por ela' : 'Você passou pela IA';
    return achouAIa(voce) ? 'Você achou a IA' : 'Desta vez a IA levou a melhor';
  }
  if (veredito === 'sala') return varias ? 'A sala achou as IAs' : 'A sala achou a IA';
  if (veredito === 'impostor') return nomearImpostores(fim);
  return varias ? 'As IAs enganaram a sala' : 'A IA enganou a sala';
}

/** "Ana passou pela IA", "Você e Beto passaram pela IA". @param {Fim} fim */
function nomearImpostores({ impostores }) {
  const outros = impostores.filter((i) => !i.voce).map((i) => i.nome);
  const eu = outros.length < impostores.length;
  if (impostores.length > 3) {
    return eu
      ? `Você e mais ${outros.length} passaram pela IA`
      : `${impostores.length} pessoas passaram pela IA`;
  }
  const nomes = juntarNomes(eu ? ['Você', ...outros] : outros);
  return `${nomes} ${impostores.length > 1 ? 'passaram' : 'passou'} pela IA`;
}

/** @param {Fim} fim @param {boolean} comando quem lê comanda a sala */
export function resumir(fim, comando) {
  const { motivo, veredito, impostores, votosNaIa, votosPossiveis, ias, pessoas } = fim;
  const partes = [];
  if (motivo === 'poucos') partes.push('A partida acabou antes, por falta de gente.');
  if (motivo === 'encerrada') {
    partes.push(`${comando ? 'Você' : 'Quem comanda a sala'} encerrou a partida antes do fim.`);
  }
  if (pessoas > 1 && votosPossiveis > 0) {
    partes.push(
      `De ${contar(votosPossiveis, 'voto possível', 'votos possíveis')}, ${votosNaIa} ${votosNaIa === 1 ? 'foi' : 'foram'} ${ias.length > 1 ? 'nas IAs' : 'na IA'}.`,
    );
  }
  // Quem passou pela IA aparece mesmo quando o título fala de outra coisa.
  const noTitulo = veredito === 'impostor' || (pessoas === 1 && !DA_ELIMINACAO.includes(motivo));
  if (impostores.length > 0 && !noTitulo) {
    partes.push(`${nomearImpostores(fim)}, com mais votos do que ela.`);
  }
  return partes.join(' ');
}

/**
 * Como a pessoa se saiu em cada objetivo.
 * @param {Desempenho} d
 * @returns {{ titulo: string, conta: string, texto: string }[]}
 */
export function avaliar(d) {
  const partes = [];
  if (d.rodadas > 0) {
    partes.push({ titulo: 'Achar a IA', conta: `${d.achou} de ${d.rodadas}`, texto: contarAcertos(d) });
  }
  if (d.escreveu > 0 && d.rodadas > 0) {
    partes.push({
      titulo: 'Passar pela IA',
      conta: `${d.outrosNela} a ${d.outrosNaIa}`,
      texto: contarDisfarce(d),
    });
  }
  return partes;
}

/** @param {Desempenho} d */
function contarAcertos({ achou, rodadas }) {
  if (achou === 0) return 'Nenhum dos seus votos foi na IA.';
  if (achou === rodadas) return rodadas === 1 ? 'Seu voto foi na IA.' : 'Todos os seus votos foram na IA.';
  return `Você votou na IA em ${achou} das ${rodadas} rodadas.`;
}

/** @param {Desempenho} d */
function contarDisfarce({ outrosNela, outrosNaIa, daIa, escreveu, confundida, saiuNa }) {
  const partes = [];
  const emVoce = contar(outrosNela, 'voto', 'votos');
  if (outrosNela === 0) partes.push('Ninguém achou que a IA era você.');
  else if (outrosNela > outrosNaIa) partes.push(`Os outros deram ${emVoce} a você e ${outrosNaIa} à IA de verdade.`);
  else if (outrosNela === outrosNaIa) partes.push(`Empate com a IA: ${emVoce} para cada.`);
  else partes.push(`Os outros deram ${emVoce} a você, e a IA levou ${outrosNaIa}.`);
  if (saiuNa !== null) {
    partes.push(`Na rodada ${saiuNa}, a sala tirou você da mesa achando que era ela.`);
  } else if (outrosNela > 0 && escreveu > 1) {
    partes.push(
      confundida === escreveu
        ? 'Aconteceu em todas as rodadas em que você escreveu.'
        : `Aconteceu em ${confundida} das ${escreveu} rodadas em que você escreveu.`,
    );
  }
  if (daIa > 0) partes.push(`Até a IA votou em você${daIa > 1 ? `, ${daIa} vezes` : ''}.`);
  return partes.join(' ');
}

/** O que a IA aprontou. @param {Fim['ias'][number]} ia */
export function contarIa({ votosContra, blefes, silencios, mensagens, reservas }) {
  const partes = [contar(votosContra, 'voto contra', 'votos contra')];
  if (blefes > 0) {
    partes.push(contar(blefes, 'mensagem cortada de propósito', 'mensagens cortadas de propósito'));
  }
  if (silencios > 0) partes.push(contar(silencios, 'silêncio de propósito', 'silêncios de propósito'));
  const frases = [`${juntarNomes(partes)}.`];
  if (mensagens > 0 && reservas === mensagens) frases.push('Jogou só com frases prontas.');
  else if (reservas > 0) {
    frases.push(
      `Em ${reservas} de ${contar(mensagens, 'mensagem', 'mensagens')} o modelo não respondeu, e saíram frases prontas.`,
    );
  }
  return frases.join(' ');
}
