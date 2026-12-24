import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { nomeDa } from '../../jogo/identidades.ts';
import { filtrarIdentidades, mencaoEmAndamento } from '../../jogo/mencoes.ts';
import { LIMITE_TEXTO, sugestoesPorPartida } from '../../jogo/regras.ts';
import { sugerir } from '../../jogo/sugestoes.ts';
import { inicioDaPalavra, limparRascunho, semAcento } from '../../jogo/texto.ts';
import { contar } from '../texto.ts';
import { Avatar, Cronometro, Icone } from './basicos.tsx';
import type { Identidade, Rascunho, VistaPartida } from '../../jogo/tipos.ts';
import type { Loja } from '../loja.ts';

/**
 * Onde a pessoa escreve e vê o stream chegando. O texto fica num `<textarea>`
 * comum. Atrás dele, um espelho com as mesmas medidas pinta os tokens que já
 * saíram e a linha carmesim que persegue o cursor.
 *
 * O campo não é controlado: mexer no valor a cada tecla atrapalharia acentos,
 * corretores e teclados de celular. A tela só escreve nele quando o texto muda
 * por outro caminho, como uma sugestão aceita.
 */
export function Escrita({ loja, partida }: { loja: Loja; partida: VistaPartida }) {
  const { rascunho, saldo, deslocamento } = loja.jogo;
  const { fase, fimEm } = partida;
  const campo = useRef<HTMLTextAreaElement>(null);
  /** Para onde levar o cursor depois de trocar o texto. */
  const destino = useRef<number>(null);
  const [cursor, setCursor] = useState(0);
  const [marcada, setMarcada] = useState(0);
  /** O texto em que a pessoa apertou Esc para fechar as ajudas. */
  const [dispensado, setDispensado] = useState<string | null>(null);

  const correndo = fase === 'stream';
  const aberta = (fase === 'escrita' || correndo) && !rascunho.cortada && !rascunho.encerrada;
  const { texto } = rascunho;

  useLayoutEffect(() => {
    const el = campo.current;
    if (!el || (limparRascunho(el.value) === texto && destino.current === null)) return;
    const onde = Math.min(destino.current ?? texto.length, texto.length);
    destino.current = null;
    el.value = texto;
    el.setSelectionRange(onde, onde);
    setCursor(onde);
  }, [texto]);

  useEffect(() => {
    if (fase === 'escrita' && !document.querySelector('dialog[open]')) campo.current?.focus();
  }, [fase, partida.fala]);

  const mencao = aberta && texto !== dispensado ? mencaoEmAndamento(texto, cursor) : null;
  const nomes = mencao
    ? filtrarIdentidades(mencao.busca, partida.outros).filter(
        (n) => semAcento(nomeDa(n)) !== mencao.busca,
      )
    : [];
  const escolhida = Math.min(marcada, nomes.length - 1);
  const noFim = cursor === texto.length;
  const sugestoes = aberta && noFim && saldo > 0 && texto !== dispensado ? sugerir(texto) : [];
  const completando = /\p{L}$/u.test(texto) && sugestoes.length > 0;

  const aoDigitar = (evento: InputEvent | CompositionEvent) => {
    const el = campo.current;
    if (!el) return;
    const novo = limparRascunho(el.value);
    if (!novo.startsWith(texto.slice(0, rascunho.publicado))) {
      // O que já saiu não muda mais.
      el.value = texto;
      el.setSelectionRange(texto.length, texto.length);
      return;
    }
    if (novo !== el.value && !('isComposing' in evento && evento.isComposing)) {
      const onde = limparRascunho(el.value.slice(0, el.selectionStart)).length;
      el.value = novo;
      el.setSelectionRange(onde, onde);
    }
    setMarcada(0);
    setCursor(el.selectionStart);
    loja.escrever(novo);
  };

  const seguirCursor = () => {
    const el = campo.current;
    if (el && el.selectionStart !== cursor) setCursor(el.selectionStart);
  };

  const mencionar = (identidade: Identidade) => {
    if (!mencao) return;
    // Completa o que falta em vez de reescrever: o começo pode já ter saído.
    const resto = nomeDa(identidade).slice(cursor - mencao.inicio - 1);
    const novo = limparRascunho(`${texto.slice(0, cursor)}${resto} ${texto.slice(cursor)}`);
    destino.current = cursor + resto.length + 1;
    loja.escrever(novo);
    campo.current?.focus();
  };

  const usar = (palavra: string) => {
    destino.current = LIMITE_TEXTO;
    loja.usarSugestao(palavra);
    campo.current?.focus();
  };

  const aoTeclar = (e: KeyboardEvent) => {
    if (e.isComposing) return;
    if (
      nomes.length > 0 &&
      ['ArrowDown', 'ArrowUp', 'Enter', 'Tab'].includes(e.key) &&
      !e.shiftKey
    ) {
      e.preventDefault();
      if (e.key === 'ArrowDown') setMarcada((escolhida + 1) % nomes.length);
      else if (e.key === 'ArrowUp') setMarcada((escolhida - 1 + nomes.length) % nomes.length);
      else mencionar(nomes[escolhida]);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (aberta) loja.terminar();
    } else if (e.key === 'Tab' && !e.shiftKey && completando) {
      e.preventDefault();
      usar(sugestoes[0]);
    } else if (e.key === 'Escape') {
      // Fechadas as ajudas, o Tab volta a sair do campo.
      setDispensado(texto);
    }
  };

  return (
    <div class="escrita">
      <div class="escrita__topo">
        <Situacao partida={partida} rascunho={rascunho} />
        {fase === 'escrita' && fimEm !== null && (
          <Cronometro fim={fimEm} deslocamento={deslocamento} />
        )}
      </div>

      <div class="escrita__campo">
        {nomes.length > 0 && (
          <ul class="av-menu mencoes" id="mencoes" role="listbox" aria-label="Quem mencionar">
            {nomes.map((n, i) => (
              // As teclas da lista são ouvidas no campo, que não perde o foco.
              // oxlint-disable-next-line jsx-a11y/click-events-have-key-events
              <li
                key={n}
                id={`mencao-${n}`}
                class="mencoes__nome"
                role="option"
                aria-selected={i === escolhida}
                onMouseDown={semTirarFoco}
                onClick={() => mencionar(n)}
              >
                <Avatar quem={n} />
                {nomeDa(n)}
              </li>
            ))}
          </ul>
        )}
        <div class={`corrida ${aberta ? '' : 'corrida--fechada'}`}>
          <Espelho rascunho={rascunho} correndo={correndo} />
          <textarea
            ref={campo}
            rows={1}
            aria-label="Sua mensagem"
            aria-describedby="situacao"
            aria-autocomplete="list"
            aria-controls={nomes.length > 0 ? 'mencoes' : undefined}
            aria-activedescendant={nomes.length > 0 ? `mencao-${nomes[escolhida]}` : undefined}
            placeholder={aberta ? 'Escreva como você ou como a IA' : ''}
            maxlength={LIMITE_TEXTO}
            enterkeyhint="done"
            autocomplete="off"
            readonly={!aberta}
            onInput={aoDigitar}
            onCompositionEnd={aoDigitar}
            onKeyDown={aoTeclar}
            onKeyUp={seguirCursor}
            onPointerUp={seguirCursor}
            onSelect={seguirCursor}
          />
        </div>
      </div>

      <div class="escrita__pe">
        {partida.config.sugestoes && (
          <Palavras
            partida={partida}
            saldo={saldo}
            aberta={aberta}
            sugestoes={sugestoes}
            completando={completando}
            usar={usar}
          />
        )}
        <button
          type="button"
          class="av-btn av-btn--primaria escrita__terminar"
          aria-disabled={!aberta || rascunho.pronta || texto.trim() === ''}
          onMouseDown={semTirarFoco}
          onClick={() => aberta && loja.terminar()}
        >
          {rascunho.pronta ? (
            'Terminada'
          ) : (
            <span>
              Terminar<span class="so-largo"> mensagem</span>
            </span>
          )}
        </button>
      </div>
    </div>
  );
}

/** No celular, tirar o foco do campo fecharia o teclado. */
const semTirarFoco = (e: Event) => e.preventDefault();

/** O texto pintado por trás do campo. */
function Espelho({ rascunho, correndo }: { rascunho: Rascunho; correndo: boolean }) {
  const { texto, marcas, publicado, encerrada } = rascunho;
  const perseguindo = correndo && !encerrada;
  const tokens = marcas.map((fim, i) => texto.slice(marcas[i - 1] ?? 0, fim));
  return (
    <div class="espelho" aria-hidden="true">
      {perseguindo && marcas.length === 0 && <span class="token--cabeca" />}
      {tokens.map((t, i) => (
        <span
          key={i}
          class={`token ${perseguindo && i === tokens.length - 1 ? 'token--cabeca' : ''}`}
        >
          {t}
        </span>
      ))}
      {texto.slice(publicado)}
      {'\u200b'}
    </div>
  );
}

/** Quantas palavras inteiras há entre o stream e a que está sendo escrita. */
function folga({ texto, publicado }: Rascunho) {
  return (
    texto.slice(publicado, Math.max(publicado, inicioDaPalavra(texto))).match(/\S+/g)?.length ?? 0
  );
}

/** Em que pé está a mensagem, numa linha. */
function Situacao({ partida, rascunho }: { partida: VistaPartida; rascunho: Rascunho }) {
  const [tom, texto] = descrever(partida, rascunho);
  return (
    <p id="situacao" class={`situacao situacao--${tom}`}>
      {tom !== 'neutra' && <Icone nome={tom === 'certa' ? 'certo' : 'erro'} />}
      {texto}
    </p>
  );
}

function descrever(
  { fase, fala, config }: VistaPartida,
  r: Rascunho,
): ['neutra' | 'certa' | 'aviso' | 'perigo', string] {
  if (fase === 'abertura') return ['neutra', 'A escrita abre em instantes'];
  if (r.cortada) return ['perigo', 'O stream alcançou você e a mensagem saiu cortada'];
  if (fase === 'leitura') {
    return [
      'neutra',
      fala < config.falas ? 'A próxima fala abre em instantes' : 'A votação abre em instantes',
    ];
  }
  if (r.encerrada) {
    return r.publicado > 0
      ? ['certa', 'Sua mensagem saiu inteira']
      : ['neutra', 'Você ficou em silêncio nesta fala'];
  }
  if (r.pronta) {
    return [
      'certa',
      fase === 'stream'
        ? 'Terminada, o stream vai até o fim'
        : 'Terminada. Se mudar algo, termine de novo',
    ];
  }
  if (fase === 'escrita') return ['neutra', 'O stream começa em'];
  const palavras = folga(r);
  if (palavras > 1) return ['neutra', `${palavras} palavras à frente do stream`];
  return [
    'aviso',
    palavras === 1 ? 'O stream está a uma palavra de você' : 'O stream chegou: termine a mensagem',
  ];
}

function Palavras({
  partida,
  saldo,
  aberta,
  sugestoes,
  completando,
  usar,
}: {
  partida: VistaPartida;
  saldo: number;
  aberta: boolean;
  sugestoes: string[];
  completando: boolean;
  usar: (palavra: string) => void;
}) {
  const total = sugestoesPorPartida(partida.config);
  return (
    <div class="palavras">
      <span class="palavras__saldo" title="Palavras de IA que restam nesta partida">
        <span class="av-indice">
          {saldo}/{total}
        </span>
        <span class="escondido">
          {contar(saldo, 'palavra de IA disponível', 'palavras de IA disponíveis')} nesta partida
        </span>
      </span>
      {sugestoes.map((palavra, i) => (
        <button
          key={palavra}
          type="button"
          class="av-badge palavra"
          aria-label={`Usar “${palavra}”`}
          onMouseDown={semTirarFoco}
          onClick={() => usar(palavra)}
        >
          {palavra}
          {i === 0 && completando && <kbd>Tab</kbd>}
        </button>
      ))}
      {sugestoes.length === 0 && aberta && (
        <span class="palavras__dica">
          {saldo > 0 ? 'Palavras de IA aparecem aqui' : 'Suas palavras de IA acabaram'}
        </span>
      )}
    </div>
  );
}
