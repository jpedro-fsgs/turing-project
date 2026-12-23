// @ts-check
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** A raiz do site. O que está nela é público, e o que está fora não existe. */
const RAIZ = fileURLToPath(new URL('../publico', import.meta.url));

const TIPOS = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
});

const CABECALHOS = Object.freeze({
  'content-security-policy': [
    "default-src 'self'",
    "style-src 'self' https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com',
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
 */
export async function servir(req, res) {
  const responder = (/** @type {number} */ codigo, /** @type {string} */ texto) => {
    res.writeHead(codigo, { ...CABECALHOS, 'content-type': 'text/plain; charset=utf-8' });
    res.end(req.method === 'HEAD' ? undefined : texto);
  };
  if (req.method !== 'GET' && req.method !== 'HEAD') return responder(405, 'Método não aceito');

  let caminho;
  try {
    caminho = decodeURIComponent(new URL(req.url ?? '/', 'http://local').pathname);
  } catch {
    return responder(400, 'Endereço inválido');
  }
  const arquivo = localizar(caminho);
  const info = arquivo ? await stat(arquivo).catch(() => null) : null;
  if (!arquivo || !info?.isFile()) return responder(404, 'Página não encontrada');

  const etag = `"${info.size.toString(36)}-${Math.trunc(info.mtimeMs).toString(36)}"`;
  const cabecalhos = {
    ...CABECALHOS,
    'content-type': TIPOS[/** @type {keyof typeof TIPOS} */ (extname(arquivo))],
    'cache-control': 'no-cache',
    etag,
  };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, cabecalhos).end();
    return;
  }
  res.writeHead(200, { ...cabecalhos, 'content-length': info.size });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  createReadStream(arquivo)
    .on('error', () => res.destroy())
    .pipe(res);
}
