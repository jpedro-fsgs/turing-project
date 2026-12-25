import { nomeDa } from '../../jogo/identidades.ts';
import type { MensagemVista, TrechoVisto } from '../../jogo/tipos.ts';

/** O texto de uma mensagem, com os nomes que quem olha enxerga. */
function Trechos({ trechos }: { trechos: readonly TrechoVisto[] }) {
  return trechos.map((t, i) =>
    'texto' in t ? (
      t.texto
    ) : (
      <span key={i} class={`mencao ${t.mencao === 'voce' ? 'mencao--voce' : ''}`}>
        @{nomeDa(t.mencao)}
      </span>
    ),
  );
}

/** O que se lê no lugar de uma mensagem sem texto. */
const SEM_TEXTO = Object.freeze({
  silencio: 'ficou em silêncio',
  removida: 'mensagem apagada por quem comanda a sala',
});

/** O corpo de uma mensagem: o que saiu, o cursor de quem ainda corre, ou por que não há texto. */
export function Corpo({ m }: { m: MensagemVista }) {
  if (m.estado === 'silencio' || m.estado === 'removida') {
    return <span class="silencio">{SEM_TEXTO[m.estado]}</span>;
  }
  return (
    <>
      <Trechos trechos={m.trechos} />
      {m.estado === 'correndo' && <span class="cursor" />}
    </>
  );
}

/** A mesma mensagem em texto corrido, para o leitor de tela. */
export function lerMensagem(m: MensagemVista) {
  if (m.estado === 'silencio' || m.estado === 'removida') return SEM_TEXTO[m.estado];
  return m.trechos.map((t) => ('texto' in t ? t.texto : nomeDa(t.mencao))).join('');
}
