import type {
  Autor,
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
const NOMES: Readonly<Record<Identidade, string>> = Object.freeze({
  raposa: 'Raposa',
  coruja: 'Coruja',
  sapo: 'Sapo',
  morcego: 'Morcego',
  caranguejo: 'Caranguejo',
  polvo: 'Polvo',
  coelho: 'Coelho',
  touro: 'Touro',
  gato: 'Gato',
  borboleta: 'Borboleta',
  aranha: 'Aranha',
  tartaruga: 'Tartaruga',
  arraia: 'Arraia',
  macaco: 'Macaco',
});

export const CRIATURAS = Object.freeze(Object.keys(NOMES) as Identidade[]);

export const nomeDa = (autor: Autor) => (autor === 'voce' ? 'Você' : NOMES[autor]);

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
    porJogador.set(id, criaturas[i]);
    porIdentidade.set(criaturas[i], id);
  });
  return { porJogador, porIdentidade, ordem: sorteio.embaralhar(outros) };
}

/** Que criatura outro jogador é para o observador deste mapa. */
export function identidadeDe(mapa: MapaObservador, jogador: IdJogador) {
  const identidade = mapa.porJogador.get(jogador);
  if (!identidade) throw new Error('Jogador fora do mapa deste observador');
  return identidade;
}

/** Como o observador chama um jogador nesta rodada, ele mesmo incluído. */
export function verComo(mapa: MapaObservador, observador: IdJogador, jogador: IdJogador): Autor {
  return jogador === observador ? 'voce' : identidadeDe(mapa, jogador);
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
