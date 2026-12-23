// @ts-check
import { OPCOES, RITMOS } from '../../jogo/regras.js';
import { html, useEffect, useRef, useState } from '../../vendor/preact.js';
import { Alerta, Avatar, Icone, Toast, contar, usarFocoInicial } from '../componentes/basicos.js';

/**
 * @typedef {import('../../jogo/tipos.js').Config} Config
 * @typedef {import('../../jogo/tipos.js').JogadorNaSala} JogadorNaSala
 * @typedef {import('../../jogo/tipos.js').VistaSala} VistaSala
 * @typedef {import('../loja.js').Loja} Loja
 */

/**
 * O que cada opção quer dizer, na ordem de `OPCOES`: [nome, explicação].
 * @type {{ chave: Exclude<keyof Config, 'sugestoes' | 'registrar'>, rotulo: string, nomes: [string, string][] }[]}
 */
const REGRAS = [
  {
    chave: 'modo',
    rotulo: 'Modo',
    nomes: [
      ['Clássico', 'Toda rodada vale pontos e ninguém sai'],
      ['Eliminação', 'Quem levar mais votos sai. A sala vence se for a IA'],
    ],
  },
  {
    chave: 'ias',
    rotulo: 'IAs na mesa',
    nomes: [
      ['Uma', 'Sempre a mesma, com um nome novo por rodada'],
      ['Duas', 'As duas começam jogando, e votar em qualquer uma vale'],
      ['Surpresa', 'De nenhuma a duas, sorteadas a cada rodada'],
    ],
  },
  {
    chave: 'rodadas',
    rotulo: 'Rodadas',
    nomes: OPCOES.rodadas.map((n) => [String(n), 'Cada uma acaba numa votação']),
  },
  {
    chave: 'falas',
    rotulo: 'Falas por rodada',
    nomes: OPCOES.falas.map((n) => [
      String(n),
      n === 1 ? 'Uma mensagem de cada e já se vota' : 'Da segunda em diante dá para responder aos outros',
    ]),
  },
  {
    chave: 'ritmo',
    rotulo: 'Ritmo',
    nomes: OPCOES.ritmo.map((r) => [
      { rapido: 'Rápido', normal: 'Normal', calmo: 'Calmo' }[r],
      `${RITMOS[r].escrita / 1000} segundos antes do stream`,
    ]),
  },
  {
    chave: 'tema',
    rotulo: 'Assunto',
    nomes: [
      ['Pergunta sorteada', 'Cada rodada abre com uma pergunta'],
      ['Conversa livre', 'A sala decide sobre o que falar'],
    ],
  },
  {
    chave: 'estilo',
    rotulo: 'Texto',
    nomes: [
      ['Como cada um escreve', 'A IA imita o jeito da sala'],
      ['Igual para todos', 'Sai tudo em minúsculas e sem acento'],
    ],
  },
];

/** @param {{ loja: Loja, soTreino?: string }} props */
export function TelaSala({ loja, soTreino }) {
  const { erro } = loja.jogo;
  const titulo = usarFocoInicial();
  const sala = /** @type {VistaSala} */ (loja.jogo.sala);
  const comando = sala.eu === sala.anfitriao;
  const quem = sala.jogadores.find((j) => j.id === sala.anfitriao);
  const presentes = sala.jogadores.filter((j) => j.presente).length;
  const faltam = sala.minimo - presentes;

  return html`<main class="av-app__principal">
    <div class="sala">
      <header class="sala__topo">
        <div>
          <h1 ref=${titulo} tabindex="-1" class="titulo-pagina">
            Sala <span class="sala__codigo">${sala.codigo}</span>
          </h1>
          <p class="apoio">
            ${sala.jogando
              ? `Partida em andamento, na rodada ${sala.rodada}. Você entra na próxima.`
              : comando
                ? `${soTreino ? 'Acerte' : 'Chame gente, acerte'} as regras e comece quando quiser`
                : `Esperando ${quem?.nome ?? 'alguém'} começar a partida`}
          </p>
        </div>
        ${!soTreino && html`<${Convite} codigo=${sala.codigo} />`}
      </header>

      <section aria-labelledby="titulo-gente">
        <div class="linha-titulo">
          <h2 id="titulo-gente" class="titulo-secao">Quem está aqui</h2>
          <span class="av-indice">${sala.jogadores.length}/${sala.maximo}</span>
        </div>
        <ul class="gente">
          ${sala.jogadores.map(
            (j) => html`<${Pessoa} key=${j.id} j=${j} sala=${sala} comando=${comando} loja=${loja} />`,
          )}
        </ul>
        ${comando &&
        !sala.jogando &&
        sala.jogadores.length < sala.maximo &&
        html`<button
          type="button"
          class="av-btn av-btn--secundaria"
          onClick=${() => loja.enviar({ tipo: 'adicionar-simulado' })}
        >
          <${Icone} nome="mais" />
          Adicionar jogador simulado
        </button>`}
      </section>

      <section aria-labelledby="titulo-regras">
        <h2 id="titulo-regras" class="titulo-secao">Regras da partida</h2>
        ${comando && !sala.jogando
          ? html`<${Ajustes} sala=${sala} loja=${loja} />`
          : html`<${Resumo} sala=${sala} />`}
      </section>

      <${Privacidade} sala=${sala} />
    </div>
  </main>
  ${comando &&
  !sala.jogando &&
  html`<section class="painel" aria-label="Começo da partida">
    ${erro && html`<${Alerta} tipo="perigo">${erro.mensagem}<//>`}
    <div class="painel__linha">
      <p class="apoio">
        ${faltam > 0
          ? `Com estas regras, ${faltam === 1 ? 'falta 1 jogador' : `faltam ${faltam} jogadores`}`
          : `Uns ${contar(sala.minutos, 'minuto', 'minutos')} de partida`}
      </p>
      <button
        type="button"
        class="av-btn av-btn--primaria av-btn--g"
        onClick=${() => loja.enviar({ tipo: 'iniciar' })}
      >
        Começar partida
      </button>
    </div>
  </section>`}`;
}

/** @param {{ codigo: string }} props */
function Convite({ codigo }) {
  const [copiado, setCopiado] = useState(0);
  const [falhou, setFalhou] = useState(false);
  /** @type {{ current: HTMLInputElement | null }} */
  const campo = useRef(null);
  const link = new URL(`?sala=${codigo}`, document.baseURI).href;
  useEffect(() => {
    if (!copiado) return;
    const id = setTimeout(() => setCopiado(0), 5_000);
    return () => clearTimeout(id);
  }, [copiado]);
  // O botão sai e o campo entra no lugar dele, já selecionado: basta copiar.
  useEffect(() => campo.current?.focus(), [falhou]);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopiado((n) => n + 1);
    } catch {
      // Fora de HTTPS o navegador não deixa copiar: mostra o endereço para copiar à mão.
      setFalhou(true);
    }
  };
  if (falhou) {
    return html`<div class="av-campo convite">
      <label class="av-campo__rotulo" for="link">Copie o endereço do convite</label>
      <input
        id="link"
        ref=${campo}
        class="av-entrada av-entrada--mono"
        readonly
        value=${link}
        onFocus=${(/** @type {any} */ e) => e.target.select()}
      />
    </div>`;
  }
  return html`<button type="button" class="av-btn av-btn--secundaria" onClick=${copiar}>
      <${Icone} nome="copiar" />
      Copiar convite
    </button>
    ${copiado > 0 && html`<${Toast} key=${copiado} texto="Convite copiado" />`}`;
}

/** @param {{ j: JogadorNaSala, sala: VistaSala, comando: boolean, loja: Loja }} props */
function Pessoa({ j, sala, comando, loja }) {
  return html`<li class="pessoa">
    <${Avatar} nome=${j.nome} />
    <span class="pessoa__nome">${j.nome}</span>
    ${j.id === sala.eu && html`<span class="av-badge av-badge--primaria">Você</span>`}
    ${j.id === sala.anfitriao && html`<span class="av-badge">Comanda a sala</span>`}
    ${j.tipo === 'simulado' && html`<span class="av-badge">Simulado</span>`}
    ${!j.presente && html`<span class="av-badge av-badge--aviso">Sem conexão</span>`}
    ${j.espera && html`<span class="av-badge">Entra na próxima</span>`}
    ${comando &&
    !sala.jogando &&
    j.id !== sala.eu &&
    html`<button
      type="button"
      class="av-icone pessoa__tirar"
      aria-label="Tirar ${j.nome} da sala"
      title="Tirar da sala"
      onClick=${() => loja.enviar({ tipo: 'remover', jogador: j.id })}
    >
      <${Icone} nome="fechar" />
    </button>`}
  </li>`;
}

/** @param {{ sala: VistaSala, loja: Loja }} props */
function Ajustes({ sala, loja }) {
  /** @param {Partial<Config>} config */
  const mudar = (config) => loja.enviar({ tipo: 'config', config });
  return html`<div class="ajustes">
      ${REGRAS.map(({ chave, rotulo, nomes }) => {
        const opcoes = /** @type {readonly unknown[]} */ (OPCOES[chave]);
        const atual = opcoes.indexOf(sala.config[chave]);
        return html`<div class="av-campo" key=${chave}>
          <label class="av-campo__rotulo" for="regra-${chave}">${rotulo}</label>
          <select
            id="regra-${chave}"
            class="av-entrada"
            aria-describedby="ajuda-${chave}"
            onChange=${(/** @type {any} */ e) => mudar({ [chave]: opcoes[Number(e.target.value)] })}
          >
            ${nomes.map(([nome], i) => html`<option value=${i} selected=${i === atual}>${nome}</option>`)}
          </select>
          <span id="ajuda-${chave}" class="av-campo__ajuda">${nomes[atual][1]}</span>
        </div>`;
      })}
    </div>
    <div class="ajustes__chaves">
      <${Chave}
        ligada=${sala.config.sugestoes}
        aoMudar=${(/** @type {boolean} */ sugestoes) => mudar({ sugestoes })}
      >
        Oferecer palavras de IA enquanto se escreve
      <//>
      ${sala.registroDisponivel &&
      html`<${Chave}
        ligada=${sala.config.registrar}
        aoMudar=${(/** @type {boolean} */ registrar) => mudar({ registrar })}
      >
        Gravar a partida para estudo, sem os apelidos
      <//>`}
    </div>`;
}

/**
 * @param {{ ligada: boolean, aoMudar: (ligada: boolean) => void, children?: import('../../vendor/preact.js').Filho }} props
 */
function Chave({ ligada, aoMudar, children }) {
  return html`<label class="av-escolha">
    <input
      type="checkbox"
      class="av-switch"
      role="switch"
      checked=${ligada}
      onChange=${(/** @type {any} */ e) => aoMudar(e.target.checked)}
    />
    ${children}
  </label>`;
}

/** As regras para quem não pode mudar. @param {{ sala: VistaSala }} props */
function Resumo({ sala }) {
  const linhas = REGRAS.map(({ chave, rotulo, nomes }) => {
    const [nome, ajuda] = nomes[/** @type {readonly unknown[]} */ (OPCOES[chave]).indexOf(sala.config[chave])];
    return { rotulo, nome, ajuda };
  });
  return html`<dl class="resumo">
    ${linhas.map(
      ({ rotulo, nome, ajuda }) => html`<div key=${rotulo}>
        <dt>${rotulo}</dt>
        <dd>${nome}<span>${ajuda}</span></dd>
      </div>`,
    )}
    <div>
      <dt>Palavras de IA</dt>
      <dd>${sala.config.sugestoes ? 'Oferecidas enquanto se escreve' : 'Desligadas'}</dd>
    </div>
  </dl>`;
}

/** Para onde vai o que se escreve. Vale dizer antes de a pessoa começar. @param {{ sala: VistaSala }} props */
function Privacidade({ sala }) {
  const { modelo } = sala.ia;
  return html`<${Alerta} tipo="info" titulo="O que acontece com as mensagens">
    ${modelo
      ? html`A IA desta sala é o modelo <code>${modelo}</code>, da Anthropic, e lê o que todos
          escrevem.`
      : 'A IA está sem modelo de linguagem e joga com frases prontas. Nada do que se escreve sai do jogo.'}
    ${' '}
    ${sala.config.registrar
      ? 'A partida fica gravada no servidor, sem os apelidos, para estudar como gente imita IA. Não escreva nada que identifique alguém.'
      : 'A partida não fica gravada.'}
  <//>`;
}
