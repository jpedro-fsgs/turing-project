// @ts-check
import { html, useRef } from '../../vendor/preact.js';

/** @typedef {import('../../vendor/preact.js').Filho} Filho */

/**
 * Abas de um conjunto pequeno. As setas andam entre elas, e o Tab segue para o
 * que a aba mostra.
 *
 * @param {object} props
 * @param {string} props.id começo dos ids, diferente em cada conjunto da página
 * @param {string} props.titulo id de quem dá nome ao conjunto
 * @param {string[]} props.nomes
 * @param {number} props.aberta
 * @param {(i: number) => void} props.abrir
 * @param {Filho} props.children o que a aba aberta mostra
 */
export function Abas({ id, titulo, nomes, aberta, abrir, children }) {
  const lista = useRef(/** @type {HTMLElement | null} */ (null));
  const aoTeclar = (/** @type {KeyboardEvent} */ e) => {
    const passo = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!passo) return;
    e.preventDefault();
    const nova = (aberta + passo + nomes.length) % nomes.length;
    abrir(nova);
    /** @type {HTMLElement | undefined} */ (lista.current?.children[nova])?.focus();
  };
  return html`<div ref=${lista} class="av-abas abas" role="tablist" aria-labelledby=${titulo} onKeyDown=${aoTeclar}>
      ${nomes.map(
        (nome, i) => html`<button
          key=${nome}
          id="${id}-aba-${i}"
          type="button"
          class="av-aba"
          role="tab"
          aria-selected=${i === aberta}
          aria-controls="${id}-painel"
          tabindex=${i === aberta ? 0 : -1}
          onClick=${() => abrir(i)}
        >
          ${nome}
        </button>`,
      )}
    </div>
    <div id="${id}-painel" role="tabpanel" aria-labelledby="${id}-aba-${aberta}" class="abas__painel">
      ${children}
    </div>`;
}
