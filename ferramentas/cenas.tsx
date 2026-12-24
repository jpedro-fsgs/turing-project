/** As cenas que viram imagem: `ferramentas/imagens.ts` abre cada uma e a fotografa. */
import { render } from 'preact';
import type { ComponentChildren } from 'preact';
import { Avatar } from '../app/componentes/basicos.tsx';
import type { Autor } from '../jogo/tipos.ts';

const NA_MESA: Autor[] = ['raposa', 'coruja', 'polvo', 'voce', 'gato', 'sapo'];

function Previa() {
  return (
    <div class="previa">
      <div>
        <h1>
          turing & turning<span class="sinal">.</span>
        </h1>
        <p>
          Um deles é a IA. Descubra qual,
          <br />e faça acharem que é você.
        </p>
      </div>
      <ul>
        {NA_MESA.map((quem) => (
          <li key={quem}>
            <Avatar quem={quem} />
          </li>
        ))}
      </ul>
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
