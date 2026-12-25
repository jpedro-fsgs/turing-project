// A sala de espera: quem está nela, as regras da partida e quem manda.
import { OPCOES } from '../../jogo/regras.ts';
import { expect, test } from './mesa.ts';
import type Anthropic from '@anthropic-ai/sdk';
import type { Page } from 'playwright/test';
import type { Mesa } from './mesa.ts';

const pessoa = (aba: Page, nome: string) =>
  aba.getByRole('listitem').filter({ has: aba.getByText(nome, { exact: true }) });
const comecar = (aba: Page) => aba.getByRole('button', { name: 'Começar partida' });
const regra = (aba: Page, nome: string) => aba.getByLabel(nome, { exact: true });

/** Entra pelo convite, como uma segunda pessoa no próprio navegador. */
async function entrar(mesa: Mesa, sala: string, nome: string) {
  const aba = await mesa.abrir(`?sala=${sala}`);
  await aba.getByLabel('Seu apelido').fill(nome);
  await aba.getByRole('button', { name: 'Entrar na sala' }).click();
  await aba.getByRole('heading', { name: `Sala ${sala}` }).waitFor();
  return aba;
}

test('o convite é copiado, e o aviso de que copiou some sozinho', async ({ mesa }) => {
  const ana = await mesa.abrir();
  await ana.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (texto: string) => void (document.title = texto) },
    });
  });
  await ana.reload();
  const sala = await mesa.abrirSala(ana, 'Ana');
  await ana.getByRole('button', { name: 'Copiar convite' }).click();
  await expect(ana).toHaveTitle(`${mesa.endereco}?sala=${sala}`);
  const aviso = ana.getByRole('status').filter({ hasText: 'Convite copiado' });
  await expect(aviso).toBeVisible();
  await expect(aviso).toBeHidden({ timeout: 7_000 });
});

test('onde o navegador não deixa copiar, o convite aparece já selecionado', async ({ mesa }) => {
  const ana = await mesa.abrir();
  // É o caso de quem joga na rede de casa, sem HTTPS.
  await ana.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
  });
  await ana.reload();
  const sala = await mesa.abrirSala(ana, 'Ana');
  await ana.getByRole('button', { name: 'Copiar convite' }).click();
  const campo = ana.getByLabel('Copie o endereço do convite');
  await expect(campo).toBeFocused();
  await expect(campo).toHaveValue(`${mesa.endereco}?sala=${sala}`);
  expect(await campo.evaluate((c: HTMLInputElement) => c.selectionEnd)).toBeGreaterThan(20);
});

test('todos veem quem chega, quem manda e quem é simulado', async ({ mesa }) => {
  const ana = await mesa.abrir();
  const sala = await mesa.abrirSala(ana, 'Ana');
  const beto = await entrar(mesa, sala, 'Beto');
  await expect(pessoa(ana, 'Ana')).toContainText('Você');
  await expect(pessoa(beto, 'Ana')).toContainText('Comanda a sala');
  await expect(pessoa(beto, 'Beto')).toContainText('Você');
  await expect(beto.getByText('Esperando Ana começar a partida')).toBeVisible();
  await expect(comecar(beto)).toBeHidden();
  await expect(beto.getByRole('button', { name: /^Tirar/ })).toHaveCount(0);

  await ana.getByRole('button', { name: 'Adicionar jogador simulado' }).click();
  const simulado = beto.getByRole('listitem').filter({ hasText: 'Simulado' });
  await expect(simulado).toHaveCount(1);
  await expect(ana.getByText('3/10')).toBeVisible();
  const { jogadores } = await (await mesa.sentar(sala, 'Caio')).tipo('sala').then((m) => m.sala);
  const nome = jogadores.find((j) => j.tipo === 'simulado')?.nome;
  await ana.getByRole('button', { name: `Tirar ${nome} da sala` }).click();
  await expect(simulado).toHaveCount(0);
});

test('a sala cheia não oferece mais simulados', async ({ mesa }) => {
  const ana = await mesa.abrir();
  await mesa.abrirSala(ana, 'Ana');
  const mais = ana.getByRole('button', { name: 'Adicionar jogador simulado' });
  for (let i = 2; i <= 10; i++) {
    await mais.click();
    await expect(ana.getByText(`${i}/10`)).toBeVisible();
  }
  await expect(mais).toBeHidden();
});

test('cada regra explica o que faz, e quem não manda vê a mudança na hora', async ({ mesa }) => {
  const ana = await mesa.abrir();
  const sala = await mesa.abrirSala(ana, 'Ana');
  const beto = await entrar(mesa, sala, 'Beto');
  const regras = beto.getByRole('region', { name: 'Regras da partida' });
  for (const [nome, valor, explicacao] of [
    ['Modo', 'Eliminação', 'Quem leva mais votos sai.'],
    ['Modo', 'Clássico', 'Toda rodada vale pontos'],
    ['IAs na mesa', 'Duas', 'As duas começam jogando'],
    ['IAs na mesa', 'Surpresa', 'De nenhuma a duas'],
    ['Rodadas', '7', 'Cada uma acaba numa votação'],
    ['Falas por rodada', '1', 'Uma mensagem de cada e já se vota'],
    ['Falas por rodada', '3', 'dá para responder aos outros'],
    ['Ritmo', 'Rápido', '18 segundos antes do stream'],
    ['Ritmo', 'Sem pressa', 'Até 2 minutos por mensagem'],
    ['Assunto', 'Conversa livre', 'A sala decide sobre o que falar'],
    ['Texto', 'Igual para todos', 'Sai tudo em minúsculas e sem acento'],
  ] as const) {
    await regra(ana, nome).selectOption(valor);
    await expect(regra(ana, nome)).toHaveAccessibleDescription(new RegExp(explicacao));
    await expect(regras.locator('div').filter({ has: beto.getByText(nome) })).toContainText(valor);
    await expect(regras).toContainText(explicacao);
  }
});

test('toda opção das regras tem nome e explicação na tela', async ({ mesa }) => {
  const ana = await mesa.abrir();
  await mesa.abrirSala(ana, 'Ana');
  for (const [nome, chave] of [
    ['Modo', 'modo'],
    ['IAs na mesa', 'ias'],
    ['Rodadas', 'rodadas'],
    ['Falas por rodada', 'falas'],
    ['Ritmo', 'ritmo'],
    ['Assunto', 'tema'],
    ['Texto', 'estilo'],
  ] as const) {
    await expect(regra(ana, nome).getByRole('option')).toHaveCount(OPCOES[chave].length);
  }
});

test('eliminação e surpresa não combinam: a tela mostra o que valeu', async ({ mesa }) => {
  const ana = await mesa.abrir();
  await mesa.abrirSala(ana, 'Ana');
  await regra(ana, 'Modo').selectOption('Eliminação');
  await regra(ana, 'IAs na mesa').selectOption('Surpresa');
  await expect(regra(ana, 'Modo')).toHaveValue('0');
  await regra(ana, 'Modo').selectOption('Eliminação');
  await expect(regra(ana, 'IAs na mesa')).toHaveValue('0');
});

test('o painel conta quem falta e quanto a partida demora', async ({ mesa }) => {
  const ana = await mesa.abrir();
  const sala = await mesa.abrirSala(ana, 'Ana');
  const painel = ana.getByRole('region', { name: 'Começo da partida' });
  await expect(painel).toContainText('faltam 2 jogadores');
  await comecar(ana).click();
  await expect(painel.getByRole('alert')).toBeVisible();
  await mesa.sentar(sala, 'Beto');
  await expect(painel).toContainText('falta 1 jogador');
  await expect(painel.getByRole('alert')).toBeVisible();
  // O erro é da tentativa anterior, e some com a próxima coisa que se faz.
  await ana.getByRole('button', { name: 'Adicionar jogador simulado' }).click();
  await expect(painel.getByRole('alert')).toBeHidden();
  await expect(painel).toContainText(/Uns \d+ minutos de partida/);
  await comecar(ana).click();
  await expect(ana.getByText('Rodada 1 de 5')).toBeVisible();
});

test('as chaves da sala chegam ao servidor e aos outros', async ({ mesa }) => {
  const ana = await mesa.abrir();
  const sala = await mesa.abrirSala(ana, 'Ana');
  const beto = await entrar(mesa, sala, 'Beto');
  const palavras = ana.getByRole('switch', { name: 'Oferecer palavras de IA' });
  await expect(palavras).toBeChecked();
  await palavras.uncheck();
  await expect(beto.getByText('Desligadas')).toBeVisible();

  await ana.getByRole('switch', { name: 'Trancar a sala' }).check();
  await expect(beto.getByText('Sala trancada')).toBeVisible();

  const uma = ana.getByRole('switch', { name: 'Uma pessoa por navegador' });
  await expect(uma).toBeChecked();
  await mesa.receber({ tipo: 'config', config: { umPorNavegador: false } }, () => uma.uncheck());
  // O servidor deste teste não grava partidas, e a opção nem aparece.
  await expect(ana.getByRole('switch', { name: /^Gravar/ })).toHaveCount(0);
  await expect(ana.getByText('A partida não fica gravada.')).toBeVisible();
  await expect(ana.getByText('joga com frases prontas')).toBeVisible();
});

test.describe('num servidor com modelo de linguagem', () => {
  test.use({
    ambiente: { MODELO_IA: 'claude-opus-5-6' },
    // Só confere que o modelo existe: neste teste ninguém chega a jogar.
    cliente: { models: { retrieve: async () => ({}) } } as unknown as Anthropic,
  });

  test('a sala diz que modelo lê a conversa', async ({ mesa }) => {
    const ana = await mesa.abrir();
    await mesa.abrirSala(ana, 'Ana');
    await expect(ana.getByRole('status')).toContainText(
      'A IA desta sala é o modelo claude-opus-5-6, da Anthropic, e lê o que todos escrevem.',
    );
    await expect(ana.getByRole('contentinfo')).toContainText('claude-opus-5-6');
  });
});

test('se quem manda some, outra pessoa assume a sala', async ({ mesa }) => {
  const ana = await mesa.abrir();
  const sala = await mesa.abrirSala(ana, 'Ana');
  const beto = await entrar(mesa, sala, 'Beto');
  await ana.getByRole('button', { name: 'Sair da sala' }).click();
  await expect(comecar(beto)).toBeVisible();
  await expect(pessoa(beto, 'Beto')).toContainText('Comanda a sala');
  await expect(beto.getByRole('heading', { level: 1 })).toContainText(sala);
});

test('a mesma sala em outra aba do navegador é a mesma pessoa', async ({ mesa }) => {
  const ana = await mesa.abrir();
  const sala = await mesa.abrirSala(ana, 'Ana');
  const outra = await ana.context().newPage();
  await outra.goto(`${mesa.endereco}?sala=${sala}`);
  await outra.getByRole('button', { name: 'Entrar na sala' }).click();
  await expect(pessoa(outra, 'Ana')).toContainText('Você');
  await expect(outra.getByText('1/10')).toBeVisible();
  await expect(ana.getByText('O jogo está aberto em outra aba')).toBeVisible();
  await ana.getByRole('button', { name: 'Jogar nesta aba' }).click();
  await expect(pessoa(ana, 'Ana')).toBeVisible();
  await expect(outra.getByText('O jogo está aberto em outra aba')).toBeVisible();
});
