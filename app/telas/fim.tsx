import { useState } from 'preact/hooks';
import { Abas } from '../componentes/abas.tsx';
import { Alerta, Avatar, usarFocoInicial } from '../componentes/basicos.tsx';
import { Copiar } from '../componentes/copiar.tsx';
import { avaliar, contarIa, intitular, resumir } from '../desfecho.ts';
import { contar, indice, juntarNomes } from '../texto.ts';
import type {
  Fim,
  LinhaPlacar,
  MensagemAberta,
  RodadaAberta,
  VistaPartida,
  VistaSala,
} from '../../jogo/tipos.ts';
import type { Loja } from '../loja.ts';

export function TelaFim({ loja, voltarASala }: { loja: Loja; voltarASala: () => void }) {
  const { erro } = loja.jogo;
  const sala = loja.jogo.sala as VistaSala;
  const partida = loja.jogo.partida as VistaPartida;
  const fim = partida.fim as Fim;
  const { comando, fechando } = sala;
  const resumo = resumir(fim, comando);
  const titulo = usarFocoInicial();
  return (
    <>
      <main class="av-app__principal">
        <div class="fim">
          <header>
            <h1 ref={titulo} tabindex={-1} class="titulo-pagina">
              {intitular(fim)}
            </h1>
            {resumo && <p class="apoio">{resumo}</p>}
          </header>
          <Desempenho fim={fim} />
          {fim.rodadas.some((r) => !r.interrompida) && <Placar fim={fim} />}
          <DaIa fim={fim} />
          {fim.rodadas.length > 0 && <Replay rodadas={fim.rodadas} />}
          <Tokens fim={fim} />
          {sala.gravacao && <Gravacao sala={sala} numero={sala.gravacao} />}
        </div>
      </main>
      <section class="painel" aria-label="Próxima partida">
        {fechando && <Reinicio />}
        {erro && !fechando && <Alerta tipo="perigo">{erro.mensagem}</Alerta>}
        <div class="painel__linha painel__linha--fim">
          <button
            type="button"
            class={`av-btn av-btn--g ${comando && !fechando ? 'av-btn--secundaria' : 'av-btn--primaria'}`}
            onClick={voltarASala}
          >
            Voltar à sala
          </button>
          {comando && !fechando && (
            <button
              type="button"
              class="av-btn av-btn--primaria av-btn--g"
              onClick={() => loja.enviar({ tipo: 'iniciar' })}
            >
              Jogar de novo
            </button>
          )}
        </div>
      </section>
    </>
  );
}

/** O servidor vai desligar para se atualizar. */
export function Reinicio() {
  return (
    <Alerta tipo="aviso" titulo="O servidor vai reiniciar">
      Esta sala não começa outra partida. Crie uma nova daqui a alguns minutos.
    </Alerta>
  );
}

/** Como a pessoa se saiu nos dois objetivos do jogo. */
function Desempenho({ fim }: { fim: Fim }) {
  const partes = fim.voce ? avaliar(fim.voce) : [];
  if (partes.length === 0) return null;
  return (
    <section aria-labelledby="titulo-voce">
      <h2 id="titulo-voce" class="titulo-secao">
        Como você se saiu
      </h2>
      <ul class="desempenho">
        {partes.map(({ titulo, conta, texto }) => (
          <li key={titulo} class="av-card av-card--compacto">
            <h3 class="av-card__titulo">{titulo}</h3>
            <p class="av-kpi">{conta}</p>
            <p class="apoio">{texto}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Placar({ fim }: { fim: Fim }) {
  const { placar, impostores } = fim;
  const detetive = melhores(placar, 'acertos');
  const passaram = new Set(impostores.map((i) => i.nome));
  return (
    <section aria-labelledby="titulo-placar">
      <h2 id="titulo-placar" class="titulo-secao">
        Placar
      </h2>
      <div class="av-tabela-caixa">
        <table class="av-tabela av-tabela--responsiva">
          <thead>
            <tr>
              <th scope="col">Jogador</th>
              <th scope="col" class="num">
                Pontos
              </th>
              <th scope="col" class="num">
                Achou a IA
              </th>
              <th scope="col" class="num">
                Votos levados
              </th>
              <th scope="col" class="num">
                Cortadas
              </th>
            </tr>
          </thead>
          <tbody>
            {placar.map((l) => (
              <tr key={l.nome} aria-selected={l.voce ? 'true' : undefined}>
                <td class="forte">
                  <span class="placar__nome">
                    <span class="av-indice">{indice(l.posicao)}</span>
                    {l.nome}
                    {l.voce && <span class="av-badge av-badge--primaria">Você</span>}
                    {l.tipo === 'simulado' && <span class="av-badge">Simulado</span>}
                    {detetive.has(l.nome) && <span class="av-badge">Melhor detetive</span>}
                    {passaram.has(l.nome) && <span class="av-badge">Passou pela IA</span>}
                  </span>
                </td>
                <td class="num forte" data-rotulo="Pontos">
                  {l.pontos}
                </td>
                <td class="num" data-rotulo="Achou a IA">
                  {l.acertos}
                </td>
                <td class="num" data-rotulo="Votos levados">
                  {l.votosRecebidos}
                </td>
                <td class="num" data-rotulo="Cortadas">
                  {l.cortes}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Quem lidera uma coluna. Se todo mundo empata, ninguém se destacou. */
function melhores(placar: LinhaPlacar[], coluna: 'acertos') {
  const topo = Math.max(...placar.map((l) => l[coluna]));
  const nomes = placar.filter((l) => l[coluna] === topo).map((l) => l.nome);
  return new Set(topo > 0 && nomes.length <= 2 ? nomes : []);
}

function DaIa({ fim }: { fim: Fim }) {
  if (fim.ias.length === 0) return null;
  return (
    <section aria-labelledby="titulo-ia">
      <h2 id="titulo-ia" class="titulo-secao">
        {fim.ias.length > 1 ? 'Como as IAs jogaram' : 'Como a IA jogou'}
      </h2>
      <ul class="das-ias">
        {fim.ias.map((ia) => (
          <li key={ia.nome} class="av-card av-card--compacto da-ia">
            <Avatar quem="ia" grande />
            <div>
              <p class="da-ia__pontos">
                <span class="av-kpi">{ia.pontos}</span> pontos{' '}
                {fim.ias.length > 1 ? `da ${ia.nome}` : ''}
              </p>
              <p class="apoio">{contarIa(ia)}</p>
            </div>
          </li>
        ))}
      </ul>
      <p class="av-campo__ajuda">
        A IA soma por pessoa enganada, então faz mais pontos em salas cheias. Por isso ela fica fora
        do placar.
      </p>
    </section>
  );
}

/** A partida de novo, agora com os nomes de verdade. */
function Replay({ rodadas }: { rodadas: RodadaAberta[] }) {
  const [aberta, setAberta] = useState(0);
  const r = rodadas[aberta];
  return (
    <section aria-labelledby="titulo-replay">
      <h2 id="titulo-replay" class="titulo-secao">
        Quem disse o quê
      </h2>
      <Abas
        id="replay"
        titulo="titulo-replay"
        nomes={rodadas.map((rodada) => `Rodada ${rodada.numero}`)}
        aberta={aberta}
        abrir={setAberta}
      >
        <h3 class="av-card__titulo">{r.pergunta ?? 'Conversa livre'}</h3>
        {naMesa(r) && <p class="apoio">{naMesa(r)}</p>}
        {r.falas.map((fala, i) => (
          <div key={`${r.numero}.${i}`} class="fala">
            {r.falas.length > 1 && <h4 class="fala__numero">Fala {i + 1}</h4>}
            <ul>
              {fala.map((m) => (
                <Reaberta key={m.nome} m={m} />
              ))}
            </ul>
          </div>
        ))}
        {r.votos.length > 0 && (
          <>
            <h4 class="fala__numero">Votos</h4>
            <ul class="votos">
              {r.votos.map((v) => (
                <li key={v.de}>
                  <strong>{v.de}</strong> {contarVoto(r, v)}
                  {v.certo && <span class="av-badge av-badge--primaria">Acertou</span>}
                </li>
              ))}
            </ul>
          </>
        )}
      </Abas>
    </section>
  );
}

/** O que a rodada teve de diferente, se teve. */
function naMesa(r: RodadaAberta) {
  const partes = [];
  if (r.ias.length === 0) partes.push('Só tinha gente na mesa.');
  if (r.banco.length > 0) {
    partes.push(`${juntarNomes(r.banco)} ${r.banco.length > 1 ? 'deram' : 'deu'} lugar à IA.`);
  }
  if (r.eliminado) partes.push(`${r.eliminado} saiu na votação.`);
  if (r.poupada) partes.push(`${r.poupada} foi achada, e gastou a vida extra.`);
  if (r.interrompida) partes.push('A partida foi encerrada aqui, antes da votação.');
  return partes.join(' ');
}

function contarVoto(r: RodadaAberta, v: RodadaAberta['votos'][number]) {
  if (v.em === null) return 'não votou';
  if (v.em === 'Nenhuma IA') return 'disse que não tinha IA';
  return `votou ${r.ias.includes(v.em) ? 'na' : 'em'} ${v.em}`;
}

function Reaberta({ m }: { m: MensagemAberta }) {
  return (
    <li class={`mensagem ${m.voce ? 'mensagem--voce' : ''}`}>
      <Avatar quem={m.tipo === 'ia' ? 'ia' : undefined} nome={m.nome} />
      <div>
        <p class="mensagem__cabeca">
          <strong class="mensagem__autor">{m.voce ? 'Você' : m.nome}</strong>
          {m.cortada && <span class="av-badge">{m.blefe ? 'Corte de propósito' : 'Cortada'}</span>}
          {m.silencio && m.blefe && <span class="av-badge">Silêncio de propósito</span>}
          {!m.silencio && <span class="av-indice">{contar(m.tokens, 'token', 'tokens')}</span>}
        </p>
        <p class="mensagem__texto">
          {m.silencio ? (
            <span class="silencio">
              {m.removida ? 'mensagem apagada por quem comanda a sala' : 'ficou em silêncio'}
            </span>
          ) : (
            m.trechos.map((t, i) =>
              'texto' in t ? (
                t.texto
              ) : (
                <span key={i} class="mencao">
                  @{t.mencao}
                </span>
              ),
            )
          )}
        </p>
        {m.sugestoes.length > 0 && (
          <p class="av-campo__ajuda">Usou do estoque: {m.sugestoes.join(', ')}</p>
        )}
      </div>
    </li>
  );
}

/** Uma nota sobre o tokenizador, com a conta desta partida. */
function Tokens({ fim }: { fim: Fim }) {
  if (fim.palavras === 0) return null;
  const media = (fim.tokens / fim.palavras).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  return (
    <p class="apoio">
      A conversa gastou {contar(fim.tokens, 'token', 'tokens')} em{' '}
      {contar(fim.palavras, 'palavra', 'palavras')}, ou {media} por palavra. O português costuma
      gastar um pouco mais que o inglês: menos palavras cabem inteiras no vocabulário do
      tokenizador, e o resto sai em pedaços.
    </p>
  );
}

/**
 * O número com que a partida foi gravada. É a única forma de pedir para apagar,
 * porque a gravação não tem nome de ninguém.
 */
function Gravacao({ sala, numero }: { sala: VistaSala; numero: string }) {
  const dias = sala.registro?.dias ?? 0;
  return (
    <section aria-labelledby="titulo-gravacao">
      <h2 id="titulo-gravacao" class="titulo-secao">
        Esta partida ficou gravada
      </h2>
      <p class="apoio">
        Sem os apelidos, com o número <code>{numero}</code>. Para apagar, passe o número a quem
        cuida deste servidor.{dias > 0 && ` Ela some sozinha em ${contar(dias, 'dia', 'dias')}.`}
      </p>
      <Copiar
        texto={numero}
        botao="Copiar número"
        feito="Número copiado"
        aMao="Copie o número da partida"
      />
    </section>
  );
}
