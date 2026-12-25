// As medidas de tela: npm run desempenho
import { defineConfig } from 'playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: '*.tela.ts',
  outputDir: '../../test-results/desempenho',
  // Uma de cada vez: duas juntas disputariam o processador que se quer medir.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  timeout: 60_000,
  reporter: 'list',
  use: { locale: 'pt-BR', actionTimeout: 10_000 },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
