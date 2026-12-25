// Roda os testes de tela no Chromium e conta quanto do código eles exercitam:
//
//   npm run cobertura:navegador
//
// Com COBERTURA=sim, cada página aberta nos testes grava em dist/cobertura/ o que o
// Chromium rodou. Aqui as medidas se somam e voltam, pelos mapas, às linhas do código.
import { spawnSync } from 'node:child_process';
import { readFile, readdir, rm } from 'node:fs/promises';
import { SourceMap } from 'node:module';
import { basename, join, relative, resolve } from 'node:path';
import { RAIZ } from './construir.ts';
import type { SourceMapPayload } from 'node:module';

/** Abaixo disto falta teste para alguma coisa que a pessoa vê. */
const MINIMO = 95;

/** O que o Chromium conta de um arquivo: cada trecho e quantas vezes ele rodou. */
export interface Medida {
  url: string;
  functions: { ranges: { startOffset: number; endOffset: number; count: number }[] }[];
}

interface Arquivo {
  codigo: string;
  mapa: SourceMap;
  /** 1 em cada caractere que rodou em alguma página. */
  rodou: Uint8Array;
}

async function abrirArquivo(nome: string): Promise<Arquivo> {
  const ler = (...partes: string[]) => readFile(join(RAIZ, 'dist', ...partes), 'utf8');
  const codigo = await ler('site', 'ativos', nome);
  const mapa = new SourceMap(JSON.parse(await ler('mapas', `${nome}.map`)) as SourceMapPayload);
  return { codigo, mapa, rodou: new Uint8Array(codigo.length) };
}

/** Soma uma medida às outras. Os trechos de dentro valem mais que os de fora. */
function somar({ codigo, rodou }: Arquivo, { functions }: Medida) {
  const nesta = new Uint8Array(codigo.length);
  const trechos = functions
    .flatMap((f) => f.ranges)
    .toSorted((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
  for (const { startOffset, endOffset, count } of trechos) {
    nesta.fill(count > 0 ? 1 : 0, startOffset, endOffset);
  }
  for (const [i, sim] of nesta.entries()) if (sim) rodou[i] = 1;
}

/** Por arquivo do código, quantos pedaços rodaram e em que linhas algum não rodou. */
function voltarAoCodigo({ codigo, mapa, rodou }: Arquivo) {
  const contas = new Map<string, { total: number; rodaram: number; faltam: Set<number> }>();
  let inicio = 0;
  for (const [numero, linha] of codigo.split('\n').entries()) {
    let anterior = -1;
    for (let coluna = 0; coluna < linha.length; coluna++) {
      const achado = mapa.findEntry(numero, coluna);
      // Só interessa onde cada pedaço do mapa começa.
      if (!('originalSource' in achado) || achado.generatedColumn === anterior) continue;
      // O que o esbuild acrescentou por conta própria não vem de arquivo nenhum.
      if (!achado.originalSource) continue;
      anterior = achado.generatedColumn;
      // O caminho no mapa parte da pasta em que o esbuild montou o arquivo.
      const fonte = relative(RAIZ, resolve('/ativos', achado.originalSource));
      // O núcleo tem a cobertura dele, em `npm run cobertura`.
      if (!fonte.startsWith('app/')) continue;
      const conta = contas.get(fonte) ?? { total: 0, rodaram: 0, faltam: new Set<number>() };
      contas.set(fonte, conta);
      conta.total += 1;
      if (rodou[inicio + coluna]) conta.rodaram += 1;
      else conta.faltam.add(achado.originalLine + 1);
    }
    inicio += linha.length + 1;
  }
  return contas;
}

/** [3, 4, 5, 9] vira "3-5 9". */
function resumirLinhas(linhas: Set<number>) {
  const partes: [number, number][] = [];
  for (const n of [...linhas].sort((a, b) => a - b)) {
    const ultima = partes.at(-1);
    if (ultima && n <= ultima[1] + 1) ultima[1] = n;
    else partes.push([n, n]);
  }
  return partes.map(([a, b]) => (a === b ? String(a) : `${a}-${b}`)).join(' ');
}

const pasta = join(RAIZ, 'dist', 'cobertura');
await rm(pasta, { recursive: true, force: true });
const playwright = join(RAIZ, 'node_modules', 'playwright', 'cli.js');
const { status } = spawnSync(
  process.execPath,
  [playwright, 'test', '--project=chromium', ...process.argv.slice(2)],
  { cwd: RAIZ, stdio: 'inherit', env: { ...process.env, COBERTURA: 'sim' } },
);
if (status !== 0) process.exit(status ?? 1);

const arquivos = new Map<string, Promise<Arquivo>>();
for (const nome of await readdir(pasta)) {
  const medidas = JSON.parse(await readFile(join(pasta, nome), 'utf8')) as Medida[];
  for (const medida of medidas) {
    const pronto = basename(new URL(medida.url).pathname);
    if (!pronto.endsWith('.js')) continue;
    const arquivo = arquivos.get(pronto) ?? abrirArquivo(pronto);
    arquivos.set(pronto, arquivo);
    somar(await arquivo, medida);
  }
}

let total = 0;
let rodaram = 0;
const porcento = (parte: number, todo: number) => ((100 * parte) / todo).toFixed(1).padStart(5);
for (const arquivo of arquivos.values()) {
  const contas = [...voltarAoCodigo(await arquivo)].toSorted(([a], [b]) => a.localeCompare(b));
  for (const [fonte, conta] of contas) {
    total += conta.total;
    rodaram += conta.rodaram;
    const faltam = conta.faltam.size > 0 ? `  sem teste: ${resumirLinhas(conta.faltam)}` : '';
    console.log(`${porcento(conta.rodaram, conta.total)}%  ${fonte}${faltam}`);
  }
}
if (total === 0) throw new Error('Os testes passaram, mas nenhuma página foi medida.');
console.log(`${porcento(rodaram, total)}%  no navegador, de ${total} pedaços de código`);
if ((100 * rodaram) / total < MINIMO) {
  console.error(`Abaixo do mínimo, que é ${MINIMO}%.`);
  process.exitCode = 1;
}
