import assert from 'node:assert/strict';
import test from 'node:test';
import { Fala } from '../jogo/fala.ts';
import { achatar } from '../jogo/texto.ts';
import { idsDe, textoDoTrecho, tokenizador } from './apoio.ts';
import type { Identidade } from '../jogo/tipos.ts';

const mapa = {
  porJogador: new Map<string, Identidade>([
    ['p2', 'raposa'],
    ['p3', 'coruja'],
  ]),
  porIdentidade: new Map<Identidade, string>([
    ['raposa', 'p2'],
    ['coruja', 'p3'],
  ]),
  ordem: ['p2', 'p3'],
};
const nova = (extra = {}) => new Fala({ autor: 'p1', mapa, tokenizador, ...extra });

/** Roda até acabar e devolve os pedaços. */
function correr(fala: Fala) {
  const saida = [];
  for (let u = fala.passo(); u; u = fala.passo()) saida.push(u);
  return saida;
}

test('quem terminou publica o texto inteiro, sem corte', () => {
  const f = nova();
  assert.ok(f.terminar('eu gosto de pizza com borda'));
  f.correr();
  const pedacos = correr(f);
  assert.equal(pedacos.map((p) => textoDoTrecho(p.trecho)).join(''), 'eu gosto de pizza com borda');
  assert.deepEqual(f.trechos, [{ texto: 'eu gosto de pizza com borda' }]);
  assert.equal(f.cortada, false);
  assert.equal(f.tokens, idsDe('eu gosto de pizza com borda').length);
});

test('o stream para na palavra que está sendo escrita e leva o que havia dela', () => {
  const f = nova();
  f.escrever('eu gosto de pizz');
  f.correr();
  correr(f);
  assert.equal(f.textoPublicado, 'eu gosto de pizz');
  assert.equal(f.cortada, true);
  assert.equal(f.escrever('eu gosto de pizza'), false);
});

test('quem escreve mais rápido que o stream não é alcançado', () => {
  const f = nova();
  const texto = 'uma frase que vai crescendo enquanto o stream corre atrás dela sem parar';
  const palavras = texto.split(' ');
  f.escrever(`${palavras.slice(0, 4).join(' ')} `);
  f.correr();
  for (let i = 5; i <= palavras.length; i++) {
    f.passo();
    assert.ok(f.escrever(palavras.slice(0, i).join(' ') + (i < palavras.length ? ' ' : '')));
  }
  assert.ok(f.terminar(texto));
  correr(f);
  assert.equal(f.textoPublicado, texto);
  assert.equal(f.cortada, false);
});

test('parar depois de um espaço também é ser alcançado', () => {
  const f = nova();
  f.escrever('então ');
  f.correr();
  correr(f);
  assert.equal(f.textoPublicado.trim(), 'então');
  assert.equal(f.cortada, true);
});

test('o que já saiu não pode ser mudado', () => {
  const f = nova();
  f.escrever('primeira segunda terceira quarta');
  f.correr();
  f.passo();
  const saiu = f.textoPublicado;
  assert.ok(saiu.length > 0);
  assert.equal(f.escrever('outra coisa'), false);
  assert.equal(f.texto, 'primeira segunda terceira quarta');
  assert.equal(f.escrever(`${saiu} trocada quinta`), true);
});

test('editar depois de terminar volta para a corrida', () => {
  const f = nova();
  f.terminar('acabei aqui');
  assert.equal(f.pronta, true);
  f.escrever('acabei aqui não');
  assert.equal(f.pronta, false);
});

test('terminar sem texto não conta como pronto', () => {
  const f = nova();
  assert.ok(f.terminar('   '));
  assert.equal(f.pronta, false);
  f.correr();
  assert.equal(f.silencio, true);
  assert.equal(f.passo(), null);
});

test('apagar tudo antes do primeiro token é silêncio, e não corte', () => {
  const f = nova();
  f.escrever('desisti');
  f.correr();
  f.escrever('');
  assert.equal(f.passo(), null);
  assert.deepEqual([f.silencio, f.cortada, f.encerrada], [true, false, true]);
});

test('menção sai inteira, com o jogador real', () => {
  const f = nova();
  f.terminar('concordo com a @Coruja, mas a @raposa tá estranha');
  f.correr();
  correr(f);
  assert.deepEqual(f.trechos, [
    { texto: 'concordo com a ' },
    { mencao: 'p3' },
    { texto: ', mas a ' },
    { mencao: 'p2' },
    { texto: ' tá estranha' },
  ]);
});

test('nome sem @, ou @ de quem não está na rodada, fica como texto', () => {
  const f = nova();
  f.terminar('raposa e @Sapo e @Corujas');
  f.correr();
  correr(f);
  assert.deepEqual(f.trechos, [{ texto: 'raposa e @Sapo e @Corujas' }]);
});

test('estilo normalizado publica sem acento e em minúsculas, com as posições certas', () => {
  const f = nova({ normalizar: true });
  f.terminar('Ação É ÓTIMA, @Raposa! Não?');
  f.correr();
  correr(f);
  assert.deepEqual(f.trechos, [{ texto: 'acao e otima, ' }, { mencao: 'p2' }, { texto: '! nao?' }]);
  assert.equal(f.publicado, f.texto.length);
  assert.equal(achatar('Ação').length, 'Ação'.length);
  assert.equal(achatar('É 한글'), 'e 한글', 'o que não cabe no mesmo lugar fica como está');
});

test('emoji partido em dois tokens sai inteiro e custa os dois', () => {
  const f = nova();
  f.terminar('🫠');
  f.correr();
  const [u] = correr(f);
  assert.deepEqual(u.trecho, { texto: '🫠' });
  assert.ok(u.custo > 1);
});

test('marcas invisíveis e quebras de linha não entram no rascunho', () => {
  const f = nova();
  f.escrever('a\u202eb\nc\u200bd\u{e0041}');
  assert.equal(f.texto, 'ab cd');
});
