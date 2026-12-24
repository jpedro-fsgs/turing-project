// @ts-check
import { html, useEffect, useMemo, useRef, useState } from '../../vendor/preact.js';
import { DESENHOS } from '../desenhos.js';

/** @typedef {import('../../vendor/preact.js').Filho} Filho */

/** Traços de 1,5 px, em `currentColor`: [lado da grade, caminho]. */
const ICONES = Object.freeze({
  menu: [20, 'M3 5.5h14M3 10h14M3 14.5h14'],
  info: [18, 'M1.75 9a7.25 7.25 0 1 0 14.5 0a7.25 7.25 0 1 0-14.5 0M9 8v4.5M9 5.5v.5'],
  aviso: [18, 'M9 2.5 16 15H2zM9 7v4M9 12.8v.4'],
  perigo: [18, 'M1.75 9a7.25 7.25 0 1 0 14.5 0a7.25 7.25 0 1 0-14.5 0M6.5 6.5l5 5M11.5 6.5l-5 5'],
  erro: [16, 'M1.5 8a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0-13 0M8 4.5v4M8 11v.5'],
  copiar: [16, 'M5.5 5.5v-3h8v8h-3M2.5 5.5h8v8h-8z'],
  mais: [16, 'M8 3v10M3 8h10'],
  opcoes: [16, 'M2.75 8h1.5M7.25 8h1.5M11.75 8h1.5'],
  fechar: [16, 'M4 4l8 8M12 4l-8 8'],
  certo: [16, 'M3 8.5l3.5 3.5L13 4.5'],
  sair: [16, 'M6.5 2.5h-4v11h4M6 8h7.5M10.5 5l3 3-3 3'],
  sol: [
    16,
    'M5.25 8a2.75 2.75 0 1 0 5.5 0a2.75 2.75 0 1 0-5.5 0M8 1.5v1.75M8 12.75v1.75M1.5 8h1.75M12.75 8h1.75M3.4 3.4l1.25 1.25M11.35 11.35l1.25 1.25M3.4 12.6l1.25-1.25M11.35 4.65l1.25-1.25',
  ],
  lua: [16, 'M13.25 9.6A5.75 5.75 0 1 1 6.4 2.75a4.6 4.6 0 0 0 6.85 6.85z'],
});

/** @param {{ nome: keyof typeof ICONES }} props */
export function Icone({ nome }) {
  const [lado, d] = ICONES[nome];
  return html`<svg
    viewBox="0 0 ${lado} ${lado}"
    width=${lado}
    height=${lado}
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    aria-hidden="true"
  >
    <path d=${d} />
  </svg>`;
}

const CAMINHOS = new Map(
  Object.entries(DESENHOS).map(([nome, linhas]) => [
    nome,
    linhas
      .flatMap((linha, y) => [...linha.matchAll(/#+/g)].map((m) => `M${m.index} ${y}h${m[0].length}v1H${m.index}z`))
      .join(''),
  ]),
);

/**
 * O rosto de alguém. Quem está atrás de uma criatura aparece com o desenho
 * dela; quem tem nome de verdade aparece com a inicial.
 * @param {{ quem?: string, nome?: string, grande?: boolean }} props
 */
export function Avatar({ quem, nome, grande }) {
  const d = quem && CAMINHOS.get(quem);
  const classe = `avatar${quem === 'voce' ? ' avatar--voce' : ''}${grande ? ' avatar--g' : ''}`;
  return html`<span class=${classe} aria-hidden="true">
    ${d
      ? html`<svg viewBox="0 0 11 11" shape-rendering="crispEdges"><path d=${d} /></svg>`
      : [...(nome ?? '?')][0].toUpperCase()}
  </span>`;
}

/** O nome do produto, como o Alvorada pede: caixa baixa e ponto carmesim. */
export function Marca() {
  return html`<img class="av-so-escuro" src="img/marca-escuro.svg" alt="" width="24" height="24" />
    <img class="av-so-claro" src="img/marca-claro.svg" alt="" width="24" height="24" />
    <span>turing & turning<span class="sinal">.</span></span>`;
}

/**
 * @param {{ tipo: 'info' | 'aviso' | 'perigo', titulo?: string, children?: Filho }} props
 */
export function Alerta({ tipo, titulo, children }) {
  return html`<div
    class="av-alerta av-alerta--${tipo}"
    role=${tipo === 'perigo' ? 'alert' : 'status'}
  >
    <${Icone} nome=${tipo} />
    <div>${titulo && html`<strong>${titulo}</strong>`}${children}</div>
  </div>`;
}

/** @typedef {{ inicio: number, fim: number, deslocamento: number }} Prazo em ms do servidor */

/**
 * O horizonte: a linha carmesim que encolhe com o tempo que resta.
 * @param {Prazo} props
 */
export function Horizonte({ inicio, fim, deslocamento }) {
  // Calculado uma vez por prazo. Mudar o atraso no meio faria a linha saltar.
  const estilo = useMemo(
    () => ({
      animationDuration: `${fim - inicio}ms`,
      animationDelay: `${inicio - (Date.now() - deslocamento)}ms`,
    }),
    [inicio, fim],
  );
  return html`<span class="horizonte" key=${fim} style=${estilo} aria-hidden="true" />`;
}

/** Segundos que faltam para um prazo. @param {Omit<Prazo, 'inicio'>} props */
function usarSegundos({ fim, deslocamento }) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    setAgora(Date.now());
    const id = setInterval(() => setAgora(Date.now()), 200);
    return () => clearInterval(id);
  }, [fim]);
  return Math.max(0, Math.ceil((fim - (agora - deslocamento)) / 1000));
}

/** @param {Omit<Prazo, 'inicio'>} props */
export function Cronometro(props) {
  const resta = usarSegundos(props);
  return html`<span class="cronometro" role="timer">
    ${Math.floor(resta / 60)}:${String(resta % 60).padStart(2, '0')}
  </span>`;
}

/**
 * Uma janela por cima da tela. O `<dialog>` do navegador já prende o foco, fecha
 * com Esc e devolve o foco a quem abriu.
 *
 * @param {object} props
 * @param {string} props.titulo
 * @param {(fechar: () => void) => Filho} props.rodape os botões
 * @param {() => void} props.aoFechar
 * @param {Filho} [props.children]
 */
export function Janela({ titulo, rodape, aoFechar, children }) {
  const caixa = useRef(/** @type {HTMLDialogElement | null} */ (null));
  useEffect(() => caixa.current?.showModal(), []);
  return html`<dialog ref=${caixa} class="av-modal" aria-labelledby="titulo-janela" onClose=${aoFechar}>
    <div class="av-modal__cabeca"><h2 id="titulo-janela">${titulo}</h2></div>
    <div class="av-modal__corpo">${children}</div>
    <div class="av-modal__rodape">${rodape(() => caixa.current?.close())}</div>
  </dialog>`;
}

/**
 * Uma pergunta que interrompe, antes de algo que não tem volta.
 *
 * @param {object} props
 * @param {string} props.titulo
 * @param {string} props.confirmar
 * @param {string} props.desistir
 * @param {() => void} props.aoConfirmar
 * @param {() => void} props.aoFechar
 * @param {Filho} [props.children]
 */
export function Pergunta({ titulo, confirmar, desistir, aoConfirmar, aoFechar, children }) {
  return html`<${Janela}
    titulo=${titulo}
    aoFechar=${aoFechar}
    rodape=${(/** @type {() => void} */ fechar) => html`<button
        type="button"
        class="av-btn av-btn--fantasma"
        onClick=${fechar}
      >
        ${desistir}
      </button>
      <button type="button" class="av-btn av-btn--perigo" onClick=${aoConfirmar}>${confirmar}</button>`}
  >
    ${children}
  <//>`;
}

/**
 * Liga e desliga.
 * @param {object} props
 * @param {boolean} props.ligada
 * @param {(ligada: boolean) => void} props.aoMudar
 * @param {string} [props.ajuda]
 * @param {Filho} [props.children] o rótulo
 */
export function Chave({ ligada, aoMudar, ajuda, children }) {
  return html`<label class="av-escolha chave">
    <input
      type="checkbox"
      class="av-switch"
      role="switch"
      checked=${ligada}
      onChange=${(/** @type {any} */ e) => aoMudar(e.target.checked)}
    />
    <span>${children}${ajuda && html`<span class="av-campo__ajuda">${ajuda}</span>`}</span>
  </label>`;
}

/** O aviso que passa: um por vez, com o tempo na linha de baixo. @param {{ texto: string }} props */
export function Toast({ texto }) {
  return html`<div class="av-toast toast" role="status">
    <${Icone} nome="certo" />
    <strong>${texto}</strong>
    <span class="av-toast__tempo" />
  </div>`;
}

/**
 * Leva o foco ao título de uma tela que acabou de abrir. O botão que trouxe até
 * ela sumiu, e sem isso o leitor de tela recomeçaria do topo da página.
 * @param {boolean} [vale] falso quando a página acabou de carregar
 */
export function usarFocoInicial(vale = true) {
  const titulo = useRef(/** @type {HTMLElement | null} */ (null));
  useEffect(() => {
    if (vale && !document.querySelector('dialog[open]')) titulo.current?.focus({ preventScroll: true });
  }, []);
  return titulo;
}
