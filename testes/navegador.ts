// O jogo em navegadores de verdade: npm run navegador. Fica fora do npm test porque
// precisa deles instalados: npx playwright install
import { expect, test as base } from 'playwright/test';
import { lerConfig } from '../servidor/config.ts';
import { subir } from '../servidor/index.ts';
import { relogioRapido } from './apoio.ts';
import type { BrowserContext, BrowserContextOptions, Locator, Page } from 'playwright/test';

/** O relógio do servidor corre mais que o da parede, para a partida caber num teste. */
const PRESSA = 5;

/**
 * O Safari registra como erro que não conhece esta parte do viewport, e a ignora. Ela
 * serve ao teclado do Android.
 */
const AVISO_DO_SAFARI = 'Viewport argument key "interactive-widget" not recognized and ignored.';

interface Casa {
  /** Onde o servidor deste teste atende, com a barra no fim. */
  endereco: string;
  /** Abre abas de pessoas diferentes, que não podem dar erro nem falar com outro endereço. */
  abrir: (caminho: string, opcoes?: BrowserContextOptions) => Promise<Page>;
}

const test = base.extend<Casa>({
  // O Playwright lê daqui o que a fixture pede, e esta não pede nada.
  // oxlint-disable-next-line no-empty-pattern
  endereco: async ({}, usar) => {
    const config = lerConfig({ PORT: '0', MODELO_IA: 'nenhum', PASTA_DADOS: 'nenhuma' });
    const servidor = await subir(config, { avisar: () => {}, relogio: relogioRapido(PRESSA) });
    await usar(`http://localhost:${servidor.porta}/`);
    await servidor.desligar();
  },
  abrir: async ({ browser, endereco }, usar) => {
    const problemas: string[] = [];
    const pessoas: BrowserContext[] = [];
    await usar(async (caminho, opcoes) => {
      const pessoa = await browser.newContext(opcoes);
      pessoas.push(pessoa);
      const aba = await pessoa.newPage();
      aba.on('pageerror', (erro) => problemas.push(erro.message));
      aba.on('console', (m) => {
        if (m.type() === 'error' && m.text() !== AVISO_DO_SAFARI) problemas.push(m.text());
      });
      aba.on('request', (r) => {
        if (!r.url().startsWith(endereco) && !r.url().startsWith('data:')) problemas.push(r.url());
      });
      await aba.goto(endereco + caminho);
      return aba;
    });
    for (const pessoa of pessoas) await pessoa.close();
    expect(problemas).toEqual([]);
  },
});

/** Joga com pressa até aparecer o que se espera: escreve sempre o mesmo, vota e segue adiante. */
async function jogar(aba: Page, mensagem: string, destino: Locator) {
  const campo = aba.locator('textarea:placeholder-shown:not([readonly])');
  const cartas = aba.locator('fieldset.cartas:not(:has(:checked))');
  const seguir = aba.getByRole('button', { name: /^(Continuar|Ver placar)$/ });
  for (;;) {
    await destino.or(campo).or(cartas).or(seguir).first().waitFor();
    if (await destino.isVisible()) return;
    // A rodada não espera o teste: o que estava na tela pode sumir antes do clique.
    const logo = { timeout: 2_000 };
    try {
      if (await campo.isVisible()) {
        await campo.fill(mensagem, logo);
        await aba.getByRole('button', { name: /^Terminar/ }).click(logo);
      } else if (await cartas.isVisible()) {
        await cartas.getByRole('radio').first().check(logo);
        await aba.getByRole('button', { name: /^Votar em/ }).click(logo);
      } else {
        await seguir.click(logo);
      }
    } catch (erro) {
      if (!(erro instanceof Error && erro.name === 'TimeoutError')) throw erro;
    }
  }
}

const rodada = (aba: Page, numero: number) => aba.getByText(`Rodada ${numero} de `);
const placar = (aba: Page) => aba.getByRole('heading', { name: 'Placar', exact: true });

/** A rodada que passou está à mão, com o que a pessoa escreveu e quem era a IA. */
async function conferirMemoria(aba: Page, mensagem: string) {
  await aba.getByText('Rodadas passadas', { exact: true }).click();
  const passada = aba.locator('details[open]');
  await expect(passada.locator('.mensagem--voce')).toContainText(mensagem);
  await expect(passada.getByText('IA', { exact: true })).toBeVisible();
}

/** Até onde o menu do celular aparece nos primeiros quadros da sala. Fechado, ele fica fora da tela. */
const espiarGaveta = (aba: Page) =>
  aba.evaluate(
    () =>
      new Promise<number>((pronto) => {
        const bordas: number[] = [];
        const olhar = () => {
          const gaveta = document.querySelector('.av-lateral');
          if (gaveta) bordas.push(gaveta.getBoundingClientRect().right);
          if (bordas.length < 5) requestAnimationFrame(olhar);
          else pronto(Math.max(...bordas));
        };
        olhar();
      }),
  );

/** O fim conta os dois jeitos de ganhar: achar a IA e passar por ela. */
async function conferirFim(aba: Page) {
  for (const objetivo of ['Achar a IA', 'Passar pela IA']) {
    await expect(aba.getByRole('heading', { name: objetivo })).toBeVisible();
  }
}

test('treino no celular, do apelido ao placar', async ({ abrir }) => {
  const aba = await abrir('', { viewport: { width: 390, height: 780 }, hasTouch: true });
  const conferirLargura = async () =>
    expect(await aba.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);

  await aba.getByLabel('Seu apelido').fill('Ana');
  await conferirLargura();
  const gaveta = espiarGaveta(aba);
  await aba.getByRole('button', { name: 'Treinar sozinho' }).click();
  expect(await gaveta).toBeLessThanOrEqual(0);
  const mensagem = 'certamente, vale ressaltar o bolo da minha tia';
  await jogar(aba, mensagem, rodada(aba, 2));
  await conferirMemoria(aba, mensagem);
  await conferirLargura();
  await jogar(aba, mensagem, placar(aba));
  await conferirFim(aba);
  await conferirLargura();
});

test('sala com convite, e quem recarrega volta para onde estava', async ({ abrir }) => {
  const naSala = (aba: Page) => aba.getByRole('heading', { name: /^Sala [A-Z]{5}$/ });
  const ana = await abrir('');
  await ana.getByLabel('Seu apelido').fill('Ana');
  await ana.getByRole('button', { name: 'Criar sala' }).click();
  await naSala(ana).waitFor();

  // Com a sala aberta, o endereço da página é o convite.
  const beto = await abrir(new URL(ana.url()).search);
  await beto.getByLabel('Seu apelido').fill('Beto');
  await beto.getByRole('button', { name: 'Entrar na sala' }).click();
  await expect(ana.getByText('Beto')).toBeVisible();

  // Num aparelho lento, a sala chega antes de a página terminar de se desenhar. Aqui, na
  // sala parada, não vem outra mensagem atrás para consertar o que se perdeu.
  await beto.addInitScript(() => {
    const desenhar = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) => desenhar((t) => setTimeout(f, 400, t));
  });
  await beto.reload();
  await expect(naSala(beto)).toBeVisible();

  await ana.getByRole('button', { name: 'Adicionar jogador simulado' }).click();
  await ana.getByLabel('Rodadas', { exact: true }).selectOption('3');
  await ana.getByLabel('Falas por rodada').selectOption('1');
  await ana.getByLabel('Ritmo').selectOption('Calmo');
  await expect(beto.getByText('Uma mensagem de cada e já se vota')).toBeVisible();
  await ana.getByRole('button', { name: 'Começar partida' }).click();
  const jogarAte = (tela: (aba: Page) => Locator) =>
    Promise.all([
      jogar(ana, 'oi, sou a ana', tela(ana)),
      jogar(beto, 'hoje só quero dormir', tela(beto)),
    ]);
  await jogarAte((aba) => rodada(aba, 2));

  await beto.reload();
  await expect(rodada(beto, 2)).toBeVisible();
  await conferirMemoria(beto, 'hoje só quero dormir');
  await jogarAte(placar);
  await Promise.all([ana, beto].map(conferirFim));
});

test('se o jogo não abre, a página diz o que fazer', async ({ page, endereco }) => {
  await page.route('**/ativos/principal-*.js', (rota) => rota.abort());
  await page.goto(endereco);
  const aviso = page.getByText('O jogo ainda não abriu');
  await expect(aviso).toBeHidden();
  // O aviso espera alguns segundos: o teste, não.
  await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
  await expect(aviso).toBeVisible();
});
