// @ts-check
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { CODIGO } from '../publico/jogo/regras.js';
import { limparCodigo } from '../publico/jogo/texto.js';
import { enderecoDaPagina } from './endereco.js';

/** O nome do jogo, como se escreve em HTML. */
const NOME = 'Turing &amp; Turning';

/** A raiz do site. O que está nela é público, e o que está fora não existe. */
const RAIZ = fileURLToPath(new URL('../publico', import.meta.url));

/**
 * `gzip` é para texto: fontes e imagens já vêm comprimidas. `dias` é por quanto tempo
 * o navegador nem pergunta se mudou: só para o que muda de nome quando muda.
 */
const TIPOS = Object.freeze({
  '.html': { tipo: 'text/html; charset=utf-8', gzip: true },
  '.js': { tipo: 'text/javascript; charset=utf-8', gzip: true },
  '.css': { tipo: 'text/css; charset=utf-8', gzip: true },
  '.svg': { tipo: 'image/svg+xml', gzip: true },
  '.txt': { tipo: 'text/plain; charset=utf-8', gzip: true },
  '.png': { tipo: 'image/png', gzip: false },
  '.woff2': { tipo: 'font/woff2', gzip: false, dias: 30 },
});

const CABECALHOS = Object.freeze({
  'content-security-policy': [
    "default-src 'self'",
    "img-src 'self' data:",
    // 'self' cobre ws:// da mesma origem só nos navegadores mais novos.
    "connect-src 'self' ws: wss:",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; '),
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
});

const comprimir = promisify(gzip);

/** O que já foi comprimido, para não repetir a conta. @type {Map<string, { versao: string, corpo: Promise<Buffer> }>} */
const comprimidos = new Map();

/**
 * @param {string} caminho o caminho da URL, já decodificado
 * @returns {string | null} o arquivo no disco, ou null se não é público
 */
export function localizar(caminho) {
  if (caminho.includes('\0')) return null;
  const arquivo = join(RAIZ, caminho === '/' ? 'index.html' : caminho);
  if (!arquivo.startsWith(RAIZ + sep) || !Object.hasOwn(TIPOS, extname(arquivo))) return null;
  return arquivo;
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {string | null} enderecoPublico
 */
export async function servir(req, res, enderecoPublico) {
  const responder = (/** @type {number} */ codigo, /** @type {string} */ texto) => {
    res.writeHead(codigo, { ...CABECALHOS, 'content-type': 'text/plain; charset=utf-8' });
    res.end(req.method === 'HEAD' ? undefined : texto);
  };
  if (req.method !== 'GET' && req.method !== 'HEAD') return responder(405, 'Método não aceito');

  let url;
  let caminho;
  try {
    url = new URL(req.url ?? '/', 'http://local');
    caminho = decodeURIComponent(url.pathname);
  } catch {
    return responder(400, 'Endereço inválido');
  }
  const arquivo = localizar(caminho);
  const info = arquivo ? await stat(arquivo).catch(() => null) : null;
  if (!arquivo || !info?.isFile()) return responder(404, 'Página não encontrada');

  /** @type {{ tipo: string, gzip: boolean, dias?: number }} */
  const { tipo, gzip: comprime, dias } = TIPOS[/** @type {keyof typeof TIPOS} */ (extname(arquivo))];
  let versao = `${info.size.toString(36)}-${Math.trunc(info.mtimeMs).toString(36)}`;
  let corpo;
  if (extname(arquivo) === '.html') {
    const pagina = await readFile(arquivo, 'utf8');
    corpo = Buffer.from(preencher(pagina, enderecoDaPagina(req, enderecoPublico), url));
    versao = createHash('sha256').update(corpo).digest('base64url').slice(0, 16);
  }

  // Fraca, porque a versão comprimida e a original têm a mesma.
  const etag = `W/"${versao}"`;
  const cabecalhos = {
    ...CABECALHOS,
    'content-type': tipo,
    'cache-control': dias ? `public, max-age=${dias * 24 * 60 * 60}` : 'no-cache',
    etag,
    ...(comprime && { vary: 'Accept-Encoding' }),
  };
  if (req.headers['if-none-match']?.includes(`"${versao}"`)) {
    res.writeHead(304, cabecalhos).end();
    return;
  }

  corpo ??= await readFile(arquivo);
  const menor = comprime && /\bgzip\b/.test(String(req.headers['accept-encoding']));
  if (menor) corpo = await comprimirUmaVez(arquivo, versao, corpo);
  res.writeHead(200, {
    ...cabecalhos,
    ...(menor && { 'content-encoding': 'gzip' }),
    'content-length': corpo.length,
  });
  res.end(req.method === 'HEAD' ? undefined : corpo);
}

/** @param {string} arquivo @param {string} versao @param {Buffer} corpo */
function comprimirUmaVez(arquivo, versao, corpo) {
  const pronto = comprimidos.get(arquivo);
  if (pronto?.versao === versao) return pronto.corpo;
  const novo = comprimir(corpo, { level: 9 });
  comprimidos.set(arquivo, { versao, corpo: novo });
  return novo;
}

/**
 * Os apps de mensagem só mostram a prévia do convite com o endereço completo, e
 * leem a página sem rodar o JavaScript dela.
 *
 * @param {string} pagina
 * @param {string} endereco
 * @param {URL} url
 */
function preencher(pagina, endereco, url) {
  const sala = limparCodigo(url.searchParams.get('sala'));
  const convite = sala.length === CODIGO.tamanho;
  return pagina
    .replaceAll('{{endereco}}', endereco)
    .replaceAll('{{titulo}}', convite ? `Entre na sala ${sala} do ${NOME}` : NOME)
    .replaceAll('{{caminho}}', convite ? `/?sala=${sala}` : '/');
}
