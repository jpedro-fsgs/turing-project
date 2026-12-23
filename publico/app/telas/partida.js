// @ts-check
import { nomeDa } from '../../../jogo/identidades.js';
import { html, useEffect, useRef, useState } from '../../vendor/preact.js';
import { Alerta, Avatar, Cronometro, Horizonte, contar, indice } from '../componentes/basicos.js';
import { CartasDeVoto, CartasViradas } from '../componentes/cartas.js';
import { Conversa } from '../componentes/conversa.js';
import { Escrita } from '../componentes/escrita.js';

/**
 * @typedef {import('../../../jogo/tipos.js').Revelacao} Revelacao
 * @typedef {import('../../../jogo/tipos.js').VistaPartida} VistaPartida
 * @typedef {import('../loja.js').Loja} Loja
 */

/** @param {{ loja: Loja }} props */
export function TelaPartida({ loja }) {
  const partida = /** @type {VistaPartida} */ (loja.jogo.partida);
  const { fase, rodada, pergunta, config, revelacao } = partida;
  const [escolha, setEscolha] = useState(partida.voto);
  const titulo = useRef(/** @type {HTMLElement | null} */ (null));

  useEffect(() => {
    if (fase === 'abertura') setEscolha(null);
    // O campo de escrita some: o foco vai para o que a tela passou a perguntar.
    const mudou = fase === 'votacao' || fase === 'revelacao';
    if (mudou && !document.querySelector('dialog[open]')) titulo.current?.focus();
  }, [fase, rodada]);

  const comCartas = fase === 'votacao' || fase === 'revelacao';
  return html`<main class="av-app__principal partida" tabindex="0">
      <${Etapas} partida=${partida} />
      <header class="rodada">
        <p class="rodada__conta">
          ${config.modo === 'eliminacao' ? `Rodada ${rodada}, no máximo ${config.rodadas}` : `Rodada ${rodada} de ${config.rodadas}`}
        </p>
        <h1 class="titulo-pagina">${pergunta ?? 'Conversa livre'}</h1>
      </header>
      ${comCartas &&
      html`<h2 ref=${titulo} tabindex="-1" class="titulo-secao rodada__virada">
        ${revelacao ? contarRevelacao(revelacao) : partida.podeVotar ? 'Quem é a IA' : 'A sala está votando'}
      </h2>`}
      ${revelacao
        ? html`<${CartasViradas} partida=${partida} revelacao=${revelacao} />`
        : fase === 'votacao'
          ? html`<${CartasDeVoto} partida=${partida} escolha=${escolha} escolher=${setEscolha} />`
          : html`<${Conversa} partida=${partida} />`}
    </main>
    <section class="painel" aria-label=${NOME_DO_PAINEL[fase] ?? 'Sua mensagem'}>
      ${partida.fimEm !== null &&
      html`<${Horizonte}
        inicio=${partida.inicioEm}
        fim=${partida.fimEm}
        deslocamento=${loja.jogo.deslocamento}
      />`}
      <${Painel} loja=${loja} partida=${partida} escolha=${escolha} />
    </section>`;
}

/** @type {Partial<Record<VistaPartida['fase'], string>>} */
const NOME_DO_PAINEL = Object.freeze({ votacao: 'Seu voto', revelacao: 'Seus pontos' });

/** Em que ponto da rodada se está. @param {{ partida: VistaPartida }} props */
function Etapas({ partida }) {
  const { fase, fala, config } = partida;
  const nomes = [
    ...Array.from({ length: config.falas }, (_, i) => (config.falas === 1 ? 'Mensagem' : `Fala ${i + 1}`)),
    'Voto',
    'Resultado',
  ];
  const atual =
    fase === 'votacao' ? config.falas : fase === 'revelacao' ? config.falas + 1 : Math.max(0, fala - 1);
  return html`<ol class="av-etapas etapas" aria-label="Etapas da rodada">
    ${nomes.map(
      (nome, i) => html`<li
        key=${nome}
        class="av-etapa ${i < atual ? 'av-etapa--feita' : ''}"
        aria-current=${i === atual ? 'step' : undefined}
      >
        <span class="av-indice">${indice(i + 1)}</span><span class="etapas__nome">${nome}</span>
      </li>`,
    )}
  </ol>`;
}

/** O que cabe à pessoa fazer agora. @param {{ loja: Loja, partida: VistaPartida, escolha: string | null }} props */
function Painel({ loja, partida, escolha }) {
  if (partida.fase === 'votacao') return html`<${Voto} loja=${loja} partida=${partida} escolha=${escolha} />`;
  if (partida.revelacao) {
    return html`<${Pontos} loja=${loja} partida=${partida} revelacao=${partida.revelacao} />`;
  }
  if (partida.papel === 'escreve') return html`<${Escrita} loja=${loja} partida=${partida} />`;
  return html`<${Alerta} tipo="info" titulo=${PLATEIA[partida.papel][0]}>${PLATEIA[partida.papel][1]}<//>`;
}

/** Para quem está na rodada sem escrever. */
const PLATEIA = Object.freeze({
  banco: ['Uma IA sentou no seu lugar', 'Nesta rodada você só lê, e vota no fim.'],
  eliminado: [
    'Você saiu da mesa',
    'Continue lendo e votando. Seu acerto ainda vale pontos, mas não tira ninguém.',
  ],
  assiste: ['Você volta a jogar na próxima rodada', 'Esta já tinha começado quando você chegou.'],
});

/** @param {{ loja: Loja, partida: VistaPartida, escolha: string | null }} props */
function Voto({ loja, partida, escolha }) {
  const { voto, podeVotar, votaram, votantes, fimEm } = partida;
  const nome = (/** @type {string} */ v) => (v === 'nenhuma' ? 'nenhuma IA' : nomeDa(v));
  const trocando = voto !== null && escolha !== null && escolha !== voto;
  const texto = !podeVotar
    ? 'Você chegou depois do começo e vota na próxima rodada'
    : voto !== null && !trocando
      ? `Seu voto: ${nome(voto)}. Dá para trocar até a votação fechar`
      : escolha
        ? 'Ninguém fica sabendo em quem você votou até o fim da partida'
        : 'Escolha uma carta';
  return html`<div class="painel__linha">
    <div>
      <p class="situacao">
        <span>${votaram} de ${contar(votantes, 'voto', 'votos')}</span>
        ${fimEm !== null && html`<${Cronometro} fim=${fimEm} deslocamento=${loja.jogo.deslocamento} />`}
      </p>
      <p class="apoio" role="status">${texto}</p>
    </div>
    ${podeVotar &&
    html`<button
      type="button"
      class="av-btn av-btn--primaria av-btn--g"
      aria-disabled=${escolha === null || escolha === voto}
      onClick=${() => escolha !== null && escolha !== voto && loja.enviar({ tipo: 'votar', em: escolha })}
    >
      ${escolha === null
        ? 'Votar'
        : escolha === voto
          ? 'Voto registrado'
          : `${trocando ? 'Trocar para' : 'Votar em'} ${nome(escolha)}`}
    </button>`}
  </div>`;
}

/** O título da revelação. @param {Revelacao} r */
function contarRevelacao(r) {
  if (r.modo === 'eliminacao') {
    if (r.eliminado === 'voce') return 'Você saiu da mesa';
    if (r.eliminado) return `${nomeDa(r.eliminado)} saiu, e era ${r.eliminadoEraIa ? 'a IA' : 'gente'}`;
    return r.empate ? 'Deu empate e ninguém saiu' : 'Ninguém votou e ninguém saiu';
  }
  const nomes = (r.ias ?? []).map(nomeDa);
  if (nomes.length === 0) return 'Só tinha gente nesta rodada';
  return nomes.length === 1 ? `${nomes[0]} era a IA` : `${nomes.join(' e ')} eram as IAs`;
}

/** De onde vieram os pontos da rodada. @param {Revelacao} r */
function explicarPontos({ pontos, acertou, ias }) {
  if (!pontos) return 'Dizer agora quem acertou entregaria a IA';
  const quantas = ias?.length ?? 0;
  const alguma = quantas > 1 ? 'uma IA' : 'a IA';
  let voto = 'não votou';
  if (acertou === true) voto = `${quantas ? `achou ${alguma}` : 'viu que só tinha gente'} (+${pontos.acerto})`;
  if (acertou === false) voto = quantas ? `não achou ${alguma}` : 'viu IA onde não tinha';
  return pontos.votosRecebidos > 0
    ? `Você ${voto} e passou por IA (+${pontos.votosRecebidos})`
    : `Você ${voto} e ninguém achou que era você`;
}

/** @param {{ loja: Loja, partida: VistaPartida, revelacao: Revelacao }} props */
function Pontos({ loja, partida, revelacao }) {
  const { pontos, continuou } = revelacao;
  const ultima = partida.config.modo === 'classico' && partida.rodada === partida.config.rodadas;
  return html`<div class="painel__linha">
    <div class="ganho">
      ${pontos && html`<span class="av-kpi">+${pontos.total}</span>`}
      <div>
        <p class="situacao">
          <span>${pontos ? 'Seus pontos na rodada' : 'Os pontos aparecem no fim'}</span>
          ${partida.fimEm !== null &&
          html`<${Cronometro} fim=${partida.fimEm} deslocamento=${loja.jogo.deslocamento} />`}
        </p>
        <p class="apoio">${explicarPontos(revelacao)}</p>
      </div>
    </div>
    <button
      type="button"
      class="av-btn av-btn--primaria av-btn--g"
      aria-disabled=${continuou}
      onClick=${() => !continuou && loja.enviar({ tipo: 'continuar' })}
    >
      ${continuou ? 'Esperando os outros' : ultima ? 'Ver placar' : 'Continuar'}
    </button>
  </div>`;
}

/** O que a barra lateral conta durante a partida. @param {{ loja: Loja }} props */
export function LateralDaPartida({ loja }) {
  const { partida, saldo } = loja.jogo;
  if (!partida || partida.fase === 'fim') return null;
  const { rodada, pontos, outros, papel, config } = partida;
  return html`<h2 class="av-lateral__grupo">Partida</h2>
    <dl class="pontuacao">
      <div><dt>Rodada</dt><dd>${rodada}/${config.rodadas}</dd></div>
      ${pontos !== null && html`<div><dt>Seus pontos</dt><dd>${pontos}</dd></div>`}
      ${config.sugestoes && html`<div><dt>Palavras de IA</dt><dd>${saldo}</dd></div>`}
    </dl>
    <h2 class="av-lateral__grupo">Nesta rodada</h2>
    <ul class="lateral__gente">
      ${outros.map((n) => html`<li key=${n}><${Avatar} quem=${n} />${nomeDa(n)}</li>`)}
      ${papel === 'escreve' && html`<li><${Avatar} quem="voce" />Você</li>`}
    </ul>`;
}
