// @ts-check
import { nomeDa } from '../../jogo/identidades.js';
import { html } from '../../vendor/preact.js';
import { contar } from '../texto.js';
import { Avatar } from './basicos.js';
import { Corpo } from './mensagem.js';
import { BotaoModerar } from './moderar.js';

/**
 * @typedef {import('../../jogo/tipos.js').Identidade} Identidade
 * @typedef {import('../../jogo/tipos.js').Revelacao} Revelacao
 * @typedef {import('../../jogo/tipos.js').VistaPartida} VistaPartida
 */

/** Tudo o que alguém disse na rodada. @param {{ partida: VistaPartida, autor: string }} props */
function Dito({ partida, autor }) {
  const mensagens = partida.falas.flatMap((fala) => fala.filter((m) => m.autor === autor));
  return html`<span class="carta__dito">
    ${mensagens.map((m, i) => html`<span key=${i}><${Corpo} m=${m} /></span>`)}
  </span>`;
}

/**
 * Uma carta por suspeito, com o que ele disse. Aqui se escolhe em quem votar. Quem
 * só assiste vê as mesmas cartas, sem ter o que marcar.
 *
 * @param {object} props
 * @param {VistaPartida} props.partida
 * @param {string | null} props.escolha
 * @param {(em: string) => void} props.escolher
 * @param {(quem: Identidade | 'voce') => void} [props.moderar] só para quem comanda a sala
 */
export function CartasDeVoto({ partida, escolha, escolher, moderar }) {
  const { podeVotar, outros, config } = partida;
  const carta = (/** @type {string} */ n, /** @type {unknown} */ nome, /** @type {unknown} */ corpo) =>
    html`<${podeVotar ? 'label' : 'div'}
      class="av-card av-card--compacto carta ${escolha === n ? 'av-selecionado carta--marcada' : ''}"
    >
      <span class="carta__topo">
        ${nome}
        ${podeVotar &&
        html`<span class="av-escolha">
          <input
            type="radio"
            name="voto"
            value=${n}
            checked=${escolha === n}
            onChange=${() => escolher(n)}
          />
        </span>`}
      </span>
      ${corpo}
    <//>`;
  return html`<${podeVotar ? 'fieldset' : 'div'} class="cartas">
    ${podeVotar && html`<legend class="escondido">Quem é a IA</legend>`}
    ${outros.map(
      (n) => html`<div key=${n} class="carta-caixa">
        ${carta(
          n,
          html`<${Avatar} quem=${n} /><strong class="av-card__titulo">${nomeDa(n)}</strong>`,
          html`<${Dito} partida=${partida} autor=${n} />`,
        )}
        ${moderar && html`<${BotaoModerar} quem=${n} abrir=${moderar} />`}
      </div>`,
    )}
    ${podeVotar &&
    config.ias === 'surpresa' &&
    carta(
      'nenhuma',
      html`<strong class="av-card__titulo">Nenhuma IA</strong>`,
      html`<span class="carta__dito apoio">Nesta rodada só tem gente na mesa</span>`,
    )}
  <//>`;
}

/**
 * As mesmas cartas, viradas: quem era quem e quantos votos levou. Ficam na
 * ordem da votação, para o olho achar cada uma onde estava.
 *
 * @param {object} props
 * @param {VistaPartida} props.partida
 * @param {Revelacao} props.revelacao
 * @param {(quem: Identidade | 'voce') => void} [props.moderar] só para quem comanda a sala
 */
export function CartasViradas({ partida, revelacao, moderar }) {
  const votos = new Map(revelacao.recebidos.map((r) => [r.autor, r.votos]));
  /** @type {(Identidade | 'voce')[]} */
  const ordem = [...partida.outros, ...(votos.has('voce') ? [/** @type {const} */ ('voce')] : [])];
  return html`<ul class="cartas">
    ${ordem.map((n) => {
      const saiu = revelacao.eliminado === n;
      const eraIa = revelacao.ias
        ? revelacao.ias.includes(n)
        : revelacao.poupada === n || (saiu && revelacao.eliminadoEraIa);
      const recebidos = votos.get(n) ?? 0;
      return html`<li key=${n} class="carta-caixa">
        <div
          class="av-card av-card--compacto carta ${eraIa || saiu ? 'av-selecionado carta--marcada' : ''}"
        >
          <span class="carta__topo">
            <${Avatar} quem=${n} />
            <strong class="av-card__titulo">${nomeDa(n)}</strong>
            ${eraIa && html`<span class="av-badge av-badge--primaria">IA</span>`}
            ${saiu && html`<span class="av-badge">Saiu</span>`}
            ${partida.voto === n && html`<span class="av-badge">Seu voto</span>`}
          </span>
          <${Dito} partida=${partida} autor=${n} />
          <span class="carta__votos">${contar(recebidos, 'voto', 'votos')}</span>
        </div>
        ${moderar && html`<${BotaoModerar} quem=${n} abrir=${moderar} />`}
      </li>`;
    })}
  </ul>`;
}
