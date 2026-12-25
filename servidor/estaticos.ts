import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { CODIGO } from '../jogo/regras.ts';
import { limparCodigo } from '../jogo/texto.ts';
import { enderecoDaPagina } from './endereco.ts';

/** O nome do jogo, como se escreve em HTML. */
const NOME = 'Turing &amp; Turning';

/** Onde o build deixa o site. O caminho vale daqui e também de dist/servidor.js. */
const PASTA = fileURLToPath(new URL('../dist/site', import.meta.url));

const PAGINA = '/index.html';

const TIPOS: Readonly<Record<string, string>> = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.bin': 'application/octet-stream',
});

/** As versões comprimidas que o build deixa ao lado do original, da melhor para a pior. */
const COMPRESSOES = Object.freeze([
  { nome: 'br', fim: '.br' },
  { nome: 'gzip', fim: '.gz' },
]);

const CABECALHOS = Object.freeze({
  'content-security-policy': [
    "default-src 'self'",
    "img-src 'self' data:",
    // 'self' cobre ws:// da mesma origem só nos navegadores mais novos.
    "connect-src 'self' ws: wss:",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ],
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
});

const comprimir = promisify(gzip);

interface Arquivo {
  tipo: string;
  corpo: Buffer;
  /** O corpo comprimido, por nome de compressão. */
  menores: ReadonlyMap<string, Buffer>;
  versao: string;
  /** O nome muda quando o conteúdo muda: o navegador nem precisa perguntar de novo. */
  eterno: boolean;
}

/**
 * O site inteiro, na memória. São uns 4 MB, quase tudo do vocabulário, e assim nenhum
 * endereço que chega pela rede vira caminho de arquivo: o que não estava na pasta não
 * existe.
 */
export class Site {
  readonly #pasta: string;
  readonly #recarrega: boolean;
  #arquivos: ReadonlyMap<string, Arquivo> = new Map();
  #cabecalhos: Readonly<Record<string, string>> = {};

  private constructor(pasta: string, recarrega: boolean) {
    this.#pasta = pasta;
    this.#recarrega = recarrega;
  }

  /** @param opcoes.recarrega lê a pasta de novo a cada visita, para quem está mexendo no site */
  static async abrir({ pasta = PASTA, recarrega = false } = {}) {
    const site = new Site(pasta, recarrega);
    await site.#ler();
    return site;
  }

  async #ler() {
    const nomes = await listar(this.#pasta);
    const corpos = await Promise.all(nomes.map((nome) => readFile(join(this.#pasta, nome))));
    const porNome = new Map(nomes.map((nome, i) => [nome, corpos[i]]));
    const arquivos = new Map<string, Arquivo>();
    for (const [nome, corpo] of porNome) {
      const tipo = TIPOS[extname(nome)];
      if (!tipo) continue;
      const menores = new Map<string, Buffer>();
      for (const { nome: compressao, fim } of COMPRESSOES) {
        const menor = porNome.get(nome + fim);
        if (menor) menores.set(compressao, menor);
      }
      const eterno = nome.startsWith('ativos/');
      arquivos.set(`/${nome}`, { tipo, corpo, menores, versao: resumir(corpo), eterno });
    }
    const pagina = arquivos.get(PAGINA);
    if (!pagina) throw new Error(`Não há site em ${this.#pasta}. Rode npm run build.`);
    this.#arquivos = arquivos;
    this.#cabecalhos = montarCabecalhos(String(pagina.corpo));
  }

  /** Se um arquivo é desta versão do site. */
  tem(caminho: string) {
    return this.#arquivos.has(caminho);
  }

  async servir(req: IncomingMessage, res: ServerResponse, enderecoPublico: string | null) {
    const responder = (codigo: number, texto: string) => {
      res.writeHead(codigo, { ...this.#cabecalhos, 'content-type': TIPOS['.txt'] });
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
    if (caminho === '/') caminho = PAGINA;
    if (this.#recarrega && caminho === PAGINA) await this.#ler();
    let arquivo = this.#arquivos.get(caminho);
    if (!arquivo) return responder(404, 'Página não encontrada');
    if (caminho === PAGINA) {
      arquivo = await preencher(arquivo, enderecoDaPagina(req, enderecoPublico), url);
    }

    const { tipo, menores, versao, eterno } = arquivo;
    const cabecalhos = {
      ...this.#cabecalhos,
      'content-type': tipo,
      'cache-control': eterno ? 'public, max-age=31536000, immutable' : 'no-cache',
      // Fraca, porque a versão comprimida e a original têm a mesma.
      etag: `W/"${versao}"`,
      ...(menores.size > 0 && { vary: 'Accept-Encoding' }),
    };
    if (req.headers['if-none-match']?.includes(`"${versao}"`)) {
      res.writeHead(304, cabecalhos).end();
      return;
    }
    const aceitas = (req.headers['accept-encoding'] ?? '').split(/[\s,;]+/);
    const compressao = [...menores.keys()].find((nome) => aceitas.includes(nome));
    const corpo = compressao ? (menores.get(compressao) as Buffer) : arquivo.corpo;
    res.writeHead(200, {
      ...cabecalhos,
      ...(compressao && { 'content-encoding': compressao }),
      'content-length': corpo.length,
    });
    res.end(req.method === 'HEAD' ? undefined : corpo);
  }
}

const resumir = (corpo: Buffer) =>
  createHash('sha256').update(corpo).digest('base64url').slice(0, 16);

async function listar(pasta: string) {
  const itens = await readdir(pasta, { recursive: true, withFileTypes: true }).catch(() => []);
  return itens
    .filter((item) => item.isFile())
    .map((item) => relative(pasta, join(item.parentPath, item.name)).replaceAll('\\', '/'));
}

/** O único script dentro da página é o do tema, e só ele passa, pela impressão digital. */
function montarCabecalhos(pagina: string) {
  const dentro = [...pagina.matchAll(/<script>([^]*?)<\/script>/g)].map(
    ([, codigo]) => `'sha256-${createHash('sha256').update(codigo).digest('base64')}'`,
  );
  const politica = [
    ...CABECALHOS['content-security-policy'],
    ["script-src 'self'", ...dentro].join(' '),
  ];
  return { ...CABECALHOS, 'content-security-policy': politica.join('; ') };
}

/**
 * Os apps de mensagem só mostram a prévia do convite com o endereço completo, e
 * leem a página sem rodar o JavaScript dela.
 */
async function preencher(pagina: Arquivo, endereco: string, url: URL): Promise<Arquivo> {
  const sala = limparCodigo(url.searchParams.get('sala'));
  const convite = sala.length === CODIGO.tamanho;
  const texto = String(pagina.corpo)
    .replaceAll('{{endereco}}', endereco)
    .replaceAll('{{titulo}}', convite ? `Entre na sala ${sala} do ${NOME}` : NOME)
    .replaceAll('{{caminho}}', convite ? `/?sala=${sala}` : '/');
  const corpo = Buffer.from(texto);
  const menores = new Map([['gzip', await comprimir(corpo)]]);
  return { ...pagina, corpo, menores, versao: resumir(corpo) };
}
