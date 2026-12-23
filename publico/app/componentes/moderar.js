// @ts-check
import { nomeDa } from '../../jogo/identidades.js';
import { html } from '../../vendor/preact.js';
import { Icone, Janela } from './basicos.js';
import { Corpo } from './mensagem.js';

/**
 * @typedef {import('../../jogo/tipos.js').Identidade} Identidade
 * @typedef {import('../../jogo/tipos.js').VistaPartida} VistaPartida
 * @typedef {import('../loja.js').Loja} Loja
 */

/**
 * O botão que abre as mensagens de alguém para quem comanda a sala.
 * @param {{ quem: Identidade | 'voce', abrir: (quem: Identidade | 'voce') => void }} props
 */
export function BotaoModerar({ quem, abrir }) {
  const rotulo = quem === 'voce' ? 'Apagar mensagem sua' : `Apagar mensagem de ${nomeDa(quem)} ou tirar da sala`;
  return html`<button
    type="button"
    class="av-icone moderar__abrir"
    aria-label=${rotulo}
    title=${rotulo}
    onClick=${() => abrir(quem)}
  >
    <${Icone} nome="opcoes" />
  </button>`;
}

/**
 * O que quem comanda pode fazer com alguém no meio da partida, sem saber quem é.
 *
 * @param {{ loja: Loja, partida: VistaPartida, quem: Identidade | 'voce', aoFechar: () => void }} props
 */
export function Moderar({ loja, partida, quem, aoFechar }) {
  const { rodada, falas } = partida;
  const dele = falas.flatMap((fala, i) =>
    fala.filter((m) => m.autor === quem).map((m) => ({ m, numero: i + 1 })),
  );
  const tirar = () => {
    loja.enviar({ tipo: 'tirar', rodada, quem });
    aoFechar();
  };
  return html`<${Janela}
    titulo=${quem === 'voce' ? 'Suas mensagens' : `Mensagens de ${nomeDa(quem)}`}
    aoFechar=${aoFechar}
    rodape=${(/** @type {() => void} */ fechar) => html`<button
        type="button"
        class="av-btn av-btn--fantasma"
        onClick=${fechar}
      >
        Fechar
      </button>
      ${quem !== 'voce' &&
      html`<button type="button" class="av-btn av-btn--perigo" onClick=${tirar}>Tirar da sala</button>`}`}
  >
    <ul class="moderar">
      ${dele.map(
        ({ m, numero }) => html`<li key=${numero}>
          <p><${Corpo} m=${m} /></p>
          ${m.estado !== 'removida' &&
          m.estado !== 'silencio' &&
          html`<button
            type="button"
            class="av-btn av-btn--secundaria av-btn--p"
            onClick=${() => loja.enviar({ tipo: 'apagar', rodada, quem, fala: numero })}
          >
            Apagar
          </button>`}
        </li>`,
      )}
    </ul>
    <p>Uma mensagem apagada some para todos e do que fica gravado.</p>
    ${quem !== 'voce' &&
    html`<p>
      Tirar da sala apaga tudo o que ${nomeDa(quem)} disse nesta rodada. Se for a IA, ela volta na
      próxima com outro nome, e ninguém fica sabendo. Se for uma pessoa, ela só volta com o
      convite, e trancar a sala impede isso.
    </p>`}
  <//>`;
}
