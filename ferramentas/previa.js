// Desenha publico/img/previa.png, a imagem que acompanha o convite nos apps de
// mensagem. Usa as fontes, as cores e os bichos do próprio jogo: rode de novo se
// algum deles mudar.
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { lerConfig } from '../servidor/config.js';
import { subir } from '../servidor/index.js';

const DESTINO = fileURLToPath(new URL('../publico/img/previa.png', import.meta.url));
const NA_MESA = ['raposa', 'coruja', 'polvo', 'voce', 'gato', 'sapo'];

const servidor = await subir(lerConfig({ PORT: '0', MODELO_IA: 'nenhum', PASTA_DADOS: 'nenhuma' }), {
  avisar: () => {},
});
const navegador = await chromium.launch();
try {
  const pagina = await navegador.newPage({ viewport: { width: 1200, height: 630 }, bypassCSP: true });
  await pagina.goto(`http://127.0.0.1:${servidor.porta}/`);
  await pagina.addStyleTag({
    content: `
      .previa { display: grid; align-content: space-between; height: 630px; padding: 72px 80px; background: var(--fundo); }
      .previa h1 { font: 800 128px/1 var(--font-display); letter-spacing: -0.025em; color: var(--texto); }
      .previa p { margin-top: 28px; font: 500 44px/56px var(--font-sans); color: var(--texto-2); }
      .previa ul { display: flex; justify-content: space-between; }
      .previa .avatar { width: 136px; height: 136px; }
      .previa .avatar svg { width: 88px; height: 88px; }
    `,
  });
  await pagina.evaluate(async (naMesa) => {
    const { html, render } = await import('/vendor/preact.js');
    const { Avatar } = await import('/app/componentes/basicos.js');
    const raiz = document.createElement('div');
    raiz.className = 'av';
    document.body.replaceChildren(raiz);
    render(
      html`<div class="previa">
        <div>
          <h1>turing & turning<span class="sinal">.</span></h1>
          <p>Um deles é a IA. Descubra qual,<br />e faça acharem que é você.</p>
        </div>
        <ul>
          ${naMesa.map((quem) => html`<li key=${quem}><${Avatar} quem=${quem} /></li>`)}
        </ul>
      </div>`,
      raiz,
    );
    await document.fonts.ready;
  }, NA_MESA);
  await pagina.screenshot({ path: DESTINO });
  console.log(`Prévia desenhada em ${DESTINO}`);
} finally {
  await navegador.close();
  await servidor.desligar();
}
