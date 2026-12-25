import type { ComponentChildren } from 'preact';
import { nomeDa } from '../../jogo/identidades.ts';
import { contar } from '../texto.ts';
import { Avatar } from './basicos.tsx';
import { Corpo } from './mensagem.tsx';
import { BotaoModerar } from './moderar.tsx';
import type { Autor, Escolha, Revelacao } from '../../jogo/tipos.ts';
import type { Estado, PartidaNaTela } from '../estado.ts';

/** Tudo o que alguém disse na rodada. */
function Dito({ falas, autor }: { falas: Estado['falas']; autor: Autor }) {
  const mensagens = falas.flatMap((fala) => fala.filter((m) => m.autor === autor));
  return (
    <span class="carta__dito">
      {mensagens.map((m, i) => (
        <span key={i}>
          <Corpo m={m} />
        </span>
      ))}
    </span>
  );
}

/**
 * Uma carta por suspeito, com o que ele disse. Aqui se escolhe em quem votar. Quem
 * só assiste vê as mesmas cartas, sem ter o que marcar.
 */
export function CartasDeVoto({
  partida,
  falas,
  escolha,
  escolher,
  moderar,
}: {
  partida: PartidaNaTela;
  falas: Estado['falas'];
  escolha: Escolha | null;
  escolher: (em: Escolha) => void;
  /** Só para quem comanda a sala. */
  moderar?: (quem: Autor) => void;
}) {
  const { podeVotar, outros, config } = partida;
  const Mesa = podeVotar ? 'fieldset' : 'div';
  const Carta = podeVotar ? 'label' : 'div';
  const carta = (n: Escolha, nome: ComponentChildren, corpo: ComponentChildren) => (
    <Carta
      class={`av-card av-card--compacto carta ${escolha === n ? 'av-selecionado carta--marcada' : ''}`}
    >
      <span class="carta__topo">
        {nome}
        {podeVotar && (
          <span class="av-escolha">
            <input
              type="radio"
              name="voto"
              value={n}
              checked={escolha === n}
              onChange={() => escolher(n)}
            />
          </span>
        )}
      </span>
      {corpo}
    </Carta>
  );
  return (
    <Mesa class="cartas">
      {podeVotar && <legend class="escondido">Quem é a IA</legend>}
      {outros.map((n) => (
        <div key={n} class="carta-caixa">
          {carta(
            n,
            <>
              <Avatar quem={n} />
              <strong class="av-card__titulo">{nomeDa(n)}</strong>
            </>,
            <Dito falas={falas} autor={n} />,
          )}
          {moderar && <BotaoModerar quem={n} abrir={moderar} />}
        </div>
      ))}
      {podeVotar &&
        config.ias === 'surpresa' &&
        carta(
          'nenhuma',
          <strong class="av-card__titulo">Nenhuma IA</strong>,
          <span class="carta__dito apoio">Nesta rodada só tem gente na mesa</span>,
        )}
    </Mesa>
  );
}

/**
 * As mesmas cartas, viradas: quem era quem e quantos votos levou. Ficam na
 * ordem da votação, para o olho achar cada uma onde estava.
 */
export function CartasViradas({
  partida,
  falas,
  revelacao,
  moderar,
}: {
  partida: PartidaNaTela;
  falas: Estado['falas'];
  revelacao: Revelacao;
  /** Só para quem comanda a sala. */
  moderar?: (quem: Autor) => void;
}) {
  const votos = new Map(revelacao.recebidos.map((r) => [r.autor, r.votos]));
  const ordem = [...partida.outros, ...(votos.has('voce') ? ['voce' as const] : [])];
  return (
    <ul class="cartas">
      {ordem.map((n) => {
        const saiu = revelacao.eliminado === n;
        const eraIa = revelacao.ias
          ? revelacao.ias.includes(n)
          : revelacao.poupada === n || (saiu && revelacao.eliminadoEraIa);
        const recebidos = votos.get(n) ?? 0;
        return (
          <li key={n} class="carta-caixa">
            <div
              class={`av-card av-card--compacto carta ${eraIa || saiu ? 'av-selecionado carta--marcada' : ''}`}
            >
              <span class="carta__topo">
                <Avatar quem={n} />
                <strong class="av-card__titulo">{nomeDa(n)}</strong>
                {eraIa && <span class="av-badge av-badge--primaria">IA</span>}
                {saiu && <span class="av-badge">Saiu</span>}
                {partida.voto === n && <span class="av-badge">Seu voto</span>}
              </span>
              <Dito falas={falas} autor={n} />
              <span class="carta__votos">{contar(recebidos, 'voto', 'votos')}</span>
            </div>
            {moderar && <BotaoModerar quem={n} abrir={moderar} />}
          </li>
        );
      })}
    </ul>
  );
}
