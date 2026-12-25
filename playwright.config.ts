// O jogo em navegadores de verdade: npm run navegador
import { defineConfig } from 'playwright/test';

/**
 * O Firefox lembra o que se digitou num campo e abre a lista por cima da página, para
 * todas as pessoas do teste. O clique que fecha a lista não chega ao jogo. Quem joga
 * de verdade não encontra ali o apelido dos outros.
 */
const SEM_HISTORICO = { firefoxUserPrefs: { 'browser.formfill.enable': false } };

export default defineConfig({
  testDir: 'testes/navegador',
  testMatch: '*.tela.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  timeout: 60_000,
  expect: { timeout: 5_000 },
  reporter: 'list',
  use: { locale: 'pt-BR', actionTimeout: 5_000 },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox', launchOptions: SEM_HISTORICO } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
});
