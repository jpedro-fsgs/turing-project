// O jogo no celular, e o que muda de uma largura para outra.
import { campo, dizer, falar, irAoPlacar, jogar, votar } from './jogadas.ts';
import { expect, test } from './mesa.ts';
import type { Page } from 'playwright/test';

const CELULAR = { width: 390, height: 844 };

/** O que passa da borda da página, sem contar o que rola dentro da própria caixa. */
const sobras = (aba: Page) =>
  aba.evaluate(() => {
    const largura = document.documentElement.clientWidth;
    const rola = (el: Element | null): boolean =>
      el !== null &&
      (/auto|scroll|hidden|clip/.test(getComputedStyle(el).overflowX) || rola(el.parentElement));
    return [...document.querySelectorAll('#app *')]
      .filter((el) => {
        const { left, right, width } = el.getBoundingClientRect();
        return width > 0 && (right > largura + 1 || left < -1) && !rola(el.parentElement);
      })
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}`);
  });

/** O que se toca e é menor que o mínimo da WCAG 2.2, 24 por 24. */
const pequenos = (aba: Page) =>
  aba.evaluate(() =>
    [...document.querySelectorAll('button, a[href], input, select, summary, [role=option]')]
      .filter((el) => (el as HTMLElement).checkVisibility({ visibilityProperty: true }))
      .map((el) => {
        // Num rótulo, o alvo é o rótulo inteiro.
        const { width, height } = (el.closest('label') ?? el).getBoundingClientRect();
        return { quem: el.textContent || el.outerHTML.slice(0, 80), width, height };
      })
      .filter(({ width, height }) => width > 0 && (width < 24 || height < 24)),
  );

test('em nenhuma largura a página passa da borda, e todo alvo tem tamanho de toque', async ({
  mesa,
}) => {
  const conferir = async (aba: Page) => {
    for (const width of [320, 390, 768, 1024, 1280]) {
      await aba.setViewportSize({ width, height: 800 });
      expect(await sobras(aba), `sobras em ${width}`).toEqual([]);
      expect(await pequenos(aba), `alvos em ${width}`).toEqual([]);
      const { scrollWidth, clientWidth } = await aba.evaluate(() => document.documentElement);
      expect(scrollWidth).toBe(clientWidth);
    }
  };
  const inicio = await mesa.abrir();
  await conferir(inicio);
  const { ana, outros } = await jogar(mesa, { 'Falas por rodada': '1', Rodadas: '3' }, 7);
  await conferir(ana);
  await mesa.ate('escrita');
  await campo(ana).pressSequentially('vai @');
  await conferir(ana);
  await dizer(mesa, ana, 'a'.repeat(200));
  await falar(mesa, outros);
  await mesa.ate('leitura');
  await conferir(ana);
  await mesa.ate('votacao');
  await ana.getByRole('radio').first().check();
  await conferir(ana);
  await votar(ana).click();
  await mesa.ate('revelacao');
  await conferir(ana);
  await ana.getByRole('button', { name: 'Encerrar partida' }).click();
  await conferir(ana);
  await ana.getByRole('dialog').getByRole('button', { name: 'Encerrar partida' }).click();
  await ana.getByRole('heading', { name: 'Quem disse o quê' }).waitFor();
  await conferir(ana);
  await ana.getByRole('button', { name: 'Voltar à sala' }).click();
  await conferir(ana);
});

test('o menu abre como gaveta, prende o foco e fecha com Esc, toque fora ou botão', async ({
  mesa,
}) => {
  const ana = await mesa.abrir('', { viewport: CELULAR, hasTouch: true });
  await mesa.abrirSala(ana, 'Ana');
  const gaveta = ana.getByRole('complementary', { name: 'Partida e ajuda' });
  const menu = ana.getByRole('button', { name: 'Abrir menu' });
  const convite = ana.getByRole('button', { name: 'Copiar convite' });
  await expect(gaveta).not.toBeInViewport();
  await menu.click();
  await expect(gaveta).toBeInViewport();
  await expect(gaveta).toBeFocused();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  // O que ficou atrás não recebe foco.
  await convite.evaluate((atras) => (atras as HTMLElement).focus());
  await expect(convite).not.toBeFocused();
  await ana.keyboard.press('Escape');
  await expect(gaveta).not.toBeInViewport();
  await expect(menu).toBeFocused();
  await expect(convite).toBeVisible();

  await menu.click();
  await ana.locator('.av-gaveta-veu').tap({ position: { x: 370, y: 400 } });
  await expect(gaveta).not.toBeInViewport();

  await menu.click();
  await gaveta.getByRole('button', { name: 'Sair da sala' }).click();
  await expect(ana.getByLabel('Seu apelido')).toBeVisible();
});

test('virar a tela para larga com a gaveta aberta não deixa a página presa', async ({ mesa }) => {
  const ana = await mesa.abrir('', { viewport: CELULAR });
  await mesa.abrirSala(ana, 'Ana');
  await ana.getByRole('button', { name: 'Abrir menu' }).click();
  await ana.setViewportSize({ width: 1024, height: 600 });
  await expect(ana.getByRole('button', { name: 'Copiar convite' })).toBeVisible();
  await expect(ana.getByRole('button', { name: 'Abrir menu' })).toBeHidden();
});

test('com o teclado aberto, o campo e o botão continuam à vista', async ({ mesa }) => {
  const { ana } = await jogar(mesa);
  await ana.setViewportSize(CELULAR);
  await mesa.ate('escrita');
  // O teclado do iPhone cobre a página sem mudar a altura dela: só o visor diminui.
  const abrirTeclado = (altura: number) =>
    ana.evaluate((height) => {
      Object.defineProperty(visualViewport, 'height', { value: height, configurable: true });
      visualViewport?.dispatchEvent(new Event('resize'));
    }, altura);
  await abrirTeclado(420);
  await expect(ana.locator('html')).toHaveAttribute('data-baixa');
  for (const peca of [campo(ana), ana.getByRole('button', { name: /^Terminar/ })]) {
    const caixa = await peca.boundingBox();
    expect((caixa?.y ?? 999) + (caixa?.height ?? 0)).toBeLessThanOrEqual(420);
  }
  // Com zoom a pessoa vê um pedaço de propósito: a página não encolhe para caber nele.
  await ana.evaluate(() => {
    Object.defineProperty(visualViewport, 'scale', { value: 2, configurable: true });
  });
  await abrirTeclado(300);
  expect((await campo(ana).boundingBox())?.y).toBeGreaterThan(300);
  await ana.evaluate(() => {
    Object.defineProperty(visualViewport, 'scale', { value: 1, configurable: true });
  });
  await abrirTeclado(844);
  await expect(ana.locator('html')).not.toHaveAttribute('data-baixa');
});

test('uma partida inteira cabe no celular, do convite ao placar', async ({ mesa }) => {
  const { ana, outros } = await jogar(mesa, { Rodadas: '3', 'Falas por rodada': '1' });
  await ana.setViewportSize({ width: 320, height: 568 });
  await irAoPlacar(mesa, ana, outros);
  await expect(ana.getByRole('button', { name: 'Jogar de novo' })).toBeInViewport();
});
