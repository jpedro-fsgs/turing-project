// @ts-check
import { nomeDa } from '../../jogo/identidades.js';
import { html } from '../../vendor/preact.js';

/**
 * @typedef {import('../../jogo/tipos.js').MensagemVista} MensagemVista
 * @typedef {import('../../jogo/tipos.js').TrechoVisto} TrechoVisto
 */

/** O texto de uma mensagem, com os nomes que quem olha enxerga. @param {{ trechos: readonly TrechoVisto[] }} props */
function Trechos({ trechos }) {
  return trechos.map((t, i) =>
    'texto' in t
      ? t.texto
      : html`<span key=${i} class="mencao ${t.mencao === 'voce' ? 'mencao--voce' : ''}">@${nomeDa(t.mencao)}</span>`,
  );
}

/** O que se lê no lugar de uma mensagem sem texto. */
const SEM_TEXTO = Object.freeze({
  silencio: 'ficou em silêncio',
  removida: 'mensagem apagada por quem comanda a sala',
});

/** O corpo de uma mensagem: o que saiu, o cursor de quem ainda corre, ou por que não há texto. @param {{ m: MensagemVista }} props */
export function Corpo({ m }) {
  if (m.estado === 'silencio' || m.estado === 'removida') {
    return html`<span class="silencio">${SEM_TEXTO[m.estado]}</span>`;
  }
  return html`<${Trechos} trechos=${m.trechos} />${m.estado === 'correndo' && html`<span class="cursor" />`}`;
}

/** A mesma mensagem em texto corrido, para o leitor de tela. @param {MensagemVista} m */
export function lerMensagem(m) {
  if (m.estado === 'silencio' || m.estado === 'removida') return SEM_TEXTO[m.estado];
  return m.trechos.map((t) => ('texto' in t ? t.texto : nomeDa(t.mencao))).join('');
}
