// O jogo na tela inicial do celular: instalar, abrir sem internet, e o que só um
// aplicativo faz.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { RAIZ, listar, montarGuarda } from '../../ferramentas/construir.ts';
import { existe } from '../apoio.ts';
import {
  CELULAR,
  NO_SAFARI,
  PELA_TELA_INICIAL,
  campo,
  dizer,
  envelhecer,
  jogar,
  oferecerInstalacao,
  votar,
} from './jogadas.ts';
import { expect, pararRelogio, test } from './mesa.ts';
import type { AddressInfo } from 'node:net';
import type { Locator, Page } from 'playwright/test';

/** O service worker só roda no navegador de quem pede. */
const COM_GUARDA = { ...CELULAR, serviceWorkers: 'allow' } as const;

const botao = (aba: Page, name: string) => aba.getByRole('button', { name, exact: true });
/** No celular, o que encerra fica na gaveta, e pergunta antes. */
async function encerrar(aba: Page, name: string) {
  await botao(aba, 'Abrir menu').click();
  await botao(aba, name).click();
  const pergunta = aba.getByRole('dialog');
  const texto = await pergunta.innerText();
  await pergunta.getByRole('button', { name }).click();
  return texto;
}
const aviso = (aba: Page, titulo: string) =>
  aba.locator('.av-alerta').filter({ has: aba.getByText(titulo, { exact: true }) });

/** Os nomes do que está guardado no aparelho, sem a parte que muda a cada versão. */
const guardados = (aba: Page) =>
  aba.evaluate(async () => {
    const nomes = await caches.keys();
    const pedidos = nomes.map(async (nome) => (await caches.open(nome)).keys());
    return (await Promise.all(pedidos))
      .flat()
      .map(({ url }) => url.replace(/.*\/|-\w{8}(?=\.)/g, ''));
  });
const esperarGuardar = (aba: Page, nome: string) =>
  expect.poll(() => guardados(aba)).toContain(nome);

/** No treino do aparelho, o relógio é o da página. Anda até aparecer uma coisa. */
const andarAte = (aba: Page, coisa: Locator) =>
  expect(async () => {
    if (await coisa.isVisible()) return;
    await aba.clock.runFor(1_000);
    throw new Error('ainda não');
  }).toPass({ intervals: [0], timeout: 20_000 });

/** Uma rodada inteira do treino que roda na página. */
async function treinar(aba: Page) {
  await aba.getByLabel('Seu apelido').fill('Ana');
  await botao(aba, 'Treinar sozinho').click();
  await expect(aba.getByRole('contentinfo')).toContainText('neste aparelho');
  for (const texto of ['sou a ana', 'e ainda sou']) {
    await andarAte(aba, campo(aba).and(aba.locator(':placeholder-shown:not([readonly])')));
    await campo(aba).fill(texto);
    await campo(aba).press('Enter');
  }
  const cartas = aba.getByRole('radio');
  await andarAte(aba, cartas.first());
  await expect(cartas).toHaveCount(5);
  await cartas.first().check();
  await votar(aba).click();
  await andarAte(aba, botao(aba, 'Continuar'));
  await expect(aba.locator('.conversa, .cartas').first()).toContainText('sou a ana');
}

test('instalado, o jogo abre e treina sem internet', async ({ mesa }) => {
  const aba = await mesa.abrir('', COM_GUARDA, PELA_TELA_INICIAL);
  await esperarGuardar(aba, 'vocabulario.bin');
  await mesa.fecharAba(aba);
  await aba.context().setOffline(true);
  await mesa.desligar();

  const semRede = await mesa.abrirAba(aba.context(), '', (nova) => nova.clock.install());
  await expect(aviso(semRede, 'Sem internet')).toContainText('Dá para treinar sozinho');
  await treinar(semRede);
  expect(await encerrar(semRede, 'Sair da partida')).toContain('O treino acaba aqui');
  await expect(aviso(semRede, 'Sem internet')).toBeVisible();
  await aba.context().setOffline(false);
  // Sem rede de verdade para voltar, o Firefox do teste muda de estado e não avisa.
  await semRede.evaluate(() => dispatchEvent(new Event('online')));
  await expect(aviso(semRede, 'Sem internet')).toBeHidden();
});

test('com o servidor fora do ar, o jogo abre, explica e ainda treina', async ({ mesa }) => {
  const aba = await mesa.abrir('', COM_GUARDA, PELA_TELA_INICIAL);
  await esperarGuardar(aba, 'vocabulario.bin');
  await mesa.desligar();
  const nova = await mesa.abrirAba(aba.context(), '?sala=BCDFG', (n) => n.clock.install());
  await nova.getByLabel('Seu apelido').fill('Ana');
  await botao(nova, 'Entrar na sala').click();
  await expect(aviso(nova, 'Não deu para entrar')).toContainText('O servidor não respondeu');
  // O convite ainda está ali para a próxima tentativa.
  await expect(nova.getByLabel('Código da sala')).toHaveValue('BCDFG');
  await expect(nova).toHaveURL(`${mesa.endereco}?sala=BCDFG`);
  await treinar(nova);
});

test('quem só visita guarda a página; o treino, que é grande, vem ao instalar', async ({
  mesa,
}) => {
  const aba = await mesa.abrir('', COM_GUARDA);
  await esperarGuardar(aba, 'principal.js');
  await aba.evaluate(() => navigator.serviceWorker.ready);
  expect(await guardados(aba)).not.toContain('vocabulario.bin');
  await aba.context().setOffline(true);
  await expect(aviso(aba, 'Sem internet')).toContainText('As salas e o treino voltam');
  await aba.context().setOffline(false);

  await aba.evaluate(() => dispatchEvent(new Event('appinstalled')));
  await esperarGuardar(aba, 'vocabulario.bin');
  await aba.context().setOffline(true);
  await expect(aviso(aba, 'Sem internet')).toContainText('Dá para treinar sozinho');
});

test('quem pediu para poupar dados não baixa o treino', async ({ mesa }) => {
  const aba = await mesa.abrir('', COM_GUARDA, async (nova) => {
    await PELA_TELA_INICIAL(nova);
    await nova.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
    });
  });
  await esperarGuardar(aba, 'principal.js');
  await aba.evaluate(() => navigator.serviceWorker.ready);
  await aba.waitForTimeout(300);
  expect(await guardados(aba)).not.toContain('vocabulario.bin');
});

test('onde não há como guardar, o jogo funciona igual', async ({ mesa }) => {
  const aba = await mesa.abrir('', COM_GUARDA, async (nova) => {
    await pararRelogio(nova);
    await nova.addInitScript(() => {
      navigator.serviceWorker.register = () => Promise.reject(new Error('navegação privada'));
    });
  });
  await mesa.abrirSala(aba, 'Ana');
  expect(await guardados(aba)).toEqual([]);
});

test('uma página de antes da atualização avisa, e atualizar leva à sala do convite', async ({
  mesa,
}) => {
  const ana = await mesa.abrir();
  const sala = await mesa.abrirSala(ana, 'Ana');
  const beto = await mesa.abrir(`?sala=${sala}`, CELULAR);
  await envelhecer(beto);
  await beto.getByLabel('Seu apelido').fill('Beto');
  await botao(beto, 'Entrar na sala').click();
  await expect(aviso(beto, 'O jogo foi atualizado')).toBeVisible();
  await botao(beto, 'Atualizar agora').click();
  await expect(beto.getByLabel('Código da sala')).toHaveValue(sala);
  await expect(beto.getByLabel('Seu apelido')).toHaveValue('Beto');
  await botao(beto, 'Entrar na sala').click();
  await expect(beto.getByRole('heading', { name: `Sala ${sala}` })).toBeVisible();
});

/** O site pronto, e o mesmo site depois de uma mudança no script e no título da página. */
async function duasVersoes() {
  const pasta = join(RAIZ, 'dist/site');
  const nomes = (await listar(pasta)).filter((nome) => !/\.(br|gz)$/.test(nome));
  const antes = new Map<string, Uint8Array | string>();
  for (const nome of nomes) antes.set(nome, await readFile(join(pasta, nome)));
  const texto = (nome: string) => String(antes.get(nome));

  const script = existe(nomes.find((nome) => /\/principal-\w+\.js$/.test(nome)));
  const outroScript = 'ativos/principal-OUTRO123.js';
  const [casco] = existe(texto('sw.js').match(/\["[^\]]*"\]/));
  const deCara = (JSON.parse(casco) as string[]).filter((nome) => nome.startsWith('ativos/'));
  const depois = new Map(antes).set(outroScript, existe(antes.get(script)));
  depois.delete(script);
  const pagina = texto('index.html').replaceAll(script, outroScript);
  depois.set('index.html', pagina.replace(/(?<=<title>).*?(?=<)/, 'Versão nova'));
  const daNova = deCara.map((nome) => (nome === script ? outroScript : nome));
  depois.set('sw.js', await montarGuarda(depois, daNova, true));
  return { antes, depois };
}

test('a versão nova do jogo toma o lugar da que estava guardada', async ({ browser }) => {
  const { antes, depois } = await duasVersoes();
  let noAr = antes;
  const TIPOS: Record<string, string> = { html: 'text/html', js: 'text/javascript' };
  const servidor = createServer((pedido, resposta) => {
    const nome = pedido.url?.slice(1) || 'index.html';
    const corpo = noAr.get(nome);
    const tipo = TIPOS[nome.split('.').at(-1) ?? ''];
    resposta.writeHead(corpo ? 200 : 404, tipo ? { 'content-type': tipo } : {}).end(corpo);
  });
  await new Promise<void>((pronto) => servidor.listen(0, 'localhost', pronto));
  const endereco = `http://localhost:${(servidor.address() as AddressInfo).port}/`;
  const pessoa = await browser.newContext(COM_GUARDA);
  const quantas = (aba: Page) => aba.evaluate(async () => (await caches.keys()).length);
  try {
    const primeira = await pessoa.newPage();
    await primeira.goto(endereco);
    await esperarGuardar(primeira, 'principal.js');
    await primeira.evaluate(() => navigator.serviceWorker.ready);

    // Quem abre a página recebe a do servidor, e não a guardada.
    noAr = depois;
    await primeira.reload();
    await expect(primeira).toHaveTitle('Versão nova');
    await expect.poll(() => quantas(primeira)).toBe(2);
    await primeira.close();

    const segunda = await pessoa.newPage();
    await segunda.goto(endereco);
    await expect.poll(() => quantas(segunda)).toBe(1);
    await segunda.close();

    servidor.closeAllConnections();
    await new Promise((fechado) => void servidor.close(fechado));
    const semServidor = await pessoa.newPage();
    await semServidor.goto(endereco);
    await expect(semServidor).toHaveTitle('Versão nova');
    await expect(botao(semServidor, 'Criar sala')).toBeVisible();
  } finally {
    servidor.close();
    await pessoa.close();
  }
});

test('o aplicativo que o celular fechou volta para a sala, se não faz muito tempo', async ({
  mesa,
}) => {
  const primeira = await mesa.abrir('', CELULAR, PELA_TELA_INICIAL);
  const sala = await mesa.abrirSala(primeira, 'Ana');
  await mesa.fecharAba(primeira);
  // Pela tela inicial, o endereço não traz a sala.
  const segunda = await mesa.abrirAba(primeira.context());
  await expect(segunda.getByRole('heading', { name: `Sala ${sala}` })).toBeVisible();
  await expect(segunda.getByRole('listitem').filter({ hasText: 'Ana' })).toHaveCount(1);
  await mesa.fecharAba(segunda);

  const depois = mesa.relogio.agora() + 31 * 60_000;
  const terceira = await mesa.abrirAba(primeira.context(), '', (aba) =>
    aba.clock.setFixedTime(depois),
  );
  await expect(botao(terceira, 'Criar sala')).toBeVisible();
  await expect(terceira.getByRole('heading', { name: `Sala ${sala}` })).toBeHidden();
});

test('no navegador, uma aba nova não rouba o lugar da outra', async ({ mesa }) => {
  const uma = await mesa.abrir('', CELULAR);
  const sala = await mesa.abrirSala(uma, 'Ana');
  const outra = await mesa.abrirAba(uma.context());
  await expect(botao(outra, 'Criar sala')).toBeVisible();
  await expect(uma.getByRole('heading', { name: `Sala ${sala}` })).toBeVisible();
});

const convite = (aba: Page) => aba.getByRole('region', { name: 'Ponha o jogo na tela inicial' });

test('no Android, o convite para instalar usa a pergunta do navegador, e some depois', async ({
  mesa,
}) => {
  const aba = await mesa.abrir('', CELULAR);
  await expect(convite(aba)).toBeHidden();
  expect(await oferecerInstalacao(aba)).toBe(true);
  await convite(aba).getByRole('button', { name: 'Instalar' }).click();
  await expect(aba).toHaveTitle('perguntou');
  await expect(convite(aba)).toBeHidden();
  // Quem disse não pode mudar de ideia, quando o navegador deixar.
  await oferecerInstalacao(aba);
  await expect(convite(aba)).toBeVisible();
  await aba.evaluate(() => dispatchEvent(new Event('appinstalled')));
  await expect(convite(aba)).toBeHidden();
  await oferecerInstalacao(aba);
  await expect(convite(aba)).toBeHidden();
});

test('no computador, quem oferece a instalação é o navegador', async ({ mesa }) => {
  const aba = await mesa.abrir();
  expect(await oferecerInstalacao(aba)).toBe(false);
  await expect(convite(aba)).toBeHidden();
});

test('no iPhone, o convite ensina o caminho', async ({ mesa }) => {
  const aba = await mesa.abrir('', CELULAR, NO_SAFARI);
  const verComo = convite(aba).getByRole('button', { name: 'Ver como' });
  await verComo.click();
  const janela = aba.getByRole('dialog', { name: 'Pôr o jogo na tela inicial' });
  await expect(janela.getByRole('listitem')).toHaveCount(3);
  await expect(janela).toContainText('Adicionar à Tela de Início');
  await botao(aba, 'Fechar').click();
  await expect(janela).toBeHidden();
  await expect(verComo).toBeFocused();

  const instalado = await mesa.abrir('', CELULAR, PELA_TELA_INICIAL);
  await expect(botao(instalado, 'Criar sala')).toBeVisible();
  await expect(convite(instalado)).toBeHidden();
});

test('a tela não apaga durante a partida, e volta a poder apagar no fim', async ({ mesa }) => {
  /** Quantas vezes a página pediu, e se a tela está presa agora. */
  const tela = (aba: Page) =>
    aba.evaluate(() => (window as unknown as { tela: { pedidos: number; presa: boolean } }).tela);
  const { ana } = await jogar(mesa, {}, 2, CELULAR, async (aba) => {
    await pararRelogio(aba);
    await aba.addInitScript(() => {
      const estado = { pedidos: 0, presa: false };
      const release = () => Promise.resolve(void (estado.presa = false));
      const request = () => {
        estado.pedidos += 1;
        estado.presa = true;
        return Promise.resolve({ release });
      };
      Object.defineProperty(navigator, 'wakeLock', { value: { request } });
      Object.assign(window, { tela: estado });
    });
  });
  await expect.poll(() => tela(ana)).toEqual({ pedidos: 1, presa: true });

  // Fora da vista, o navegador solta a tela sozinho. Na volta, é preciso pedir de novo.
  const mostrar = (visibilidade: string) =>
    ana.evaluate((valor) => {
      Object.defineProperty(document, 'visibilityState', { value: valor, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, visibilidade);
  await mostrar('hidden');
  await expect.poll(() => tela(ana)).toEqual({ pedidos: 1, presa: true });
  await mostrar('visible');
  await expect.poll(() => tela(ana)).toEqual({ pedidos: 2, presa: true });

  await mesa.ate('escrita');
  await dizer(mesa, ana, 'sou a ana');
  await encerrar(ana, 'Encerrar partida');
  await botao(ana, 'Voltar à sala').waitFor();
  await expect.poll(() => tela(ana)).toEqual({ pedidos: 2, presa: false });
});

test('no celular, o convite da sala vai pela lista de aplicativos do aparelho', async ({
  mesa,
}) => {
  const compartilhar = (erro: string | null) => async (aba: Page) => {
    await pararRelogio(aba);
    await aba.addInitScript((nome) => {
      navigator.share = (dados) => {
        Object.assign(window, { mandado: dados });
        return nome ? Promise.reject(new DOMException('', nome)) : Promise.resolve();
      };
    }, erro);
  };
  const mandado = (aba: Page) =>
    aba.evaluate(() => (window as unknown as { mandado?: ShareData }).mandado);

  const ana = await mesa.abrir('', CELULAR, compartilhar(null));
  const sala = await mesa.abrirSala(ana, 'Ana');
  await botao(ana, 'Mandar convite').click();
  await expect
    .poll(() => mandado(ana))
    .toEqual({
      title: `Sala ${sala} do Turing & Turning`,
      url: `${mesa.endereco}?sala=${sala}`,
    });

  // Fechar a lista não é defeito. Se o aparelho recusa, o convite se copia.
  const beto = await mesa.abrir('', CELULAR, compartilhar('AbortError'));
  await mesa.abrirSala(beto, 'Beto');
  await botao(beto, 'Mandar convite').click();
  await expect.poll(() => mandado(beto)).toBeDefined();
  await expect(botao(beto, 'Mandar convite')).toBeVisible();
  const caio = await mesa.abrir('', CELULAR, compartilhar('NotAllowedError'));
  await mesa.abrirSala(caio, 'Caio');
  await botao(caio, 'Mandar convite').click();
  await expect(botao(caio, 'Copiar convite')).toBeVisible();
});

test('o ícone que o sistema recorta não tem canto transparente', async ({ mesa }) => {
  const aba = await mesa.abrir();
  const cantos = (caminho: string) =>
    aba.evaluate(async (src) => {
      const imagem = Object.assign(new Image(), { src });
      await imagem.decode();
      const { width, height } = imagem;
      const tela = Object.assign(document.createElement('canvas'), { width, height });
      const pincel = tela.getContext('2d') as CanvasRenderingContext2D;
      pincel.drawImage(imagem, 0, 0);
      return [0, width - 1].flatMap((x) =>
        [0, height - 1].map((y) => pincel.getImageData(x, y, 1, 1).data[3]),
      );
    }, caminho);
  expect(await cantos('img/app-cheio.png')).toEqual([255, 255, 255, 255]);
  expect(await cantos('img/app-apple.png')).toEqual([255, 255, 255, 255]);
  // Este vai inteiro para a tela, já com os cantos redondos.
  expect(await cantos('img/app-512.png')).toEqual([0, 0, 0, 0]);
});

test('o Chrome aceita o jogo como aplicativo', async ({ mesa, browserName }) => {
  test.skip(browserName !== 'chromium', 'só ele diz o que falta');
  const aba = await mesa.abrir('', COM_GUARDA);
  await esperarGuardar(aba, 'principal.js');
  const chrome = await aba.context().newCDPSession(aba);
  const { url, errors, data } = await chrome.send('Page.getAppManifest');
  expect(url).toBe(`${mesa.endereco}app.webmanifest`);
  expect(errors).toEqual([]);
  expect(JSON.parse(existe(data))).toMatchObject({
    name: 'Turing & Turning',
    short_name: 'Turing',
  });
  const { installabilityErrors } = await chrome.send('Page.getInstallabilityErrors');
  expect(installabilityErrors).toEqual([]);
});
