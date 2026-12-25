// O jogo no celular, e o que muda de uma largura para outra.
import { campo, dizer, falar, irAoPlacar, jogar, votar } from './jogadas.ts';
import { existe } from '../apoio.ts';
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
  await mesa.receber({ tipo: 'votar' }, () => votar(ana).click());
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

test('a gaveta sai da frente quando a tela por baixo muda, e não volta sozinha', async ({
  mesa,
}) => {
  const { ana } = await jogar(mesa, {}, 2, { viewport: CELULAR });
  const gaveta = ana.getByRole('complementary', { name: 'Partida e ajuda' });
  const doFim = ana.getByRole('heading', { level: 1 });
  await mesa.ate('escrita');
  await ana.getByRole('button', { name: 'Abrir menu' }).click();
  await gaveta.getByRole('button', { name: 'Encerrar partida' }).click();
  await ana.getByRole('dialog').getByRole('button', { name: 'Encerrar partida' }).click();
  await expect(gaveta).not.toBeInViewport();
  await expect(doFim).toBeFocused();

  // Quem comanda começou outra com a gaveta desta pessoa aberta.
  await ana.getByRole('button', { name: 'Abrir menu' }).click();
  await expect(gaveta).toBeInViewport();
  mesa.conexoes[0].emit('message', Buffer.from('{"tipo":"iniciar"}'), false);
  await expect(gaveta).not.toBeInViewport();
  await mesa.ate('escrita');
  await expect(campo(ana)).toBeVisible();
  mesa.conexoes[0].emit('message', Buffer.from('{"tipo":"encerrar"}'), false);
  await expect(doFim).toBeFocused();
  await expect(gaveta).not.toBeInViewport();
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

/** Onde está o que tem a cor da linha do stream, medido numa foto do campo de escrita. */
async function acharLinha(aba: Page) {
  const corrida = existe(await aba.locator('.corrida').boundingBox());
  const foto = await aba.screenshot({ clip: corrida });
  return aba.evaluate(
    async ({ png, x, y }) => {
      const imagem = new Image();
      imagem.src = `data:image/png;base64,${png}`;
      await imagem.decode();
      const { width, height } = imagem;
      const tela = Object.assign(document.createElement('canvas'), { width, height });
      const pincel = tela.getContext('2d') as CanvasRenderingContext2D;
      pincel.drawImage(imagem, 0, 0);
      const { data } = pincel.getImageData(0, 0, width, height);
      const pontos = Array.from({ length: width * height }, (_, i) => i).filter(
        (i) => data[i * 4] > 200 && data[i * 4 + 1] < 110 && data[i * 4 + 2] < 140,
      );
      const meio = (valores: number[]) => (Math.min(...valores) + Math.max(...valores) + 1) / 2;
      return {
        x: x + meio(pontos.map((i) => i % width)),
        y: y + meio(pontos.map((i) => Math.floor(i / width))),
      };
    },
    { png: foto.toString('base64'), x: corrida.x, y: corrida.y },
  );
}

test('a linha do stream para onde a mensagem parou, também quando a palavra desce de linha', async ({
  mesa,
}) => {
  // Para fotografar, o Playwright mexe no estilo da página, e a política dela não deixaria.
  const { ana, outros } = await jogar(mesa, {}, 2, { viewport: CELULAR, bypassCSP: true });
  await mesa.ate('escrita');
  await falar(mesa, outros);
  const texto = 'Certamente. A questão levantada é multifacetada e, em última análise, simples';
  await mesa.receber({ tipo: 'rascunho', texto }, () => campo(ana).fill(texto));
  const ultimo = ana.locator('.espelho .token').last();
  const conferir = async (token: string, linhas: number) => {
    await mesa.ateSair(texto.slice(0, texto.indexOf(token) + token.length), texto);
    await expect(ultimo).toHaveText(token, { useInnerText: false });
    const pedacos = await ultimo.evaluate((el) =>
      [...el.getClientRects()].map(({ right, top, bottom }) => ({
        x: right,
        y: (top + bottom) / 2,
      })),
    );
    expect(pedacos).toHaveLength(linhas);
    const fim = existe(pedacos.at(-1));
    const linha = await acharLinha(ana);
    expect(Math.abs(linha.x - fim.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(linha.y - fim.y)).toBeLessThanOrEqual(1);
  };
  await conferir(' levant', 1);
  // O espaço fica na linha de cima, e o resto do token começa a de baixo.
  await conferir(' multif', 2);
  await conferir(' em', 1);
});

test('uma partida inteira cabe no celular, do convite ao placar', async ({ mesa }) => {
  const { ana, outros } = await jogar(mesa, { Rodadas: '3', 'Falas por rodada': '1' });
  await ana.setViewportSize({ width: 320, height: 568 });
  await irAoPlacar(mesa, ana, outros);
  await expect(ana.getByRole('button', { name: 'Jogar de novo' })).toBeInViewport();
});
