import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { existe } from './apoio.ts';

const ler = (caminho: string) => readFile(new URL(`../${caminho}`, import.meta.url), 'utf8');

test('a demonstração busca o mesmo vocabulário que o servidor usa', async () => {
  const [, versao, arquivo] = existe(
    (await ler('app/demo.ts')).match(/'js-tiktoken@([\d.]+)\/(\S+\.js)'/),
  );
  const instalado = JSON.parse(await ler('node_modules/js-tiktoken/package.json')) as {
    version: string;
  };
  assert.equal(versao, instalado.version);
  assert.match(await ler(`node_modules/js-tiktoken/${arquivo}`), /pat_str/);
});
