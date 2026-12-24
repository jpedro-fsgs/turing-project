// @ts-check
import { nomeDa } from '../../jogo/identidades.js';
import { html, useState } from '../../vendor/preact.js';
import { contar, juntarNomes } from '../texto.js';
import { Abas } from './abas.js';
import { Avatar } from './basicos.js';
import { Corpo } from './mensagem.js';

/** @typedef {import('../../jogo/tipos.js').RodadaPassada} RodadaPassada */

/**
 * As rodadas que já acabaram, como a pessoa as viu. Os nomes mudam a cada
 * rodada, e o jeito de escrever não: é o que serve para achar a IA, e também
 * para se passar por ela.
 *
 * @param {{ passadas: RodadaPassada[] }} props
 */
export function Passadas({ passadas }) {
  /** A que a pessoa escolheu ver. Sem escolha, a mais recente. */
  const [escolhida, setEscolhida] = useState(/** @type {number | null} */ (null));
  if (passadas.length === 0) return null;
  const achada = passadas.findIndex((r) => r.numero === escolhida);
  const aberta = achada === -1 ? passadas.length - 1 : achada;
  return html`<details class="passadas">
    <summary><h2 id="titulo-passadas">Rodadas passadas</h2></summary>
    <div class="passadas__corpo">
      <p class="apoio">
        Os nomes eram outros, mas a turma é a mesma. Compare o jeito de escrever, para achar a IA ou
        para passar por ela.
      </p>
      <${Abas}
        id="passadas"
        titulo="titulo-passadas"
        nomes=${passadas.map((r) => `Rodada ${r.numero}`)}
        aberta=${aberta}
        abrir=${(/** @type {number} */ i) => setEscolhida(passadas[i].numero)}
      >
        <${Passada} r=${passadas[aberta]} />
      <//>
    </div>
  </details>`;
}

/** @param {{ r: RodadaPassada }} props */
function Passada({ r }) {
  const votos = new Map(r.recebidos.map((x) => [x.autor, x.votos]));
  const autores = (r.falas[0] ?? []).map((m) => m.autor);
  // A IA vem primeiro: é com ela que se compara.
  const ordem = [...autores].sort((a, b) => Number(r.ias.includes(b)) - Number(r.ias.includes(a)));
  return html`<h3 class="av-card__titulo">${r.pergunta ?? 'Conversa livre'}</h3>
    <p class="apoio">${contarPassada(r)}</p>
    <ul>
      ${ordem.map(
        (autor) => html`<li key=${autor} class="mensagem ${autor === 'voce' ? 'mensagem--voce' : ''}">
          <${Avatar} quem=${autor} />
          <div>
            <p class="mensagem__cabeca">
              <strong class="mensagem__autor">${nomeDa(autor)}</strong>
              ${r.ias.includes(autor) && html`<span class="av-badge av-badge--primaria">IA</span>`}
              ${r.eliminado === autor && html`<span class="av-badge">Saiu</span>`}
              ${r.voto === autor && html`<span class="av-badge">Seu voto</span>`}
              <span class="av-indice">${contar(votos.get(autor) ?? 0, 'voto', 'votos')}</span>
            </p>
            ${r.falas.map((fala, i) => {
              const m = fala.find((x) => x.autor === autor);
              return m && html`<p key=${i} class="mensagem__texto"><${Corpo} m=${m} /></p>`;
            })}
          </div>
        </li>`,
      )}
    </ul>`;
}

/** Quem era a IA e em quem a pessoa votou. @param {RodadaPassada} r */
function contarPassada({ ias, todasReveladas, eliminado, voto }) {
  const partes = [];
  if (ias.length > 0) {
    partes.push(`${juntarNomes(ias.map(nomeDa))} ${ias.length > 1 ? 'eram as IAs' : 'era a IA'}.`);
  } else {
    partes.push(todasReveladas ? 'Só tinha gente na mesa.' : 'O jogo ainda não contou quem era a IA.');
  }
  if (eliminado === 'voce') partes.push('A sala tirou você, achando que era ela.');
  else if (eliminado && !ias.includes(eliminado)) partes.push(`${nomeDa(eliminado)} saiu, e era gente.`);
  if (voto === null) partes.push('Você não votou.');
  else partes.push(voto === 'nenhuma' ? 'Você disse que não tinha IA.' : `Você votou em ${nomeDa(voto)}.`);
  return partes.join(' ');
}
