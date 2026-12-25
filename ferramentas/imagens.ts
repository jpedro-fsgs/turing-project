// Desenha as imagens que não são SVG: npm run imagens
//
//   publico/img/previa.png   acompanha o convite nos apps de mensagem
//
// Usa as fontes, as cores e os bichos do próprio jogo: rode de novo se algum mudar.
import { join } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { lerConfig } from '../servidor/config.ts';
import { subir } from '../servidor/index.ts';
import { NO_NAVEGADOR, RAIZ, construirSite } from './construir.ts';

const ESTILO = `
  .previa { display: grid; align-content: space-between; height: 630px; padding: 72px 80px; background: var(--fundo); }
  .previa h1 { font: 800 128px/1 var(--font-display); letter-spacing: -0.025em; color: var(--texto); }
  .previa p { margin-top: 28px; font: 500 44px/56px var(--font-sans); color: var(--texto-2); }
  .previa ul { display: flex; justify-content: space-between; }
  .previa .avatar { width: 136px; height: 136px; }
  .previa .avatar svg { width: 88px; height: 88px; }
`;

await construirSite();
const { outputFiles } = await build({
  ...NO_NAVEGADOR,
  entryPoints: ['ferramentas/cenas.tsx'],
  loader: { '.svg': 'dataurl' },
});
const servidor = await subir(
  lerConfig({ PORT: '0', MODELO_IA: 'nenhum', PASTA_DADOS: 'nenhuma' }),
  { avisar: () => {} },
);
const navegador = await chromium.launch();
try {
  const pagina = await navegador.newPage({
    viewport: { width: 1200, height: 630 },
    // A cena entra na página por fora, e a política do site não deixaria.
    bypassCSP: true,
  });
  await pagina.goto(`http://127.0.0.1:${servidor.porta}/`);
  await pagina.addStyleTag({ content: ESTILO });
  await pagina.addScriptTag({ content: outputFiles[0].text, type: 'module' });
  await pagina.waitForFunction("'encenar' in window");
  await pagina.evaluate("encenar('previa')");
  const destino = join(RAIZ, 'publico/img/previa.png');
  await pagina.screenshot({ path: destino });
  console.log(`Desenhada: ${destino}`);
} finally {
  await navegador.close();
  await servidor.desligar();
}
