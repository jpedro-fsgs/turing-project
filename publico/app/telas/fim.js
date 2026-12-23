// @ts-check
import { html, useRef, useState } from '../../vendor/preact.js';
import { Alerta, Avatar, contar, indice, usarFocoInicial } from '../componentes/basicos.js';

/**
 * @typedef {import('../../../jogo/tipos.js').Fim} Fim
 * @typedef {import('../../../jogo/tipos.js').LinhaPlacar} LinhaPlacar
 * @typedef {import('../../../jogo/tipos.js').MensagemAberta} MensagemAberta
 * @typedef {import('../../../jogo/tipos.js').RodadaAberta} RodadaAberta
 * @typedef {import('../../../jogo/tipos.js').VistaPartida} VistaPartida
 * @typedef {import('../../../jogo/tipos.js').VistaSala} VistaSala
 * @typedef {import('../loja.js').Loja} Loja
 */

/** @param {{ loja: Loja, voltarASala: () => void }} props */
export function TelaFim({ loja, voltarASala }) {
  const { erro } = loja.jogo;
  const sala = /** @type {VistaSala} */ (loja.jogo.sala);
  const partida = /** @type {VistaPartida} */ (loja.jogo.partida);
  const fim = /** @type {Fim} */ (partida.fim);
  const comando = sala.eu === sala.anfitriao;
  const titulo = usarFocoInicial();
  return html`<main class="av-app__principal">
      <div class="fim">
        <header>
          <h1 ref=${titulo} tabindex="-1" class="titulo-pagina">${veredito(fim)}</h1>
          <p class="apoio">${resumo(fim)}</p>
        </header>
        <${Placar} fim=${fim} />
        <${DaIa} fim=${fim} />
        ${fim.rodadas.length > 0 && html`<${Replay} rodadas=${fim.rodadas} />`}
        <${Tokens} fim=${fim} />
      </div>
    </main>
    <section class="painel" aria-label="Próxima partida">
      ${erro && html`<${Alerta} tipo="perigo">${erro.mensagem}<//>`}
      <div class="painel__linha painel__linha--fim">
        <button
          type="button"
          class="av-btn av-btn--g ${comando ? 'av-btn--secundaria' : 'av-btn--primaria'}"
          onClick=${voltarASala}
        >
          Voltar à sala
        </button>
        ${comando &&
        html`<button
          type="button"
          class="av-btn av-btn--primaria av-btn--g"
          onClick=${() => loja.enviar({ tipo: 'iniciar' })}
        >
          Jogar de novo
        </button>`}
      </div>
    </section>`;
}

/** @param {Fim} fim */
function veredito({ motivo, veredito: quem, ias }) {
  const varias = ias.length > 1;
  if (motivo === 'ia-fora') return varias ? 'A sala tirou as IAs da mesa' : 'A sala tirou a IA da mesa';
  if (motivo === 'ia-venceu') return varias ? 'As IAs sobraram na mesa' : 'A IA ficou até o fim';
  if (quem === null) return 'Nenhuma IA apareceu nesta partida';
  if (quem === 'sala') return varias ? 'A sala desmascarou as IAs' : 'A sala desmascarou a IA';
  return varias ? 'As IAs enganaram a sala' : 'A IA enganou a sala';
}

/** @param {Fim} fim */
function resumo({ motivo, votosNaIa, votosPossiveis, ias }) {
  const partes = [];
  if (motivo === 'poucos') partes.push('A partida acabou antes, por falta de gente.');
  if (votosPossiveis > 0) {
    partes.push(
      `De ${contar(votosPossiveis, 'voto possível', 'votos possíveis')}, ${votosNaIa} ${votosNaIa === 1 ? 'foi' : 'foram'} ${ias.length > 1 ? 'nas IAs' : 'na IA'}.`,
    );
  }
  return partes.join(' ');
}

/** @param {{ fim: Fim }} props */
function Placar({ fim }) {
  const { placar } = fim;
  const detetive = melhores(placar, 'acertos');
  const impostor = melhores(placar, 'votosRecebidos');
  return html`<section aria-labelledby="titulo-placar">
    <h2 id="titulo-placar" class="titulo-secao">Placar</h2>
    <div class="av-tabela-caixa">
      <table class="av-tabela av-tabela--responsiva">
        <thead>
          <tr>
            <th scope="col">Jogador</th>
            <th scope="col" class="num">Pontos</th>
            <th scope="col" class="num">Achou a IA</th>
            <th scope="col" class="num">Votos levados</th>
            <th scope="col" class="num">Cortadas</th>
          </tr>
        </thead>
        <tbody>
          ${placar.map(
            (l) => html`<tr key=${l.nome} aria-selected=${l.voce ? 'true' : undefined}>
              <td class="forte">
                <span class="placar__nome">
                  <span class="av-indice">${indice(l.posicao)}</span>
                  ${l.nome}
                  ${l.voce && html`<span class="av-badge av-badge--primaria">Você</span>`}
                  ${l.tipo === 'simulado' && html`<span class="av-badge">Simulado</span>`}
                  ${detetive.has(l.nome) && html`<span class="av-badge">Melhor detetive</span>`}
                  ${impostor.has(l.nome) && html`<span class="av-badge">Melhor impostor</span>`}
                </span>
              </td>
              <td class="num forte" data-rotulo="Pontos">${l.pontos}</td>
              <td class="num" data-rotulo="Achou a IA">${l.acertos}</td>
              <td class="num" data-rotulo="Votos levados">${l.votosRecebidos}</td>
              <td class="num" data-rotulo="Cortadas">${l.cortes}</td>
            </tr>`,
          )}
        </tbody>
      </table>
    </div>
  </section>`;
}

/**
 * Quem lidera uma coluna. Se todo mundo empata, ninguém se destacou.
 * @param {LinhaPlacar[]} placar
 * @param {'acertos' | 'votosRecebidos'} coluna
 */
function melhores(placar, coluna) {
  const topo = Math.max(...placar.map((l) => l[coluna]));
  const nomes = placar.filter((l) => l[coluna] === topo).map((l) => l.nome);
  return new Set(topo > 0 && nomes.length <= 2 ? nomes : []);
}

/** @param {{ fim: Fim }} props */
function DaIa({ fim }) {
  if (fim.ias.length === 0) return null;
  return html`<section aria-labelledby="titulo-ia">
    <h2 id="titulo-ia" class="titulo-secao">${fim.ias.length > 1 ? 'Como as IAs jogaram' : 'Como a IA jogou'}</h2>
    <ul class="das-ias">
      ${fim.ias.map(
        (ia) => html`<li key=${ia.nome} class="av-card av-card--compacto da-ia">
          <${Avatar} quem="ia" grande />
          <div>
            <p class="da-ia__pontos"><span class="av-kpi">${ia.pontos}</span> pontos ${fim.ias.length > 1 ? `da ${ia.nome}` : ''}</p>
            <p class="apoio">
              ${contar(ia.votosContra, 'voto contra', 'votos contra')} e${' '}
              ${contar(ia.blefes, 'mensagem cortada', 'mensagens cortadas')} de propósito.
              ${' '}${origem(ia)}
            </p>
          </div>
        </li>`,
      )}
    </ul>
    <p class="av-campo__ajuda">
      A IA soma por pessoa enganada, então faz mais pontos em salas cheias. Por isso ela fica fora do placar.
    </p>
  </section>`;
}

/** @param {Fim['ias'][number]} ia */
function origem({ mensagens, reservas }) {
  if (mensagens === 0 || reservas === 0) return '';
  if (reservas === mensagens) return 'Jogou com frases prontas, sem modelo de linguagem.';
  return `Em ${reservas} de ${contar(mensagens, 'mensagem', 'mensagens')} o modelo não respondeu a tempo, e saíram frases prontas.`;
}

/** A partida de novo, agora com os nomes de verdade. @param {{ rodadas: RodadaAberta[] }} props */
function Replay({ rodadas }) {
  const [aberta, setAberta] = useState(0);
  const abas = useRef(/** @type {HTMLElement | null} */ (null));
  const r = rodadas[aberta];
  const aoTeclar = (/** @type {KeyboardEvent} */ e) => {
    const passo = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!passo) return;
    e.preventDefault();
    const nova = (aberta + passo + rodadas.length) % rodadas.length;
    setAberta(nova);
    /** @type {HTMLElement | undefined} */ (abas.current?.children[nova])?.focus();
  };
  return html`<section aria-labelledby="titulo-replay">
    <h2 id="titulo-replay" class="titulo-secao">Quem disse o quê</h2>
    <div ref=${abas} class="av-abas abas" role="tablist" aria-labelledby="titulo-replay" onKeyDown=${aoTeclar}>
      ${rodadas.map(
        (rodada, i) => html`<button
          key=${rodada.numero}
          id="aba-${i}"
          type="button"
          class="av-aba"
          role="tab"
          aria-selected=${i === aberta}
          aria-controls="replay"
          tabindex=${i === aberta ? 0 : -1}
          onClick=${() => setAberta(i)}
        >
          Rodada ${rodada.numero}
        </button>`,
      )}
    </div>
    <div id="replay" role="tabpanel" aria-labelledby="aba-${aberta}" class="replay">
      <h3 class="av-card__titulo">${r.pergunta ?? 'Conversa livre'}</h3>
      ${naMesa(r) && html`<p class="apoio">${naMesa(r)}</p>`}
      ${r.falas.map(
        (fala, i) => html`<div key=${`${r.numero}.${i}`} class="fala">
          ${r.falas.length > 1 && html`<h4 class="fala__numero">Fala ${i + 1}</h4>`}
          <ul>
            ${fala.map((m) => html`<${Reaberta} key=${m.nome} m=${m} />`)}
          </ul>
        </div>`,
      )}
      <h4 class="fala__numero">Votos</h4>
      <ul class="votos">
        ${r.votos.map(
          (v) => html`<li key=${v.de}>
            <strong>${v.de}</strong> ${contarVoto(r, v)}
            ${v.certo && html`<span class="av-badge av-badge--primaria">Acertou</span>`}
          </li>`,
        )}
      </ul>
    </div>
  </section>`;
}

/** O que a rodada teve de diferente, se teve. @param {RodadaAberta} r */
function naMesa(r) {
  const partes = [];
  if (r.ias.length === 0) partes.push('Só tinha gente na mesa.');
  if (r.banco.length > 0) {
    partes.push(`${juntarNomes(r.banco)} ${r.banco.length > 1 ? 'deram' : 'deu'} lugar à IA.`);
  }
  if (r.eliminado) partes.push(`${r.eliminado} saiu na votação.`);
  return partes.join(' ');
}

/** @param {string[]} nomes */
const juntarNomes = (nomes) => new Intl.ListFormat('pt-BR').format(nomes);

/** @param {RodadaAberta} r @param {RodadaAberta['votos'][number]} v */
function contarVoto(r, v) {
  if (v.em === null) return 'não votou';
  if (v.em === 'Nenhuma IA') return 'disse que não tinha IA';
  return `votou ${r.ias.includes(v.em) ? 'na' : 'em'} ${v.em}`;
}

/** @param {{ m: MensagemAberta }} props */
function Reaberta({ m }) {
  return html`<li class="mensagem ${m.voce ? 'mensagem--voce' : ''}">
    <${Avatar} quem=${m.tipo === 'ia' ? 'ia' : undefined} nome=${m.nome} />
    <div>
      <p class="mensagem__cabeca">
        <strong class="mensagem__autor">${m.voce ? 'Você' : m.nome}</strong>
        ${m.cortada && html`<span class="av-badge">${m.blefe ? 'Corte de propósito' : 'Cortada'}</span>`}
        ${!m.silencio && html`<span class="av-indice">${contar(m.tokens, 'token', 'tokens')}</span>`}
      </p>
      <p class="mensagem__texto">
        ${m.silencio
          ? html`<span class="silencio">ficou em silêncio</span>`
          : m.trechos.map((t, i) =>
              'texto' in t ? t.texto : html`<span key=${i} class="mencao">@${t.mencao}</span>`,
            )}
      </p>
      ${m.sugestoes.length > 0 &&
      html`<p class="av-campo__ajuda">Usou do estoque: ${m.sugestoes.join(', ')}</p>`}
    </div>
  </li>`;
}

/** Uma nota sobre o tokenizador, com a conta desta partida. @param {{ fim: Fim }} props */
function Tokens({ fim }) {
  if (fim.palavras === 0) return null;
  const media = (fim.tokens / fim.palavras).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  return html`<p class="apoio">
    A conversa gastou ${contar(fim.tokens, 'token', 'tokens')} em
    ${' '}${contar(fim.palavras, 'palavra', 'palavras')}, ou ${media} por palavra. Em português
    a conta sai mais alta que em inglês, porque o vocabulário do tokenizador nasceu de textos em
    que o inglês domina, e aqui mais palavras precisam ser montadas em pedaços.
  </p>`;
}
