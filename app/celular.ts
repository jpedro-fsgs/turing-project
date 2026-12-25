import { useEffect } from 'preact/hooks';

/**
 * No celular o teclado cobre a página sem mudar a altura dela. Esta conta deixa
 * o app do tamanho do que se vê, com o campo de escrita logo acima do teclado.
 */
export function useAlturaVisivel() {
  useEffect(() => {
    const visor = window.visualViewport;
    if (!visor) return;
    const medir = () => {
      // Com zoom a conta não vale: a pessoa está vendo um pedaço de propósito.
      if (visor.scale > 1.01) return;
      const raiz = document.documentElement;
      raiz.style.setProperty('--altura', `${visor.height}px`);
      raiz.toggleAttribute('data-baixa', visor.height < 480);
      window.scrollTo(0, 0);
    };
    medir();
    visor.addEventListener('resize', medir);
    return () => visor.removeEventListener('resize', medir);
  }, []);
}

/**
 * Numa partida se lê mais do que se toca. Sem isto a tela apagaria no meio, e com ela
 * iria a conexão.
 */
export function useTelaAcesa(vale: boolean) {
  useEffect(() => {
    if (!vale || !('wakeLock' in navigator)) return;
    let acesa: WakeLockSentinel | null = null;
    let acabou = false;
    const acender = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const nova = await navigator.wakeLock.request('screen');
        if (acabou) await nova.release();
        else acesa = nova;
      } catch {
        // Bateria no fim: quem manda é o aparelho.
      }
    };
    void acender();
    // O navegador solta quando a pessoa sai da página, e não pega de novo sozinho.
    const ver = () => void acender();
    document.addEventListener('visibilitychange', ver);
    return () => {
      acabou = true;
      document.removeEventListener('visibilitychange', ver);
      void acesa?.release();
    };
  }, [vale]);
}
