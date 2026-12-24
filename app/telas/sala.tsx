import { OPCOES, RITMOS } from '../../jogo/regras.ts';
import { Alerta, Avatar, Chave, Icone, useFocoInicial } from '../componentes/basicos.tsx';
import { Copiar } from '../componentes/copiar.tsx';
import { contar } from '../texto.ts';
import { Reinicio } from './fim.tsx';
import type { Config, JogadorNaSala, VistaSala } from '../../jogo/tipos.ts';
import type { Loja } from '../loja.ts';

/** O que cada opção quer dizer, na ordem de `OPCOES`: [nome, explicação]. */
const REGRAS: {
  chave: Exclude<keyof Config, 'sugestoes' | 'registrar' | 'umPorNavegador'>;
  rotulo: string;
  nomes: [string, string][];
}[] = [
  {
    chave: 'modo',
    rotulo: 'Modo',
    nomes: [
      ['Clássico', 'Toda rodada vale pontos e ninguém sai'],
      ['Eliminação', 'Quem leva mais votos sai. Para vencer, a sala precisa achar IA duas vezes'],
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
      n === 1
        ? 'Uma mensagem de cada e já se vota'
        : 'Da segunda em diante dá para responder aos outros',
    ]),
  },
  {
    chave: 'ritmo',
    rotulo: 'Ritmo',
    nomes: [
      ['Rápido', segundos('rapido')],
      ['Normal', segundos('normal')],
      ['Calmo', segundos('calmo')],
      [
        'Sem pressa',
        `Até ${RITMOS['sem-pressa'].escrita / 60_000} minutos por mensagem. Anda antes se todos terminarem`,
      ],
    ],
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

function segundos(ritmo: 'rapido' | 'normal' | 'calmo') {
  return `${RITMOS[ritmo].escrita / 1000} segundos antes do stream`;
}

export function TelaSala({ loja, soTreino }: { loja: Loja; soTreino?: string }) {
  const { erro } = loja.jogo;
  const titulo = useFocoInicial();
  const sala = loja.jogo.sala as VistaSala;
  const { comando, fechando } = sala;
  const quem = sala.jogadores.find((j) => j.id === sala.anfitriao);
  const presentes = sala.jogadores.filter((j) => j.presente).length;
  const faltam = sala.minimo - presentes;

  return (
    <>
      <main class="av-app__principal">
        <div class="sala">
          <header class="sala__topo">
            <div>
              <h1 ref={titulo} tabindex={-1} class="titulo-pagina">
                Sala <span class="sala__codigo">{sala.codigo}</span>
              </h1>
              <p class="apoio">
                {comando
                  ? `${soTreino ? 'Acerte' : 'Chame gente, acerte'} as regras e comece quando quiser`
                  : `Esperando ${quem?.nome ?? 'alguém'} começar a partida`}
              </p>
            </div>
            {!soTreino && (
              <Copiar
                texto={new URL(`?sala=${sala.codigo}`, document.baseURI).href}
                botao="Copiar convite"
                feito="Convite copiado"
                aMao="Copie o endereço do convite"
              />
            )}
          </header>

          <section aria-labelledby="titulo-gente">
            <div class="linha-titulo">
              <h2 id="titulo-gente" class="titulo-secao">
                Quem está aqui
              </h2>
              <span class="av-indice">
                {sala.jogadores.length}/{sala.maximo}
              </span>
              {sala.trancada && !comando && <span class="av-badge">Sala trancada</span>}
            </div>
            <ul class="gente">
              {sala.jogadores.map((j) => (
                <Pessoa key={j.id} j={j} sala={sala} comando={comando} loja={loja} />
              ))}
            </ul>
            {comando && (
              <div class="gente__pe">
                {sala.jogadores.length < sala.maximo && (
                  <button
                    type="button"
                    class="av-btn av-btn--secundaria"
                    onClick={() => loja.enviar({ tipo: 'adicionar-simulado' })}
                  >
                    <Icone nome="mais" />
                    Adicionar jogador simulado
                  </button>
                )}
                {!soTreino && (
                  <Chave
                    ligada={sala.trancada}
                    ajuda="Ninguém mais entra, e quem já está pode voltar"
                    aoMudar={(trancada) => loja.enviar({ tipo: 'trancar', trancada })}
                  >
                    Trancar a sala
                  </Chave>
                )}
              </div>
            )}
          </section>

          <section aria-labelledby="titulo-regras">
            <h2 id="titulo-regras" class="titulo-secao">
              Regras da partida
            </h2>
            {comando ? (
              <Ajustes sala={sala} loja={loja} soTreino={soTreino} />
            ) : (
              <Resumo sala={sala} />
            )}
          </section>

          <Privacidade sala={sala} />
        </div>
      </main>
      {(comando || fechando || erro) && (
        <section class="painel" aria-label="Começo da partida">
          {fechando && <Reinicio />}
          {erro && !fechando && <Alerta tipo="perigo">{erro.mensagem}</Alerta>}
          {comando && !fechando && (
            <div class="painel__linha">
              <p class="apoio">
                {faltam > 0
                  ? `Com estas regras, ${faltam === 1 ? 'falta 1 jogador' : `faltam ${faltam} jogadores`}`
                  : `Uns ${contar(sala.minutos, 'minuto', 'minutos')} de partida`}
              </p>
              <button
                type="button"
                class="av-btn av-btn--primaria av-btn--g"
                onClick={() => loja.enviar({ tipo: 'iniciar' })}
              >
                Começar partida
              </button>
            </div>
          )}
        </section>
      )}
    </>
  );
}

function Pessoa({
  j,
  sala,
  comando,
  loja,
}: {
  j: JogadorNaSala;
  sala: VistaSala;
  comando: boolean;
  loja: Loja;
}) {
  return (
    <li class="pessoa">
      <Avatar nome={j.nome} />
      <span class="pessoa__nome">{j.nome}</span>
      {j.id === sala.eu && <span class="av-badge av-badge--primaria">Você</span>}
      {j.id === sala.anfitriao && <span class="av-badge">Comanda a sala</span>}
      {j.tipo === 'simulado' && <span class="av-badge">Simulado</span>}
      {!j.presente && <span class="av-badge av-badge--aviso">Sem conexão</span>}
      {comando && j.id !== sala.eu && (
        <button
          type="button"
          class="av-icone pessoa__tirar"
          aria-label={`Tirar ${j.nome} da sala`}
          title="Tirar da sala"
          onClick={() => loja.enviar({ tipo: 'remover', jogador: j.id })}
        >
          <Icone nome="fechar" />
        </button>
      )}
    </li>
  );
}

function Ajustes({ sala, loja, soTreino }: { sala: VistaSala; loja: Loja; soTreino?: string }) {
  const mudar = (config: Partial<Config>) => loja.enviar({ tipo: 'config', config });
  return (
    <>
      <div class="ajustes">
        {REGRAS.map(({ chave, rotulo, nomes }) => {
          const opcoes = OPCOES[chave] as readonly unknown[];
          const atual = opcoes.indexOf(sala.config[chave]);
          return (
            <div class="av-campo" key={chave}>
              <label class="av-campo__rotulo" for={`regra-${chave}`}>
                {rotulo}
              </label>
              <select
                id={`regra-${chave}`}
                class="av-entrada"
                aria-describedby={`ajuda-${chave}`}
                onChange={(e) => mudar({ [chave]: opcoes[Number(e.currentTarget.value)] })}
              >
                {nomes.map(([nome], i) => (
                  <option key={nome} value={i} selected={i === atual}>
                    {nome}
                  </option>
                ))}
              </select>
              <span id={`ajuda-${chave}`} class="av-campo__ajuda">
                {nomes[atual][1]}
              </span>
            </div>
          );
        })}
      </div>
      <div class="ajustes__chaves">
        <Chave ligada={sala.config.sugestoes} aoMudar={(sugestoes) => mudar({ sugestoes })}>
          Oferecer palavras de IA enquanto se escreve
        </Chave>
        {!soTreino && (
          <Chave
            ligada={sala.config.umPorNavegador}
            ajuda="Desligue se duas pessoas dividem o mesmo computador"
            aoMudar={(umPorNavegador) => mudar({ umPorNavegador })}
          >
            Uma pessoa por navegador
          </Chave>
        )}
        {sala.registro && (
          <Chave ligada={sala.config.registrar} aoMudar={(registrar) => mudar({ registrar })}>
            Gravar a partida para estudo, sem os apelidos
          </Chave>
        )}
      </div>
    </>
  );
}

/** As regras para quem não pode mudar. */
function Resumo({ sala }: { sala: VistaSala }) {
  const linhas = REGRAS.map(({ chave, rotulo, nomes }) => {
    const [nome, ajuda] = nomes[(OPCOES[chave] as readonly unknown[]).indexOf(sala.config[chave])];
    return { rotulo, nome, ajuda };
  });
  return (
    <dl class="resumo">
      {linhas.map(({ rotulo, nome, ajuda }) => (
        <div key={rotulo}>
          <dt>{rotulo}</dt>
          <dd>
            {nome}
            <span>{ajuda}</span>
          </dd>
        </div>
      ))}
      <div>
        <dt>Palavras de IA</dt>
        <dd>{sala.config.sugestoes ? 'Oferecidas enquanto se escreve' : 'Desligadas'}</dd>
      </div>
    </dl>
  );
}

/** Para onde vai o que se escreve. Vale dizer antes de a pessoa começar. */
function Privacidade({ sala }: { sala: VistaSala }) {
  const { ia, config, registro, gravacao } = sala;
  return (
    <Alerta tipo="info" titulo="O que acontece com as mensagens">
      {ia.modelo ? (
        <>
          A IA desta sala é o modelo <code>{ia.modelo}</code>, da Anthropic, e lê o que todos
          escrevem.
        </>
      ) : (
        'A IA está sem modelo de linguagem e joga com frases prontas. Nada do que se escreve sai do jogo.'
      )}{' '}
      {config.registrar
        ? `A partida fica gravada no servidor, sem os apelidos, para estudar como gente imita IA${registro?.dias ? `, e some em ${contar(registro.dias, 'dia', 'dias')}` : ''}. Não escreva nada que identifique alguém.`
        : 'A partida não fica gravada.'}
      {gravacao && (
        <>
          {' '}
          A última ficou com o número <code>{gravacao}</code>: é com ele que se pede para apagar.
        </>
      )}
    </Alerta>
  );
}
