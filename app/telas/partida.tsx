import { useEffect, useRef, useState } from 'preact/hooks';
import { nomeDa } from '../../jogo/identidades.ts';
import { Alerta, Avatar, Chave, Cronometro, Horizonte, Pergunta } from '../componentes/basicos.tsx';
import { CartasDeVoto, CartasViradas } from '../componentes/cartas.tsx';
import { Conversa } from '../componentes/conversa.tsx';
import { Escrita } from '../componentes/escrita.tsx';
import { Moderar } from '../componentes/moderar.tsx';
import { Passadas } from '../componentes/passadas.tsx';
import { contar, indice } from '../texto.ts';
import type { Identidade, Revelacao, VistaPartida } from '../../jogo/tipos.ts';
import type { Loja } from '../loja.ts';

export function TelaPartida({ loja }: { loja: Loja }) {
  const partida = loja.jogo.partida as VistaPartida;
  const { fase, rodada, pergunta, revelacao } = partida;
  const [escolha, setEscolha] = useState(partida.voto);
  /** De quem são as mensagens abertas para apagar. O nome só vale na rodada em que foi visto. */
  const [moderando, setModerando] = useState<{ rodada: number; quem: Identidade | 'voce' } | null>(
    null,
  );
  const moderar = loja.jogo.sala?.modera
    ? (quem: Identidade | 'voce') => setModerando({ rodada, quem })
    : undefined;
  const titulo = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (fase === 'abertura') setEscolha(null);
    // O campo de escrita some: o foco vai para o que a tela passou a perguntar.
    const mudou = fase === 'votacao' || fase === 'revelacao';
    if (mudou && !document.querySelector('dialog[open]')) titulo.current?.focus();
  }, [fase, rodada]);

  const comCartas = fase === 'votacao' || fase === 'revelacao';
  return (
    <>
      <main class="av-app__principal partida" tabindex={0}>
        <Etapas partida={partida} />
        <header class="rodada">
          <p class="rodada__conta">{contarRodada(partida)}</p>
          <h1 class="titulo-pagina">{pergunta ?? 'Conversa livre'}</h1>
        </header>
        <Passadas passadas={loja.jogo.passadas.filter((r) => r.numero < rodada)} />
        {comCartas && (
          <h2 ref={titulo} tabindex={-1} class="titulo-secao rodada__virada">
            {revelacao
              ? contarRevelacao(partida, revelacao)
              : partida.podeVotar
                ? 'Quem é a IA'
                : 'A sala está votando'}
          </h2>
        )}
        {revelacao ? (
          <CartasViradas partida={partida} revelacao={revelacao} moderar={moderar} />
        ) : fase === 'votacao' ? (
          <CartasDeVoto
            partida={partida}
            escolha={escolha}
            escolher={setEscolha}
            moderar={moderar}
          />
        ) : (
          <Conversa partida={partida} moderar={moderar} />
        )}
      </main>
      <section class="painel" aria-label={NOME_DO_PAINEL[fase] ?? 'Sua mensagem'}>
        {partida.fimEm !== null && (
          <Horizonte
            inicio={partida.inicioEm}
            fim={partida.fimEm}
            deslocamento={loja.jogo.deslocamento}
          />
        )}
        <Painel loja={loja} partida={partida} escolha={escolha} />
      </section>
      {moderando?.rodada === rodada && (
        <Moderar
          loja={loja}
          partida={partida}
          quem={moderando.quem}
          aoFechar={() => setModerando(null)}
        />
      )}
    </>
  );
}

function contarRodada({ rodada, config, vidas }: VistaPartida) {
  if (config.modo === 'classico') return `Rodada ${rodada} de ${config.rodadas}`;
  const conta = `Rodada ${rodada}, no máximo ${config.rodadas}`;
  if (config.ias !== 1) return conta;
  return `${conta}. ${vidas ? 'A IA ainda tem uma vida extra' : 'A IA já gastou a vida extra'}`;
}

const NOME_DO_PAINEL: Partial<Record<VistaPartida['fase'], string>> = Object.freeze({
  votacao: 'Seu voto',
  revelacao: 'Seus pontos',
});

/** Em que ponto da rodada se está. */
function Etapas({ partida }: { partida: VistaPartida }) {
  const { fase, fala, config } = partida;
  const nomes = [
    ...Array.from({ length: config.falas }, (_, i) =>
      config.falas === 1 ? 'Mensagem' : `Fala ${i + 1}`,
    ),
    'Voto',
    'Resultado',
  ];
  const atual =
    fase === 'votacao'
      ? config.falas
      : fase === 'revelacao'
        ? config.falas + 1
        : Math.max(0, fala - 1);
  return (
    <ol class="av-etapas etapas" aria-label="Etapas da rodada">
      {nomes.map((nome, i) => (
        <li
          key={nome}
          class={`av-etapa ${i < atual ? 'av-etapa--feita' : ''}`}
          aria-current={i === atual ? 'step' : undefined}
        >
          <span class="av-indice">{indice(i + 1)}</span>
          <span class="etapas__nome">{nome}</span>
        </li>
      ))}
    </ol>
  );
}

/** O que cabe à pessoa fazer agora. */
function Painel({
  loja,
  partida,
  escolha,
}: {
  loja: Loja;
  partida: VistaPartida;
  escolha: string | null;
}) {
  const { fase, papel, revelacao } = partida;
  if (papel !== 'plateia') {
    if (fase === 'votacao') return <Voto loja={loja} partida={partida} escolha={escolha} />;
    if (revelacao) return <Pontos loja={loja} partida={partida} revelacao={revelacao} />;
    if (papel === 'escreve') return <Escrita loja={loja} partida={partida} />;
  }
  const [titulo, texto] = SEM_ESCREVER[papel];
  return (
    <Alerta tipo="info" titulo={titulo}>
      {texto}
    </Alerta>
  );
}

/** Para quem está na rodada sem escrever. */
const SEM_ESCREVER = Object.freeze({
  plateia: [
    'Você está na plateia',
    'A partida já tinha começado. Assista a esta, com nomes sorteados para você também, e jogue a próxima.',
  ],
  banco: ['Uma IA sentou no seu lugar', 'Nesta rodada você só lê, e vota no fim.'],
  eliminado: [
    'Você saiu da mesa',
    'Continue lendo e votando. Seu acerto ainda vale pontos, mas não tira ninguém.',
  ],
  assiste: ['Você volta a jogar na próxima rodada', 'Esta já tinha começado quando você chegou.'],
});

function Voto({
  loja,
  partida,
  escolha,
}: {
  loja: Loja;
  partida: VistaPartida;
  escolha: string | null;
}) {
  const { voto, podeVotar, votaram, votantes, fimEm } = partida;
  const nome = (v: string) => (v === 'nenhuma' ? 'nenhuma IA' : nomeDa(v));
  const trocando = voto !== null && escolha !== null && escolha !== voto;
  const texto = !podeVotar
    ? 'Você chegou depois do começo e vota na próxima rodada'
    : voto !== null && !trocando
      ? `Seu voto: ${nome(voto)}. Ainda dá para trocar`
      : escolha
        ? 'O voto é secreto até o fim da partida'
        : 'Escolha uma carta';
  return (
    <div class="painel__linha">
      <div>
        <p class="situacao">
          <span>
            {votaram} de {contar(votantes, 'voto', 'votos')}
          </span>
          {fimEm !== null && <Cronometro fim={fimEm} deslocamento={loja.jogo.deslocamento} />}
        </p>
        <p class="apoio" role="status">
          {texto}
        </p>
      </div>
      {podeVotar && (
        <button
          type="button"
          class="av-btn av-btn--primaria av-btn--g"
          aria-disabled={escolha === null || escolha === voto}
          onClick={() =>
            escolha !== null && escolha !== voto && loja.enviar({ tipo: 'votar', em: escolha })
          }
        >
          {escolha === null
            ? 'Votar'
            : escolha === voto
              ? 'Voto registrado'
              : `${trocando ? 'Trocar para' : 'Votar em'} ${nome(escolha)}`}
        </button>
      )}
    </div>
  );
}

/** O título da revelação. */
function contarRevelacao({ config }: VistaPartida, r: Revelacao) {
  if (r.modo === 'eliminacao') {
    if (r.poupada) return `${nomeDa(r.poupada)} era a IA, e gastou a vida extra`;
    if (r.eliminado === 'voce') return 'A sala achou que a IA era você';
    const quem = r.eliminadoEraIa ? (config.ias === 2 ? 'uma das IAs' : 'a IA') : 'gente';
    if (r.eliminado) return `${nomeDa(r.eliminado)} saiu, e era ${quem}`;
    return r.empate ? 'Deu empate e ninguém saiu' : 'Ninguém votou e ninguém saiu';
  }
  const nomes = (r.ias ?? []).map(nomeDa);
  if (nomes.length === 0) return 'Só tinha gente nesta rodada';
  return nomes.length === 1 ? `${nomes[0]} era a IA` : `${nomes.join(' e ')} eram as IAs`;
}

/** De onde vieram os pontos da rodada, ou o que muda nela. */
function explicarPontos({ pontos, acertou, ias, recebidos, poupada, eliminado }: Revelacao) {
  if (!pontos) {
    if (poupada) return 'Ela continua na mesa, com outro nome. Achem de novo para vencer';
    if (eliminado === 'voce') return 'Você sai da mesa, e continua lendo e votando';
    return 'Dizer agora quem acertou entregaria a IA';
  }
  const quantas = ias?.length ?? 0;
  const alguma = quantas > 1 ? 'uma IA' : 'a IA';
  let voto = 'não votou';
  if (acertou === true)
    voto = `${quantas ? `achou ${alguma}` : 'viu que só tinha gente'} (+${pontos.acerto})`;
  if (acertou === false) voto = quantas ? `não achou ${alguma}` : 'viu IA onde não tinha';
  const meus = recebidos.find((r) => r.autor === 'voce')?.votos;
  if (meus === undefined) return `Você ${voto}`;
  if (meus === 0) return `Você ${voto}, e ninguém achou que a IA era você`;
  const noLugar = quantas > 0 ? ` no lugar ${quantas > 1 ? 'delas' : 'dela'}` : '';
  return `Você ${voto} e levou ${contar(meus, 'voto', 'votos')}${noLugar} (+${pontos.votosRecebidos})`;
}

function Pontos({
  loja,
  partida,
  revelacao,
}: {
  loja: Loja;
  partida: VistaPartida;
  revelacao: Revelacao;
}) {
  const { pontos, continuou } = revelacao;
  const ultima = partida.config.modo === 'classico' && partida.rodada === partida.config.rodadas;
  return (
    <div class="painel__linha">
      <div class="ganho">
        {pontos && <span class="av-kpi">+{pontos.total}</span>}
        <div>
          <p class="situacao">
            <span>{pontos ? 'Seus pontos na rodada' : 'Os pontos aparecem no fim'}</span>
            {partida.fimEm !== null && (
              <Cronometro fim={partida.fimEm} deslocamento={loja.jogo.deslocamento} />
            )}
          </p>
          <p class="apoio">{explicarPontos(revelacao)}</p>
        </div>
      </div>
      <button
        type="button"
        class="av-btn av-btn--primaria av-btn--g"
        aria-disabled={continuou}
        onClick={() => !continuou && loja.enviar({ tipo: 'continuar' })}
      >
        {continuou ? 'Esperando os outros' : ultima ? 'Ver placar' : 'Continuar'}
      </button>
    </div>
  );
}

/** O que a barra lateral conta durante a partida. */
export function LateralDaPartida({ loja, soTreino }: { loja: Loja; soTreino?: string }) {
  const { partida, saldo, sala } = loja.jogo;
  if (!partida || partida.fase === 'fim') return null;
  const { rodada, pontos, outros, papel, config } = partida;
  return (
    <>
      <h2 class="av-lateral__grupo">Partida</h2>
      <dl class="pontuacao">
        <div>
          <dt>Rodada</dt>
          <dd>
            {rodada}/{config.rodadas}
          </dd>
        </div>
        {pontos !== null && (
          <div>
            <dt>Seus pontos</dt>
            <dd>{pontos}</dd>
          </div>
        )}
        {papel !== 'plateia' && config.sugestoes && (
          <div>
            <dt>Palavras de IA</dt>
            <dd>{saldo}</dd>
          </div>
        )}
      </dl>
      <h2 class="av-lateral__grupo">Nesta rodada</h2>
      <ul class="lateral__gente">
        {outros.map((n) => (
          <li key={n}>
            <Avatar quem={n} />
            {nomeDa(n)}
          </li>
        ))}
        {papel === 'escreve' && (
          <li>
            <Avatar quem="voce" />
            Você
          </li>
        )}
      </ul>
      {sala?.comando && <Comando loja={loja} trancada={sala.trancada} soTreino={soTreino} />}
    </>
  );
}

/** O que quem comanda a sala faz com a partida andando. */
function Comando({
  loja,
  trancada,
  soTreino,
}: {
  loja: Loja;
  trancada: boolean;
  soTreino?: string;
}) {
  const [encerrando, setEncerrando] = useState(false);
  return (
    <>
      <h2 class="av-lateral__grupo">Você comanda a sala</h2>
      <div class="comando">
        {!soTreino && (
          <Chave
            ligada={trancada}
            aoMudar={(ligada) => loja.enviar({ tipo: 'trancar', trancada: ligada })}
          >
            Trancar a sala
          </Chave>
        )}
        <button type="button" class="av-btn av-btn--secundaria" onClick={() => setEncerrando(true)}>
          Encerrar partida
        </button>
      </div>
      {encerrando && (
        <Pergunta
          titulo="Encerrar a partida?"
          confirmar="Encerrar partida"
          desistir="Continuar jogando"
          aoConfirmar={() => loja.enviar({ tipo: 'encerrar' })}
          aoFechar={() => setEncerrando(false)}
        >
          Todos vão para o placar, com as rodadas que já acabaram. Esta não vale pontos.
        </Pergunta>
      )}
    </>
  );
}
