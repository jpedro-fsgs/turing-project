import type {
  Identidade,
  IdJogador,
  MapaObservador,
  Sorteio,
  Trecho,
  TrechoVisto,
} from './tipos.ts';

/**
 * As criaturas que emprestam nome e desenho. Uma palavra cada, para a menção
 * com @ ser rápida de escrever, e nenhuma é começo de outra.
 */
export const CRIATURAS: readonly { chave: Identidade; nome: string }[] = Object.freeze([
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

export function nomeDa(chave: Identidade | 'voce') {
  return chave === 'voce' ? 'Você' : (NOMES.get(chave) ?? chave);
}

/**
 * Sorteia, para um observador e uma rodada, quem aparece como quem. Dois
 * observadores recebem mapas independentes: "a Raposa" de um não é a do outro,
 * e combinar voto por nome não funciona.
 */
export function sortearMapa(
  observador: IdJogador,
  escritores: readonly IdJogador[],
  sorteio: Sorteio,
): MapaObservador {
  const outros = escritores.filter((id) => id !== observador);
  if (outros.length > CRIATURAS.length) {
    throw new RangeError(`Há ${CRIATURAS.length} identidades para ${outros.length} jogadores`);
  }
  const criaturas = sorteio.embaralhar(CRIATURAS);
  const porJogador = new Map<IdJogador, Identidade>();
  const porIdentidade = new Map<Identidade, IdJogador>();
  outros.forEach((id, i) => {
    porJogador.set(id, criaturas[i].chave);
    porIdentidade.set(criaturas[i].chave, id);
  });
  return { porJogador, porIdentidade, ordem: sorteio.embaralhar(outros) };
}

/** Como o observador chama um jogador nesta rodada. */
export function verComo(
  mapa: MapaObservador,
  observador: IdJogador,
  jogador: IdJogador,
): Identidade | 'voce' {
  if (jogador === observador) return 'voce';
  const identidade = mapa.porJogador.get(jogador);
  if (!identidade) throw new Error('Jogador fora do mapa deste observador');
  return identidade;
}

export function traduzirTrecho(
  mapa: MapaObservador,
  observador: IdJogador,
  trecho: Trecho,
): TrechoVisto {
  if ('texto' in trecho) return { texto: trecho.texto };
  return { mencao: verComo(mapa, observador, trecho.mencao) };
}

/** Uma mensagem em texto corrido, com os nomes que o observador vê. */
export function lerComo(mapa: MapaObservador, observador: IdJogador, trechos: readonly Trecho[]) {
  return trechos
    .map((t) => ('texto' in t ? t.texto : `@${nomeDa(verComo(mapa, observador, t.mencao))}`))
    .join('');
}
