// @ts-check
import { html, render, useEffect, useState } from '../vendor/preact.js';
import { Alerta, Marca } from './componentes/basicos.js';
import { BotaoTema, Moldura } from './componentes/moldura.js';
import { TelaFim } from './telas/fim.js';
import { TelaInicio } from './telas/inicio.js';
import { LateralDaPartida, TelaPartida } from './telas/partida.js';
import { TelaSala } from './telas/sala.js';

/** @typedef {import('./loja.js').Loja} Loja */

/**
 * O que muda de uma casa para outra: o servidor de verdade ou a demonstração.
 *
 * @typedef {object} Casa
 * @property {Loja} loja
 * @property {string} convite código da sala que veio no endereço, ou vazio
 * @property {{ ler(chave: string): string | null, gravar(chave: string, valor: string): void }} memoria
 * @property {'escuro' | 'claro'} [tema] sem ele, quem troca o tema é a casa
 * @property {string} [soTreino] na demonstração não há a quem convidar: diz quem joga como IA
 */

/** @param {Element} raiz @param {Casa} casa */
export function montar(raiz, casa) {
  render(html`<${App} ...${casa} />`, raiz);
}

/** @param {Casa} props */
function App({ loja, convite, memoria, tema: temaInicial, soTreino }) {
  const [, atualizar] = useState(0);
  const [tema, setTema] = useState(temaInicial ?? 'escuro');
  /** O placar que a pessoa já fechou, para voltar à sala. */
  const [fechado, setFechado] = useState(/** @type {number | null} */ (null));
  useEffect(() => loja.assinar(() => atualizar((n) => n + 1)), [loja]);
  usarAlturaVisivel();

  const trocarTema = () => {
    const novo = tema === 'escuro' ? 'claro' : 'escuro';
    document.documentElement.dataset.theme = novo;
    memoria.gravar('tema', novo);
    setTema(novo);
  };
  const botaoTema = temaInicial && html`<${BotaoTema} tema=${tema} trocarTema=${trocarTema} />`;
  const { sala, partida } = loja.jogo;

  if (loja.rede === 'outra-aba') return html`<${OutraAba} loja=${loja} />`;
  if (!sala) {
    if (loja.rede === 'religando') return html`<${Voltando} />`;
    return html`<${TelaInicio}
      loja=${loja}
      botaoTema=${botaoTema}
      convite=${convite}
      soTreino=${soTreino}
      nomeSalvo=${memoria.ler('nome') ?? ''}
      salvarNome=${(/** @type {string} */ nome) => memoria.gravar('nome', nome)}
    />`;
  }

  const acabou = partida?.fase === 'fim';
  const jogando = partida !== null && !acabou;
  const noPlacar = acabou && fechado !== partida.inicioEm;
  return html`<${Moldura}
    loja=${loja}
    botaoTema=${botaoTema}
    sair=${jogando ? 'Sair da partida' : 'Sair da sala'}
    aviso=${jogando ? 'A partida segue sem você, e não dá para voltar a ela.' : undefined}
    lateral=${html`<${LateralDaPartida} loja=${loja} />`}
  >
    ${jogando
      ? html`<${TelaPartida} loja=${loja} />`
      : noPlacar
        ? html`<${TelaFim} loja=${loja} voltarASala=${() => setFechado(partida.inicioEm)} />`
        : html`<${TelaSala} loja=${loja} soTreino=${soTreino} />`}
  <//>`;
}

/** A página recarregou no meio de uma sala e está voltando para ela. */
function Voltando() {
  return html`<div class="av-app av-varredura espera" aria-busy="true">
    <div class="av-topo__marca"><${Marca} /></div>
    <p class="apoio" role="status">Voltando para a sala</p>
  </div>`;
}

/** @param {{ loja: Loja }} props */
function OutraAba({ loja }) {
  return html`<main class="av-app espera">
    <div class="av-topo__marca"><${Marca} /></div>
    <${Alerta} tipo="aviso" titulo="O jogo está aberto em outra aba">
      Cada pessoa joga em uma aba por vez.
    <//>
    <button type="button" class="av-btn av-btn--primaria av-btn--g" onClick=${() => loja.retomar()}>
      Jogar nesta aba
    </button>
  </main>`;
}

/**
 * No celular o teclado cobre a página sem mudar a altura dela. Esta conta deixa
 * o app do tamanho do que se vê, com o campo de escrita logo acima do teclado.
 */
function usarAlturaVisivel() {
  useEffect(() => {
    const visor = window.visualViewport;
    if (!visor) return;
    const medir = () => {
      // Com zoom a conta não vale: a pessoa está vendo um pedaço de propósito.
      if (visor.scale > 1.01) return;
      const raiz = document.documentElement;
      raiz.style.setProperty('--altura', `${visor.height}px`);
      raiz.toggleAttribute('data-baixa', visor.height < 480);
      window.scrollTo(0, 0);
    };
    medir();
    visor.addEventListener('resize', medir);
    return () => visor.removeEventListener('resize', medir);
  }, []);
}
