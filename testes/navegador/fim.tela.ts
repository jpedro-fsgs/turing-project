// O placar: os dois objetivos do jogo, a partida relida com os nomes e a próxima.
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { campo, dizer, falar, irAoPlacar, jogar, mensagens } from './jogadas.ts';
import { expect, test } from './mesa.ts';
import type { Page } from 'playwright/test';

const secao = (aba: Page, nome: string) => aba.getByRole('region', { name: nome });
const TRES_RAPIDAS = { Rodadas: '3', 'Falas por rodada': '1' };

test('o placar conta os dois objetivos, para a pessoa e para a mesa', async ({ mesa }) => {
  const { ana, outros } = await jogar(mesa, TRES_RAPIDAS);
  await irAoPlacar(mesa, ana, outros);
  await expect(ana.getByRole('heading', { level: 1 })).toBeFocused();

  const voce = secao(ana, 'Como você se saiu').getByRole('listitem');
  await expect(voce.filter({ hasText: 'Achar a IA' })).toContainText('3 de 3');
  await expect(voce.filter({ hasText: 'Achar a IA' })).toContainText(
    'Todos os seus votos foram na IA.',
  );
  await expect(voce.filter({ hasText: 'Passar pela IA' })).toContainText('6 a 0');

  const linha = secao(ana, 'Placar').getByRole('row').filter({ hasText: 'Ana' });
  await expect(linha).toHaveAttribute('aria-selected', 'true');
  for (const selo of ['01', 'Você', 'Melhor detetive', 'Passou pela IA']) {
    await expect(linha).toContainText(selo);
  }
  // Achar a IA três vezes, e pelo menos dois votos por rodada.
  const pontos = Number(await linha.getByRole('cell').nth(1).innerText());
  expect(pontos).toBeGreaterThanOrEqual(3 * 3 + 3 * 2);
  await expect(secao(ana, 'Placar').getByRole('row')).toHaveCount(4);
  await expect(secao(ana, 'Como a IA jogou')).toContainText('Jogou só com frases prontas.');
  await expect(secao(ana, 'Como a IA jogou')).toContainText('3 votos contra');
  await expect(ana.getByText(/^A conversa gastou \d+ tokens em \d+ palavras/)).toBeVisible();
});

test('a partida se relê rodada a rodada, com quem disse o quê e quem votou em quem', async ({
  mesa,
}) => {
  const { ana, outros } = await jogar(mesa, TRES_RAPIDAS);
  await irAoPlacar(mesa, ana, outros);
  const relida = secao(ana, 'Quem disse o quê');
  const aba = (n: number) => relida.getByRole('tab', { name: `Rodada ${n}` });
  const painel = relida.getByRole('tabpanel');
  await expect(aba(1)).toHaveAttribute('aria-selected', 'true');
  await expect(painel.getByRole('listitem').filter({ hasText: 'sou a ana' })).toContainText('Você');
  await expect(painel.getByRole('listitem').filter({ hasText: 'frase da pessoa 1' })).toContainText(
    'Pessoa 1',
  );
  await expect(painel.locator('.votos > li').filter({ hasText: /^Ana/ })).toHaveText(
    /votou na IA\s*Acertou/,
  );
  await expect(painel.locator('.votos > li').filter({ hasText: /^Pessoa 1/ })).toHaveText(
    'Pessoa 1 votou em Ana',
  );

  // As setas andam entre as abas e dão a volta.
  await aba(1).focus();
  await ana.keyboard.press('ArrowLeft');
  await expect(aba(3)).toBeFocused();
  await expect(painel).toHaveAccessibleName('Rodada 3');
  await ana.keyboard.press('ArrowRight');
  await expect(aba(1)).toBeFocused();
  await aba(2).click();
  await expect(painel).toHaveAccessibleName('Rodada 2');
});

test('a releitura mostra o que cada mensagem teve de diferente', async ({ mesa }) => {
  const { ana, outros } = await jogar(
    mesa,
    { 'IAs na mesa': 'Duas', Assunto: 'Conversa livre', Rodadas: '3' },
    3,
  );
  await expect(ana.getByRole('heading', { level: 1 })).toHaveText('Conversa livre');
  await mesa.ate('escrita');
  // Uma mensagem com menção e palavra de IA, cortada; outra apagada; e um silêncio.
  await campo(ana).pressSequentially('é intrins');
  await campo(ana).press('Tab');
  await campo(ana).pressSequentially('@');
  await campo(ana).press('Enter');
  await mesa.receber({ tipo: 'rascunho' }, () => campo(ana).pressSequentially('foi quem disse qu'));
  await falar(mesa, outros.slice(0, 2));
  await mesa.ate('leitura');
  const alvo = mensagens(ana).filter({ hasText: 'da pessoa 1' });
  await alvo.getByRole('button').click();
  await mesa.receber({ tipo: 'apagar' }, () =>
    ana.getByRole('button', { name: 'Apagar', exact: true }).click(),
  );
  await ana.getByRole('button', { name: 'Fechar', exact: true }).click();
  for (let rodada = 2; rodada <= 3; rodada++) {
    await mesa.relogio.ate(
      () => mesa.partida?.rodada === rodada && mesa.partida.fase === 'escrita',
    );
  }
  await ana.getByRole('heading', { name: 'Rodadas passadas' }).click();
  const passadas = ana.locator('.passadas');
  await expect(passadas.getByRole('tab', { selected: true })).toHaveText('Rodada 2');
  await passadas.getByRole('tab', { name: 'Rodada 1' }).click();
  await expect(passadas.getByRole('tabpanel')).toContainText('eram as IAs. Você não votou.');
  await expect(passadas.getByRole('tabpanel')).toContainText('foi quem disse qu');

  await mesa.ate('fim');
  await expect(secao(ana, 'Como as IAs jogaram').getByRole('listitem')).toHaveCount(2);
  const painel = secao(ana, 'Quem disse o quê').getByRole('tabpanel');
  await expect(painel.getByRole('heading', { level: 3 })).toHaveText('Conversa livre');
  await expect(painel.getByRole('heading', { level: 4 })).toHaveText(['Fala 1', 'Fala 2', 'Votos']);
  const minha = painel.getByRole('listitem').filter({ hasText: 'foi quem disse qu' });
  await expect(minha).toContainText('Cortada');
  await expect(minha).toContainText('Usou do estoque: intrinsecamente');
  await expect(minha.locator('.mencao')).toHaveText(/^@(IA|Pessoa)/);
  const deQuem = (nome: string) =>
    painel.locator('.mensagem').filter({ has: ana.locator('strong', { hasText: nome }) });
  await expect(deQuem('Pessoa 1').first()).toContainText('mensagem apagada por quem comanda');
  await expect(deQuem('Pessoa 3').first()).toContainText('ficou em silêncio');
  await expect(painel.locator('.votos > li').filter({ hasText: /^Ana/ })).toHaveText(
    'Ana não votou',
  );
});

test('jogar de novo sem gente explica quantos faltam', async ({ mesa }) => {
  const { ana, outros } = await jogar(mesa, TRES_RAPIDAS);
  await irAoPlacar(mesa, ana, outros);
  for (const pessoa of outros) {
    await mesa.receber({ tipo: 'sair' }, () => pessoa.mandar({ tipo: 'sair' }));
  }
  await ana.getByRole('button', { name: 'Jogar de novo' }).click();
  await expect(ana.getByRole('alert')).toContainText('Faltam jogadores');
});

test('do placar se volta à sala, ou se joga de novo com a mesma turma', async ({ mesa }) => {
  const { ana, sala, outros } = await jogar(mesa, TRES_RAPIDAS);
  const beto = await mesa.abrir(`?sala=${sala}`);
  await beto.getByLabel('Seu apelido').fill('Beto');
  await beto.getByRole('button', { name: 'Entrar na sala' }).click();
  await expect(beto.getByText('Você está na plateia')).toBeVisible();
  await irAoPlacar(mesa, ana, outros);

  // Quem assistiu também vê o placar, mas só quem manda começa outra.
  await expect(beto.getByRole('heading', { name: 'Placar' })).toBeVisible();
  await expect(beto.getByRole('button', { name: 'Jogar de novo' })).toHaveCount(0);
  await expect(secao(beto, 'Como você se saiu')).toHaveCount(0);
  await beto.getByRole('button', { name: 'Voltar à sala' }).click();
  await expect(beto.getByRole('heading', { name: `Sala ${sala}` })).toBeFocused();

  await ana.getByRole('button', { name: 'Jogar de novo' }).click();
  await expect(ana.getByText('Rodada 1 de 3')).toBeVisible();
  // Uma partida nova começa sem lembrança da outra.
  await expect(ana.getByRole('heading', { name: 'Rodadas passadas' })).toHaveCount(0);
  await expect(beto.getByText('Rodada 1 de 3')).toBeVisible();
  await expect(beto.getByText('Você está na plateia')).toHaveCount(0);
});

test('encerrada antes da hora, a partida diz quem encerrou e não inventa vencedor', async ({
  mesa,
}) => {
  const { ana, sala, outros } = await jogar(mesa);
  const beto = await mesa.abrir(`?sala=${sala}`);
  await beto.getByLabel('Seu apelido').fill('Beto');
  await mesa.receber({ tipo: 'entrar' }, () =>
    beto.getByRole('button', { name: 'Entrar na sala' }).click(),
  );
  await mesa.ate('escrita');
  await dizer(mesa, ana, 'sou a ana');
  await falar(mesa, outros);
  await mesa.ate('leitura');
  await ana.getByRole('button', { name: 'Encerrar partida' }).click();
  await ana.getByRole('dialog').getByRole('button', { name: 'Encerrar partida' }).click();
  const titulo = 'A partida acabou antes da hora';
  await expect(ana.getByRole('heading', { level: 1 })).toHaveText(titulo);
  await expect(ana.getByText('Você encerrou a partida antes do fim.')).toBeVisible();
  await expect(
    beto.getByText('Quem comanda a sala encerrou a partida antes do fim.'),
  ).toBeVisible();
  await expect(secao(ana, 'Placar')).toHaveCount(0);
  await expect(secao(ana, 'Quem disse o quê')).toContainText('sou a ana');
  await expect(secao(ana, 'Quem disse o quê')).toContainText('A partida foi encerrada aqui');
});

test('quando o servidor vai reiniciar, a sala e o placar avisam e não oferecem outra', async ({
  mesa,
}) => {
  const { ana, outros } = await jogar(mesa, TRES_RAPIDAS);
  const fim = mesa.servidor.encerrar();
  await irAoPlacar(mesa, ana, outros);
  const aviso = ana.getByText('O servidor vai reiniciar');
  await expect(aviso).toBeVisible();
  await expect(ana.getByRole('button', { name: 'Jogar de novo' })).toHaveCount(0);
  await ana.getByRole('button', { name: 'Voltar à sala' }).click();
  await expect(aviso).toBeVisible();
  // Sobra um tempo para ler o placar, e aí ele desliga.
  await mesa.andar(120_000);
  await fim;
  await expect(ana.getByText('O servidor reiniciou')).toBeVisible();
});

test.describe('num servidor que grava', () => {
  test.use({
    // oxlint-disable-next-line no-empty-pattern -- o Playwright lê daqui o que a fixture pede
    ambiente: async ({}, usar) => {
      const pasta = await mkdtemp(join(tmpdir(), 'turing-'));
      await usar({ PASTA_DADOS: pasta });
      await rm(pasta, { recursive: true });
    },
  });

  test('a partida gravada mostra o número para pedir que apaguem', async ({ mesa, ambiente }) => {
    const { ana, outros } = await jogar(mesa, TRES_RAPIDAS);
    await irAoPlacar(mesa, ana, outros);
    const gravada = secao(ana, 'Esta partida ficou gravada');
    await expect(gravada).toContainText('Ela some sozinha em 180 dias.');
    const numero = await gravada.locator('code').innerText();
    expect(numero).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    await expect(gravada.getByRole('button', { name: 'Copiar número' })).toBeVisible();
    await expect.poll(() => readdir(String(ambiente.PASTA_DADOS))).not.toHaveLength(0);

    await ana.getByRole('button', { name: 'Voltar à sala' }).click();
    const gravar = ana.getByRole('switch', { name: 'Gravar a partida para estudo' });
    await expect(gravar).toBeChecked();
    await mesa.receber({ tipo: 'config', config: { registrar: false } }, () => gravar.uncheck());
    await mesa.receber({ tipo: 'iniciar' }, () =>
      ana.getByRole('button', { name: 'Começar partida' }).click(),
    );
    await irAoPlacar(mesa, ana, outros);
    await expect(ana.getByRole('heading', { name: 'Placar' })).toBeVisible();
    await expect(gravada).toHaveCount(0);
  });
});
