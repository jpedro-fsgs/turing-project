import { ABERTURAS, EMENDAS, PALAVRAS } from './conteudo/lexico.ts';
import { REPLICAS } from './conteudo/replicas.ts';
import { PAPO_LIVRE, TEMAS } from './conteudo/temas.ts';
import { semAcento } from './texto.ts';
import type { Sorteio } from './tipos.ts';

/** Erros de digitação: cometer um, e perceber que os outros cometem. */

/**
 * As palavras que o próprio jogo usa. É pouco para um dicionário, e basta: o que
 * interessa é achar "mutio" porque existe "muito".
 */
const CONHECIDAS = new Set(
  semAcento(
    [
      ...[...TEMAS, PAPO_LIVRE].flatMap((t) => [...t.naturais, ...t.roboticas]),
      ...TEMAS.map((t) => t.pergunta),
      ...Object.values(REPLICAS).flat(),
      ...ABERTURAS,
      ...EMENDAS,
      ...PALAVRAS,
    ].join(' '),
  ).match(/\p{L}{5,}/gu),
);

/** As palavras em que cabe um erro, e onde estão. Uma menção é achada inteira e fica de fora. */
const compridas = (texto: string) =>
  [...texto.matchAll(/@?\p{L}+/gu)].filter(([p]) => p.length >= 5 && !p.startsWith('@'));

/**
 * Diz se uma mensagem tem letra trocada de lugar ou repetida. Letra que faltou
 * fica de fora: "comia" e "comida" são duas palavras certas. É melhor deixar
 * passar um erro do que ver um onde não há.
 */
export function temErro(texto: string, conhecidas: ReadonlySet<string> = CONHECIDAS) {
  for (const [palavra] of compridas(semAcento(texto))) {
    if (conhecidas.has(palavra)) continue;
    for (let i = 0; i < palavra.length - 1; i++) {
      const [a, b] = [palavra[i], palavra[i + 1]];
      if (a === b && 'rs'.includes(a)) continue;
      const certa = palavra.slice(0, i) + (a === b ? a : b + a) + palavra.slice(i + 2);
      if (conhecidas.has(certa)) return true;
    }
  }
  return false;
}

/**
 * Um erro de digitação plausível numa palavra comprida. As menções passam
 * intactas: um "@Copruja" não chegaria a ninguém.
 */
export function errarTecla(texto: string, sorteio: Sorteio) {
  const palavras = compridas(texto);
  if (palavras.length === 0) return texto;
  const alvo = sorteio.escolher(palavras);
  const palavra = alvo[0];
  const i = sorteio.inteiro(1, palavra.length - 3);
  const errada = sorteio.escolher([
    // Duas letras trocadas de lugar.
    palavra.slice(0, i) + palavra[i + 1] + palavra[i] + palavra.slice(i + 2),
    // Uma letra que não saiu.
    palavra.slice(0, i) + palavra.slice(i + 1),
    // Uma letra que saiu duas vezes.
    palavra.slice(0, i) + palavra[i] + palavra.slice(i),
  ]);
  return texto.slice(0, alvo.index) + errada + texto.slice(alvo.index + palavra.length);
}
