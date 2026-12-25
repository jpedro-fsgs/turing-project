// Monta em dist/ tudo o que vai para produção: npm run build
//
//   dist/site/             o que o navegador baixa
//   dist/servidor.js       o servidor
//   dist/vocabulario.bin   os tokens em que ele corta as mensagens
//   dist/dados.js          a linha de comando das partidas gravadas
//   dist/mapas/            de que linha do código veio cada linha do site
//   dist/demo/             com --demo: o treino numa página que qualquer hospedagem serve
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';
import { build } from 'esbuild';
import {
  escreverVocabularioDaPagina,
  montarVocabulario,
  montarVocabularioDaPagina,
} from './vocabulario.ts';
import type { BuildOptions, Metafile, Plugin } from 'esbuild';

/** Os navegadores mais antigos em que o jogo abre. O esbuild traduz o que eles não entendem. */
export const NAVEGADORES = ['chrome108', 'edge108', 'firefox121', 'safari16'];
/** O Node mais antigo que roda o servidor, igual ao de `engines` no package.json. */
const NODE = 'node22.18';

export const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const DIST = join(RAIZ, 'dist');

/** Tudo aqui muda de nome quando muda de conteúdo, e pode ficar guardado para sempre. */
const PASTA_ETERNA = 'ativos/';
const ATIVOS = `${PASTA_ETERNA}[name]-[hash]`;

const COMPRIMIVEIS = new Set(['.js', '.css', '.svg', '.txt', '.webmanifest', '.bin']);
/** Abaixo disto o cabeçalho a mais custa o que a compressão poupa. */
const PEQUENO = 800;

const comprimirBrotli = promisify(brotliCompress);
const comprimirGzip = promisify(gzip);

/** O conteúdo de cada arquivo do site, pelo caminho a partir da raiz dele. */
type Pacote = Map<string, Uint8Array | string>;

export const NO_NAVEGADOR = {
  absWorkingDir: RAIZ,
  bundle: true,
  format: 'esm',
  jsx: 'automatic',
  jsxImportSource: 'preact',
  target: NAVEGADORES,
  charset: 'utf8',
  legalComments: 'none',
  write: false,
  logLevel: 'warning',
} satisfies BuildOptions;

/** `import endereco from 'vocabulario'` leva o vocabulário junto com a página que o usa. */
const comVocabulario = (path: string, contents: () => string | Uint8Array): Plugin => ({
  name: 'vocabulario',
  setup(montagem) {
    const namespace = 'vocabulario';
    montagem.onResolve({ filter: /^vocabulario$/ }, () => ({ path, namespace }));
    montagem.onLoad({ filter: /./, namespace }, () => ({ contents: contents(), loader: 'file' }));
  },
});

interface Pagina {
  /** O HTML, com os caminhos do código-fonte. */
  html: string;
  /** Arquivos de entrada: o da página, e a folha de estilo. */
  entradas: string[];
  vocabulario: Plugin;
  minificar: boolean;
}

/** No metafile, os caminhos partem da raiz do projeto, e não da do site. */
const noSite = (saida: string) => saida.slice(saida.indexOf(PASTA_ETERNA));

/** Estes arquivos e tudo o que eles usam de cara, sem o que a página só pede se precisar. */
function comOQueUsam(metafile: Metafile, saidas: string[]) {
  const todos = new Set(saidas);
  // O que entra durante a volta também é visitado.
  for (const saida of todos) {
    for (const { path, kind } of metafile.outputs[saida]?.imports ?? []) {
      if (kind !== 'dynamic-import' && !path.includes('vocabulario-')) todos.add(path);
    }
  }
  return [...todos];
}

/** Junta uma página e o que ela usa. Devolve também os mapas, que não são públicos. */
async function montarPagina({ html, entradas, vocabulario, minificar }: Pagina) {
  const { outputFiles, metafile } = await build({
    ...NO_NAVEGADOR,
    entryPoints: entradas,
    outdir: '/',
    entryNames: ATIVOS,
    chunkNames: ATIVOS,
    assetNames: ATIVOS,
    loader: { '.woff2': 'file', '.svg': 'file' },
    plugins: [vocabulario],
    splitting: true,
    sourcemap: 'external',
    minify: minificar,
    metafile: true,
  });
  const pacote: Pacote = new Map();
  const mapas: Pacote = new Map();
  for (const { path, contents } of outputFiles) {
    const caminho = relative('/', path);
    if (caminho.endsWith('.map')) mapas.set(basename(caminho), contents);
    else pacote.set(caminho, contents);
  }
  const iniciais = Object.entries(metafile.outputs)
    .filter(([, { entryPoint }]) => entryPoint && entradas.includes(entryPoint))
    .map(([saida]) => saida);
  const deCara = comOQueUsam(metafile, iniciais);
  const antes = deCara.filter((saida) => saida.endsWith('.js') && !iniciais.includes(saida));
  const pasta = dirname(html);
  const fonte = await readFile(join(RAIZ, html), 'utf8');
  pacote.set('index.html', await ligarPagina(fonte, pasta, metafile, antes, minificar));
  return { pacote, mapas, deCara: deCara.map(noSite) };
}

/**
 * Troca, no HTML, os caminhos do código-fonte pelos dos arquivos prontos. Um script
 * comum (sem type="module") vai para dentro da página: ele roda antes de ela pintar,
 * e buscar outro arquivo atrasaria a primeira tela.
 * @param antes scripts que o principal importa: vêm junto com ele, e não depois de ele chegar
 */
async function ligarPagina(
  html: string,
  pasta: string,
  metafile: Metafile,
  antes: string[],
  minificar: boolean,
) {
  const prontos = new Map<string, string>();
  for (const [saida, { entryPoint, inputs }] of Object.entries(metafile.outputs)) {
    if (saida.endsWith('.map')) continue;
    if (entryPoint) prontos.set(entryPoint, noSite(saida));
    else if (Object.keys(inputs).length === 1) prontos.set(Object.keys(inputs)[0], noSite(saida));
  }
  let pronta = html.replace(
    /(href|src)="([^"{:]+)"/g,
    (inteiro, atributo: string, caminho: string) => {
      const pronto = prontos.get(join(pasta, caminho).replaceAll('\\', '/'));
      return pronto ? `${atributo}="${pronto}"` : inteiro;
    },
  );
  for (const [marca, caminho] of pronta.matchAll(/<script src="([^"]+)"><\/script>/g)) {
    const { outputFiles } = await build({
      ...NO_NAVEGADOR,
      entryPoints: [join(pasta, caminho)],
      format: 'iife',
      minify: minificar,
    });
    pronta = pronta.replace(marca, () => `<script>${outputFiles[0].text.trim()}</script>`);
  }
  const ligacoes = antes.map((a) => `<link rel="modulepreload" href="${noSite(a)}" />\n    `);
  return pronta.replace(/(?=<script type="module")/, ligacoes.join(''));
}

/**
 * O service worker, que guarda o jogo no aparelho. Ele leva escrito o que guardar, e um
 * nome para esta versão que só muda se algum desses arquivos mudar.
 */
export async function montarGuarda(pacote: Pacote, deCara: string[], minificar: boolean) {
  const naPagina = ['index.html', 'app.webmanifest', 'img/favicon.svg', ...deCara].toSorted();
  // O resto do que o build fez é o treino sem servidor, com o vocabulário dele.
  const treino = [...pacote.keys()]
    .filter((caminho) => caminho.startsWith(PASTA_ETERNA) && !naPagina.includes(caminho))
    .toSorted();
  const versao = createHash('sha256');
  for (const caminho of [...naPagina, ...treino]) {
    versao.update(`${caminho}\n`).update(pacote.get(caminho) as Uint8Array | string);
  }
  const { outputFiles } = await build({
    ...NO_NAVEGADOR,
    entryPoints: ['app/sw/sw.ts'],
    format: 'iife',
    minify: minificar,
    define: {
      CASCO: JSON.stringify(naPagina.map((c) => (c === 'index.html' ? './' : c))),
      TREINO: JSON.stringify(treino),
      VERSAO: JSON.stringify(versao.digest('base64url').slice(0, 12)),
    },
  });
  return outputFiles[0].contents;
}

/** As licenças do que o site leva dentro dele pedem para ir junto. */
async function juntarLicencas() {
  const partes = [
    ['Preact', 'node_modules/preact/LICENSE'],
    ['Funnel Display', 'app/fontes/licenca-funnel-display.txt'],
    ['Geist Mono', 'app/fontes/licenca-geist-mono.txt'],
    ['Geologica', 'app/fontes/licenca-geologica.txt'],
    ['tiktoken', 'ferramentas/licenca-tiktoken.txt'],
  ];
  const textos = partes.map(async ([nome, arquivo]) => {
    const texto = await readFile(join(RAIZ, arquivo), 'utf8');
    return `${nome}\n${'='.repeat(nome.length)}\n\n${texto.trim()}\n`;
  });
  return (await Promise.all(textos)).join('\n\n');
}

/** Os arquivos de uma pasta e das que estão nela, com caminho a partir dela. */
export async function listar(pasta: string) {
  const itens = await readdir(pasta, { recursive: true, withFileTypes: true });
  return itens
    .filter((item) => item.isFile())
    .map((item) => relative(pasta, join(item.parentPath, item.name)).replaceAll('\\', '/'));
}

async function copiarPublicos(pacote: Pacote, fora: RegExp | null = null) {
  const pasta = join(RAIZ, 'publico');
  for (const arquivo of await listar(pasta)) {
    if (!fora?.test(arquivo)) pacote.set(arquivo, await readFile(join(pasta, arquivo)));
  }
}

/**
 * Põe ao lado de cada texto as versões comprimidas, que o servidor manda sem refazer a
 * conta. As que a montagem anterior deixou em `destino` servem, se o nome é o mesmo.
 */
async function comprimir(pacote: Pacote, destino: string) {
  const { BROTLI_PARAM_MODE, BROTLI_PARAM_SIZE_HINT, BROTLI_MODE_TEXT } = constants;
  const contas = [...pacote].map(async ([caminho, conteudo]) => {
    if (!COMPRIMIVEIS.has(extname(caminho)) || conteudo.length < PEQUENO) return;
    const params = {
      [BROTLI_PARAM_MODE]: BROTLI_MODE_TEXT,
      [BROTLI_PARAM_SIZE_HINT]: conteudo.length,
    };
    const jaPronto = (nome: string) =>
      nome.startsWith(PASTA_ETERNA) ? readFile(join(destino, nome)).catch(() => null) : null;
    const [br, gz] = [`${caminho}.br`, `${caminho}.gz`];
    pacote.set(br, (await jaPronto(br)) ?? (await comprimirBrotli(conteudo, { params })));
    pacote.set(gz, (await jaPronto(gz)) ?? (await comprimirGzip(conteudo, { level: 9 })));
  });
  await Promise.all(contas);
}

/** Grava o pacote e tira da pasta o que sobrou de outra montagem. */
async function gravar(destino: string, pacote: Pacote) {
  const antigos = await listar(destino).catch(() => []);
  const pastas = new Set([...pacote.keys()].map((caminho) => dirname(join(destino, caminho))));
  for (const pasta of pastas) await mkdir(pasta, { recursive: true });
  await Promise.all([...pacote].map(([caminho, c]) => writeFile(join(destino, caminho), c)));
  await Promise.all(antigos.filter((a) => !pacote.has(a)).map((a) => rm(join(destino, a))));
}

export async function construirSite({ destino = join(DIST, 'site'), minificar = true } = {}) {
  const { pacote, mapas, deCara } = await montarPagina({
    html: 'app/index.html',
    entradas: ['app/principal.ts', 'app/estilo/tudo.css'],
    vocabulario: comVocabulario('vocabulario.bin', montarVocabularioDaPagina),
    minificar,
  });
  await copiarPublicos(pacote);
  pacote.set('licencas.txt', await juntarLicencas());
  pacote.set('sw.js', await montarGuarda(pacote, deCara, minificar));
  if (minificar) await comprimir(pacote, destino);
  await gravar(destino, pacote);
  await gravar(join(DIST, 'mapas'), mapas);
}

/** A demonstração não tem servidor: vai sem compressão, que fica com a hospedagem. */
export async function construirDemo({ destino = join(DIST, 'demo') } = {}) {
  const { pacote } = await montarPagina({
    html: 'demo/index.html',
    entradas: ['app/demo.ts', 'app/estilo/tudo.css'],
    vocabulario: comVocabulario('vocabulario.json', escreverVocabularioDaPagina),
    minificar: true,
  });
  // Lá não há convite nem aplicativo: só o ícone da aba serve.
  await copiarPublicos(pacote, /^(?!img\/favicon\.svg$)/);
  pacote.set('licencas.txt', await juntarLicencas());
  await gravar(destino, pacote);
}

export async function construirVocabulario() {
  await mkdir(DIST, { recursive: true });
  await writeFile(join(DIST, 'vocabulario.bin'), montarVocabulario());
}

/**
 * O servidor num arquivo só, sem os tipos: abre mais rápido e ocupa menos memória do
 * que tirando os tipos na hora. Os pacotes continuam em node_modules.
 */
export async function construirServidor({ destino = DIST } = {}) {
  await build({
    absWorkingDir: RAIZ,
    entryPoints: { servidor: 'servidor/index.ts', dados: 'servidor/dados.ts' },
    outdir: destino,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: NODE,
    packages: 'external',
    sourcemap: 'linked',
    charset: 'utf8',
    logLevel: 'warning',
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const inicio = performance.now();
  const partes = [construirSite(), construirServidor(), construirVocabulario()];
  if (process.argv.includes('--demo')) partes.push(construirDemo());
  await Promise.all(partes);
  console.log(`dist/ pronta em ${Math.round(performance.now() - inicio)} ms`);
}
