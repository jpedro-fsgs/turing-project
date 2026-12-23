// @ts-check
import { nomeDa } from '../../../jogo/identidades.js';
import { html, useEffect, useRef, useState } from '../../vendor/preact.js';
import { Avatar } from './basicos.js';

/**
 * @typedef {import('../../../jogo/tipos.js').MensagemVista} MensagemVista
 * @typedef {import('../../../jogo/tipos.js').TrechoVisto} TrechoVisto
 * @typedef {import('../../../jogo/tipos.js').VistaPartida} VistaPartida
 */

/** O texto de uma mensagem, com os nomes que quem olha enxerga. @param {{ trechos: readonly TrechoVisto[] }} props */
export function Trechos({ trechos }) {
  return trechos.map((t, i) =>
    'texto' in t
      ? t.texto
      : html`<span key=${i} class="mencao ${t.mencao === 'voce' ? 'mencao--voce' : ''}">@${nomeDa(t.mencao)}</span>`,
  );
}

/** @param {readonly TrechoVisto[]} trechos */
const emTexto = (trechos) =>
  trechos.map((t) => ('texto' in t ? t.texto : nomeDa(t.mencao))).join('');

/** O corpo de uma mensagem: o que saiu, o cursor de quem ainda corre, ou o silêncio. @param {{ m: MensagemVista }} props */
export function Corpo({ m }) {
  if (m.estado === 'silencio') return html`<span class="silencio">ficou em silêncio</span>`;
  return html`<${Trechos} trechos=${m.trechos} />${m.estado === 'correndo' && html`<span class="cursor" />`}`;
}

/**
 * As mensagens da rodada, fala por fala.
 * @param {{ partida: VistaPartida }} props
 */
export function Conversa({ partida }) {
  const { falas, fase, outros, papel } = partida;
  const ultima = useRef(/** @type {HTMLElement | null} */ (null));
  useEffect(() => {
    ultima.current?.scrollIntoView({ block: 'start' });
  }, [falas.length, fase === 'escrita']);

  if (falas.length === 0) {
    return html`<div class="mesa">
      <p class="apoio">
        Nesta rodada, é assim que você vê a mesa. Cada pessoa vê nomes diferentes.
      </p>
      <ul class="mesa__gente">
        ${outros.map((n) => html`<li key=${n}><${Avatar} quem=${n} grande />${nomeDa(n)}</li>`)}
        ${papel === 'escreve' && html`<li><${Avatar} quem="voce" grande />Você</li>`}
      </ul>
    </div>`;
  }
  return html`<div class="conversa">
    ${falas.map(
      (fala, i) => html`<section
        key=${i}
        ref=${i === falas.length - 1 ? ultima : null}
        class="fala"
        aria-label="Fala ${i + 1}"
      >
        ${partida.config.falas > 1 && html`<h3 class="fala__numero">Fala ${i + 1}</h3>`}
        <ul>
          ${fala.map(
            (m) => html`<li key=${m.autor} class="mensagem ${m.autor === 'voce' ? 'mensagem--voce' : ''}">
              <${Avatar} quem=${m.autor} />
              <div>
                <strong class="mensagem__autor">${nomeDa(m.autor)}</strong>
                <p class="mensagem__texto"><${Corpo} m=${m} /></p>
              </div>
            </li>`,
          )}
        </ul>
      </section>`,
    )}
    <${Locucao} partida=${partida} />
  </div>`;
}

/**
 * Lê cada mensagem no leitor de tela quando ela termina. Anunciar token a token
 * seria só barulho.
 * @param {{ partida: VistaPartida }} props
 */
function Locucao({ partida }) {
  const lidas = useRef(/** @type {Set<string>} */ (new Set()));
  const [ditas, setDitas] = useState(/** @type {string[]} */ ([]));
  const fala = partida.falas.length;
  const atual = partida.falas.at(-1) ?? [];
  const prontas = atual.filter((m) => m.estado !== 'correndo');
  useEffect(() => {
    const novas = prontas.filter((m) => !lidas.current.has(`${fala}.${m.autor}`));
    if (novas.length === 0) return;
    for (const m of novas) lidas.current.add(`${fala}.${m.autor}`);
    const textos = novas
      .filter((m) => m.autor !== 'voce')
      .map((m) => `${nomeDa(m.autor)}: ${m.estado === 'silencio' ? 'ficou em silêncio' : emTexto(m.trechos)}`);
    setDitas((antes) => [...antes.slice(-20), ...textos]);
  }, [fala, prontas.length]);
  return html`<div class="escondido" role="log" aria-label="Mensagens terminadas">
    ${ditas.map((d, i) => html`<p key=${`${i}${d}`}>${d}</p>`)}
  </div>`;
}
