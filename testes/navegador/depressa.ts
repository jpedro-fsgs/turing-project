// Uma partida com o tempo correndo como no uso de verdade, só que mais depressa. Serve
// também aos navegadores antigos: aqui só entra o que o Playwright 1.27 já sabia fazer.
import type { Locator, Page } from 'playwright/test';

/** Quanto o relógio do servidor corre mais que o da parede, para a partida caber num teste. */
export const PRESSA = 5;

export const rodada = (aba: Page, numero: number) => aba.getByText(`Rodada ${numero} de `);
export const placar = (aba: Page) => aba.getByRole('heading', { name: 'Placar', exact: true });

/** Joga até aparecer o que se espera: escreve sempre o mesmo, vota e segue adiante. */
export async function jogar(aba: Page, mensagem: string, destino: Locator) {
  const campo = aba.locator('textarea:placeholder-shown:not([readonly])');
  const cartas = aba.locator('fieldset.cartas:not(:has(:checked))');
  const seguir = aba.getByRole('button', { name: /^(Continuar|Ver placar)$/ });
  // A rodada não espera o teste: o que estava na tela pode sumir antes do clique.
  const logo = { timeout: 2_000 };
  while (!(await destino.isVisible())) {
    try {
      if (await campo.isVisible()) {
        await campo.fill(mensagem, logo);
        await aba.getByRole('button', { name: /^Terminar/ }).click(logo);
      } else if (await cartas.isVisible()) {
        await cartas.getByRole('radio').first().check(logo);
        await aba.getByRole('button', { name: /^Votar em/ }).click(logo);
      } else if (await seguir.isVisible()) {
        await seguir.click(logo);
      } else {
        await aba.waitForTimeout(50);
      }
    } catch (erro) {
      if (!(erro instanceof Error && erro.name === 'TimeoutError')) throw erro;
    }
  }
}
