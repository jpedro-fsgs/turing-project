// @ts-check
import { html, useEffect, useRef, useState } from '../../vendor/preact.js';
import { Icone, Marca, Pergunta } from './basicos.js';
import { Lembretes, Pontuacao } from './regras.js';

/**
 * @typedef {import('../../vendor/preact.js').Filho} Filho
 * @typedef {import('../loja.js').Loja} Loja
 */

/** O botão que troca entre escuro e claro. @param {{ tema: 'escuro' | 'claro', trocarTema: () => void }} props */
export function BotaoTema({ tema, trocarTema }) {
  const outro = tema === 'escuro' ? 'claro' : 'escuro';
  return html`<button type="button" class="av-btn av-btn--fantasma" onClick=${trocarTema}>
    <${Icone} nome=${outro === 'claro' ? 'sol' : 'lua'} />
    Usar tema ${outro}
  </button>`;
}

/**
 * A moldura de quem está numa sala: barra lateral (gaveta no celular), conteúdo
 * e barra de status. Fica igual da sala ao placar.
 *
 * @param {object} props
 * @param {Loja} props.loja
 * @param {Filho} props.botaoTema
 * @param {string} props.sair o que o botão de sair diz
 * @param {string} [props.aviso] se sair custa algo, o que se perde
 * @param {Filho} [props.lateral] o que a barra mostra antes da ajuda
 * @param {Filho} props.children
 */
export function Moldura({ loja, botaoTema, sair, aviso, lateral, children }) {
  // null: ninguém mexeu na gaveta ainda, e ela não tem de onde deslizar.
  const [mexida, setAberta] = useState(/** @type {boolean | null} */ (null));
  const aberta = mexida === true;
  const [saindo, setSaindo] = useState(false);
  const botao = useRef(/** @type {HTMLButtonElement | null} */ (null));
  const barra = useRef(/** @type {HTMLElement | null} */ (null));
  const { sala, partida } = loja.jogo;

  const fechar = () => {
    setAberta(false);
    botao.current?.focus();
  };
  useEffect(() => {
    if (!aberta) return;
    barra.current?.focus();
    const aoTeclar = (/** @type {KeyboardEvent} */ e) => e.key === 'Escape' && fechar();
    // Numa tela larga a barra fica sempre à vista e não há gaveta para fechar.
    const larga = matchMedia('(min-width: 768px)');
    const aoAlargar = () => setAberta(false);
    document.addEventListener('keydown', aoTeclar);
    larga.addEventListener('change', aoAlargar);
    return () => {
      document.removeEventListener('keydown', aoTeclar);
      larga.removeEventListener('change', aoAlargar);
    };
  }, [aberta]);

  const ligada = loja.rede === 'ligada';
  return html`<div class="av-app app">
    <header class="av-topo">
      <button
        ref=${botao}
        type="button"
        class="av-icone"
        aria-label="Abrir menu"
        aria-expanded=${aberta}
        aria-controls="lateral"
        onClick=${() => setAberta(true)}
      >
        <${Icone} nome="menu" />
      </button>
      <div class="av-topo__marca"><${Marca} /></div>
    </header>

    <div class="av-app__corpo">
      <aside
        ref=${barra}
        id="lateral"
        class="av-lateral lateral"
        data-aberta=${aberta}
        data-mexida=${mexida !== null}
        aria-label="Partida e ajuda"
        tabindex="-1"
      >
        <div class="av-lateral__marca"><${Marca} /></div>
        <div class="lateral__meio" tabindex="0" role="group" aria-label="Resumo e regras">
          ${lateral}
          <h2 class="av-lateral__grupo">Pontos</h2>
          <${Pontuacao} acerto=${partida?.fase === 'fim' ? undefined : partida?.acerto} />
          <h2 class="av-lateral__grupo">Para lembrar</h2>
          <${Lembretes} />
        </div>
        <div class="lateral__fim">
          ${botaoTema}
          <button
            type="button"
            class="av-btn av-btn--fantasma"
            onClick=${() => (aviso ? setSaindo(true) : loja.sair())}
          >
            <${Icone} nome="sair" />
            ${sair}
          </button>
        </div>
      </aside>
      <button
        type="button"
        class="av-gaveta-veu"
        aria-label="Fechar menu"
        tabindex="-1"
        onClick=${fechar}
      />
      <div class="palco" inert=${aberta}>
        ${!ligada &&
        html`<p class="rede" role="status">
          <${Icone} nome="aviso" />
          Conexão perdida. Tentando voltar, e seu lugar está guardado.
        </p>`}
        ${children}
      </div>
    </div>

    <footer class="av-status">
      <span class="av-status__chip">[jp]</span>
      <span class="av-status__seg">
        <span class="av-ponto ${ligada ? '' : 'av-ponto--neutro'}" />
        <strong>${ligada ? 'conectado' : 'reconectando'}</strong>
      </span>
      <span class="av-status__seg">sala <strong>${sala?.codigo}</strong></span>
      <span class="av-status__seg av-status__seg--opcional">
        ia <strong>${sala?.ia.modelo ?? 'frases prontas'}</strong>
      </span>
    </footer>

    ${saindo &&
    html`<${Pergunta}
      titulo="${sair}?"
      confirmar=${sair}
      desistir="Continuar jogando"
      aoConfirmar=${() => loja.sair()}
      aoFechar=${() => setSaindo(false)}
    >
      ${aviso}
    <//>`}
  </div>`;
}
