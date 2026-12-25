// Desenha as imagens que não são SVG: npm run imagens
//
//   publico/img/previa.png    acompanha o convite nos apps de mensagem
//   publico/img/app-*.png     o ícone do aplicativo, a partir do favicon
//   publico/img/tela-*.png    o que o Android mostra antes de instalar
//   docs/partida.png          a do README
//
// Usa as fontes, as cores e os bichos do próprio jogo: rode de novo se algum mudar.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright/test';
import { campo, dizer } from '../testes/navegador/jogadas.ts';
import { comMesa } from '../testes/navegador/mesa.ts';
import { NO_NAVEGADOR, RAIZ, construirSite } from './construir.ts';
import type { Browser, BrowserContextOptions, Page } from 'playwright/test';
import type { Mesa } from '../testes/navegador/mesa.ts';

const PUBLICAS = join(RAIZ, 'publico/img');

const ESTILO = `
  .previa { display: grid; align-content: space-between; height: 630px; padding: 72px 80px; background: var(--fundo); }
  .previa h1 { font: 800 128px/1 var(--font-display); letter-spacing: -0.025em; color: var(--texto); }
  .previa p { margin-top: 28px; font: 500 44px/56px var(--font-sans); color: var(--texto-2); }
  .previa ul { display: flex; justify-content: space-between; }
  .previa .avatar { width: 136px; height: 136px; }
  .previa .avatar svg { width: 88px; height: 88px; }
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

/**
 * Cada sistema recorta o ícone de um jeito. O iPhone arredonda os cantos e pinta de preto o
 * que for transparente. O Android pode cortar um círculo com 80% do lado.
 */
const ICONES = [
  { nome: 'app-192.png', lado: 192, cantos: true, sinal: 1 },
  { nome: 'app-512.png', lado: 512, cantos: true, sinal: 1 },
  { nome: 'app-cheio.png', lado: 512, cantos: false, sinal: 0.78 },
  { nome: 'app-apple.png', lado: 180, cantos: false, sinal: 0.86 },
];

async function desenharIcones(navegador: Browser) {
  const favicon = await readFile(join(PUBLICAS, 'favicon.svg'), 'utf8');
  for (const icone of ICONES) {
    const { nome, lado } = icone;
    const aba = await navegador.newPage({ viewport: { width: lado, height: lado } });
    await aba.setContent(`<style>body { margin: 0 } svg { display: block }</style>${favicon}`);
    await aba.locator('svg').evaluate((svg, { lado: medida, cantos, sinal }) => {
      svg.setAttribute('width', String(medida));
      svg.setAttribute('height', String(medida));
      if (!cantos) svg.querySelector('rect')?.removeAttribute('rx');
      const g = svg.querySelector('g');
      const deAntes = g?.getAttribute('transform') ?? '';
      g?.setAttribute(
        'transform',
        `translate(16 16) scale(${sinal}) translate(-16 -16) ${deAntes}`,
      );
    }, icone);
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
