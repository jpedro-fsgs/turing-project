// @ts-check
import { html, useEffect, useRef, useState } from '../../vendor/preact.js';
import { Icone, Toast } from './basicos.js';

/**
 * Um botão que copia um texto e avisa que copiou.
 *
 * @param {object} props
 * @param {string} props.texto
 * @param {string} props.botao o que o botão diz
 * @param {string} props.feito o aviso depois de copiar
 * @param {string} props.aMao o rótulo do campo, se for preciso copiar à mão
 */
export function Copiar({ texto, botao, feito, aMao }) {
  const [copiado, setCopiado] = useState(0);
  const [falhou, setFalhou] = useState(false);
  const campo = useRef(/** @type {HTMLInputElement | null} */ (null));
  useEffect(() => {
    if (!copiado) return;
    const id = setTimeout(() => setCopiado(0), 5_000);
    return () => clearTimeout(id);
  }, [copiado]);
  // O botão sai e o campo entra no lugar dele, já selecionado: basta copiar.
  useEffect(() => campo.current?.focus(), [falhou]);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado((n) => n + 1);
    } catch {
      // Fora de HTTPS o navegador não deixa copiar: mostra o texto para copiar à mão.
      setFalhou(true);
    }
  };
  if (falhou) {
    return html`<div class="av-campo convite">
      <label class="av-campo__rotulo" for="a-copiar">${aMao}</label>
      <input
        id="a-copiar"
        ref=${campo}
        class="av-entrada av-entrada--mono"
        readonly
        value=${texto}
        onFocus=${(/** @type {any} */ e) => e.target.select()}
      />
    </div>`;
  }
  return html`<button type="button" class="av-btn av-btn--secundaria" onClick=${copiar}>
      <${Icone} nome="copiar" />
      ${botao}
    </button>
    ${copiado > 0 && html`<${Toast} key=${copiado} texto=${feito} />`}`;
}
