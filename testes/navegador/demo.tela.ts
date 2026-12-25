// A página só com o treino, na moldura em que o claude.ai a mostra: fechada, sem endereço
// próprio, sem onde guardar coisas e só com os arquivos dela.
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { test as base } from 'playwright/test';
import { construirDemo } from '../../ferramentas/construir.ts';
import { CELULAR, jogarNaPagina } from './jogadas.ts';
import { expect, vigiar } from './mesa.ts';
import type { AddressInfo } from 'node:net';
import type { BrowserContextOptions, Page } from 'playwright/test';

const TIPOS: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

interface Moldura {
  /** Abre a página. A casa é o que o claude.ai põe nela antes. */
  abrir: (opcoes?: BrowserContextOptions, casa?: () => void) => Promise<Page>;
  /** O que deu errado nas páginas. Tem de acabar vazio. */
  problemas: string[];
}

const test = base.extend<Moldura, { endereco: string }>({
  endereco: [
    // oxlint-disable-next-line no-empty-pattern
    async ({}, usar) => {
      const pasta = await mkdtemp(join(tmpdir(), 'turing-demo-'));
      await construirDemo({ destino: pasta });
      const servidor = createServer((pedido, resposta) => {
        const nome = pedido.url?.slice(1) || 'index.html';
        const daqui = `http://${pedido.headers.host}`;
        const moldura = [
          'sandbox allow-scripts allow-forms',
          "default-src 'none'",
          ...['script', 'style'].map((tipo) => `${tipo}-src 'unsafe-inline' ${daqui}`),
          ...['font', 'img', 'connect'].map((tipo) => `${tipo}-src data: ${daqui}`),
        ];
        readFile(join(pasta, nome)).then(
          (corpo) =>
            resposta
              .writeHead(200, {
                'access-control-allow-origin': '*',
                'content-security-policy': moldura.join('; '),
                'content-type': TIPOS[extname(nome)],
              })
              .end(corpo),
          () => resposta.writeHead(404).end(),
        );
      });
      await new Promise<void>((pronto) => servidor.listen(0, 'localhost', pronto));
      await usar(`http://localhost:${(servidor.address() as AddressInfo).port}/`);
      servidor.close();
      await rm(pasta, { recursive: true });
    },
    { scope: 'worker' },
  ],
  // oxlint-disable-next-line no-empty-pattern
  problemas: async ({}, usar) => {
    const problemas: string[] = [];
    await usar(problemas);
    expect(problemas).toEqual([]);
  },
  abrir: async ({ browser, endereco, problemas }, usar) => {
    const contextos: { close(): Promise<void> }[] = [];
    await usar(async (opcoes = {}, casa) => {
      const contexto = await browser.newContext(opcoes);
      contextos.push(contexto);
      const aba = await contexto.newPage();
      vigiar(aba, endereco, problemas);
      await aba.clock.install();
      if (casa) await aba.addInitScript(casa);
      await aba.goto(endereco);
      return aba;
    });
    for (const contexto of contextos) await contexto.close();
  },
});

/**
 * O claude.ai de mentira, que responde sempre o mesmo e anota o que lhe pediram. Roda
 * dentro da página, antes dela.
 */
function comClaude() {
  const pedidos: string[] = [];
  const falhas: Record<string, string> = {};
  const falhar = (qual: string) => {
    if (falhas[qual]) throw Object.assign(new Error(qual), { code: falhas[qual] });
  };
  const responder = (texto: string) => {
    if (texto.includes('"mensagens"')) {
      const mensagens = [1, 2, 3, 4].map((personagem) => ({
        personagem,
        mensagem: `elenco 555 ${personagem}`,
        deixar_incompleta: false,
      }));
      return { mensagens };
    }
    if (texto.includes('"voto"')) return { voto: 'ninguém que esteja aqui' };
    return { plano: 'parecer gente', mensagem: 'claude 777', deixar_incompleta: false };
  };
  const sample = (texto: string) => {
    pedidos.push(texto);
    falhar('licenca');
    return Promise.resolve({ text: 'pronto' });
  };
  sample.json = async (texto: string) => {
    pedidos.push(texto);
    await Promise.resolve();
    falhar('json');
    return responder(texto);
  };
  Object.assign(window, { claude: { use: () => Promise.resolve(sample) }, pedidos, falhas });
}
/** O que a página pediu ao Claude até aqui. */
const pedidos = (aba: Page) =>
  aba.evaluate(() => (window as unknown as { pedidos: string[] }).pedidos);
const falhar = (aba: Page, qual: 'licenca' | 'json', codigo: string) =>
  aba.evaluate(
    ([q, c]) => void ((window as unknown as { falhas: Record<string, string> }).falhas[q] = c),
    [qual, codigo],
  );

async function treinar(aba: Page) {
  await aba.getByLabel('Seu apelido').fill('Ana');
  await aba.getByRole('button', { name: 'Começar treino' }).click();
  await jogarNaPagina(aba);
}
const conversa = (aba: Page) => aba.locator('.conversa, .cartas').first();

test('sem servidor nenhum, a página treina com frases prontas', async ({ abrir }) => {
  const aba = await abrir(CELULAR);
  expect(await aba.evaluate(() => origin)).toBe('null');
  await expect(aba).toHaveTitle('Turing & Turning');
  await expect(aba.getByRole('heading', { level: 1 })).toHaveText('turing & turning.');
  await expect(aba.getByText('sem modelo de linguagem')).toBeVisible();
  await treinar(aba);
});

test('com a licença da pessoa, quem joga como IA é o Claude', async ({ abrir }) => {
  const aba = await abrir({}, comClaude);
  await expect(aba.getByText('A IA é o Claude, pelo seu plano')).toBeVisible();
  // Abrir a página não gasta nada do plano de ninguém.
  expect(await pedidos(aba)).toEqual([]);
  await treinar(aba);
  await expect(conversa(aba)).toContainText('777');
  await expect(conversa(aba)).toContainText('555');
  const [licenca, ...outros] = await pedidos(aba);
  expect(licenca).toBe('Responda só com a palavra "pronto".');
  // Quem joga pela IA lê o que a pessoa disse, sem saber que é dela.
  expect(outros.some((texto) => texto.includes('sou a ana'))).toBe(true);
  expect(outros.join()).not.toMatch(/\bAna\b/);
});

test('sem a licença, a página joga com frases prontas e não pergunta de novo', async ({
  abrir,
}) => {
  const aba = await abrir({}, comClaude);
  await falhar(aba, 'licenca', 'not_granted');
  await treinar(aba);
  await expect(conversa(aba)).not.toContainText(/555|777/);
  expect(await pedidos(aba)).toHaveLength(1);
});

test('se o plano acaba no meio, a partida segue com frases prontas', async ({ abrir }) => {
  const aba = await abrir({}, comClaude);
  await falhar(aba, 'json', 'rate_limited');
  await treinar(aba);
  await expect(conversa(aba)).not.toContainText(/555|777/);
  // A licença, a IA e o elenco: depois da primeira recusa, mais ninguém insiste.
  expect((await pedidos(aba)).length).toBeLessThanOrEqual(3);
});

test('a página acompanha o tema do claude.ai e, sem ele, o do sistema', async ({ abrir }) => {
  const aba = await abrir({ colorScheme: 'light' });
  const raiz = aba.locator('html');
  const vestir = (tema: string) =>
    raiz.evaluate((elemento, t) => elemento.setAttribute('data-theme', t), tema);
  await expect(raiz).toHaveAttribute('data-theme', 'claro');
  await aba.emulateMedia({ colorScheme: 'dark' });
  await expect(raiz).toHaveAttribute('data-theme', 'escuro');
  await vestir('light');
  await expect(raiz).toHaveAttribute('data-theme', 'claro');
  await vestir('dark');
  await expect(raiz).toHaveAttribute('data-theme', 'escuro');
  // Quem escolheu um tema no claude.ai não muda com o do sistema.
  await aba.emulateMedia({ colorScheme: 'light' });
  await expect(raiz).toHaveAttribute('data-theme', 'escuro');
});

test('quando a página muda de versão, o apelido que se digitava volta', async ({ abrir }) => {
  const aba = await abrir({}, () => {
    const hot = {
      snapshot: (tirar: () => unknown) => Object.assign(window, { tirar }),
      ready: (comecar: (guardado: unknown) => void) => Object.assign(window, { comecar }),
    };
    Object.assign(window, { claude: { use: () => Promise.resolve(null), hot } });
  });
  type Janela = { tirar: () => unknown; comecar: (guardado: unknown) => void };
  const apelido = aba.getByLabel('Seu apelido');
  await expect(apelido).toBeHidden();
  await aba.evaluate(() => (window as unknown as Janela).comecar({ nome: 'Beto' }));
  await expect(apelido).toHaveValue('Beto');
  await apelido.fill('Beto e Ana');
  const guardado = await aba.evaluate(() => (window as unknown as Janela).tirar());
  expect(guardado).toEqual({ nome: 'Beto e Ana' });
});

test('se o vocabulário não chega, a página diz, e tentar de novo resolve', async ({
  abrir,
  problemas,
}) => {
  const aba = await abrir();
  // O que já veio ao abrir não conta: aqui a página começa outra vez, sem rede para ele.
  await aba.route('**/vocabulario-*.json', (rota) => rota.abort());
  await aba.reload();
  await aba.getByLabel('Seu apelido').fill('Ana');
  await aba.getByRole('button', { name: 'Começar treino' }).click();
  await expect(aba.getByText('O servidor não respondeu')).toBeVisible();
  // O navegador também reclama do que não veio.
  problemas.length = 0;
  await aba.unroute('**/vocabulario-*.json');
  await treinar(aba);
});
