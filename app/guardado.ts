import { GUARDAR_TREINO } from './sw/recado.ts';

/**
 * Deixa o jogo guardado no aparelho, para abrir sem internet. Só existe em HTTPS e no
 * localhost; nos outros endereços, o jogo é uma página como outra qualquer.
 * @param comTreino guarda também o que o treino usa para rodar sem servidor, que é grande
 */
export async function guardarNoAparelho({ comTreino }: { comTreino: boolean }) {
  if (!('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('sw.js');
    if (!comTreino || navigator.connection?.saveData) return;
    const { waiting, active } = await navigator.serviceWorker.ready;
    (waiting ?? active)?.postMessage(GUARDAR_TREINO);
  } catch {
    // Navegação privada, ou aparelho cheio. O jogo funciona, mas só com internet.
  }
}
