// @ts-check
import { LIMITE_NOME } from '../../../jogo/regras.js';
import { html, useEffect, useRef, useState } from '../../vendor/preact.js';
import { Alerta, Icone, indice, usarFocoInicial } from '../componentes/basicos.js';
import { BotaoTema } from '../componentes/moldura.js';
import { Pontuacao } from '../componentes/regras.js';

/**
 * @typedef {import('../loja.js').Loja} Loja
 * @typedef {import('../estado.js').Estado} Estado
 */

/** Por que a pessoa voltou para cá sem pedir. */
const SAIDAS = Object.freeze({
  removido: ['Você não está mais na sala', 'Quem comanda a sala tirou seu nome da lista.'],
  fechada: ['A sala foi fechada', 'Crie outra ou entre com um código novo.'],
  expirou: ['Seu lugar na sala expirou', 'A sala fechou ou esperou demais. Entre de novo com o código.'],
});

/** A mensagem de exemplo, com os cortes que o tokenizador faz nela. */
const EXEMPLO = Object.freeze({
  saiu: ['vale', ' ress', 'altar', ' que'],
  falta: ' eu sou huma',
});

/**
 * @param {object} props
 * @param {Loja} props.loja
 * @param {'escuro' | 'claro'} props.tema
 * @param {() => void} props.trocarTema
 * @param {string} props.convite código que veio no endereço, ou vazio
 * @param {string} props.nomeSalvo
 * @param {(nome: string) => void} props.salvarNome
 * @param {boolean} [props.soTreino] na demonstração não há sala para convidar
 */
export function TelaInicio({ loja, tema, trocarTema, convite, nomeSalvo, salvarNome, soTreino }) {
  const { erro, fora } = loja.jogo;
  const titulo = usarFocoInicial(fora !== null);
  const [nome, setNome] = useState(nomeSalvo);
  const [codigo, setCodigo] = useState(convite);
  const [pedido, setPedido] = useState(/** @type {string | null} */ (null));
  const campoNome = useRef(/** @type {HTMLInputElement | null} */ (null));
  const campoCodigo = useRef(/** @type {HTMLInputElement | null} */ (null));

  const erroNome = erro?.codigo === 'nome' ? erro.mensagem : null;
  const erroCodigo = erro && ['sala-inexistente', 'sala-cheia'].includes(erro.codigo) ? erro.mensagem : null;
  const erroGeral = erro && !erroNome && !erroCodigo ? erro.mensagem : null;

  useEffect(() => {
    if (!erro) return;
    setPedido(null);
    if (erroNome) campoNome.current?.focus();
    if (erroCodigo) campoCodigo.current?.focus();
  }, [erro?.vez]);

  /** @param {'criar' | 'entrar' | 'treinar'} tipo */
  const pedir = (tipo) => {
    if (pedido) return;
    salvarNome(nome.trim());
    setPedido(tipo);
    loja.pedir(tipo === 'entrar' ? { tipo, nome, codigo } : { tipo, nome });
  };
  /** @param {'criar' | 'entrar' | 'treinar'} tipo */
  const aoEnviar = (tipo) => (/** @type {Event} */ e) => {
    e.preventDefault();
    pedir(tipo);
  };

  const comConvite = convite !== '';
  const principal = soTreino ? 'treinar' : comConvite ? 'entrar' : 'criar';
  const botaoEntrar = html`<button
    type="submit"
    form="entrar"
    class="av-btn ${comConvite ? 'av-btn--primaria av-btn--g' : 'av-btn--secundaria'}"
    aria-busy=${pedido === 'entrar'}
  >
    ${pedido === 'entrar' ? 'Entrando…' : 'Entrar na sala'}
  </button>`;
  const campoDoCodigo = html`<div class="av-campo">
    <label class="av-campo__rotulo" for="codigo">Código da sala</label>
    <input
      ref=${campoCodigo}
      id="codigo"
      class="av-entrada av-entrada--mono codigo"
      autocomplete="off"
      autocapitalize="characters"
      spellcheck=${false}
      maxlength="4"
      value=${codigo}
      onInput=${(/** @type {any} */ e) => setCodigo(e.target.value.toUpperCase())}
      aria-invalid=${erroCodigo !== null}
      aria-describedby=${erroCodigo ? 'erro-codigo' : undefined}
    />
    ${erroCodigo && html`<${ErroDeCampo} id="erro-codigo" texto=${erroCodigo} />`}
  </div>`;

  return html`<div class="av-app inicio">
    <main class="inicio__corpo">
      <header class="inicio__marca">
        <img class="av-so-escuro" src="img/marca-escuro.svg" alt="" width="56" height="56" />
        <img class="av-so-claro" src="img/marca-claro.svg" alt="" width="56" height="56" />
        <h1 ref=${titulo} tabindex="-1">turing reverso<span class="sinal">.</span></h1>
        <p>
          Todo mundo nesta conversa é gente, menos um. Descubra quem é a IA e, enquanto isso, faça os
          outros acharem que é você.
        </p>
      </header>

      <section class="av-card inicio__entrada" aria-labelledby="titulo-entrada">
        <h2 id="titulo-entrada" class="av-card__titulo">
          ${soTreino ? 'Jogar agora' : comConvite ? `Convite para a sala ${convite}` : 'Começar a jogar'}
        </h2>
        ${fora && fora !== 'saiu' &&
        html`<${Alerta} tipo="aviso" titulo=${SAIDAS[fora][0]}>${SAIDAS[fora][1]}<//>`}
        ${erroGeral && html`<${Alerta} tipo="perigo" titulo="Não deu para entrar">${erroGeral}<//>`}

        <form id=${principal} class="inicio__form" onSubmit=${aoEnviar(principal)} novalidate>
          <div class="av-campo">
            <label class="av-campo__rotulo" for="nome">Seu apelido</label>
            <input
              ref=${campoNome}
              id="nome"
              class="av-entrada"
              autocomplete="nickname"
              maxlength=${LIMITE_NOME}
              value=${nome}
              onInput=${(/** @type {any} */ e) => setNome(e.target.value)}
              aria-invalid=${erroNome !== null}
              aria-describedby=${erroNome ? 'erro-nome' : 'ajuda-nome'}
            />
            ${erroNome
              ? html`<${ErroDeCampo} id="erro-nome" texto=${erroNome} />`
              : html`<span id="ajuda-nome" class="av-campo__ajuda">
                  Só aparece antes e depois da partida
                </span>`}
          </div>
          ${principal === 'entrar' && campoDoCodigo}
          ${principal === 'entrar'
            ? botaoEntrar
            : html`<button
                type="submit"
                class="av-btn av-btn--primaria av-btn--g"
                aria-busy=${pedido === principal}
              >
                ${principal === 'treinar'
                  ? pedido ? 'Abrindo…' : 'Começar treino'
                  : pedido === 'criar' ? 'Criando…' : 'Criar sala'}
              </button>`}
        </form>

        ${!soTreino &&
        !comConvite &&
        html`<form id="entrar" class="inicio__form inicio__form--linha" onSubmit=${aoEnviar('entrar')} novalidate>
          ${campoDoCodigo} ${botaoEntrar}
        </form>`}

        ${soTreino
          ? html`<p class="av-campo__ajuda">${TREINO}</p>`
          : html`<div class="inicio__outros">
              ${comConvite &&
              html`<button
                type="button"
                class="av-btn av-btn--secundaria"
                aria-busy=${pedido === 'criar'}
                onClick=${() => pedir('criar')}
              >
                ${pedido === 'criar' ? 'Criando…' : 'Criar outra sala'}
              </button>`}
              <button
                type="button"
                class="av-btn av-btn--secundaria"
                aria-busy=${pedido === 'treinar'}
                aria-describedby="ajuda-treino"
                onClick=${() => pedir('treinar')}
              >
                ${pedido === 'treinar' ? 'Abrindo…' : 'Treinar sozinho'}
              </button>
              <span id="ajuda-treino" class="av-campo__ajuda">${TREINO}</span>
            </div>`}
      </section>

      <section class="inicio__regras" aria-labelledby="titulo-regras">
        <h2 id="titulo-regras" class="titulo-secao">Como se joga</h2>
        <ol class="passos">
          <li>
            <span class="av-indice">${indice(1)}</span>
            <div>
              <h3 class="av-card__titulo">Fuja do stream</h3>
              <p>
                Você sai na frente e escreve. Depois a mensagem vai ao ar token a token, como a de um
                modelo de linguagem. Se o stream alcançar a palavra que você está escrevendo, ela sai
                cortada.
              </p>
              <p class="corrida corrida--figura" aria-hidden="true">
                ${EXEMPLO.saiu.map(
                  (t, i) => html`<span class="token ${i === EXEMPLO.saiu.length - 1 ? 'token--cabeca' : ''}">${t}</span>`,
                )}${EXEMPLO.falta}<span class="cursor" />
              </p>
            </div>
          </li>
          <li>
            <span class="av-indice">${indice(2)}</span>
            <div>
              <h3 class="av-card__titulo">Finja ser a IA</h3>
              <p>
                Cada voto que você recebe vale ponto. Exagere no jeito de robô, com ajuda de um estoque
                pequeno de palavras que os modelos adoram, ou aposte que ninguém vai desconfiar.
              </p>
            </div>
          </li>
          <li>
            <span class="av-indice">${indice(3)}</span>
            <div>
              <h3 class="av-card__titulo">Vote em quem não é gente</h3>
              <p>
                O voto é secreto. Cada pessoa vê a sala com nomes sorteados só para ela, que mudam a
                cada rodada, então não dá para combinar.
              </p>
            </div>
          </li>
        </ol>
        <h2 class="titulo-secao">Quanto vale</h2>
        <${Pontuacao} />
      </section>
    </main>

    <footer class="inicio__rodape">
      <img class="av-so-escuro" src="img/assinatura-escuro.svg" alt="joão pedro gonçalves" height="20" />
      <img class="av-so-claro" src="img/assinatura-claro.svg" alt="joão pedro gonçalves" height="20" />
      <${BotaoTema} tema=${tema} trocarTema=${trocarTema} />
    </footer>
  </div>`;
}

const TREINO = 'Você, quatro jogadores simulados e a IA, em três rodadas';

/** @param {{ id: string, texto: string }} props */
function ErroDeCampo({ id, texto }) {
  return html`<span id=${id} class="av-campo__erro"><${Icone} nome="erro" />${texto}</span>`;
}
