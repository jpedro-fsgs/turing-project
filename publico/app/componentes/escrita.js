// @ts-check
import { nomeDa } from '../../../jogo/identidades.js';
import { filtrarIdentidades, mencaoEmAndamento } from '../../../jogo/mencoes.js';
import { LIMITE_TEXTO, sugestoesPorPartida } from '../../../jogo/regras.js';
import { sugerir } from '../../../jogo/sugestoes.js';
import { inicioDaPalavra, limparRascunho, semAcento } from '../../../jogo/texto.js';
import { html, useEffect, useLayoutEffect, useRef, useState } from '../../vendor/preact.js';
import { Avatar, Cronometro, Icone, contar } from './basicos.js';

/**
 * @typedef {import('../../../jogo/tipos.js').Rascunho} Rascunho
 * @typedef {import('../../../jogo/tipos.js').VistaPartida} VistaPartida
 * @typedef {import('../loja.js').Loja} Loja
 */

/**
 * Onde a pessoa escreve e vê o stream chegando. O texto fica num `<textarea>`
 * comum. Atrás dele, um espelho com as mesmas medidas pinta os tokens que já
 * saíram e a linha carmesim que persegue o cursor.
 *
 * O campo não é controlado: mexer no valor a cada tecla atrapalharia acentos,
 * corretores e teclados de celular. A tela só escreve nele quando o texto muda
 * por outro caminho, como uma sugestão aceita.
 *
 * @param {{ loja: Loja, partida: VistaPartida }} props
 */
export function Escrita({ loja, partida }) {
  const { rascunho, saldo, deslocamento } = loja.jogo;
  const { fase, fimEm } = partida;
  const campo = useRef(/** @type {HTMLTextAreaElement | null} */ (null));
  /** Para onde levar o cursor depois de trocar o texto. */
  const destino = useRef(/** @type {number | null} */ (null));
  const [cursor, setCursor] = useState(0);
  const [marcada, setMarcada] = useState(0);
  /** O texto em que a pessoa apertou Esc para fechar as ajudas. */
  const [dispensado, setDispensado] = useState(/** @type {string | null} */ (null));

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
    ? filtrarIdentidades(mencao.busca, partida.outros).filter((n) => semAcento(nomeDa(n)) !== mencao.busca)
    : [];
  const escolhida = Math.min(marcada, nomes.length - 1);
  const noFim = cursor === texto.length;
  const sugestoes = aberta && noFim && saldo > 0 && texto !== dispensado ? sugerir(texto) : [];
  const completando = /\p{L}$/u.test(texto) && sugestoes.length > 0;

  const aoDigitar = (/** @type {{ isComposing?: boolean }} */ evento) => {
    const el = campo.current;
    if (!el) return;
    const novo = limparRascunho(el.value);
    if (!novo.startsWith(texto.slice(0, rascunho.publicado))) {
      // O que já saiu não muda mais.
      el.value = texto;
      el.setSelectionRange(texto.length, texto.length);
      return;
    }
    if (novo !== el.value && !evento.isComposing) {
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

  /** @param {string} identidade */
  const mencionar = (identidade) => {
    if (!mencao) return;
    // Completa o que falta em vez de reescrever: o começo pode já ter saído.
    const resto = nomeDa(identidade).slice(cursor - mencao.inicio - 1);
    const novo = limparRascunho(`${texto.slice(0, cursor)}${resto} ${texto.slice(cursor)}`);
    destino.current = cursor + resto.length + 1;
    loja.escrever(novo);
    campo.current?.focus();
  };

  /** @param {string} palavra */
  const usar = (palavra) => {
    destino.current = LIMITE_TEXTO;
    loja.usarSugestao(palavra);
    campo.current?.focus();
  };

  const aoTeclar = (/** @type {KeyboardEvent} */ e) => {
    if (e.isComposing) return;
    if (nomes.length > 0 && ['ArrowDown', 'ArrowUp', 'Enter', 'Tab'].includes(e.key) && !e.shiftKey) {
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

  return html`<section class="escrita" aria-label="Sua mensagem">
    <div class="escrita__topo">
      <${Situacao} partida=${partida} rascunho=${rascunho} />
      ${fase === 'escrita' &&
      fimEm !== null &&
      html`<${Cronometro} fim=${fimEm} deslocamento=${deslocamento} />`}
    </div>

    <div class="escrita__campo">
      ${nomes.length > 0 &&
      html`<ul class="av-menu mencoes" id="mencoes" role="listbox" aria-label="Quem mencionar">
        ${nomes.map(
          (n, i) => html`<li
            key=${n}
            id="mencao-${n}"
            class="mencoes__nome"
            role="option"
            aria-selected=${i === escolhida}
            onMouseDown=${semTirarFoco}
            onClick=${() => mencionar(n)}
          >
            <${Avatar} quem=${n} />${nomeDa(n)}
          </li>`,
        )}
      </ul>`}
      <div class="corrida ${aberta ? '' : 'corrida--fechada'}">
        <${Espelho} rascunho=${rascunho} correndo=${correndo} />
        <textarea
          ref=${campo}
          rows="1"
          aria-label="Sua mensagem"
          aria-describedby="situacao"
          aria-autocomplete="list"
          aria-controls=${nomes.length > 0 ? 'mencoes' : undefined}
          aria-activedescendant=${nomes.length > 0 ? `mencao-${nomes[escolhida]}` : undefined}
          placeholder=${aberta ? 'Escreva como você, ou como uma IA escreveria' : ''}
          maxlength=${LIMITE_TEXTO}
          enterkeyhint="done"
          autocomplete="off"
          readonly=${!aberta}
          onInput=${aoDigitar}
          oncompositionend=${aoDigitar}
          onKeyDown=${aoTeclar}
          onKeyUp=${seguirCursor}
          onPointerUp=${seguirCursor}
          onSelect=${seguirCursor}
        />
      </div>
    </div>

    <div class="escrita__pe">
      ${partida.config.sugestoes &&
      html`<${Palavras}
        partida=${partida}
        saldo=${saldo}
        aberta=${aberta}
        sugestoes=${sugestoes}
        completando=${completando}
        usar=${usar}
      />`}
      <button
        type="button"
        class="av-btn av-btn--primaria escrita__terminar"
        aria-disabled=${!aberta || rascunho.pronta || texto.trim() === ''}
        onMouseDown=${semTirarFoco}
        onClick=${() => aberta && loja.terminar()}
      >
        ${rascunho.pronta ? 'Terminada' : html`<span>Terminar<span class="so-largo"> mensagem</span></span>`}
      </button>
    </div>
  </section>`;
}

/** No celular, tirar o foco do campo fecharia o teclado. @param {Event} e */
const semTirarFoco = (e) => e.preventDefault();

/**
 * O texto pintado por trás do campo.
 * @param {{ rascunho: Rascunho, correndo: boolean }} props
 */
function Espelho({ rascunho, correndo }) {
  const { texto, marcas, publicado, encerrada } = rascunho;
  const perseguindo = correndo && !encerrada;
  const tokens = marcas.map((fim, i) => texto.slice(marcas[i - 1] ?? 0, fim));
  return html`<div class="espelho" aria-hidden="true">
    ${perseguindo && marcas.length === 0 && html`<span class="token--cabeca" />`}
    ${tokens.map(
      (t, i) => html`<span
        key=${i}
        class="token ${perseguindo && i === tokens.length - 1 ? 'token--cabeca' : ''}"
        >${t}</span
      >`,
    )}${texto.slice(publicado)}${'\u200b'}
  </div>`;
}

/** Quantas palavras inteiras há entre o stream e a que está sendo escrita. @param {Rascunho} r */
function folga({ texto, publicado }) {
  return texto.slice(publicado, Math.max(publicado, inicioDaPalavra(texto))).match(/\S+/g)?.length ?? 0;
}

/** Em que pé está a mensagem, numa linha. @param {{ partida: VistaPartida, rascunho: Rascunho }} props */
function Situacao({ partida, rascunho }) {
  const [tom, texto] = descrever(partida, rascunho);
  return html`<p id="situacao" class="situacao situacao--${tom}">
    ${tom !== 'neutra' && html`<${Icone} nome=${tom === 'certa' ? 'certo' : 'erro'} />`}${texto}
  </p>`;
}

/**
 * @param {VistaPartida} partida
 * @param {Rascunho} r
 * @returns {['neutra' | 'certa' | 'aviso' | 'perigo', string]}
 */
function descrever({ fase, fala, config }, r) {
  if (fase === 'abertura') return ['neutra', 'A escrita abre em instantes'];
  if (fase === 'leitura') {
    return ['neutra', fala < config.falas ? 'A próxima fala abre em instantes' : 'A votação abre em instantes'];
  }
  if (r.cortada) return ['perigo', 'O stream alcançou você e a mensagem saiu cortada'];
  if (r.encerrada) {
    return r.publicado > 0 ? ['certa', 'Sua mensagem saiu inteira'] : ['neutra', 'Você ficou em silêncio nesta fala'];
  }
  if (r.pronta) {
    return ['certa', fase === 'stream' ? 'Terminada, o stream vai até o fim' : 'Terminada. Se mudar algo, termine de novo'];
  }
  if (fase === 'escrita') return ['neutra', 'O stream começa em'];
  const palavras = folga(r);
  if (palavras > 1) return ['neutra', `${palavras} palavras à frente do stream`];
  return ['aviso', palavras === 1 ? 'O stream está a uma palavra de você' : 'O stream chegou: termine a mensagem'];
}

/**
 * @param {object} props
 * @param {VistaPartida} props.partida
 * @param {number} props.saldo
 * @param {boolean} props.aberta
 * @param {string[]} props.sugestoes
 * @param {boolean} props.completando
 * @param {(palavra: string) => void} props.usar
 */
function Palavras({ partida, saldo, aberta, sugestoes, completando, usar }) {
  const total = sugestoesPorPartida(partida.config);
  return html`<div class="palavras">
    <span class="palavras__saldo" title="Palavras de IA que restam nesta partida">
      <span class="av-indice">${saldo}/${total}</span>
      <span class="escondido">
        ${contar(saldo, 'palavra de IA disponível', 'palavras de IA disponíveis')} nesta partida
      </span>
    </span>
    ${sugestoes.map(
      (palavra, i) => html`<button
        key=${palavra}
        type="button"
        class="av-badge palavra"
        aria-label="Usar “${palavra}”"
        onMouseDown=${semTirarFoco}
        onClick=${() => usar(palavra)}
      >
        ${palavra}${i === 0 && completando && html`<kbd>Tab</kbd>`}
      </button>`,
    )}
    ${sugestoes.length === 0 &&
    aberta &&
    html`<span class="palavras__dica">
      ${saldo > 0 ? 'Palavras de IA aparecem aqui' : 'Suas palavras de IA acabaram'}
    </span>`}
  </div>`;
}
