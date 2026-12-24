// @ts-check

/** @typedef {import('./tipos.js').IdJogador} IdJogador */
/** @typedef {import('./tipos.js').Identidade} Identidade */
/** @typedef {import('./tipos.js').MapaObservador} MapaObservador */
/** @typedef {import('./tipos.js').Sorteio} Sorteio */
/** @typedef {import('./tipos.js').Trecho} Trecho */
/** @typedef {import('./tipos.js').TrechoVisto} TrechoVisto */

/**
 * As criaturas que emprestam nome e desenho. Uma palavra cada, para a menção
 * com @ ser rápida de escrever, e nenhuma é começo de outra.
 * @type {readonly { chave: Identidade, nome: string }[]}
 */
export const CRIATURAS = Object.freeze([
  { chave: 'raposa', nome: 'Raposa' },
  { chave: 'coruja', nome: 'Coruja' },
  { chave: 'sapo', nome: 'Sapo' },
  { chave: 'morcego', nome: 'Morcego' },
  { chave: 'caranguejo', nome: 'Caranguejo' },
  { chave: 'polvo', nome: 'Polvo' },
  { chave: 'coelho', nome: 'Coelho' },
  { chave: 'touro', nome: 'Touro' },
  { chave: 'gato', nome: 'Gato' },
  { chave: 'borboleta', nome: 'Borboleta' },
  { chave: 'aranha', nome: 'Aranha' },
  { chave: 'tartaruga', nome: 'Tartaruga' },
  { chave: 'arraia', nome: 'Arraia' },
  { chave: 'macaco', nome: 'Macaco' },
]);

const NOMES = new Map(CRIATURAS.map((c) => [c.chave, c.nome]));

/** @param {Identidade | 'voce'} chave */
export function nomeDa(chave) {
  return chave === 'voce' ? 'Você' : (NOMES.get(chave) ?? chave);
}

/**
 * Sorteia, para um observador e uma rodada, quem aparece como quem. Dois
 * observadores recebem mapas independentes: "a Raposa" de um não é a do outro,
 * e combinar voto por nome não funciona.
 *
 * @param {IdJogador} observador
 * @param {readonly IdJogador[]} escritores
 * @param {Sorteio} sorteio
 * @returns {MapaObservador}
 */
export function sortearMapa(observador, escritores, sorteio) {
  const outros = escritores.filter((id) => id !== observador);
  if (outros.length > CRIATURAS.length) {
    throw new RangeError(`Há ${CRIATURAS.length} identidades para ${outros.length} jogadores`);
  }
  const criaturas = sorteio.embaralhar(CRIATURAS);
  const porJogador = new Map();
  const porIdentidade = new Map();
  outros.forEach((id, i) => {
    porJogador.set(id, criaturas[i].chave);
    porIdentidade.set(criaturas[i].chave, id);
  });
  return { porJogador, porIdentidade, ordem: sorteio.embaralhar(outros) };
}

/**
 * Como o observador chama um jogador nesta rodada.
 * @param {MapaObservador} mapa
 * @param {IdJogador} observador
 * @param {IdJogador} jogador
 * @returns {Identidade | 'voce'}
 */
export function verComo(mapa, observador, jogador) {
  if (jogador === observador) return 'voce';
  const identidade = mapa.porJogador.get(jogador);
  if (!identidade) throw new Error('Jogador fora do mapa deste observador');
  return identidade;
}

/**
 * @param {MapaObservador} mapa
 * @param {IdJogador} observador
 * @param {Trecho} trecho
 * @returns {TrechoVisto}
 */
export function traduzirTrecho(mapa, observador, trecho) {
  if ('texto' in trecho) return { texto: trecho.texto };
  return { mencao: verComo(mapa, observador, trecho.mencao) };
}

/**
 * Uma mensagem em texto corrido, com os nomes que o observador vê.
 * @param {MapaObservador} mapa
 * @param {IdJogador} observador
 * @param {readonly Trecho[]} trechos
 */
export function lerComo(mapa, observador, trechos) {
  return trechos
    .map((t) => ('texto' in t ? t.texto : `@${nomeDa(verComo(mapa, observador, t.mencao))}`))
    .join('');
}
