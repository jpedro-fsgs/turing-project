import { useRef } from 'preact/hooks';
import type { ComponentChildren } from 'preact';

/**
 * Abas de um conjunto pequeno. As setas andam entre elas, e o Tab segue para o
 * que a aba mostra.
 */
export function Abas({
  id,
  titulo,
  nomes,
  aberta,
  abrir,
  children,
}: {
  /** Começo dos ids, diferente em cada conjunto da página. */
  id: string;
  /** Id de quem dá nome ao conjunto. */
  titulo: string;
  nomes: string[];
  aberta: number;
  abrir: (i: number) => void;
  /** O que a aba aberta mostra. */
  children: ComponentChildren;
}) {
  const lista = useRef<HTMLDivElement>(null);
  const aoTeclar = (e: KeyboardEvent) => {
    const passo = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (passo === 0) return;
    e.preventDefault();
    const nova = (aberta + passo + nomes.length) % nomes.length;
    abrir(nova);
    lista.current?.querySelectorAll('button')[nova]?.focus();
  };
  return (
    <>
      <div
        ref={lista}
        class="av-abas abas"
        role="tablist"
        aria-labelledby={titulo}
        onKeyDown={aoTeclar}
      >
        {nomes.map((nome, i) => (
          <button
            key={nome}
            id={`${id}-aba-${i}`}
            type="button"
            class="av-aba"
            role="tab"
            aria-selected={i === aberta}
            aria-controls={`${id}-painel`}
            tabindex={i === aberta ? 0 : -1}
            onClick={() => abrir(i)}
          >
            {nome}
          </button>
        ))}
      </div>
      <div
        id={`${id}-painel`}
        role="tabpanel"
        aria-labelledby={`${id}-aba-${aberta}`}
        class="abas__painel"
      >
        {children}
      </div>
    </>
  );
}
