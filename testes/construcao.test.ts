import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { LOGO } from '../app/desenhos.ts';
import { FUNDOS } from '../app/tema.ts';
import { ICONES, montarFavicon } from '../ferramentas/icone.ts';
import { existe } from './apoio.ts';

const SITE = new URL('../dist/site/', import.meta.url);
const ler = (nome: string) => readFile(new URL(nome, SITE), 'utf8');

interface Manifesto {
  start_url: string;
  scope: string;
  background_color: string;
  theme_color: string;
  icons: { src: string; sizes: string; purpose?: string }[];
  screenshots: { src: string; sizes: string }[];
}
const lerManifesto = async () => JSON.parse(await ler('app.webmanifest')) as Manifesto;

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

test('o aparelho guarda tudo o que a página usa para abrir, e o treino à parte', async () => {
  const [pagina, estilo, guarda, nomes] = await Promise.all([
    ler('index.html'),
    juntar('.css'),
    ler('sw.js'),
    readdir(SITE, { recursive: true }),
  ]);
  const arquivos = nomes.map((nome) => nome.replaceAll('\\', '/'));
  const ativos = arquivos.filter((nome) => /^ativos\/.*\.(?!br$|gz$)\w+$/.test(nome));
  const guardados = new Set(guarda.match(/(?:ativos|img)\/[\w.-]+/g));
  assert.deepEqual([...guardados].toSorted(), [...ativos, 'img/favicon.svg'].toSorted());

  const [casco, treino] = [...guarda.matchAll(/\[("[^\]]*")\]/g)].map(
    ([lista]) => JSON.parse(lista) as string[],
  );
  assert.ok(casco.includes('./'));
  // O ícone grande é o sistema que pede, uma vez, quando instala.
  const usados = [...pagina.matchAll(/<(?:link|script)\b[^>]*?(?:href|src)="([^"]+)"/g)]
    .map(([, caminho]) => caminho)
    .filter((caminho) => caminho !== 'img/app-apple.png');
  const fontes = [...estilo.matchAll(/url\("?\.\/([\w-]+\.woff2)/g)].map(([, nome]) => nome);
  assert.ok(usados.length >= 5 && fontes.length >= 5);
  for (const caminho of [...usados, ...fontes.map((nome) => `ativos/${nome}`)]) {
    assert.ok(casco.includes(caminho), caminho);
  }
  assert.deepEqual(
    treino.map((caminho) => caminho.replace(/-\w+\./, '.')),
    ['ativos/treino.js', 'ativos/vocabulario.bin'],
  );
});

test('a barra do celular tem a cor do fundo de cada tema', async () => {
  const tokens = await readFile(new URL('../app/estilo/tokens.css', import.meta.url), 'utf8');
  const [escuro, claro] = [...tokens.matchAll(/--fundo:\s*(#\w+)/g)].map(([, cor]) => cor);
  assert.deepEqual(FUNDOS, { escuro, claro });
  const { background_color, theme_color } = await lerManifesto();
  assert.deepEqual([background_color, theme_color], [escuro, escuro]);
  assert.ok((await ler('index.html')).includes(`name="theme-color" content="${escuro}"`));
});

test('o ícone da aba é a logo que está no jogo', async () => {
  const guardado = await readFile(new URL('img/favicon.svg', SITE), 'utf8');
  assert.equal(guardado, await montarFavicon(), 'rode npm run imagens');
});

test('o ícone que o Android recorta em círculo mostra a logo inteira', () => {
  const { lado, ponto } = ICONES['app-cheio.png'];
  const [largura, altura] = [LOGO[0].length, LOGO.length];
  for (const [y, linha] of LOGO.entries()) {
    for (const { index: x } of linha.matchAll(/[^.]/g)) {
      // O canto do ponto que fica mais longe do meio.
      const longe = [largura / 2 - x, altura / 2 - y].map((d) => Math.max(d, 1 - d));
      assert.ok(Math.hypot(...longe) * ponto <= lado * 0.4, `${x}, ${y}`);
    }
  }
});

test('os ícones e as fotos do aplicativo têm as medidas que o manifesto diz', async () => {
  const { icons, screenshots, start_url, scope } = await lerManifesto();
  assert.deepEqual([start_url, scope], ['./', './']);
  // É o que o Chrome pede para oferecer a instalação.
  assert.ok(['192x192', '512x512'].every((s) => icons.some(({ sizes }) => sizes === s)));
  assert.ok(icons.some(({ purpose }) => purpose === 'maskable'));
  const doIphone = existe((await ler('index.html')).match(/apple-touch-icon" href="([^"]+)"/))[1];
  for (const { src, sizes } of [...icons, ...screenshots, { src: doIphone, sizes: '180x180' }]) {
    const png = await readFile(new URL(src, SITE));
    // Num PNG, a largura e a altura ficam sempre no mesmo lugar.
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src);
  }
});
