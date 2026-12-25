import { FAIXA_ACERTO, PONTOS } from '../../jogo/regras.ts';
import { lembrar } from './lembrar.tsx';

/**
 * Quanto vale cada coisa. Os números saem das regras, não daqui.
 * @param props quanto vale achar a IA nesta mesa. Sem mesa, mostra a faixa.
 */
export const Pontuacao = lembrar(function Pontuacao({ acerto }: { acerto?: number }) {
  const [menor, maior] = FAIXA_ACERTO;
  return (
    <dl class="pontuacao">
      <div>
        <dt>Votar na IA{!acerto && <span>Vale mais quando há mais suspeitos</span>}</dt>
        <dd>{acerto ? `+${acerto}` : `+${menor} a +${maior}`}</dd>
      </div>
      <div>
        <dt>
          Cada voto que você leva
          <span>{acerto ? `Até +${acerto} por rodada` : 'Até o que vale achar a IA'}</span>
        </dt>
        <dd>+{PONTOS.votoRecebido}</dd>
      </div>
      <div>
        <dt>Para a IA, por pessoa que não votou nela</dt>
        <dd>+{PONTOS.enganado}</dd>
      </div>
    </dl>
  );
});

/** O que alguém precisa lembrar no meio da partida. */
export const Lembretes = lembrar(function Lembretes() {
  return (
    <ul class="lembretes">
      <li>Achar a IA e passar por ela valem o mesmo. Dá para fazer os dois.</li>
      <li>
        As rodadas passadas ficam guardadas, com quem era a IA. Compare o jeito dela, ou imite.
      </li>
      <li>Termine a mensagem antes que o stream alcance a palavra que você está escrevendo.</li>
      <li>Os nomes são sorteados a cada rodada, e só você vê os seus.</li>
      <li>
        Para falar de alguém, use <kbd>@</kbd>. Sem ele, cada um lê o nome como outra pessoa.
      </li>
      <li>Mensagem cortada ou silêncio não prova nada: a IA faz isso de propósito.</li>
    </ul>
  );
});
