import { useEffect, useRef, useState } from 'preact/hooks';
import { nomeDa } from '../../jogo/identidades.ts';
import { Avatar } from './basicos.tsx';
import { Corpo, lerMensagem } from './mensagem.tsx';
import { BotaoModerar } from './moderar.tsx';
import type { Autor, VistaPartida } from '../../jogo/tipos.ts';

/**
 * As mensagens da rodada, fala por fala.
 * @param props `moderar` só vem para quem comanda a sala
 */
export function Conversa({
  partida,
  moderar,
}: {
  partida: VistaPartida;
  moderar?: (quem: Autor) => void;
}) {
  const { falas, fase, outros, papel } = partida;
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
              <li key={m.autor} class={`mensagem ${m.autor === 'voce' ? 'mensagem--voce' : ''}`}>
                <Avatar quem={m.autor} />
                <div>
                  <strong class="mensagem__autor">{nomeDa(m.autor)}</strong>
                  <p class="mensagem__texto">
                    <Corpo m={m} />
                  </p>
                </div>
                {moderar && <BotaoModerar quem={m.autor} abrir={moderar} />}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <Locucao falas={falas} />
    </div>
  );
}

/** Quantas mensagens lidas continuam na página. */
const LIDAS = 20;

/**
 * Lê cada mensagem no leitor de tela quando ela termina. Anunciar token a token
 * seria só barulho.
 */
function Locucao({ falas }: Pick<VistaPartida, 'falas'>) {
  const lidas = useRef(new Set<string>());
  // A chave é da mensagem, e não da posição: sem isso, a lista que perde o começo
  // seria lida de novo inteira.
  const [ditas, setDitas] = useState<{ chave: string; texto: string }[]>([]);
  useEffect(() => {
    const novas = (falas.at(-1) ?? []).flatMap((m) => {
      const chave = `${falas.length}.${m.autor}`;
      if (m.estado === 'correndo' || lidas.current.has(chave)) return [];
      lidas.current.add(chave);
      if (m.autor === 'voce') return [];
      return { chave, texto: `${nomeDa(m.autor)}: ${lerMensagem(m)}` };
    });
    if (novas.length > 0) setDitas((antes) => [...antes, ...novas].slice(-LIDAS));
  }, [falas]);
  return (
    <div class="escondido" role="log" aria-label="Mensagens terminadas">
      {ditas.map(({ chave, texto }) => (
        <p key={chave}>{texto}</p>
      ))}
    </div>
  );
}
