import assert from 'node:assert/strict';
import test from 'node:test';
import { sorteioComSemente, sorteioSeguro } from '../jogo/sorteio.ts';

const VEZES = 20_000;
const media = (numeros: number[]) => numeros.reduce((a, b) => a + b, 0) / numeros.length;

for (const [nome, sorteio] of [
  ['de produção', sorteioSeguro()],
  ['repetível', sorteioComSemente(11)],
] as const) {
  const muitos = <T>(sortear: () => T) => Array.from({ length: VEZES }, sortear);

  test(`o sorteio ${nome} fica nos limites e não puxa para lado nenhum`, () => {
    const reais = muitos(() => sorteio.real());
    assert.ok(reais.every((x) => x >= 0 && x < 1));
    assert.ok(Math.abs(media(reais) - 0.5) < 0.02);
    const dado = muitos(() => sorteio.inteiro(1, 6));
    assert.deepEqual(new Set(dado), new Set([1, 2, 3, 4, 5, 6]));
    assert.ok(Math.abs(media(dado) - 3.5) < 0.1);
    assert.ok(muitos(() => sorteio.entre(-2, 3)).every((x) => x >= -2 && x < 3));
    assert.ok(Math.abs(media(muitos(() => Number(sorteio.chance(0.2)))) - 0.2) < 0.02);
    assert.ok(Math.abs(media(muitos(() => sorteio.lognormal(0.35))) - 1) < 0.02);
  });

  test(`embaralhar no sorteio ${nome} não perde ninguém nem mexe na lista de quem pediu`, () => {
    const lista = Object.freeze(['a', 'b', 'c', 'd']);
    const primeiros = muitos(() => sorteio.embaralhar(lista)[0]);
    for (const letra of lista) {
      const parte = primeiros.filter((p) => p === letra).length / VEZES;
      assert.ok(Math.abs(parte - 0.25) < 0.02, `${letra}: ${parte}`);
    }
    assert.deepEqual(sorteio.embaralhar(lista).toSorted(), lista);
    assert.throws(() => sorteio.escolher([]), RangeError);
  });
}

test('a mesma semente dá sempre a mesma sequência', () => {
  const dez = (semente: number) => {
    const sorteio = sorteioComSemente(semente);
    return Array.from({ length: 10 }, () => sorteio.real());
  };
  assert.deepEqual(dez(3), dez(3));
  assert.notDeepEqual(dez(3), dez(4));
});
