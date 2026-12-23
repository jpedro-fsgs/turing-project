// @ts-check
import { nomeDa } from '../../../jogo/identidades.js';
import { html } from '../../vendor/preact.js';
import { Avatar, contar } from './basicos.js';
import { Corpo } from './conversa.js';

/**
 * @typedef {import('../../../jogo/tipos.js').Identidade} Identidade
 * @typedef {import('../../../jogo/tipos.js').Revelacao} Revelacao
 * @typedef {import('../../../jogo/tipos.js').VistaPartida} VistaPartida
 */

/** Tudo o que alguém disse na rodada. @param {{ partida: VistaPartida, autor: string }} props */
function Dito({ partida, autor }) {
  const mensagens = partida.falas.flatMap((fala) => fala.filter((m) => m.autor === autor));
  return html`<span class="carta__dito">
    ${mensagens.map((m, i) => html`<span key=${i}><${Corpo} m=${m} /></span>`)}
  </span>`;
}

/**
 * Uma carta por suspeito, com o que ele disse. Aqui se escolhe em quem votar.
 *
 * @param {object} props
 * @param {VistaPartida} props.partida
 * @param {string | null} props.escolha
 * @param {(em: string) => void} props.escolher
 */
export function CartasDeVoto({ partida, escolha, escolher }) {
  const surpresa = partida.config.ias === 'surpresa';
  return html`<fieldset class="cartas" disabled=${!partida.podeVotar}>
    <legend class="escondido">Quem é a IA</legend>
    ${partida.outros.map(
      (n) => html`<label key=${n} class="av-card av-card--compacto carta ${escolha === n ? 'av-selecionado carta--marcada' : ''}">
        <span class="carta__topo">
          <${Avatar} quem=${n} />
          <strong class="av-card__titulo">${nomeDa(n)}</strong>
          <span class="av-escolha">
            <input
              type="radio"
              name="voto"
              value=${n}
              checked=${escolha === n}
              onChange=${() => escolher(n)}
            />
          </span>
        </span>
        <${Dito} partida=${partida} autor=${n} />
      </label>`,
    )}
    ${surpresa &&
    html`<label class="av-card av-card--compacto carta ${escolha === 'nenhuma' ? 'av-selecionado carta--marcada' : ''}">
      <span class="carta__topo">
        <strong class="av-card__titulo">Nenhuma IA</strong>
        <span class="av-escolha">
          <input
            type="radio"
            name="voto"
            value="nenhuma"
            checked=${escolha === 'nenhuma'}
            onChange=${() => escolher('nenhuma')}
          />
        </span>
      </span>
      <span class="carta__dito apoio">Nesta rodada só tem gente na mesa</span>
    </label>`}
  </fieldset>`;
}

/**
 * As mesmas cartas, viradas: quem era quem e quantos votos levou. Ficam na
 * ordem da votação, para o olho achar cada uma onde estava.
 *
 * @param {{ partida: VistaPartida, revelacao: Revelacao }} props
 */
export function CartasViradas({ partida, revelacao }) {
  const votos = new Map(revelacao.recebidos.map((r) => [r.autor, r.votos]));
  const ordem = [...partida.outros, ...(votos.has('voce') ? ['voce'] : [])];
  return html`<ul class="cartas">
    ${ordem.map((n) => {
      const eraIa = revelacao.ias
        ? revelacao.ias.includes(n)
        : revelacao.eliminado === n && revelacao.eliminadoEraIa;
      const saiu = revelacao.eliminado === n;
      const recebidos = votos.get(n) ?? 0;
      return html`<li
        key=${n}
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
      </li>`;
    })}
  </ul>`;
}
