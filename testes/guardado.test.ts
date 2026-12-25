// O service worker sem navegador: o que ele guarda, o que apaga e de onde responde.
import assert from 'node:assert/strict';
import test from 'node:test';
import { compileFunction } from 'node:vm';
import { montarGuarda } from '../ferramentas/construir.ts';
import { existe } from './apoio.ts';

const ESCOPO = 'https://jogo.exemplo/turing/';
const completo = (pedido: string | Request) =>
  new URL(typeof pedido === 'string' ? pedido : pedido.url, ESCOPO).href;
const curto = (url: string) => url.replace(ESCOPO, '') || './';

/** O bastante da memória de respostas do navegador. */
class Guardados {
  readonly #caches = new Map<string, Map<string, Response>>();

  open(nome: string) {
    const itens = this.#caches.get(nome) ?? new Map<string, Response>();
    this.#caches.set(nome, itens);
    return Promise.resolve({
      match: (pedido: string) => Promise.resolve(itens.get(completo(pedido))?.clone()),
      put(pedido: string, resposta: Response) {
        itens.set(completo(pedido), resposta);
        return Promise.resolve();
      },
    });
  }
  match(pedido: string | Request) {
    const itens = [...this.#caches.values()].find((c) => c.has(completo(pedido)));
    return Promise.resolve(itens?.get(completo(pedido))?.clone());
  }
  keys() {
    return Promise.resolve([...this.#caches.keys()]);
  }
  delete(nome: string) {
    return Promise.resolve(this.#caches.delete(nome));
  }

  /** O que há em cada um. */
  get dentro() {
    return Object.fromEntries(
      [...this.#caches].map(([nome, itens]) => [nome, [...itens.keys()].map(curto).toSorted()]),
    );
  }
}

type Rede = (caminho: string) => Response | Promise<Response>;

/** Uma versão do site, com o service worker dela rodando. */
async function ligar({
  js = '1',
  pagina = 'página 1',
  guardados = new Guardados(),
  rede = (caminho) => new Response(`da rede: ${caminho}`),
}: { js?: string; pagina?: string; guardados?: Guardados; rede?: Rede } = {}) {
  const pacote = new Map([
    ['index.html', pagina],
    ['app.webmanifest', '{}'],
    ['img/favicon.svg', '<svg/>'],
    ['img/previa.png', 'só para os apps de mensagem'],
    ['licencas.txt', 'MIT'],
    [`ativos/principal-${js}.js`, `página ${js}`],
    ['ativos/tudo-1.css', 'estilo'],
    [`ativos/treino-${js}.js`, `treino ${js}`],
    ['ativos/vocabulario-1.bin', 'tokens'],
  ]);
  const deCara = [`ativos/principal-${js}.js`, 'ativos/tudo-1.css'];
  const codigo = new TextDecoder().decode(await montarGuarda(pacote, deCara, true));

  const ouvintes = new Map<string, (evento: object) => void>();
  const pedidos: string[] = [];
  const prazos: (() => void)[] = [];
  const self = {
    registration: { scope: ESCOPO },
    clients: { claim: () => Promise.resolve() },
    addEventListener: (nome: string, ouvir: (evento: object) => void) => ouvintes.set(nome, ouvir),
  };
  const fetch = async (pedido: string | Request, { cache = '' } = {}) => {
    const caminho = curto(completo(pedido));
    pedidos.push(`${caminho} ${cache}`.trim());
    return rede(caminho);
  };
  const setTimeout = (tarefa: (valor: unknown) => void, _: number, valor: unknown) =>
    prazos.push(() => tarefa(valor));
  const rodar = compileFunction(codigo, ['self', 'caches', 'fetch', 'setTimeout']) as (
    ...globais: unknown[]
  ) => void;
  rodar(self, guardados, fetch, setTimeout);

  /** Dispara um evento e espera o que ele deixou por fazer. */
  const avisar = async (nome: string, dados: object = {}) => {
    const esperas: Promise<unknown>[] = [];
    existe(ouvintes.get(nome))({ ...dados, waitUntil: (p: Promise<unknown>) => esperas.push(p) });
    await Promise.all(esperas);
  };
  /** Faz um pedido, e devolve o texto da resposta. Null se o service worker nem se meteu. */
  const pedir = (caminho: string, dados: object = {}, adiantada?: Response) => {
    let resposta: Promise<Response> | null = null;
    const evento = {
      request: { method: 'GET', mode: 'cors', url: completo(caminho), ...dados },
      preloadResponse: Promise.resolve(adiantada),
      waitUntil() {},
      respondWith: (r: Promise<Response>) => (resposta = r),
    };
    existe(ouvintes.get('fetch'))(evento);
    return (resposta as Promise<Response> | null)?.then((r) => r.text()) ?? null;
  };
  return {
    guardados,
    pedidos,
    prazos,
    avisar,
    pedir,
    abrir: (caminho = './', adiantada?: Response) =>
      pedir(caminho, { mode: 'navigate' }, adiantada),
  };
}

const CASCO = [
  './',
  'app.webmanifest',
  'ativos/principal-1.js',
  'ativos/tudo-1.css',
  'img/favicon.svg',
];
const TREINO = ['ativos/treino-1.js', 'ativos/vocabulario-1.bin'];

test('guarda o que a página usa para abrir, e o treino só quando a página pede', async () => {
  const { guardados, pedidos, avisar } = await ligar();
  await avisar('install');
  const [[nome, casco]] = Object.entries(guardados.dentro);
  assert.match(nome, /^turing https:\/\/jogo\.exemplo\/turing\/ \S{12}$/);
  assert.deepEqual(casco, CASCO);
  // O que não muda de nome é conferido no servidor. O resto a página acabou de baixar.
  assert.deepEqual(pedidos.toSorted(), [
    './ no-cache',
    'app.webmanifest no-cache',
    'ativos/principal-1.js default',
    'ativos/tudo-1.css default',
    'img/favicon.svg no-cache',
  ]);

  await avisar('message', { data: 'outra coisa' });
  assert.deepEqual(guardados.dentro[nome], CASCO);
  await avisar('message', { data: 'guardar-treino' });
  assert.deepEqual(guardados.dentro[nome], [...CASCO, ...TREINO].toSorted());
  const quantos = pedidos.length;
  await avisar('message', { data: 'guardar-treino' });
  assert.equal(pedidos.length, quantos);
});

test('a versão nova aproveita o que não mudou, leva o treino e apaga só a velha', async () => {
  const guardados = new Guardados();
  const deOutros = ['fotos', 'turing https://jogo.exemplo/outra-pasta/ aaaaaaaaaaaa'];
  for (const nome of deOutros) await guardados.open(nome);
  const velha = await ligar({ guardados });
  await velha.avisar('install');
  await velha.avisar('activate');
  await velha.avisar('message', { data: 'guardar-treino' });

  const nova = await ligar({ js: '2', guardados });
  await nova.avisar('install');
  assert.deepEqual(nova.pedidos.toSorted(), [
    './ no-cache',
    'app.webmanifest no-cache',
    'ativos/principal-2.js default',
    'ativos/treino-2.js default',
    'img/favicon.svg no-cache',
  ]);
  // Até a página velha fechar, as duas convivem.
  assert.equal(Object.keys(guardados.dentro).length, 4);
  await nova.avisar('activate');
  const { [deOutros[0]]: _, [deOutros[1]]: __, ...nossos } = guardados.dentro;
  assert.equal(Object.keys(guardados.dentro).length, 3);
  assert.deepEqual(Object.values(nossos), [
    [
      './',
      'app.webmanifest',
      'ativos/principal-2.js',
      'ativos/treino-2.js',
      'ativos/tudo-1.css',
      'ativos/vocabulario-1.bin',
      'img/favicon.svg',
    ],
  ]);
});

test('o nome da versão só muda com o que está guardado nela', async () => {
  const nomeDe = async (opcoes = {}) => {
    const { guardados, avisar } = await ligar(opcoes);
    await avisar('install');
    return Object.keys(guardados.dentro)[0];
  };
  const [um, igual, outraPagina, outroScript] = await Promise.all([
    nomeDe(),
    nomeDe(),
    nomeDe({ pagina: 'página 2' }),
    nomeDe({ js: '2' }),
  ]);
  assert.equal(um, igual);
  assert.equal(new Set([um, outraPagina, outroScript]).size, 3);
});

test('se um arquivo não vem, a versão não entra pela metade', async () => {
  const { avisar } = await ligar({
    rede: (caminho) => new Response('', { status: caminho.endsWith('.css') ? 404 : 200 }),
  });
  await assert.rejects(avisar('install'), /tudo-1\.css: 404/);
});

test('a página vem da rede, e a guardada fica para quando a rede falha', async () => {
  let rede: Rede = () => new Response('guardada');
  const { avisar, abrir, prazos } = await ligar({ rede: (caminho) => rede(caminho) });
  rede = () => Promise.reject(new TypeError('sem rede'));
  await assert.rejects(abrir() as Promise<string>, /sem rede/, 'nada guardado ainda');

  rede = () => new Response('guardada');
  await avisar('install');
  rede = (caminho) => new Response(`nova ${caminho}`);
  assert.equal(await abrir('?sala=ABCDE'), 'nova ?sala=ABCDE');
  // Página que não existe é resposta do servidor. Servidor fora do ar, não.
  rede = () => new Response('não há', { status: 404 });
  assert.equal(await abrir(), 'não há');
  rede = () => new Response('Bad Gateway', { status: 502 });
  assert.equal(await abrir(), 'guardada');
  rede = () => Promise.reject(new TypeError('sem rede'));
  assert.equal(await abrir('?sala=ABCDE'), 'guardada');
  assert.equal(await abrir('./', Response.error()), 'guardada', 'o jeito do Firefox');

  // Uma rede que não anda: vale a guardada quando o prazo acaba, e não antes.
  rede = () => new Promise(() => {});
  prazos.length = 0;
  let abriu = false;
  const pagina = (abrir() as Promise<string>).then((texto) => {
    abriu = true;
    return texto;
  });
  await new Promise(setImmediate);
  assert.equal(abriu, false);
  prazos[0]();
  assert.equal(await pagina, 'guardada');
});

test('a página que o navegador já tinha pedido é aproveitada', async () => {
  const { avisar, pedidos, abrir } = await ligar();
  await avisar('install');
  pedidos.length = 0;
  assert.equal(await abrir('./', new Response('adiantada')), 'adiantada');
  assert.deepEqual(pedidos, []);
  assert.equal(await abrir(), 'da rede: ./');
});

test('responde com o guardado o que é do jogo, e não se mete no resto', async () => {
  const { avisar, pedidos, pedir, abrir } = await ligar({
    rede: (caminho) => new Response(`da rede: ${caminho}`),
  });
  await avisar('install');
  pedidos.length = 0;
  assert.equal(await pedir('ativos/principal-1.js'), 'da rede: ativos/principal-1.js');
  assert.deepEqual(pedidos, []);
  // O estado do servidor e o que a página não guarda vêm sempre da rede.
  await pedir('saude');
  await pedir('img/previa.png');
  assert.deepEqual(pedidos, ['saude', 'img/previa.png']);

  assert.equal(pedir('ativos/principal-1.js', { method: 'POST' }), null);
  assert.equal(pedir('https://jogo.exemplo/outra-pasta/'), null);
  assert.equal(pedir('https://outro.exemplo/turing/'), null);
  assert.equal(abrir('saude'), null);
  assert.equal(abrir('licencas.txt'), null);
});
