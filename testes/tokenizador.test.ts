import assert from 'node:assert/strict';
import test from 'node:test';
import { Tiktoken } from 'js-tiktoken/lite';
import o200k from 'js-tiktoken/ranks/o200k_base';
import { sorteioComSemente } from '../jogo/sorteio.ts';
import { CORTE } from '../jogo/tokenizador.ts';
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

test('texto sorteado também bate com o js-tiktoken', () => {
  const s = sorteioComSemente(7);
  const letras = Array.from('aeiouãçéíõsrmtnlpd  ,.!?@#0123 ABCÀÉ👍🏽🫠kq-/\'"語ру\u0301\u200d');
  for (let i = 0; i < 400; i++) {
    const frase = Array.from({ length: s.inteiro(1, 60) }, () => s.escolher(letras)).join('');
    assert.deepEqual(idsDe(frase), idsDoPacote(frase), frase);
  }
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
