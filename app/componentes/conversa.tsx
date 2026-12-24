import { useEffect, useRef, useState } from 'preact/hooks';
import { nomeDa } from '../../jogo/identidades.ts';
import { Avatar } from './basicos.tsx';
import { Corpo, lerMensagem } from './mensagem.tsx';
import { BotaoModerar } from './moderar.tsx';
import type { Identidade, VistaPartida } from '../../jogo/tipos.ts';

/**
 * As mensagens da rodada, fala por fala.
 * @param props `moderar` só vem para quem comanda a sala
 */
export function Conversa({
  partida,
  moderar,
}: {
  partida: VistaPartida;
  moderar?: (quem: Identidade | 'voce') => void;
}) {
  const { falas, fase, outros, papel } = partida;
  const ultima = useRef<HTMLElement>(null);
  useEffect(() => {
    ultima.current?.scrollIntoView({ block: 'start' });
  }, [falas.length, fase === 'escrita']);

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
      <Locucao partida={partida} />
    </div>
  );
}

/**
 * Lê cada mensagem no leitor de tela quando ela termina. Anunciar token a token
 * seria só barulho.
 */
function Locucao({ partida }: { partida: VistaPartida }) {
  const lidas = useRef(new Set<string>());
  const [ditas, setDitas] = useState<string[]>([]);
  const fala = partida.falas.length;
  const atual = partida.falas.at(-1) ?? [];
  const prontas = atual.filter((m) => m.estado !== 'correndo');
  useEffect(() => {
    const novas = prontas.filter((m) => !lidas.current.has(`${fala}.${m.autor}`));
    if (novas.length === 0) return;
    for (const m of novas) lidas.current.add(`${fala}.${m.autor}`);
    const textos = novas
      .filter((m) => m.autor !== 'voce')
      .map((m) => `${nomeDa(m.autor)}: ${lerMensagem(m)}`);
    setDitas((antes) => [...antes.slice(-20), ...textos]);
  }, [fala, prontas.length]);
  return (
    <div class="escondido" role="log" aria-label="Mensagens terminadas">
      {ditas.map((d, i) => (
        <p key={`${i}${d}`}>{d}</p>
      ))}
    </div>
  );
}
