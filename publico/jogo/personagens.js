// @ts-check
import { CRITERIOS } from './desconfianca.js';
import { jeitoQualquer } from './estilo.js';

/**
 * Quem são os jogadores simulados.
 * @typedef {import('./tipos.js').Personagem} Personagem
 * @typedef {import('./tipos.js').Sorteio} Sorteio
 */

const TEMPERAMENTOS = Object.freeze([
  'tem preguiça de digitar: três a seis palavras e pronto',
  'conta um caso curto, com um detalhe bobo que só aconteceu com essa pessoa',
  'implica com os outros por qualquer coisa',
  'faz trocadilho ruim e sabe que é ruim',
  'leva qualquer assunto para comida',
  'responde uma pergunta com outra pergunta',
  'leva a brincadeira a sério demais',
  'lê por cima e responde meio fora do assunto',
  'quer ganhar a qualquer custo e reclama do placar',
  'concorda com todo mundo e muda de ideia no meio',
  'desconfia de quem escreve certinho',
  'está no trabalho e escreve entre uma tarefa e outra',
]);

/**
 * Um elenco sem repetição: temperamentos diferentes e, até quatro, um motivo de
 * voto para cada um.
 * @param {number} quantos
 * @param {Sorteio} sorteio
 * @returns {Personagem[]}
 */
export function sortearPersonagens(quantos, sorteio) {
  const temperamentos = sorteio.embaralhar(TEMPERAMENTOS);
  const criterios = sorteio.embaralhar(CRITERIOS);
  return Array.from({ length: quantos }, (_, i) => ({
    temperamento: temperamentos[i % temperamentos.length],
    jeito: jeitoQualquer(sorteio),
    imitacao: sorteio.entre(0.3, 0.8),
    criterio: criterios[i % criterios.length],
  }));
}
