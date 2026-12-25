import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import test from 'node:test';
import { construirDemo } from '../ferramentas/construir.ts';
import { montarVocabularioDaPagina } from '../ferramentas/vocabulario.ts';
import { empacotar } from '../jogo/tokenizador.ts';
import { existe } from './apoio.ts';

test('a demonstração leva com ela tudo o que usa, até o vocabulário', async (t) => {
  const destino = await mkdtemp(join(tmpdir(), 'turing-demo-'));
  t.after(() => rm(destino, { recursive: true }));
  await construirDemo({ destino });
  const arquivos = (await readdir(destino, { recursive: true })).map((a) =>
    a.replaceAll('\\', '/'),
  );

  const pagina = await readFile(join(destino, 'index.html'), 'utf8');
  const usados = [...pagina.matchAll(/(?:href|src)="([^"]+)"/g)].map(([, caminho]) => caminho);
  assert.ok(usados.length >= 4);
  for (const caminho of usados) assert.ok(arquivos.includes(caminho), caminho);

  const vocabulario = existe(arquivos.find((a) => a.endsWith('.json')));
  const programas = await Promise.all(
    arquivos.filter((a) => a.endsWith('.js')).map((a) => readFile(join(destino, a), 'utf8')),
  );
  assert.ok(programas.some((p) => p.includes(`"./${basename(vocabulario)}"`)));
  const tokens = JSON.parse(await readFile(join(destino, vocabulario), 'utf8')) as string[];
  assert.deepEqual(empacotar(tokens), montarVocabularioDaPagina());
});
