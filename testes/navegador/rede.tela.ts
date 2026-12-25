// Quando a rede ou o servidor falham no meio do jogo.
import { campo, dizer, falar, jogar, mensagens, situacao } from './jogadas.ts';
import { expect, test } from './mesa.ts';

test('sem conexão, o jogo avisa, guarda o que se escreve e volta sozinho', async ({ mesa }) => {
  const { ana, outros } = await jogar(mesa);
  const aviso = ana.getByText('Conexão perdida');
  const estado = ana.getByRole('contentinfo');
  await mesa.ate('escrita');
  await mesa.receber({ tipo: 'rascunho' }, () => campo(ana).fill('comecei antes'));
  await expect(estado).toContainText('conectado');

  mesa.foraDoAr = true;
  mesa.conexoes[0].terminate();
  await expect(aviso).toBeVisible();
  await expect(estado).toContainText('reconectando');
  await campo(ana).fill('comecei antes e continuei sem rede');
  // O que foi escrito sem rede chega ao servidor sem a pessoa fazer nada.
  await mesa.receber({ tipo: 'rascunho', texto: 'comecei antes e continuei sem rede' }, () => {
    mesa.foraDoAr = false;
  });
  await expect(aviso).toBeHidden();
  await expect(estado).toContainText('conectado');
  await expect(campo(ana)).toHaveValue('comecei antes e continuei sem rede');

  await mesa.receber({ tipo: 'terminar' }, () => campo(ana).press('Enter'));
  await falar(mesa, outros);
  await mesa.ate('leitura');
  await expect(mensagens(ana).filter({ hasText: 'comecei antes' })).toContainText('sem rede');
});

test('uma rede que some sem avisar é notada pela falta de resposta', async ({ mesa }) => {
  const ana = await mesa.abrir();
  await mesa.abrirSala(ana, 'Ana');
  const perguntar = () => mesa.receber({ tipo: 'ping' }, () => ana.clock.fastForward(20_000));
  // Enquanto o servidor responde, nada acontece.
  await perguntar();
  await perguntar();
  await expect(ana.getByRole('contentinfo')).toContainText('conectado');

  mesa.mudo = true;
  await perguntar();
  const antes = mesa.conexoes.length;
  await ana.clock.fastForward(8_000);
  await expect(ana.getByText('Conexão perdida')).toBeVisible();
  mesa.mudo = false;
  await expect(ana.getByText('Conexão perdida')).toBeHidden();
  expect(mesa.conexoes.length).toBeGreaterThan(antes);
});

test('quando a internet volta, o jogo não espera a próxima tentativa', async ({ mesa }) => {
  const { ana } = await jogar(mesa);
  mesa.foraDoAr = true;
  mesa.conexoes[0].terminate();
  // Depois de duas tentativas em vão, a próxima só viria em dois segundos.
  const antes = mesa.conexoes.length;
  await expect.poll(() => mesa.conexoes.length).toBe(antes + 2);
  mesa.foraDoAr = false;
  await ana.evaluate(() => dispatchEvent(new Event('online')));
  await expect(ana.getByText('Conexão perdida')).toBeHidden({ timeout: 1_000 });
});

test('recarregar no meio da rodada devolve o rascunho, o voto e as rodadas passadas', async ({
  mesa,
}) => {
  const { ana, outros } = await jogar(mesa, { 'Falas por rodada': '1' });
  await mesa.ate('escrita');
  await mesa.receber({ tipo: 'rascunho' }, () => campo(ana).fill('ainda estou escrevendo'));
  await ana.reload();
  await expect(campo(ana)).toHaveValue('ainda estou escrevendo');
  await expect(situacao(ana)).toHaveText('O stream começa em');

  await dizer(mesa, ana, 'sou a ana');
  await falar(mesa, outros);
  await mesa.ate('votacao');
  const carta = ana.getByRole('radio').first();
  await carta.check();
  await mesa.receber({ tipo: 'votar' }, () =>
    ana.getByRole('button', { name: /^Votar em/ }).click(),
  );
  await ana.reload();
  await expect(carta).toBeChecked();
  await expect(ana.getByRole('button', { name: 'Voto registrado' })).toBeVisible();

  await mesa.ate('revelacao');
  await mesa.ate('escrita');
  await ana.reload();
  await ana.getByRole('heading', { name: 'Rodadas passadas' }).click();
  await expect(ana.getByRole('tabpanel')).toContainText('sou a ana');
});

test('se o servidor não responde, a tela inicial diz o que fazer e deixa tentar', async ({
  mesa,
}) => {
  const aba = await mesa.abrir();
  mesa.foraDoAr = true;
  await aba.getByLabel('Seu apelido').fill('Ana');
  await aba.getByRole('button', { name: 'Criar sala' }).click();
  await expect(aba.getByRole('alert')).toContainText('O servidor não respondeu');
  await expect(aba.getByRole('alert')).toContainText('Confira a internet');
  mesa.foraDoAr = false;
  await mesa.abrirSala(aba, 'Ana');
});

test('quem sai sem conexão não fica preso à sala', async ({ mesa }) => {
  const ana = await mesa.abrir();
  await mesa.abrirSala(ana, 'Ana');
  mesa.foraDoAr = true;
  mesa.derrubar();
  await expect(ana.getByText('Conexão perdida')).toBeVisible();
  await ana.getByRole('button', { name: 'Sair da sala' }).click();
  await expect(ana.getByLabel('Seu apelido')).toBeVisible();
  await expect(ana).toHaveURL(mesa.endereco);
});
