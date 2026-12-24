import { nomeDa } from '../../jogo/identidades.ts';
import { Icone, Janela } from './basicos.tsx';
import { Corpo } from './mensagem.tsx';
import type { Identidade, VistaPartida } from '../../jogo/tipos.ts';
import type { Loja } from '../loja.ts';

/** O botão que abre as mensagens de alguém para quem comanda a sala. */
export function BotaoModerar({
  quem,
  abrir,
}: {
  quem: Identidade | 'voce';
  abrir: (quem: Identidade | 'voce') => void;
}) {
  const rotulo =
    quem === 'voce' ? 'Apagar mensagem sua' : `Apagar mensagem de ${nomeDa(quem)} ou tirar da sala`;
  return (
    <button
      type="button"
      class="av-icone moderar__abrir"
      aria-label={rotulo}
      title={rotulo}
      onClick={() => abrir(quem)}
    >
      <Icone nome="opcoes" />
    </button>
  );
}

/** O que quem comanda pode fazer com alguém no meio da partida, sem saber quem é. */
export function Moderar({
  loja,
  partida,
  quem,
  aoFechar,
}: {
  loja: Loja;
  partida: VistaPartida;
  quem: Identidade | 'voce';
  aoFechar: () => void;
}) {
  const { rodada, falas } = partida;
  const dele = falas.flatMap((fala, i) =>
    fala.filter((m) => m.autor === quem).map((m) => ({ m, numero: i + 1 })),
  );
  const tirar = () => {
    loja.enviar({ tipo: 'tirar', rodada, quem });
    aoFechar();
  };
  return (
    <Janela
      titulo={quem === 'voce' ? 'Suas mensagens' : `Mensagens de ${nomeDa(quem)}`}
      aoFechar={aoFechar}
      rodape={(fechar) => (
        <>
          <button type="button" class="av-btn av-btn--fantasma" onClick={fechar}>
            Fechar
          </button>
          {quem !== 'voce' && (
            <button type="button" class="av-btn av-btn--perigo" onClick={tirar}>
              Tirar da sala
            </button>
          )}
        </>
      )}
    >
      <ul class="moderar">
        {dele.map(({ m, numero }) => (
          <li key={numero}>
            <p>
              <Corpo m={m} />
            </p>
            {m.estado !== 'removida' && m.estado !== 'silencio' && (
              <button
                type="button"
                class="av-btn av-btn--secundaria av-btn--p"
                onClick={() => loja.enviar({ tipo: 'apagar', rodada, quem, fala: numero })}
              >
                Apagar
              </button>
            )}
          </li>
        ))}
      </ul>
      <p>Uma mensagem apagada some para todos e do que fica gravado.</p>
      {quem !== 'voce' && (
        <p>
          Tirar da sala apaga tudo o que {nomeDa(quem)} disse nesta rodada. Se for a IA, ela volta
          na próxima com outro nome, e ninguém fica sabendo. Se for uma pessoa, ela só volta com o
          convite, e trancar a sala impede isso.
        </p>
      )}
    </Janela>
  );
}
