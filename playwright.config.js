// Partidas em navegadores de verdade: npm run navegador
import { defineConfig } from 'playwright/test';

export default defineConfig({
  testDir: 'testes',
  testMatch: 'navegador.js',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: { locale: 'pt-BR', actionTimeout: 15_000 },
  projects: ['chromium', 'firefox', 'webkit'].map((nome) => ({
    name: nome,
    use: { browserName: /** @type {'chromium' | 'firefox' | 'webkit'} */ (nome) },
  })),
});
