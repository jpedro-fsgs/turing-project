/** As cenas que viram imagem: `ferramentas/imagens.ts` abre cada uma e a fotografa. */
import { render } from 'preact';
import type { ComponentChildren } from 'preact';
import { Logo } from '../app/componentes/basicos.tsx';

function Previa() {
  return (
    <div class="previa">
      <div>
        <h1>
          turing &
          <br />
          turning<span class="sinal">.</span>
        </h1>
        <p>
          Descubra quem é a IA,
          <br />e faça acharem que é você.
        </p>
      </div>
      <Logo ponto={18} />
    </div>
  );
}

const CENAS: Record<string, () => ComponentChildren> = { previa: Previa };

/** Troca a página inteira por uma cena e espera as fontes. */
async function encenar(nome: string) {
  const raiz = document.createElement('div');
  raiz.className = 'av';
  document.body.replaceChildren(raiz);
  const Cena = CENAS[nome];
  render(<Cena />, raiz);
  await document.fonts.ready;
}

Object.assign(window, { encenar });
