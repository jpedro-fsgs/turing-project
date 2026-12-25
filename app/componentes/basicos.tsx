import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { DESENHOS, LOGO, LOGO_PEQUENA, tracar } from '../desenhos.ts';
import { lembrar } from './lembrar.tsx';

/** Traços de 1,5 px, em `currentColor`. */
const ICONES = {
  menu: [20, 'M3 5.5h14M3 10h14M3 14.5h14'],
  info: [18, 'M1.75 9a7.25 7.25 0 1 0 14.5 0a7.25 7.25 0 1 0-14.5 0M9 8v4.5M9 5.5v.5'],
  aviso: [18, 'M9 2.5 16 15H2zM9 7v4M9 12.8v.4'],
  perigo: [18, 'M1.75 9a7.25 7.25 0 1 0 14.5 0a7.25 7.25 0 1 0-14.5 0M6.5 6.5l5 5M11.5 6.5l-5 5'],
  erro: [16, 'M1.5 8a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0-13 0M8 4.5v4M8 11v.5'],
  copiar: [16, 'M5.5 5.5v-3h8v8h-3M2.5 5.5h8v8h-8z'],
  compartilhar: [16, 'M5.5 6.5h-2v7h9v-7h-2M8 10V1.75M5.25 4.5 8 1.75l2.75 2.75'],
  mais: [16, 'M8 3v10M3 8h10'],
  opcoes: [16, 'M2.75 8h1.5M7.25 8h1.5M11.75 8h1.5'],
  fechar: [16, 'M4 4l8 8M12 4l-8 8'],
  certo: [16, 'M3 8.5l3.5 3.5L13 4.5'],
  sair: [16, 'M6.5 2.5h-4v11h4M6 8h7.5M10.5 5l3 3-3 3'],
  sol: [
    16,
    'M5.25 8a2.75 2.75 0 1 0 5.5 0a2.75 2.75 0 1 0-5.5 0M8 1.5v1.75M8 12.75v1.75M1.5 8h1.75M12.75 8h1.75M3.4 3.4l1.25 1.25M11.35 11.35l1.25 1.25M3.4 12.6l1.25-1.25M11.35 4.65l1.25-1.25',
  ],
  lua: [16, 'M13.25 9.6A5.75 5.75 0 1 1 6.4 2.75a4.6 4.6 0 0 0 6.85 6.85z'],
} as const satisfies Record<string, readonly [lado: number, caminho: string]>;

export function Icone({ nome }: { nome: keyof typeof ICONES }) {
  const [lado, d] = ICONES[nome];
  return (
    <svg
      viewBox={`0 0 ${lado} ${lado}`}
      width={lado}
      height={lado}
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

const CAMINHOS: ReadonlyMap<string, string> = new Map(
  Object.entries(DESENHOS).map(([nome, linhas]) => [nome, tracar(linhas)]),
);

/**
 * O rosto de alguém. Quem está atrás de uma criatura aparece com o desenho
 * dela; quem tem nome de verdade aparece com a inicial.
 */
export function Avatar({
  quem,
  nome = '?',
  grande,
}: {
  quem?: keyof typeof DESENHOS;
  nome?: string;
  grande?: boolean;
}) {
  const d = quem && CAMINHOS.get(quem);
  const classe = `avatar${quem === 'voce' ? ' avatar--voce' : ''}${grande ? ' avatar--g' : ''}`;
  return (
    <span class={classe} aria-hidden="true">
      {d ? (
        <svg viewBox="0 0 11 11" shape-rendering="crispEdges">
          <path d={d} />
        </svg>
      ) : (
        Array.from(nome)[0].toUpperCase()
      )}
    </span>
  );
}

/** Uma imagem com versão para cada tema. A do outro tema nem chega a ser baixada. */
export function ImagemDoTema({
  de,
  alt,
  ...medidas
}: {
  de: Readonly<{ escura: string; clara: string }>;
  alt: string;
  width?: number;
  height: number;
}) {
  return (
    <>
      <img class="av-so-escuro" loading="lazy" src={de.escura} alt={alt} {...medidas} />
      <img class="av-so-claro" loading="lazy" src={de.clara} alt={alt} {...medidas} />
    </>
  );
}

/** A logo, sem o nome. Um ponto do desenho ocupa sempre um número inteiro de px. */
export const Logo = lembrar(function Logo({
  linhas = LOGO,
  ponto,
}: {
  linhas?: readonly string[];
  ponto: number;
}) {
  const [largura, altura] = [linhas[0].length, linhas.length];
  return (
    <svg
      class="logo"
      viewBox={`0 0 ${largura} ${altura}`}
      width={largura * ponto}
      height={altura * ponto}
      shape-rendering="crispEdges"
      aria-hidden="true"
    >
      <path d={tracar(linhas)} />
      <path class="logo__gente" d={tracar(linhas, '+')} />
      <path class="logo__olho" d={tracar(linhas, 'o')} />
    </svg>
  );
});

/** O nome do produto, como o Alvorada pede: caixa baixa e ponto carmesim. */
export const Marca = lembrar(function Marca() {
  return (
    <>
      <Logo linhas={LOGO_PEQUENA} ponto={2} />
      <span>
        turing & turning<span class="sinal">.</span>
      </span>
    </>
  );
});

export function Alerta({
  tipo,
  titulo,
  children,
}: {
  tipo: 'info' | 'aviso' | 'perigo';
  titulo?: string;
  children?: ComponentChildren;
}) {
  return (
    <div class={`av-alerta av-alerta--${tipo}`} role={tipo === 'perigo' ? 'alert' : 'status'}>
      <Icone nome={tipo} />
      <div>
        {titulo && <strong>{titulo}</strong>}
        {children}
      </div>
    </div>
  );
}

/** Em ms do servidor. */
interface Prazo {
  inicio: number;
  fim: number;
  deslocamento: number;
}

/** O horizonte: a linha carmesim que encolhe com o tempo que resta. */
export function Horizonte({ inicio, fim, deslocamento }: Prazo) {
  const estilo = useMemo(
    () => ({
      animationDuration: `${fim - inicio}ms`,
      animationDelay: `${inicio - (Date.now() - deslocamento)}ms`,
    }),
    // Calculado uma vez por prazo: mudar o atraso no meio faria a linha saltar.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [inicio, fim],
  );
  return <span class="horizonte" key={fim} style={estilo} aria-hidden="true" />;
}

/** Segundos que faltam para um prazo. Só acorda quando o número muda. */
function useSegundos({ fim, deslocamento }: Omit<Prazo, 'inicio'>) {
  const prazo = fim + deslocamento;
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    let id: ReturnType<typeof setTimeout> | undefined;
    const virar = () => {
      const certo = Date.now();
      setAgora(certo);
      if (certo < prazo) id = setTimeout(virar, (prazo - certo) % 1000 || 1000);
    };
    virar();
    return () => clearTimeout(id);
  }, [prazo]);
  return Math.max(0, Math.ceil((prazo - agora) / 1000));
}

export function Cronometro(props: Omit<Prazo, 'inicio'>) {
  const resta = useSegundos(props);
  return (
    <span class="cronometro" role="timer">
      {Math.floor(resta / 60)}:{String(resta % 60).padStart(2, '0')}
    </span>
  );
}

/**
 * Uma janela por cima da tela. O `<dialog>` do navegador já prende o foco, fecha
 * com Esc e devolve o foco a quem abriu.
 */
export function Janela({
  titulo,
  rodape,
  aoFechar,
  children,
}: {
  titulo: string;
  /** Os botões. */
  rodape: (fechar: () => void) => ComponentChildren;
  aoFechar: () => void;
  children?: ComponentChildren;
}) {
  const caixa = useRef<HTMLDialogElement>(null);
  useEffect(() => caixa.current?.showModal(), []);
  return (
    <dialog ref={caixa} class="av-modal" aria-labelledby="titulo-janela" onClose={aoFechar}>
      <div class="av-modal__cabeca">
        <h2 id="titulo-janela">{titulo}</h2>
      </div>
      <div class="av-modal__corpo">{children}</div>
      <div class="av-modal__rodape">{rodape(() => caixa.current?.close())}</div>
    </dialog>
  );
}

/** Uma pergunta que interrompe, antes de algo que não tem volta. */
export function Pergunta({
  titulo,
  confirmar,
  desistir,
  aoConfirmar,
  aoFechar,
  children,
}: {
  titulo: string;
  confirmar: string;
  desistir: string;
  aoConfirmar: () => void;
  aoFechar: () => void;
  children?: ComponentChildren;
}) {
  return (
    <Janela
      titulo={titulo}
      aoFechar={aoFechar}
      rodape={(fechar) => (
        <>
          <button type="button" class="av-btn av-btn--fantasma" onClick={fechar}>
            {desistir}
          </button>
          <button type="button" class="av-btn av-btn--perigo" onClick={aoConfirmar}>
            {confirmar}
          </button>
        </>
      )}
    >
      {children}
    </Janela>
  );
}

/** Liga e desliga. */
export function Chave({
  ligada,
  aoMudar,
  ajuda,
  children,
}: {
  ligada: boolean;
  aoMudar: (ligada: boolean) => void;
  ajuda?: string;
  /** O rótulo. */
  children?: ComponentChildren;
}) {
  return (
    <label class="av-escolha chave">
      <input
        type="checkbox"
        class="av-switch"
        // O checkbox já diz se está ligado.
        // oxlint-disable-next-line jsx-a11y/role-has-required-aria-props
        role="switch"
        checked={ligada}
        onChange={(e) => aoMudar(e.currentTarget.checked)}
      />
      <span>
        {children}
        {ajuda && <span class="av-campo__ajuda">{ajuda}</span>}
      </span>
    </label>
  );
}

/** O aviso que passa: um por vez, com o tempo na linha de baixo. */
export function Toast({ texto }: { texto: string }) {
  return (
    <div class="av-toast toast" role="status">
      <Icone nome="certo" />
      <strong>{texto}</strong>
      <span class="av-toast__tempo" />
    </div>
  );
}

/**
 * Leva o foco ao título de uma tela que acabou de abrir. O botão que trouxe até
 * ela sumiu, e sem isso o leitor de tela recomeçaria do topo da página.
 * @param vale falso quando a página acabou de carregar
 */
export function useFocoInicial(vale = true) {
  const titulo = useRef<HTMLHeadingElement>(null);
  // Vale o que era quando a tela abriu.
  const [levar] = useState(vale);
  useEffect(() => {
    if (levar && !document.querySelector('dialog[open]'))
      titulo.current?.focus({ preventScroll: true });
  }, [levar]);
  return titulo;
}
