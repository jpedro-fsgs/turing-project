// Desenha as imagens do jogo: npm run imagens
//
//   publico/img/favicon.svg   o ícone da aba
//   publico/img/app-*.png     o ícone do aplicativo
//   publico/img/previa.png    acompanha o convite nos apps de mensagem
//   publico/img/tela-*.png    o que o Android mostra antes de instalar
//   docs/partida.png          a do README
//
// Usa as fontes, as cores e os desenhos do próprio jogo: rode de novo se algum mudar.
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright/test';
import { LOGO } from '../app/desenhos.ts';
import { campo, dizer } from '../testes/navegador/jogadas.ts';
import { comMesa } from '../testes/navegador/mesa.ts';
import { NO_NAVEGADOR, RAIZ, construirSite } from './construir.ts';
import { ICONES, montarFavicon, montarIcone } from './icone.ts';
import type { Browser, BrowserContextOptions, Page } from 'playwright/test';
import type { Mesa } from '../testes/navegador/mesa.ts';

const PUBLICAS = join(RAIZ, 'publico/img');

const ESTILO = `
  .previa { display: flex; align-items: center; justify-content: space-between; height: 630px; padding: 0 80px; background: var(--fundo); color: var(--texto); }
  .previa h1 { font: 800 136px/124px var(--font-display); letter-spacing: -0.025em; }
  .previa p { margin-top: 36px; font: 500 42px/54px var(--font-sans); color: var(--texto-2); }
`;

async function guardar(aba: Page, caminho: string, opcoes = {}) {
  await aba.screenshot({ path: caminho, ...opcoes });
  console.log(`Desenhada: ${caminho}`);
}

async function desenharPrevia(mesa: Mesa) {
  const { outputFiles } = await build({
    ...NO_NAVEGADOR,
    entryPoints: ['ferramentas/cenas.tsx'],
    loader: { '.svg': 'dataurl' },
  });
  const aba = await mesa.abrir('', {
    viewport: { width: 1200, height: 630 },
    // A cena entra na página por fora, e a política do site não deixaria.
    bypassCSP: true,
  });
  await aba.addStyleTag({ content: ESTILO });
  await aba.addScriptTag({ content: outputFiles[0].text, type: 'module' });
  await aba.waitForFunction("'encenar' in window");
  await aba.evaluate("encenar('previa')");
  await guardar(aba, join(PUBLICAS, 'previa.png'));
}

async function desenharIcones(navegador: Browser) {
  await writeFile(join(PUBLICAS, 'favicon.svg'), await montarFavicon());
  for (const [nome, medidas] of Object.entries(ICONES)) {
    const { lado } = medidas;
    const aba = await navegador.newPage({ viewport: { width: lado, height: lado } });
    const icone = await montarIcone(LOGO, medidas);
    await aba.setContent(`<style>body { margin: 0 } svg { display: block }</style>${icone}`);
    await guardar(aba, join(PUBLICAS, nome), { omitBackground: true });
    await aba.close();
  }
}

/** Um treino na segunda fala, com o stream correndo atrás de quem escreve. */
async function chegarAoStream(mesa: Mesa, opcoes: BrowserContextOptions) {
  const aba = await mesa.abrir('', { deviceScaleFactor: 2, ...opcoes });
  aba.setDefaultTimeout(5_000);
  await aba.getByLabel('Seu apelido').fill('Ana');
  await mesa.receber({ tipo: 'treinar' }, () =>
    aba.getByRole('button', { name: 'Treinar sozinho' }).click(),
  );
  await campo(aba).waitFor();
  await mesa.ate('escrita');
  await dizer(mesa, aba, 'Certamente! Um bom café.');
  await mesa.ate('stream');
  await mesa.passar('stream');
  await mesa.ate('escrita');
  await aba.locator('[aria-current="step"]', { hasText: 'Fala 2' }).waitFor();
  const texto = 'Certamente. A questão levantada é multifacetada e, em última análise, ';
  await mesa.receber({ tipo: 'rascunho', texto }, () => campo(aba).fill(texto));
  await mesa.ateSair('Certamente. A questão levantada é mult', texto);
  return aba;
}

await construirSite();
const navegador = await chromium.launch();
try {
  const opcoes = { ambiente: {}, semente: 3, cliente: undefined };
  await desenharIcones(navegador);
  await comMesa(navegador, opcoes, desenharPrevia);
  await comMesa(navegador, opcoes, async (mesa) => {
    const aba = await chegarAoStream(mesa, { viewport: { width: 1200, height: 860 } });
    await guardar(aba, join(RAIZ, 'docs/partida.png'));
  });
  await comMesa(navegador, opcoes, async (mesa) => {
    const aba = await chegarAoStream(mesa, {
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    await guardar(aba, join(PUBLICAS, 'tela-conversa.png'));
    await mesa.ate('votacao');
    await aba.getByRole('radio').nth(1).check();
    await guardar(aba, join(PUBLICAS, 'tela-voto.png'));
  });
} finally {
  await navegador.close();
}
