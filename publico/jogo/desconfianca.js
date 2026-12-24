// @ts-check
import { comecaEmMinuscula, temGiria, terminaEmPonto } from './estilo.js';
import { semAcento } from './texto.js';

/**
 * Por que um jogador simulado vota em alguém. Cada um desconfia por um motivo,
 * como numa mesa de gente: se todos votassem em quem fala "vale ressaltar",
 * bastaria repetir a frase para ganhar. Quem se passa por IA precisa convencer
 * mais de um tipo de eleitor. Todos têm memória: depois que o jogo conta quem era
 * a IA, quem copia o jeito dela ganha votos, e quem insiste em outro perde.
 *
 * @typedef {import('./tipos.js').Contexto} Contexto
 * @typedef {import('./tipos.js').Criterio} Criterio
 * @typedef {import('./tipos.js').Identidade} Identidade
 */

/** Quanto a memória pesa para quem vota por outro motivo. */
const PESO_DA_MEMORIA = 0.35;

/** @type {readonly Criterio[]} */
export const CRITERIOS = Object.freeze(['vocabulario', 'capricho', 'destoa', 'memoria']);

/** Traços que um eleitor apressado associa a uma IA. */
const JEITO_DE_IA = [
  /modelo de linguagem/i,
  /\b(certamente|compreendo|ademais|outrossim|em suma|contudo|todavia)\b/i,
  /(importante|vale) (ressaltar|destacar|mencionar)/i,
  /(ó|o)tima pergunta/i,
  /(fundamental|crucial|enriquecedor|fascinante|multifacetad|intrinsecamente|profundamente)/i,
  /;/,
];

/**
 * Quanto uma mensagem parece de IA à primeira vista, de 0 a 1.
 * @param {string} texto
 */
export function suspeita(texto) {
  if (texto.trim() === '') return 0.2;
  let pontos = JEITO_DE_IA.filter((padrao) => padrao.test(texto)).length * 0.22;
  if (!comecaEmMinuscula(texto) && /[.!]$/.test(texto)) pontos += 0.18;
  if (texto.length > 110) pontos += 0.12;
  if (temGiria(texto)) pontos -= 0.18;
  if (semAcento(texto) === texto && texto.length > 25) pontos -= 0.08;
  return entre0e1(0.2 + pontos);
}

/** Texto redondo demais: caixa e pontuação no lugar, frase inteira, sem gíria. @param {string} texto */
function capricho(texto) {
  if (texto.trim() === '') return 0.2;
  const { minuscula, ponto, giria, tamanho, virgulas } = tracos(texto);
  return entre0e1(
    0.15 + 0.25 * (1 - minuscula) + 0.2 * ponto + 0.15 * (1 - giria) + 0.2 * tamanho + 0.1 * virgulas,
  );
}

/** O que se nota de uma mensagem sem prestar atenção ao assunto, cada traço de 0 a 1. @param {string} texto */
function tracos(texto) {
  const vocabulario = JEITO_DE_IA.filter((padrao) => padrao.test(texto)).length;
  return {
    minuscula: Number(comecaEmMinuscula(texto)),
    ponto: Number(terminaEmPonto(texto)),
    giria: Number(temGiria(texto)),
    tamanho: Math.min(1, texto.length / 130),
    virgulas: Math.min(1, (texto.match(/,/g)?.length ?? 0) / 2),
    pergunta: Number(texto.includes('?')),
    vocabulario: Math.min(1, vocabulario / 2),
  };
}

/** @param {readonly string[]} textos */
function tracosMedios(textos) {
  const uteis = textos.filter((t) => t.trim() !== '').map(tracos);
  if (uteis.length === 0) return null;
  const soma = tracos('');
  for (const chave of chavesDe(soma)) soma[chave] = media(uteis.map((t) => t[chave]));
  return soma;
}

/** @typedef {ReturnType<typeof tracos>} Tracos */

const chavesDe = (/** @type {Tracos} */ t) => /** @type {(keyof Tracos)[]} */ (Object.keys(t));

/** Diferença média entre dois jeitos, de 0 a 1. @param {Tracos} a @param {Tracos} b */
const distancia = (a, b) => media(chavesDe(a).map((chave) => Math.abs(a[chave] - b[chave])));

/**
 * De 0 a 1, quanto cada um parece ser IA para quem segue este critério.
 * @param {Contexto} ctx
 * @param {Criterio} criterio
 * @returns {Map<Identidade, number>}
 */
export function desconfiar(ctx, criterio) {
  const textosDe = (/** @type {string} */ quem) =>
    ctx.falas.flat().filter((f) => f.quem === quem).map((f) => f.texto);
  const pelaMemoria = medidorDaMemoria(ctx);
  const peso = !pelaMemoria ? 0 : criterio === 'memoria' ? 1 : PESO_DA_MEMORIA;
  const agora = medidorDe(ctx, criterio);
  const medir = (/** @type {readonly string[]} */ textos) =>
    entre0e1(agora(textos)) * (1 - peso) + entre0e1(pelaMemoria?.(textos) ?? 0) * peso;
  const ditas = new Set(ctx.anteriores.flatMap((r) => r.falas.flat()).map((f) => igualar(f.texto)));
  return new Map(
    ctx.outros.map(({ identidade }) => {
      const textos = textosDe(identidade);
      const iguais = textos.map(igualar).filter((t) => t !== '');
      const repetidas = iguais.filter((t, i) => ditas.has(t) || iguais.indexOf(t) < i).length;
      // Quem repete a mesma frase está querendo parecer. Só isso não convence ninguém.
      const crivel = iguais.length === 0 ? 1 : 1 - 0.8 * (repetidas / iguais.length);
      return [identidade, medir(textos) * crivel];
    }),
  );
}

/** @param {Contexto} ctx @param {Criterio} criterio @returns {(textos: readonly string[]) => number} */
function medidorDe(ctx, criterio) {
  if (criterio === 'vocabulario') return (textos) => media(textos.map(suspeita));
  if (criterio === 'destoa') {
    const todos = tracosMedios(ctx.falas.flat().map((f) => f.texto));
    return (textos) => {
      const dele = tracosMedios(textos);
      return dele && todos ? distancia(dele, todos) * 2 : 0.3;
    };
  }
  return (textos) => media(textos.map(capricho));
}

/**
 * Quem escreve mais parecido com a IA das rodadas passadas do que com o resto da
 * sala. Devolve null enquanto não há o que lembrar.
 * @param {Contexto} ctx
 * @returns {((textos: readonly string[]) => number) | null}
 */
function medidorDaMemoria(ctx) {
  const daIa = tracosMedios(escritasPor(ctx, true));
  const deGente = tracosMedios(escritasPor(ctx, false));
  if (!daIa || !deGente) return null;
  return (textos) => {
    const dele = tracosMedios(textos);
    return dele ? 0.4 + (distancia(dele, deGente) - distancia(dele, daIa)) * 1.5 : 0.3;
  };
}

/** As mensagens de rodadas passadas que se sabe serem, ou não serem, de IA. @param {Contexto} ctx @param {boolean} daIa */
function escritasPor(ctx, daIa) {
  return ctx.anteriores
    .filter((r) => r.todasReveladas || daIa)
    .flatMap((r) => r.falas.flat().filter((f) => r.ias.includes(f.quem) === daIa))
    .map((f) => f.texto);
}

/** @param {readonly number[]} valores */
const media = (valores) => valores.reduce((a, b) => a + b, 0) / Math.max(1, valores.length);

const entre0e1 = (/** @type {number} */ x) => Math.max(0, Math.min(1, x));

/** Para saber se duas mensagens são a mesma. @param {string} texto */
const igualar = (texto) => semAcento(texto).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
