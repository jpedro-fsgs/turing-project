import { useEffect, useState } from 'preact/hooks';
import { indice } from '../texto.ts';
import { Icone, Janela } from './basicos.tsx';
import type { Instalacao } from '../instalacao.ts';

/** O convite para pôr o jogo na tela inicial. Some onde não dá, ou onde ele já está. */
export function Instalar({ instalacao }: { instalacao: Instalacao }) {
  const [jeito, setJeito] = useState(instalacao.jeito);
  const [explicando, setExplicando] = useState(false);
  useEffect(() => {
    const ver = () => setJeito(instalacao.jeito);
    const largar = instalacao.assinar(ver);
    // O navegador pode ter se oferecido antes de a tela abrir.
    ver();
    return largar;
  }, [instalacao]);
  if (!jeito) return null;
  return (
    <section class="instalar" aria-labelledby="titulo-instalar">
      <div>
        <h2 id="titulo-instalar" class="av-card__titulo">
          Ponha o jogo na tela inicial
        </h2>
        <p class="av-campo__ajuda">Abre como aplicativo, e o treino funciona sem internet</p>
      </div>
      {jeito === 'perguntar' ? (
        <button
          type="button"
          class="av-btn av-btn--secundaria"
          onClick={() => void instalacao.perguntar()}
        >
          Instalar
        </button>
      ) : (
        <button type="button" class="av-btn av-btn--secundaria" onClick={() => setExplicando(true)}>
          Ver como
        </button>
      )}
      {explicando && <NoIphone aoFechar={() => setExplicando(false)} />}
    </section>
  );
}

/** Os nomes são os do iOS em português. */
function NoIphone({ aoFechar }: { aoFechar: () => void }) {
  const passos = [
    <>
      Toque em <strong>Compartilhar</strong> <Icone nome="compartilhar" />, na barra do navegador ou
      no menu de três pontos.
    </>,
    <>
      Escolha <strong>Adicionar à Tela de Início</strong>.
    </>,
    <>
      Toque em <strong>Adicionar</strong> e abra o jogo por lá.
    </>,
  ];
  return (
    <Janela
      titulo="Pôr o jogo na tela inicial"
      aoFechar={aoFechar}
      rodape={(fechar) => (
        <button type="button" class="av-btn av-btn--secundaria" onClick={fechar}>
          Fechar
        </button>
      )}
    >
      <ol class="passos passos--curtos">
        {passos.map((passo, i) => (
          <li key={i}>
            <span class="av-indice">{indice(i + 1)}</span>
            <p>{passo}</p>
          </li>
        ))}
      </ol>
    </Janela>
  );
}
