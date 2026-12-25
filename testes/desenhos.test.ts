// Os desenhos do jogo, feitos de pontos: os bichos, as pessoas e a logo.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DESENHOS, LOGO, LOGO_PEQUENA, tracar } from '../app/desenhos.ts';

/** Os pontos que um caminho acende, de volta em linhas de texto. */
function acender(caminho: string, linhas: readonly string[], tinta: string) {
  const pontos = linhas.map((linha) => Array.from(linha, () => '.'));
  for (const [, x, y, largura] of caminho.matchAll(/M(\d+) (\d+)h(\d+)v1H\1z/g)) {
    pontos[Number(y)].fill(tinta, Number(x), Number(x) + Number(largura));
  }
  return pontos.map((linha) => linha.join(''));
}

test('cada bicho tem 11 por 11 pontos, de uma cor só', () => {
  for (const [nome, linhas] of Object.entries(DESENHOS)) {
    assert.equal(linhas.length, 11, nome);
    assert.ok(
      linhas.every((linha) => /^[#.]{11}$/.test(linha)),
      nome,
    );
  }
});

test('a logo tem três tintas, um olho só e duas metades que não se encostam', () => {
  for (const linhas of [LOGO, LOGO_PEQUENA]) {
    const largura = linhas[0].length;
    assert.ok(linhas.every((linha) => linha.length === largura && /^[#+o.]+$/.test(linha)));
    assert.equal(linhas.join('').replaceAll(/[^o]/g, ''), 'oooo');
    const vao = Array.from(linhas[0]).findIndex((_, x) =>
      linhas.every((linha) => linha[x] === '.'),
    );
    assert.ok(Math.abs(vao + 0.5 - largura / 2) <= 0.5, `o vão está na coluna ${vao}`);
  }
});

test('o caminho de uma tinta acende os pontos dela, e nenhum outro', () => {
  for (const linhas of [...Object.values(DESENHOS), LOGO, LOGO_PEQUENA]) {
    for (const tinta of '#+o') {
      const esperado = linhas.map((linha) =>
        Array.from(linha, (ponto) => (ponto === tinta ? tinta : '.')).join(''),
      );
      assert.deepEqual(acender(tracar(linhas, tinta), linhas, tinta), esperado);
    }
  }
});
