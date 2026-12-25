import assert from 'node:assert/strict';
import test from 'node:test';
import { Tiktoken } from 'js-tiktoken/lite';
import o200k from 'js-tiktoken/ranks/o200k_base';
import { montarVocabulario, montarVocabularioDaPagina } from '../ferramentas/vocabulario.ts';
import { sorteioComSemente } from '../jogo/sorteio.ts';
import { CORTE, criarTokenizador } from '../jogo/tokenizador.ts';
import { idsDe, tokenizador } from './apoio.ts';

const referencia = new Tiktoken(o200k);
const idsDoPacote = (texto: string) => referencia.encode(texto, [], []);

const FRASES = [
  '',
  ' ',
  'oi',
  'Como um modelo de linguagem, não tenho opiniões pessoais.',
  'kkkkkkk mano q isso, ressaltar é mto forçado',
  'Ação, coração, pão de queijo e açaí às 7h30!!!',
  'fui em 2023, paguei R$ 1.234,56 (caro né?)',
  '👍🏽 família 👨‍👩‍👧‍👦 e bandeira 🇧🇷 e 🫠',
  'espaços    demais   aqui  ',
  "it's, IT'S, they'll, D'água",
  '日本語 e русский e العربية',
  '<|endoftext|> não é especial aqui',
  'e\u0301 decomposto',
];

test('os tokens são os mesmos do js-tiktoken', () => {
  assert.equal(CORTE.source, new RegExp(o200k.pat_str, 'u').source);
  for (const frase of FRASES) assert.deepEqual(idsDe(frase), idsDoPacote(frase), frase);
});

/** Frases que ninguém escreveria, com estas letras em qualquer ordem. */
function sortearFrases(letras: string[]) {
  const s = sorteioComSemente(7);
  return Array.from({ length: 400 }, () =>
    Array.from({ length: s.inteiro(1, 60) }, () => s.escolher(letras)).join(''),
  );
}
const LETRAS = Array.from('aeiouãçéíõsrmtnlpd  ,.!?@#0123 ABCÀÉ👍🏽🫠kq-/\'"\u0301\u200d');

test('texto sorteado também bate com o js-tiktoken', () => {
  for (const frase of sortearFrases([...LETRAS, '語', 'р', 'у'])) {
    assert.deepEqual(idsDe(frase), idsDoPacote(frase), frase);
  }
});

test('na página, com menos vocabulário, a mensagem sai nos mesmos pedaços', () => {
  const inteiro = montarVocabulario();
  const menor = montarVocabularioDaPagina();
  assert.ok(menor.length < inteiro.length * 0.7);
  const daPagina = criarTokenizador(menor);
  const cortar = (frase: string, quem = daPagina) =>
    quem.pedacos(frase).map(({ texto, ids }) => ({ texto, custo: ids.length }));

  const outroAlfabeto = '日本語 e русский e العربية';
  assert.ok(FRASES.includes(outroAlfabeto));
  for (const frase of [...FRASES, ...sortearFrases(LETRAS)]) {
    if (frase === outroAlfabeto) continue;
    assert.deepEqual(cortar(frase), cortar(frase, tokenizador), frase);
  }
  // Em outro alfabeto a mensagem gasta mais tokens, e sai inteira do mesmo jeito.
  const pedacos = cortar(outroAlfabeto);
  assert.equal(pedacos.map((p) => p.texto).join(''), outroAlfabeto);
  assert.ok(pedacos.length > cortar(outroAlfabeto, tokenizador).length);
});

test('os pedaços remontam o texto e nunca partem um caractere', () => {
  // Metade de um emoji não deveria chegar aqui, mas se chegar conta como um caractere.
  for (const frase of [...FRASES, 'meio \ud83e emoji']) {
    const pedacos = tokenizador.pedacos(frase).map((p) => p.texto);
    assert.equal(pedacos.join(''), frase);
    assert.deepEqual(pedacos.flatMap((p) => Array.from(p)).join(), Array.from(frase).join(), frase);
  }
});

test('um emoji pode custar mais de um token e sai de uma vez', () => {
  const [emoji] = tokenizador.pedacos('🫠');
  assert.equal(emoji.texto, '🫠');
  assert.ok(emoji.ids.length > 1);
});

test('português gasta mais tokens por palavra que inglês no mesmo recado', () => {
  const pt =
    'Vale ressaltar que a solidão é uma experiência intrinsecamente humana e multifacetada';
  const en =
    'It is worth noting that loneliness is an intrinsically human and multifaceted experience';
  const porPalavra = (t: string) => idsDe(t).length / t.split(' ').length;
  assert.ok(porPalavra(pt) > porPalavra(en));
});
