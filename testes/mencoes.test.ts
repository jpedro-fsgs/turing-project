import assert from 'node:assert/strict';
import test from 'node:test';
import { filtrarIdentidades, mencaoEmAndamento } from '../jogo/mencoes.ts';
import { LIMITE_TEXTO } from '../jogo/regras.ts';
import { aplicarSugestao, sugerir } from '../jogo/sugestoes.ts';
import { limparRascunho } from '../jogo/texto.ts';
import type { Identidade } from '../jogo/tipos.ts';

test('a lista de nomes abre no @ e fecha quando a menção acaba', () => {
  const abre = (texto: string, cursor = texto.length) => mencaoEmAndamento(texto, cursor);
  assert.deepEqual(abre('@'), { inicio: 0, busca: '' });
  assert.deepEqual(abre('acho que o @Tâm'), { inicio: 11, busca: 'tam' });
  assert.deepEqual(abre('o @cor é a IA', 6), { inicio: 2, busca: 'cor' });
  assert.equal(abre('o @coruja é'), null);
  assert.equal(abre('ana@casa'), null, 'e-mail não é menção');
  assert.equal(abre('sem nada'), null);
});

test('a busca ignora acento e maiúscula, e respeita a ordem da mesa', () => {
  const mesa: Identidade[] = ['coruja', 'touro', 'coelho', 'aranha'];
  assert.deepEqual(filtrarIdentidades('co', mesa), ['coruja', 'coelho']);
  assert.deepEqual(filtrarIdentidades('', mesa), mesa);
  assert.deepEqual(filtrarIdentidades('x', mesa), []);
});

test('toda sugestão oferecida pode ser aplicada, e só acrescenta texto', () => {
  for (const texto of [
    '',
    'é fundam',
    'isso é ',
    'Vale',
    'a tapeç',
    'oi @',
    'fim.',
    'ALÉM',
    'além',
  ]) {
    for (const palavra of sugerir(texto)) {
      const novo = aplicarSugestao(texto, palavra);
      assert.ok(novo, `"${palavra}" depois de "${texto}"`);
      assert.ok(novo.length > texto.length);
      assert.equal(limparRascunho(novo), novo, 'cliente e servidor precisam chegar ao mesmo texto');
    }
  }
  assert.equal(aplicarSugestao('oi ', 'palavra que ninguém ofereceu'), null);
  assert.equal(aplicarSugestao('oi ', 42), null);
  assert.equal(aplicarSugestao('fund', 'intrinsecamente'), null, 'não é o que se escrevia');
});

test('sugestão que não cabe na mensagem não é oferecida nem aceita', () => {
  const cheio = (sobra: number) => `${'a '.repeat(100).slice(0, LIMITE_TEXTO - sobra - 7)} intrin`;
  const palavra = 'intrinsecamente';
  // A palavra troca as seis letras escritas e leva um espaço.
  const falta = palavra.length + 1 - 6;
  assert.equal(aplicarSugestao(cheio(falta), palavra)?.length, LIMITE_TEXTO);
  assert.equal(aplicarSugestao(cheio(falta - 1), palavra), null);
  assert.ok(sugerir(cheio(falta)).includes(palavra));
  assert.ok(!sugerir(cheio(falta - 1)).includes(palavra));
});

test('o limite de letras não parte um emoji ao meio', () => {
  assert.equal(limparRascunho(`${'a'.repeat(LIMITE_TEXTO - 1)}🦊`), 'a'.repeat(LIMITE_TEXTO - 1));
  const justo = `${'a'.repeat(LIMITE_TEXTO - 2)}🦊`;
  assert.equal(limparRascunho(`${justo}b`), justo);
});

test('o rascunho limpo não tem espaço repetido nem caractere escondido', () => {
  assert.equal(limparRascunho('  oi   gente\n\ntudo \u200bbem '), 'oi gente tudo bem ');
  assert.equal(limparRascunho('a \u200b b'), 'a b');
  // O que o toWellFormed() faz, que falta em navegador de antes de 2023.
  for (const texto of [
    'oi 🦊 tudo',
    'meio \ud83e emoji',
    '\udd8a solta',
    '🦊\ud83e\ud83e🦊',
    '\udd8a\ud83e',
  ]) {
    assert.equal(limparRascunho(texto), texto.toWellFormed());
  }
  const limpo = limparRascunho('já   limpo ');
  assert.equal(limparRascunho(limpo), limpo);
});
