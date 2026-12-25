import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Icone, Marca, Pergunta } from './basicos.tsx';
import { Lembretes, Pontuacao } from './regras.tsx';
import type { Loja } from '../loja.ts';

/** O botão que troca entre escuro e claro. */
export function BotaoTema({
  tema,
  trocarTema,
}: {
  tema: 'escuro' | 'claro';
  trocarTema: () => void;
}) {
  const outro = tema === 'escuro' ? 'claro' : 'escuro';
  return (
    <button type="button" class="av-btn av-btn--fantasma" onClick={trocarTema}>
      <Icone nome={outro === 'claro' ? 'sol' : 'lua'} />
      Usar tema {outro}
    </button>
  );
}

/**
 * A moldura de quem está numa sala: barra lateral (gaveta no celular), conteúdo
 * e barra de status. Fica igual da sala ao placar.
 */
export function Moldura({
  loja,
  botaoTema,
  sair,
  aviso,
  lateral,
  children,
}: {
  loja: Loja;
  botaoTema: ComponentChildren;
  /** O que o botão de sair diz. */
  sair: string;
  /** Se sair custa algo, o que se perde. */
  aviso?: string;
  /** O que a barra mostra antes da ajuda. */
  lateral?: ComponentChildren;
  children: ComponentChildren;
}) {
  const { sala, partida } = loja.jogo;
  const tela = partida ? (partida.fase === 'fim' ? 'placar' : 'partida') : 'sala';
  /** A tela em que a gaveta foi aberta. null: ninguém mexeu nela, nem há de onde deslizar. */
  const [mexida, setMexida] = useState<typeof tela | 'nenhuma' | null>(null);
  // Se a tela por baixo muda, a gaveta sai da frente dela.
  const aberta = mexida === tela;
  const [saindo, setSaindo] = useState(false);
  const botao = useRef<HTMLButtonElement>(null);
  const barra = useRef<HTMLElement>(null);

  const fechar = () => {
    setMexida('nenhuma');
    botao.current?.focus();
  };
  useEffect(() => setMexida((antes) => antes && (antes === tela ? antes : 'nenhuma')), [tela]);
  useEffect(() => {
    if (!aberta) return;
    barra.current?.focus();
    // Onde existe, o vigia junta o Esc e o gesto de voltar do Android, que sairia do jogo.
    const vigia = 'CloseWatcher' in window ? new CloseWatcher() : null;
    vigia?.addEventListener('close', fechar);
    const aoTeclar = (e: KeyboardEvent) => e.key === 'Escape' && !vigia && fechar();
    // Numa tela larga a barra fica sempre à vista e não há gaveta para fechar.
    const larga = matchMedia('(min-width: 768px)');
    const aoAlargar = () => setMexida('nenhuma');
    document.addEventListener('keydown', aoTeclar);
    larga.addEventListener('change', aoAlargar);
    return () => {
      vigia?.destroy();
      document.removeEventListener('keydown', aoTeclar);
      larga.removeEventListener('change', aoAlargar);
    };
  }, [aberta]);

  const ligada = loja.rede === 'ligada';
  return (
    <div class="av-app app">
      <header class="av-topo">
        <button
          ref={botao}
          type="button"
          class="av-icone"
          aria-label="Abrir menu"
          aria-expanded={aberta}
          aria-controls="lateral"
          onClick={() => setMexida(tela)}
        >
          <Icone nome="menu" />
        </button>
        <div class="av-topo__marca">
          <Marca />
        </div>
      </header>

      <div class="av-app__corpo">
        <aside
          ref={barra}
          id="lateral"
          class="av-lateral lateral"
          data-aberta={aberta}
          data-mexida={mexida !== null}
          aria-label="Partida e ajuda"
          tabindex={-1}
        >
          <div class="av-lateral__marca">
            <Marca />
          </div>
          <div class="lateral__meio" tabindex={0} role="group" aria-label="Resumo e regras">
            {lateral}
            <h2 class="av-lateral__grupo">Pontos</h2>
            <Pontuacao acerto={partida?.fase === 'fim' ? undefined : partida?.acerto} />
            <h2 class="av-lateral__grupo">Para lembrar</h2>
            <Lembretes />
          </div>
          <div class="lateral__fim">
            {botaoTema}
            <button
              type="button"
              class="av-btn av-btn--fantasma"
              onClick={() => (aviso ? setSaindo(true) : loja.sair())}
            >
              <Icone nome="sair" />
              {sair}
            </button>
          </div>
        </aside>
        <button
          type="button"
          class="av-gaveta-veu"
          aria-label="Fechar menu"
          tabindex={-1}
          onClick={fechar}
        />
        <div class="palco" inert={aberta}>
          {!ligada && (
            <p class="rede" role="status">
              <Icone nome="aviso" />
              Conexão perdida. Tentando voltar, e seu lugar está guardado.
            </p>
          )}
          {children}
        </div>
      </div>

      <footer class="av-status">
        <span class="av-status__chip">[jp]</span>
        <span class="av-status__seg">
          <span class={`av-ponto ${ligada ? '' : 'av-ponto--neutro'}`} />
          <strong>{loja.aqui ? 'neste aparelho' : ligada ? 'conectado' : 'reconectando'}</strong>
        </span>
        <span class="av-status__seg">
          sala <strong>{sala?.codigo}</strong>
        </span>
        <span class="av-status__seg av-status__seg--opcional">
          ia <strong>{sala?.ia.modelo ?? 'frases prontas'}</strong>
        </span>
      </footer>

      {saindo && (
        <Pergunta
          titulo={`${sair}?`}
          confirmar={sair}
          desistir="Continuar jogando"
          aoConfirmar={() => loja.sair()}
          aoFechar={() => setSaindo(false)}
        >
          {aviso}
        </Pergunta>
      )}
    </div>
  );
}
