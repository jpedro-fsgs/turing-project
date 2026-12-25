// Quanto custa abrir o jogo pela primeira vez, num celular fraco e numa rede ruim.
import { expect, test } from '../navegador/mesa.ts';
import { CELULAR, anotar, contarRede, deixarLento, lerNotas, travada } from './aparelho.ts';
import { medir } from './medida.ts';
import type { Page } from 'playwright/test';

/** Abre, e espera a página ficar guardada no aparelho. */
async function abrir(aba: Page, endereco: string) {
  await aba.goto(endereco);
  await aba.getByRole('button', { name: 'Criar sala' }).waitFor();
  await aba.waitForLoadState('networkidle');
  await aba.evaluate(() => navigator.serviceWorker.ready);
}

/** Cada arquivo que a página usou, e quantos KB dele vieram pela rede. */
const baixados = (aba: Page) =>
  aba.evaluate(() =>
    [
      ...performance.getEntriesByType('navigation'),
      ...performance.getEntriesByType('resource'),
    ].map((e) => ({
      endereco: e.name,
      kb: (e as PerformanceResourceTiming).transferSize / 1000,
    })),
  );

test('a primeira visita é leve e não conversa com mais ninguém', async ({ mesa, browser }) => {
  const rede = await contarRede(mesa.servidor.porta);
  const pessoa = await browser.newContext(CELULAR);
  const aba = await pessoa.newPage();
  await abrir(aba, rede.endereco);
  medir('primeira visita', rede.ler(), 'KB', 120);
  const arquivos = await baixados(aba);
  const somar = (parte: RegExp) =>
    arquivos.filter((a) => parte.test(a.endereco)).reduce((soma, a) => soma + a.kb, 0);
  medir('  código', somar(/\.js$/), 'KB', 32);
  medir('  estilo', somar(/\.css$/), 'KB', 9);
  medir('  fontes', somar(/\.woff2$/), 'KB', 70);
  expect(arquivos.filter((a) => !a.endereco.startsWith(rede.endereco))).toEqual([]);

  await abrir(aba, rede.endereco);
  medir('segunda visita', rede.ler(), 'KB', 2);
  await pessoa.close();
  rede.fechar();
});

test('num celular fraco com 4G ruim, o jogo abre depressa', async ({ mesa, browser }) => {
  const pessoa = await browser.newContext(CELULAR);
  const aba = await pessoa.newPage();
  await deixarLento(await pessoa.newCDPSession(aba), { rede: true });
  await anotar(aba);
  await abrir(aba, mesa.endereco);
  const { primeira, maior, longas, saltos } = await lerNotas(aba);
  medir('primeira pintura', primeira, 'ms', 2_000);
  medir('tela pronta', maior, 'ms', 2_500);
  medir('página travada', travada(longas), 'ms', 200);
  medir('tela que pula', saltos, '', 0.1);
  // Na volta, só a página vem da rede. O resto está no aparelho.
  await abrir(aba, mesa.endereco);
  medir('tela pronta na volta', (await lerNotas(aba)).maior, 'ms', 1_000);
  await pessoa.close();
});
