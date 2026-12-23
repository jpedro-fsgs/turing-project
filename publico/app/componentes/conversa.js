// @ts-check
import { nomeDa } from '../../jogo/identidades.js';
import { html, useEffect, useRef, useState } from '../../vendor/preact.js';
import { Avatar } from './basicos.js';
import { Corpo, lerMensagem } from './mensagem.js';
import { BotaoModerar } from './moderar.js';

/**
 * @typedef {import('../../jogo/tipos.js').Identidade} Identidade
 * @typedef {import('../../jogo/tipos.js').VistaPartida} VistaPartida
 */

/**
 * As mensagens da rodada, fala por fala.
 * @param {{ partida: VistaPartida, moderar?: (quem: Identidade | 'voce') => void }} props
 *   `moderar` só vem para quem comanda a sala
 */
export function Conversa({ partida, moderar }) {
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
        ${partida.config.falas > 1 && html`<h2 class="fala__numero">Fala ${i + 1}</h2>`}
        <ul>
          ${fala.map(
            (m) => html`<li key=${m.autor} class="mensagem ${m.autor === 'voce' ? 'mensagem--voce' : ''}">
              <${Avatar} quem=${m.autor} />
              <div>
                <strong class="mensagem__autor">${nomeDa(m.autor)}</strong>
                <p class="mensagem__texto"><${Corpo} m=${m} /></p>
              </div>
              ${moderar && html`<${BotaoModerar} quem=${m.autor} abrir=${moderar} />`}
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
      .map((m) => `${nomeDa(m.autor)}: ${lerMensagem(m)}`);
    setDitas((antes) => [...antes.slice(-20), ...textos]);
  }, [fala, prontas.length]);
  return html`<div class="escondido" role="log" aria-label="Mensagens terminadas">
    ${ditas.map((d, i) => html`<p key=${`${i}${d}`}>${d}</p>`)}
  </div>`;
}
