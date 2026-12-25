/**
 * O service worker: deixa o jogo guardado no aparelho, para ele abrir sem internet. O
 * build troca as listas pelos arquivos de cada versão.
 */
import { GUARDAR_TREINO } from './recado.ts';

declare const self: ServiceWorkerGlobalScope;

/** O que a página usa para abrir. */
declare const CASCO: readonly string[];
/** O que o treino usa para rodar sem servidor. Pesa bem mais que o casco. */
declare const TREINO: readonly string[];
declare const VERSAO: string;

const PAGINA = './';
/** Outra coisa no mesmo endereço, ou outro jogo em outra pasta, tem os seus guardados. */
const NOSSOS = `turing ${self.registration.scope} `;
const CACHE = NOSSOS + VERSAO;
/** Quanto esperar pela rede antes de abrir a página guardada, em ms. */
const PACIENCIA = 3_000;

/** Um guardado de qualquer versão: o nome de quase tudo muda com o conteúdo. */
const procurar = (pedido: RequestInfo) => caches.match(pedido, { ignoreVary: true });

self.addEventListener('install', (e) => e.waitUntil(instalar()));
self.addEventListener('activate', (e) => e.waitUntil(assumir()));
self.addEventListener('message', (e) => {
  if (e.data === GUARDAR_TREINO) e.waitUntil(guardar(TREINO));
});
self.addEventListener('fetch', (e) => {
  const { method, mode, url } = e.request;
  if (method !== 'GET' || !url.startsWith(self.registration.scope)) return;
  if (mode !== 'navigate') e.respondWith(buscar(e.request));
  else if (url.replace(/[?#].*/, '') === self.registration.scope) e.respondWith(abrirPagina(e));
});

async function instalar() {
  // Quem já treinava sem internet continua podendo na versão nova.
  const treinava = await Promise.all(TREINO.map(procurar));
  await guardar(treinava.some(Boolean) ? [...CASCO, ...TREINO] : CASCO);
}

/** Só acontece quando nenhuma página da versão anterior está aberta. */
async function assumir() {
  const nomes = await caches.keys();
  const velhos = nomes.filter((nome) => nome.startsWith(NOSSOS) && nome !== CACHE);
  await Promise.all(velhos.map((nome) => caches.delete(nome)));
  // Sem isto, o navegador só pediria a página depois de acordar este arquivo.
  await self.registration.navigationPreload?.enable();
  await self.clients.claim();
}

async function guardar(caminhos: readonly string[]) {
  const cache = await caches.open(CACHE);
  await Promise.all(
    caminhos.map(async (caminho) => {
      if (await cache.match(caminho)) return;
      // Em ativos/ o nome muda com o conteúdo: o que outra versão guardou serve igual.
      const eterno = caminho.startsWith('ativos/');
      const pronta = eterno ? await procurar(caminho) : undefined;
      const resposta = pronta ?? (await fetch(caminho, { cache: eterno ? 'default' : 'no-cache' }));
      if (!resposta.ok) throw new Error(`${caminho}: ${resposta.status}`);
      await cache.put(caminho, resposta);
    }),
  );
}

async function buscar(pedido: Request) {
  return (await procurar(pedido)) ?? fetch(pedido);
}

/**
 * Primeiro a rede, porque a página precisa ser da mesma versão que o servidor. Sem rede,
 * ou com uma que não anda, abre a guardada.
 */
async function abrirPagina(e: FetchEvent) {
  const pedida = pedirPagina(e);
  // Mesmo que a guardada abra antes, o pedido segue até o fim.
  e.waitUntil(pedida.catch(() => {}));
  const guardada = await caches.open(CACHE).then((cache) => cache.match(PAGINA));
  if (!guardada) return pedida;
  const daRede = pedida.then(
    // Com o servidor fora do ar, quem responde é o proxy. Sem nada do outro lado, o
    // Firefox entrega uma resposta de erro, em vez de recusar o pedido adiantado.
    (resposta) => (resposta.status >= 500 || resposta.type === 'error' ? guardada : resposta),
    () => guardada,
  );
  const cansou = new Promise<Response>((resolver) => {
    setTimeout(resolver, PACIENCIA, guardada);
  });
  return Promise.race([daRede, cansou]);
}

async function pedirPagina(e: FetchEvent) {
  const adiantada = (await e.preloadResponse) as Response | undefined;
  return adiantada ?? fetch(e.request);
}
