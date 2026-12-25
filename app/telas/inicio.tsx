import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { LIMITE_NOME } from '../../jogo/regras.ts';
import { limparCodigo } from '../../jogo/texto.ts';
import { Alerta, Icone, ImagemDoTema, Sinal, useFocoInicial } from '../componentes/basicos.tsx';
import { Instalar } from '../componentes/instalar.tsx';
import { Pontuacao } from '../componentes/regras.tsx';
import { ASSINATURA } from '../imagens.ts';
import { indice } from '../texto.ts';
import { temVocabulario } from '../vocabulario.ts';
import type { Estado } from '../estado.ts';
import type { Instalacao } from '../instalacao.ts';
import type { Loja } from '../loja.ts';

/** Por que a pessoa voltou para cá sem pedir. */
const SAIDAS = {
  removido: ['Você não está mais na sala', 'Quem comanda a sala tirou seu nome da lista.'],
  fechada: ['A sala foi fechada', 'Crie outra ou entre com um código novo.'],
  expirou: [
    'A sala não esperou por você',
    'Entre de novo. Com a partida andando, você assiste e joga a próxima.',
  ],
  reinicio: ['O servidor reiniciou', 'As salas acabaram junto. Crie outra daqui a um minuto.'],
} as const satisfies Record<
  Exclude<Estado['fora'], 'saiu' | null>,
  readonly [titulo: string, texto: string]
>;

/** Recusas que têm a ver com o código, e aparecem junto dele. */
const DO_CODIGO = Object.freeze(['sala-inexistente', 'sala-cheia', 'trancada']);

/** A mensagem de exemplo, com os cortes que o tokenizador faz nela. */
const EXEMPLO = Object.freeze({
  saiu: ['vale', ' ress', 'altar', ' que'],
  falta: ' eu sou huma',
});

export function TelaInicio({
  loja,
  botaoTema,
  convite,
  instalacao,
  nomeSalvo,
  salvarNome,
  soTreino,
}: {
  loja: Loja;
  botaoTema: ComponentChildren;
  /** O código da sala que chama: a do endereço, ou a de onde a pessoa caiu. Ou vazio. */
  convite: string;
  instalacao?: Instalacao;
  nomeSalvo: string;
  salvarNome: (nome: string) => void;
  /** Na demonstração, quem joga como IA. */
  soTreino?: string;
}) {
  const { erro, fora } = loja.jogo;
  const titulo = useFocoInicial(fora !== null);
  const semInternet = useSemInternet();
  const [nome, setNome] = useState(nomeSalvo);
  const [codigo, setCodigo] = useState(convite);
  const [senha, setSenha] = useState('');
  /** O servidor pede senha para abrir sala. Só se sabe depois da primeira recusa. */
  const [comSenha, setComSenha] = useState(false);
  const [pedido, setPedido] = useState<string | null>(null);
  const campoNome = useRef<HTMLInputElement>(null);
  const campoCodigo = useRef<HTMLInputElement>(null);
  const campoSenha = useRef<HTMLInputElement>(null);

  const erroNome = erro?.codigo === 'nome' ? erro.mensagem : null;
  const erroCodigo = erro && DO_CODIGO.includes(erro.codigo) ? erro.mensagem : null;
  const erroSenha = erro?.codigo === 'senha' ? erro.mensagem : null;
  const antiga = erro?.codigo === 'versao' ? erro.mensagem : null;
  const doCampo = erroNome ?? erroCodigo ?? erroSenha;
  const erroGeral = erro && !doCampo && !antiga ? erro.mensagem : null;

  useEffect(() => {
    if (!erro) return;
    setPedido(null);
    if (erroSenha) setComSenha(true);
    if (erroNome) campoNome.current?.focus();
    if (erroCodigo) campoCodigo.current?.focus();
  }, [erro, erroNome, erroCodigo, erroSenha]);
  // O campo da senha só existe depois da recusa que o pediu.
  useEffect(() => {
    if (erroSenha) campoSenha.current?.focus();
  }, [erro, erroSenha, comSenha]);

  const pedir = (tipo: 'criar' | 'entrar' | 'treinar') => {
    if (pedido) return;
    salvarNome(nome.trim());
    setPedido(tipo);
    if (tipo === 'entrar') loja.entrar(nome, codigo);
    else loja.pedir({ tipo, nome, ...(comSenha && { senha }) });
  };
  const aoEnviar = (tipo: 'criar' | 'entrar' | 'treinar') => (e: Event) => {
    e.preventDefault();
    pedir(tipo);
  };

  /** Vale colar o convite inteiro: fica só o código. */
  const aoDigitarCodigo = ({ currentTarget: campo }: { currentTarget: HTMLInputElement }) => {
    const limpo = limparCodigo(campo.value);
    // Se só sobrou o mesmo código, a tela não muda, e o campo precisa mudar.
    if (campo.value !== limpo) campo.value = limpo;
    setCodigo(limpo);
  };

  const comConvite = convite !== '';
  const principal = soTreino ? 'treinar' : comConvite ? 'entrar' : 'criar';
  const botaoEntrar = (
    <button
      type="submit"
      form="entrar"
      class={`av-btn ${comConvite ? 'av-btn--primaria av-btn--g' : 'av-btn--secundaria'}`}
      aria-busy={pedido === 'entrar'}
    >
      {pedido === 'entrar' ? 'Entrando…' : 'Entrar na sala'}
    </button>
  );
  const campoDoCodigo = (
    <div class="av-campo">
      <label class="av-campo__rotulo" for="codigo">
        Código da sala
      </label>
      <input
        ref={campoCodigo}
        id="codigo"
        class="av-entrada av-entrada--mono codigo"
        autocomplete="off"
        autocapitalize="characters"
        spellcheck={false}
        value={codigo}
        onInput={aoDigitarCodigo}
        aria-invalid={erroCodigo !== null}
        aria-describedby={erroCodigo ? 'erro-codigo' : undefined}
      />
      {erroCodigo && <ErroDeCampo id="erro-codigo" texto={erroCodigo} />}
    </div>
  );

  return (
    <div class="av-app inicio">
      <main class="inicio__corpo">
        <header class="inicio__marca">
          <Sinal lado={56} />
          <h1 ref={titulo} tabindex={-1}>
            turing & turning<span class="sinal">.</span>
          </h1>
          <p>
            Todo mundo nesta conversa é gente, menos um. Descubra quem é a IA e, enquanto isso, faça
            os outros acharem que é você.
          </p>
        </header>

        <div class="inicio__entrada">
          <section class="av-card inicio__cartao" aria-labelledby="titulo-entrada">
            <h2 id="titulo-entrada" class="av-card__titulo">
              {soTreino
                ? 'Jogar agora'
                : comConvite
                  ? `Convite para a sala ${convite}`
                  : 'Começar a jogar'}
            </h2>
            {fora && fora !== 'saiu' && (
              <Alerta tipo="aviso" titulo={SAIDAS[fora][0]}>
                {SAIDAS[fora][1]}
              </Alerta>
            )}
            {antiga && (
              <Alerta tipo="aviso" titulo="O jogo foi atualizado">
                {antiga}{' '}
                <button type="button" class="av-link" onClick={() => location.reload()}>
                  Atualizar agora
                </button>
              </Alerta>
            )}
            {semInternet && !soTreino && (
              <Alerta tipo="aviso" titulo="Sem internet">
                {semInternet === 'com-treino'
                  ? 'As salas voltam com a conexão. Dá para treinar sozinho, e a IA usa frases prontas.'
                  : 'As salas e o treino voltam com a conexão.'}
              </Alerta>
            )}
            {erroGeral && (
              <Alerta tipo="perigo" titulo="Não deu para entrar">
                {erroGeral}
              </Alerta>
            )}

            <form id={principal} class="inicio__form" onSubmit={aoEnviar(principal)} novalidate>
              <div class="av-campo">
                <label class="av-campo__rotulo" for="nome">
                  Seu apelido
                </label>
                <input
                  ref={campoNome}
                  id="nome"
                  class="av-entrada"
                  // É do HTML, e o lint não conhece.
                  // oxlint-disable-next-line jsx-a11y/autocomplete-valid
                  autocomplete="nickname"
                  maxlength={LIMITE_NOME}
                  value={nome}
                  onInput={(e) => setNome(e.currentTarget.value)}
                  aria-invalid={erroNome !== null}
                  aria-describedby={erroNome ? 'erro-nome' : 'ajuda-nome'}
                />
                {erroNome ? (
                  <ErroDeCampo id="erro-nome" texto={erroNome} />
                ) : (
                  <span id="ajuda-nome" class="av-campo__ajuda">
                    Só aparece antes e depois da partida
                  </span>
                )}
              </div>
              {principal === 'entrar' && campoDoCodigo}
              {comSenha && (
                <div class="av-campo">
                  <label class="av-campo__rotulo" for="senha">
                    Senha para abrir sala
                  </label>
                  <input
                    ref={campoSenha}
                    id="senha"
                    class="av-entrada"
                    type="password"
                    autocomplete="current-password"
                    value={senha}
                    onInput={(e) => setSenha(e.currentTarget.value)}
                    aria-invalid={erroSenha !== null}
                    aria-describedby={erroSenha ? 'erro-senha' : undefined}
                  />
                  {erroSenha && <ErroDeCampo id="erro-senha" texto={erroSenha} />}
                </div>
              )}
              {principal === 'entrar' ? (
                botaoEntrar
              ) : (
                <button
                  type="submit"
                  class="av-btn av-btn--primaria av-btn--g"
                  aria-busy={pedido === principal}
                >
                  {principal === 'treinar'
                    ? pedido
                      ? 'Abrindo…'
                      : 'Começar treino'
                    : pedido === 'criar'
                      ? 'Criando…'
                      : 'Criar sala'}
                </button>
              )}
            </form>

            {!soTreino && !comConvite && (
              <form
                id="entrar"
                class="inicio__form inicio__form--linha"
                onSubmit={aoEnviar('entrar')}
                novalidate
              >
                {campoDoCodigo} {botaoEntrar}
              </form>
            )}

            {soTreino ? (
              <p class="av-campo__ajuda">
                {TREINO}. {soTreino}
              </p>
            ) : (
              <div class="inicio__outros">
                {comConvite && (
                  <button
                    type="button"
                    class="av-btn av-btn--secundaria"
                    aria-busy={pedido === 'criar'}
                    onClick={() => pedir('criar')}
                  >
                    {pedido === 'criar' ? 'Criando…' : 'Criar outra sala'}
                  </button>
                )}
                <button
                  type="button"
                  class="av-btn av-btn--secundaria"
                  aria-busy={pedido === 'treinar'}
                  aria-describedby="ajuda-treino"
                  onClick={() => pedir('treinar')}
                >
                  {pedido === 'treinar' ? 'Abrindo…' : 'Treinar sozinho'}
                </button>
                <span id="ajuda-treino" class="av-campo__ajuda">
                  {TREINO}
                </span>
              </div>
            )}
          </section>
          {instalacao && <Instalar instalacao={instalacao} />}
        </div>

        <section class="inicio__regras" aria-labelledby="titulo-regras">
          <h2 id="titulo-regras" class="titulo-secao">
            Como se joga
          </h2>
          <ol class="passos">
            <li>
              <span class="av-indice">{indice(1)}</span>
              <div>
                <h3 class="av-card__titulo">Fuja do stream</h3>
                <p>
                  Você sai na frente e escreve. Depois a mensagem vai ao ar token a token, como a de
                  um modelo de linguagem. Se o stream alcançar a palavra que você está escrevendo,
                  ela sai cortada.
                </p>
                <p class="corrida corrida--figura" aria-hidden="true">
                  {EXEMPLO.saiu.map((t) => (
                    <span key={t} class="token">
                      {t}
                    </span>
                  ))}
                  <span class="cabeca" />
                  {EXEMPLO.falta}
                  <span class="cursor" />
                </p>
              </div>
            </li>
            <li>
              <span class="av-indice">{indice(2)}</span>
              <div>
                <h3 class="av-card__titulo">Passe pela IA</h3>
                <p>
                  Cada voto que você leva vale ponto, e passar pela IA vale tanto quanto achá-la.
                  Exagere no jeito de robô ou imite o jeito dela: no fim de cada rodada o jogo conta
                  quem era, e guarda o que ela escreveu.
                </p>
              </div>
            </li>
            <li>
              <span class="av-indice">{indice(3)}</span>
              <div>
                <h3 class="av-card__titulo">Ache a IA</h3>
                <p>
                  No fim da rodada, vote em quem não é gente. O voto é secreto, e cada pessoa vê a
                  sala com nomes sorteados só para ela, que mudam a cada rodada. O jeito de escrever
                  não muda.
                </p>
              </div>
            </li>
          </ol>
          <h2 class="titulo-secao">Quanto vale</h2>
          <Pontuacao />
        </section>
      </main>

      <footer class="inicio__rodape">
        <ImagemDoTema de={ASSINATURA} alt="joão pedro gonçalves" height={20} />
        {botaoTema}
      </footer>
    </div>
  );
}

const TREINO = 'Você, quatro jogadores simulados e a IA, em três rodadas';

/** O que sobra quando o aparelho fica sem rede, ou null com ela. */
function useSemInternet() {
  const [resta, setResta] = useState<'com-treino' | 'nada' | null>(null);
  useEffect(() => {
    const ver = async () => {
      if (navigator.onLine) return setResta(null);
      const treina = await temVocabulario();
      if (!navigator.onLine) setResta(treina ? 'com-treino' : 'nada');
    };
    const aoMudar = () => void ver();
    aoMudar();
    addEventListener('online', aoMudar);
    addEventListener('offline', aoMudar);
    return () => {
      removeEventListener('online', aoMudar);
      removeEventListener('offline', aoMudar);
    };
  }, []);
  return resta;
}

function ErroDeCampo({ id, texto }: { id: string; texto: string }) {
  return (
    <span id={id} class="av-campo__erro">
      <Icone nome="erro" />
      {texto}
    </span>
  );
}
