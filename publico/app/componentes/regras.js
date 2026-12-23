// @ts-check
import { PONTOS } from '../../../jogo/regras.js';
import { html } from '../../vendor/preact.js';

/** Quanto vale cada coisa. Os números saem das regras, não daqui. */
export function Pontuacao() {
  return html`<dl class="pontuacao">
    <div>
      <dt>Votar na IA</dt>
      <dd>+${PONTOS.acerto}</dd>
    </div>
    <div>
      <dt>Receber um voto, até ${PONTOS.tetoVotosRecebidos} por rodada</dt>
      <dd>+${PONTOS.votoRecebido}</dd>
    </div>
    <div>
      <dt>Para a IA, por pessoa que não votou nela</dt>
      <dd>+${PONTOS.enganado}</dd>
    </div>
  </dl>`;
}

/** O que alguém precisa lembrar no meio da partida. */
export function Lembretes() {
  return html`<ul class="lembretes">
    <li>Termine a mensagem antes que o stream alcance a palavra que você está escrevendo.</li>
    <li>Os nomes são sorteados a cada rodada, e só você vê os seus.</li>
    <li>Para falar de alguém, use <kbd>@</kbd>. Sem ele, cada um lê o nome como outra pessoa.</li>
    <li>Mensagem cortada não prova nada: a IA também corta as dela de propósito.</li>
  </ul>`;
}
