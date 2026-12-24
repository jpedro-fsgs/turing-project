import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';

const SITE = new URL('../dist/site/', import.meta.url);

/** Os arquivos do site que terminam assim, juntos num texto só. */
async function juntar(final: string) {
  const nomes = await readdir(SITE, { recursive: true });
  const textos = nomes
    .filter((nome) => nome.endsWith(final))
    .map((nome) => readFile(new URL(nome, SITE), 'utf8'));
  return (await Promise.all(textos)).join('\n');
}

/**
 * O que o esbuild não traduz e falta em algum dos navegadores mais antigos da
 * lista em ferramentas/construir.ts. Usar um destes quebraria a página só neles.
 */
const NOVOS_DEMAIS = {
  '(?<=…) e (?<!…)': /\(\?<[=!]/,
  'AbortSignal.any e timeout': /AbortSignal\.(any|timeout)\b/,
  'toSorted e parentes': /\.(toSorted|toReversed|toSpliced|with)\(/,
  'groupBy, withResolvers e fromAsync': /\b(groupBy|withResolvers|fromAsync)\b/,
  'operações entre conjuntos': /\.(isSubsetOf|isSupersetOf|symmetricDifference)\(/,
  'isWellFormed e toWellFormed': /WellFormed\b/,
  requestIdleCallback: /\brequestIdleCallback\b/,
};

test('a página não usa o que falta nos navegadores mais antigos que ela aceita', async () => {
  const programa = await juntar('.js');
  assert.ok(programa.length > 10_000);
  for (const [nome, padrao] of Object.entries(NOVOS_DEMAIS)) {
    assert.doesNotMatch(programa, padrao, nome);
  }
});
