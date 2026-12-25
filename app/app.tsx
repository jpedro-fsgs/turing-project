import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { useAlturaVisivel, useTelaAcesa } from './celular.ts';
import { Marca, useFocoInicial } from './componentes/basicos.tsx';
import { BotaoTema, Moldura } from './componentes/moldura.tsx';
import { TelaFim } from './telas/fim.tsx';
import { TelaInicio } from './telas/inicio.tsx';
import { LateralDaPartida, TelaPartida } from './telas/partida.tsx';
import { TelaSala } from './telas/sala.tsx';
import { vestir } from './tema.ts';
import type { Instalacao } from './instalacao.ts';
import type { Loja } from './loja.ts';

/** O que muda de uma casa para outra: o servidor de verdade ou a demonstração. */
interface Casa {
  loja: Loja;
  /** Código da sala que veio no endereço, ou vazio. */
  convite: string;
  memoria: { ler(chave: string): string | null; gravar(chave: string, valor: string): void };
  /** Sem ele, quem troca o tema é a casa. */
  tema?: 'escuro' | 'claro';
  /** Sem ela, a página não tem como virar aplicativo. */
  instalacao?: Instalacao;
  /** Na demonstração não há a quem convidar: diz quem joga como IA. */
  soTreino?: string;
}

export function montar(raiz: Element, casa: Casa) {
  raiz.replaceChildren();
  render(<App {...casa} />, raiz);
}

function App({ loja, convite, memoria, tema: temaInicial, instalacao, soTreino }: Casa) {
  const [, atualizar] = useState(0);
  const [tema, setTema] = useState(temaInicial ?? 'escuro');
  /** O placar que a pessoa já fechou, para voltar à sala. */
  const [fechado, setFechado] = useState<number | null>(null);
  useEffect(() => {
    const redesenhar = () => atualizar((n) => n + 1);
    const largar = loja.assinar(redesenhar);
    // Isto roda depois de a página pintar, e a sala pode ter chegado antes.
    redesenhar();
    return largar;
  }, [loja]);
  const { sala, partida, saldo, volta } = loja.jogo;
  const acabou = partida?.fase === 'fim';
  const jogando = partida !== null && !acabou;
  useAlturaVisivel();
  useTelaAcesa(jogando);

  const trocarTema = () => {
    const novo = tema === 'escuro' ? 'claro' : 'escuro';
    vestir(novo);
    memoria.gravar('tema', novo);
    setTema(novo);
  };
  const botaoTema = temaInicial && <BotaoTema tema={tema} trocarTema={trocarTema} />;

  if (loja.rede === 'outra-aba') return <OutraAba loja={loja} />;
  if (!sala) {
    if (loja.rede === 'religando') return <Voltando loja={loja} />;
    return (
      <TelaInicio
        loja={loja}
        botaoTema={botaoTema}
        convite={volta ?? convite}
        instalacao={instalacao}
        soTreino={soTreino}
        nomeSalvo={memoria.ler('nome') ?? ''}
        salvarNome={(nome) => memoria.gravar('nome', nome)}
      />
    );
  }

  const noPlacar = acabou && fechado !== partida.inicioEm;
  // Quem está na plateia sai sem perder nada.
  const joga = jogando && partida.papel !== 'plateia';
  const aviso = loja.aqui
    ? 'O treino acaba aqui, sem placar.'
    : 'A partida segue sem você. Se voltar pelo convite, você entra na plateia.';
  return (
    <Moldura
      loja={loja}
      botaoTema={botaoTema}
      sair={joga ? 'Sair da partida' : 'Sair da sala'}
      aviso={joga ? aviso : undefined}
      lateral={
        jogando && <LateralDaPartida loja={loja} sala={sala} partida={partida} saldo={saldo} />
      }
    >
      {jogando ? (
        <TelaPartida loja={loja} />
      ) : noPlacar ? (
        <TelaFim loja={loja} voltarASala={() => setFechado(partida.inicioEm)} />
      ) : (
        <TelaSala loja={loja} />
      )}
    </Moldura>
  );
}

/** A página recarregou no meio de uma sala e está voltando para ela. */
function Voltando({ loja }: { loja: Loja }) {
  return (
    <main class="av-app av-varredura espera" aria-busy="true">
      <div class="av-topo__marca">
        <Marca />
      </div>
      <p class="apoio" role="status">
        {navigator.onLine ? 'Voltando para a sala' : 'Sem internet para voltar à sala'}
      </p>
      <button type="button" class="av-btn av-btn--fantasma" onClick={() => loja.sair()}>
        Sair da sala
      </button>
    </main>
  );
}

function OutraAba({ loja }: { loja: Loja }) {
  const titulo = useFocoInicial();
  return (
    <main class="av-app espera">
      <div class="av-topo__marca">
        <Marca />
      </div>
      <h1 ref={titulo} tabindex={-1} class="titulo-pagina">
        O jogo está aberto em outra aba
      </h1>
      <p class="apoio">Cada pessoa joga em uma aba por vez.</p>
      <button
        type="button"
        class="av-btn av-btn--primaria av-btn--g"
        onClick={() => loja.retomar()}
      >
        Jogar nesta aba
      </button>
    </main>
  );
}
