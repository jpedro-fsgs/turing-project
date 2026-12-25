import { useEffect, useRef } from 'preact/hooks';
import { nomeDa } from '../../jogo/identidades.ts';
import { Avatar } from './basicos.tsx';
import { lembrar } from './lembrar.tsx';
import { Corpo, lerMensagem } from './mensagem.tsx';
import { BotaoModerar } from './moderar.tsx';
import type { Autor, MensagemVista } from '../../jogo/tipos.ts';
import type { Estado, PartidaNaTela } from '../estado.ts';

/**
 * As mensagens da rodada, fala por fala.
 * @param props `moderar` só vem para quem comanda a sala
 */
export function Conversa({
  partida,
  falas,
  moderar,
}: {
  partida: PartidaNaTela;
  falas: Estado['falas'];
  moderar?: (quem: Autor) => void;
}) {
  const { fase, outros, papel } = partida;
  const escrevendo = fase === 'escrita';
  const ultima = useRef<HTMLElement>(null);
  useEffect(() => {
    ultima.current?.scrollIntoView({ block: 'start' });
  }, [falas.length, escrevendo]);

  if (falas.length === 0) {
    return (
      <div class="mesa">
        <p class="apoio">
          Nesta rodada, é assim que você vê a mesa. Cada pessoa vê nomes diferentes.
        </p>
        <ul class="mesa__gente">
          {outros.map((n) => (
            <li key={n}>
              <Avatar quem={n} grande />
              {nomeDa(n)}
            </li>
          ))}
          {papel === 'escreve' && (
            <li>
              <Avatar quem="voce" grande />
              Você
            </li>
          )}
        </ul>
      </div>
    );
  }
  return (
    <div class="conversa">
      {falas.map((fala, i) => (
        <section
          key={i}
          ref={i === falas.length - 1 ? ultima : null}
          class="fala"
          aria-label={`Fala ${i + 1}`}
        >
          {partida.config.falas > 1 && <h2 class="fala__numero">Fala {i + 1}</h2>}
          <ul>
            {fala.map((m) => (
              <Mensagem key={m.autor} m={m} moderar={moderar} />
            ))}
          </ul>
        </section>
      ))}
      <Locucao falas={falas} />
    </div>
  );
}

const Mensagem = lembrar(function Mensagem({
  m,
  moderar,
}: {
  m: MensagemVista;
  moderar?: (quem: Autor) => void;
}) {
  return (
    <li class={`mensagem ${m.autor === 'voce' ? 'mensagem--voce' : ''}`}>
      <Avatar quem={m.autor} />
      <div>
        <strong class="mensagem__autor">{nomeDa(m.autor)}</strong>
        <p class="mensagem__texto">
          <Corpo m={m} />
        </p>
      </div>
      {moderar && <BotaoModerar quem={m.autor} abrir={moderar} />}
    </li>
  );
});

/**
 * Cada mensagem que terminou, para o leitor de tela dizer uma vez. Anunciar token a token
 * seria só barulho.
 */
function Locucao({ falas }: Pick<Estado, 'falas'>) {
  return (
    <div class="escondido" role="log" aria-label="Mensagens terminadas">
      {falas.map((fala, i) =>
        fala.map(
          (m) =>
            m.estado !== 'correndo' &&
            m.autor !== 'voce' && (
              <p key={`${i}.${m.autor}`}>{`${nomeDa(m.autor)}: ${lerMensagem(m)}`}</p>
            ),
        ),
      )}
    </div>
  );
}
