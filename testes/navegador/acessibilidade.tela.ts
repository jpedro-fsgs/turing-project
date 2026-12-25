// O axe em cada tela do jogo, nos dois temas. Ele não vê tudo: teclado, foco e leitura
// das mensagens são conferidos nos testes de cada tela.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  CELULAR,
  NO_SAFARI,
  campo,
  dizer,
  envelhecer,
  falar,
  jogar,
  mensagens,
  oferecerInstalacao,
  votar,
} from './jogadas.ts';
import { expect, test } from './mesa.ts';
import type { AxeResults, RunOptions } from 'axe-core';
import type { Page } from 'playwright/test';

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const REGRAS: RunOptions = {
  runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
  resultTypes: ['violations'],
};

/** O que o axe reclama da página, em cada tema. */
async function conferir(aba: Page, tela: string) {
  const reclamacoes: string[] = [];
  const antes = await aba.locator('html').getAttribute('data-theme');
  for (const tema of ['escuro', 'claro']) {
    await aba.evaluate((t) => (document.documentElement.dataset.theme = t), tema);
    // Pelo evaluate, o axe entra sem afrouxar a política de segurança da página.
    if (!(await aba.evaluate(() => 'axe' in window))) await aba.evaluate(AXE);
    const { violations } = await aba.evaluate(
      (regras) =>
        (window as unknown as { axe: { run: (o: RunOptions) => Promise<AxeResults> } }).axe.run(
          regras,
        ),
      REGRAS,
    );
    for (const v of violations) {
      reclamacoes.push(`${tema}: ${v.id} em ${v.nodes.map((n) => String(n.target)).join(', ')}`);
    }
  }
  await aba.evaluate((t) => (document.documentElement.dataset.theme = String(t)), antes);
  expect.soft(reclamacoes, tela).toEqual([]);
}

test.use({ contextOptions: { reducedMotion: 'reduce' } });

test('a tela inicial, com e sem erro', async ({ mesa }) => {
  const aba = await mesa.abrir('?sala=BCDFG');
  await conferir(aba, 'convite');
  await aba.getByLabel('Seu apelido').fill('Ana');
  await aba.getByRole('button', { name: 'Entrar na sala' }).click();
  await expect(aba.getByLabel('Código da sala')).toHaveAttribute('aria-invalid', 'true');
  await conferir(aba, 'sala inexistente');
  await aba.goto(mesa.endereco);
  await conferir(aba, 'início');
});

test('o que só aparece no celular', async ({ mesa }) => {
  const android = await mesa.abrir('', CELULAR);
  await oferecerInstalacao(android);
  await android.getByRole('button', { name: 'Instalar' }).waitFor();
  await conferir(android, 'convite para instalar');
  await android.context().setOffline(true);
  await android.getByText('Sem internet', { exact: true }).waitFor();
  await conferir(android, 'sem internet');
  await android.context().setOffline(false);

  const iphone = await mesa.abrir('', CELULAR, NO_SAFARI);
  await iphone.getByRole('button', { name: 'Ver como' }).click();
  await conferir(iphone, 'como instalar no iPhone');

  const velha = await mesa.abrir('', CELULAR);
  await envelhecer(velha);
  await velha.getByLabel('Seu apelido').fill('Ana');
  await velha.getByRole('button', { name: 'Criar sala' }).click();
  await velha.getByRole('button', { name: 'Atualizar agora' }).waitFor();
  await conferir(velha, 'jogo atualizado');
});

test('a sala, para quem manda e para quem espera', async ({ mesa }) => {
  const ana = await mesa.abrir();
  const sala = await mesa.abrirSala(ana, 'Ana');
  await ana.getByRole('button', { name: 'Adicionar jogador simulado' }).click();
  await conferir(ana, 'sala de quem manda');
  const beto = await mesa.abrir(`?sala=${sala}`, { viewport: { width: 390, height: 844 } });
  await beto.getByLabel('Seu apelido').fill('Beto');
  await beto.getByRole('button', { name: 'Entrar na sala' }).click();
  await beto.getByRole('heading', { name: `Sala ${sala}` }).waitFor();
  await conferir(beto, 'sala de quem espera, no celular');
  await beto.getByRole('button', { name: 'Abrir menu' }).click();
  await conferir(beto, 'gaveta aberta');
});

test('a rodada inteira, da abertura à revelação', async ({ mesa }) => {
  const { ana, outros } = await jogar(mesa);
  await conferir(ana, 'abertura');
  await mesa.ate('escrita');
  await campo(ana).pressSequentially('acho que @');
  await conferir(ana, 'lista de menções');
  await mesa.receber({ tipo: 'rascunho', texto: 'isso é intrins' }, () =>
    campo(ana).fill('isso é intrins'),
  );
  await conferir(ana, 'palavras de IA');
  await falar(mesa, outros);
  await mesa.ateSair('isso', 'isso é intrins');
  await conferir(ana, 'stream');
  await mesa.ate('leitura');
  await conferir(ana, 'leitura');
  await mensagens(ana).first().getByRole('button').click();
  await conferir(ana, 'janela de moderação');
  await ana.keyboard.press('Escape');
  await mesa.ate('votacao');
  await ana.getByRole('radio').first().check();
  await conferir(ana, 'votação');
  await mesa.receber({ tipo: 'votar' }, () => votar(ana).click());
  await mesa.ate('revelacao');
  await conferir(ana, 'revelação');
  await mesa.ate('escrita');
  await ana.getByRole('heading', { name: 'Rodadas passadas' }).click();
  await conferir(ana, 'rodadas passadas');
});

test('o placar, o aviso de rede e a outra aba', async ({ mesa }) => {
  const { ana, outros } = await jogar(mesa, { Rodadas: '3', 'Falas por rodada': '1' });
  await mesa.ate('escrita');
  await dizer(mesa, ana, 'sou a ana');
  await falar(mesa, outros);
  await mesa.ate('fim');
  await ana.getByRole('heading', { name: 'Placar' }).waitFor();
  await conferir(ana, 'placar');
  mesa.foraDoAr = true;
  mesa.derrubar();
  await expect(ana.getByText('Conexão perdida')).toBeVisible();
  await conferir(ana, 'sem conexão');
  mesa.foraDoAr = false;
  await expect(ana.getByText('Conexão perdida')).toBeHidden();
  const outra = await ana.context().newPage();
  await outra.goto(ana.url());
  await outra.getByRole('button', { name: 'Entrar na sala' }).click();
  await expect(ana.getByText('O jogo está aberto em outra aba')).toBeVisible();
  await conferir(ana, 'outra aba');
});
