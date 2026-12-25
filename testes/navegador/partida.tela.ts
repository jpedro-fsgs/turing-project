// A partida: escrever fugindo do stream, votar e ver quem era quem.
import {
  campo,
  dizer,
  falar,
  jogar,
  mensagens,
  situacao,
  terminar,
  titulo,
  votar,
  votarem,
  votosNa,
} from './jogadas.ts';
import { expect, test } from './mesa.ts';
import type { Locator } from 'playwright/test';

test('a escrita abre com o foco no campo, e terminar cedo adianta o stream', async ({ mesa }) => {
  const { ana, outros } = await jogar(mesa);
  await expect(ana.getByText('Rodada 1 de 5')).toBeVisible();
  await expect(situacao(ana)).toHaveText('A escrita abre em instantes');
  await expect(campo(ana)).not.toBeEditable();

  await mesa.ate('escrita');
  await expect(campo(ana)).toBeFocused();
  await expect(situacao(ana)).toHaveText('O stream começa em');
  await expect(ana.getByRole('timer')).toHaveText('0:26');
  await expect(terminar(ana)).toHaveAttribute('aria-disabled', 'true');

  await dizer(mesa, ana, 'hoje o gato sentou na minha cara');
  await expect(situacao(ana)).toHaveText('Terminada. Se mudar algo, termine de novo');
  await expect(terminar(ana)).toHaveText('Terminada');
  await campo(ana).press('End');
  await campo(ana).pressSequentially(' e');
  await expect(situacao(ana)).toHaveText('O stream começa em');
  await dizer(mesa, ana, 'hoje o gato sentou na minha cara e dormiu');

  const antes = mesa.relogio.agora();
  await falar(mesa, outros);
  await mesa.ate('stream');
  expect(mesa.relogio.agora() - antes).toBeLessThan(10_000);
  await expect(situacao(ana)).toHaveText('Terminada, o stream vai até o fim');
  await mesa.ate('leitura');
  await expect(situacao(ana)).toHaveText('A próxima fala abre em instantes');
  await expect(mensagens(ana)).toHaveCount(4);
  await expect(mensagens(ana).filter({ hasText: 'hoje o gato' })).toContainText('e dormiu');
});

test('quem não termina é alcançado, e a mensagem sai cortada na palavra', async ({ mesa }) => {
  const { ana, outros } = await jogar(mesa, { Ritmo: 'Rápido' });
  await mesa.ate('escrita');
  await falar(mesa, outros);
  const texto = 'eu passei a tarde inteira tentando consertar a torn';
  await mesa.receber({ tipo: 'rascunho', texto }, () => campo(ana).fill(texto));

  await mesa.ate('stream');
  await expect(situacao(ana)).toHaveText(/^[78] palavras à frente do stream$/);
  await mesa.ateSair('eu passei a tarde inteira tentando consertar', texto);
  await expect(situacao(ana)).toHaveText('O stream está a uma palavra de você');
  await mesa.ateSair('eu passei a tarde inteira tentando consertar a', texto);
  await expect(situacao(ana)).toHaveText('O stream chegou: termine a mensagem');
  await mesa.passar('stream');
  await expect(situacao(ana)).toHaveText('O stream alcançou você e a mensagem saiu cortada');
  await expect(campo(ana)).not.toBeEditable();
  await expect(campo(ana)).toHaveValue(texto);
  await expect(mensagens(ana).filter({ hasText: 'eu passei' })).toContainText(texto);
});

test('o que já saiu não muda mais, e o resto ainda pode mudar', async ({ mesa }) => {
  const { ana, outros } = await jogar(mesa);
  await mesa.ate('escrita');
  await falar(mesa, outros);
  const texto = 'uma frase bem comprida que dá tempo de mexer enquanto o stream vem chegando perto';
  await mesa.receber({ tipo: 'rascunho', texto }, () => campo(ana).fill(texto));
  await mesa.ateSair('uma frase bem', texto);
  // Os tokens que saíram ficam pintados atrás do campo.
  const pintados = ana.locator('.espelho .token');
  await expect(pintados.first()).toHaveText('uma');
  await expect(pintados.last()).toHaveClass(/token--cabeca/);

  await campo(ana).fill('outra coisa');
  await expect(campo(ana)).toHaveValue(texto);
  await campo(ana).press('End');
  for (let i = 0; i < 'perto'.length; i++) await campo(ana).press('Backspace');
  await campo(ana).pressSequentially('longe');
  await mesa.receber({ tipo: 'terminar', texto: texto.replace('perto', 'longe') }, () =>
    campo(ana).press('Enter'),
  );
  await mesa.ate('leitura');
  await expect(mensagens(ana).filter({ hasText: 'uma frase' })).toContainText('chegando longe');
});

test('texto colado com quebras e espaços vira uma linha, e o cursor fica onde estava', async ({
  mesa,
}) => {
  const { ana } = await jogar(mesa);
  await mesa.ate('escrita');
  await campo(ana).fill('  uma\n\nlinha   só');
  await expect(campo(ana)).toHaveValue('uma linha só');
  await campo(ana).evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(3, 3));
  await campo(ana).pressSequentially('  outra ');
  await expect(campo(ana)).toHaveValue('uma outra linha só');
  expect(await campo(ana).evaluate((el: HTMLTextAreaElement) => el.selectionStart)).toBe(10);
  await campo(ana).fill('a'.repeat(300));
  await expect(campo(ana)).toHaveValue('a'.repeat(200));
});

test('quem não escreve nada fica em silêncio, sem corte', async ({ mesa }) => {
  const { ana, outros } = await jogar(mesa, { Ritmo: 'Rápido' });
  await mesa.ate('escrita');
  await falar(mesa, outros);
  await mesa.ate('stream');
  await expect(situacao(ana)).toHaveText('Você ficou em silêncio nesta fala');
  await expect(campo(ana)).not.toBeEditable();
  await mesa.passar('stream');
  await expect(mensagens(ana).filter({ hasText: 'Você' })).toContainText('ficou em silêncio');
});

test('as palavras de IA completam com Tab ou com um toque, e gastam o estoque', async ({
  mesa,
}) => {
  const { ana } = await jogar(mesa, { Rodadas: '3' });
  await mesa.ate('escrita');
  const palavra = (texto: string) => ana.getByRole('button', { name: `Usar “${texto}”` });
  const restam = (quantas: number) =>
    expect(ana.getByText(`${quantas} palavras de IA disponíveis nesta partida`)).toBeAttached();
  await restam(4);

  await campo(ana).pressSequentially('isso é intrins');
  await expect(palavra('intrinsecamente')).toHaveAttribute('aria-keyshortcuts', 'Tab');
  await campo(ana).press('Tab');
  await expect(campo(ana)).toHaveValue('isso é intrinsecamente ');
  await expect(campo(ana)).toBeFocused();
  await restam(3);

  const oferecida = ana.getByRole('button', { name: /^Usar “/ }).last();
  const texto = (await oferecida.innerText()).trim();
  await oferecida.click();
  await expect(campo(ana)).toHaveValue(`isso é intrinsecamente ${texto} `);
  await expect(campo(ana)).toBeFocused();
  await restam(2);

  // Esc fecha a ajuda, e o Tab volta a sair do campo.
  await campo(ana).fill('é intrins');
  await expect(palavra('intrinsecamente')).toBeVisible();
  await campo(ana).press('Escape');
  await expect(palavra('intrinsecamente')).toBeHidden();
  await campo(ana).press('Tab');
  await expect(campo(ana)).not.toBeFocused();

  for (const comeco of ['foi intrins', 'era intrins']) {
    await campo(ana).fill(comeco);
    await palavra('intrinsecamente').click();
  }
  await expect(ana.getByText('Suas palavras de IA acabaram')).toBeVisible();
});

test('a menção é escolhida pelas setas, pela busca ou por um toque', async ({ mesa }) => {
  const { ana, outros } = await jogar(mesa);
  await mesa.ate('escrita');
  const lista = ana.getByRole('listbox', { name: 'Quem mencionar' });
  await campo(ana).pressSequentially('acho que foi @');
  await expect(lista.getByRole('option')).toHaveCount(3);
  const nomes = await lista.getByRole('option').allInnerTexts();
  await expect(lista.getByRole('option', { selected: true })).toHaveText(nomes[0]);
  await campo(ana).press('ArrowUp');
  await expect(lista.getByRole('option', { selected: true })).toHaveText(nomes[2]);
  const ativa = await campo(ana).getAttribute('aria-activedescendant');
  await expect(ana.locator(`#${ativa}`)).toHaveText(nomes[2]);
  await campo(ana).press('ArrowDown');
  await campo(ana).press('ArrowDown');
  await campo(ana).press('Enter');
  await expect(campo(ana)).toHaveValue(`acho que foi @${nomes[1]} `);
  await expect(lista).toBeHidden();

  await campo(ana).pressSequentially('ou @');
  await lista.getByText(nomes[0]).click();
  await expect(campo(ana)).toHaveValue(`acho que foi @${nomes[1]} ou @${nomes[0]} `);
  await expect(campo(ana)).toBeFocused();

  await campo(ana).pressSequentially(`e @${nomes[2].slice(0, 3).toLowerCase()}`);
  await expect(lista.getByRole('option')).toHaveText([nomes[2]]);
  await campo(ana).press('Escape');
  await expect(lista).toBeHidden();
  await mesa.receber({ tipo: 'terminar' }, () => campo(ana).press('Enter'));
  await falar(mesa, outros);
  await mesa.ate('leitura');
  await expect(mensagens(ana).locator('.mencao')).toHaveText([`@${nomes[1]}`, `@${nomes[0]}`]);
});

test('a conversa vai até a fala mais nova, e cada mensagem é lida uma vez só', async ({ mesa }) => {
  const { ana, outros } = await jogar(mesa, { 'Falas por rodada': '3' }, 8);
  // O que o leitor de tela ouve: tudo o que entra na região das mensagens terminadas.
  await ana.evaluate(() => {
    const lidas: string[] = [];
    new MutationObserver((mudancas) => {
      for (const { target, addedNodes } of mudancas) {
        if (!(target as Element).matches('[role=log]')) continue;
        for (const novo of addedNodes) lidas.push(String(novo.textContent));
      }
      document.body.dataset.lidas = JSON.stringify(lidas);
    }).observe(document.body, { childList: true, subtree: true });
  });
  for (let fala = 1; fala <= 3; fala++) {
    await mesa.relogio.ate(() => mesa.partida?.fase === 'escrita' && mesa.partida.fala === fala);
    await dizer(mesa, ana, `fala ${fala} da ana`);
    await falar(mesa, outros, ` ${fala}`);
    await mesa.ate('leitura');
    await expect(mensagens(ana)).toHaveCount(10 * fala);
    await expect(ana.getByRole('heading', { name: `Fala ${fala}`, exact: true })).toBeInViewport();
  }
  // Cada uma das 27 mensagens dos outros entrou ali uma vez.
  await expect(ana.getByRole('log').locator('p')).toHaveCount(27);
  const lidas = JSON.parse(
    String(await ana.locator('body').getAttribute('data-lidas')),
  ) as string[];
  expect(lidas).toHaveLength(27);
  expect(new Set(lidas).size).toBe(27);
  expect(lidas.filter((lida) => lida.startsWith('Você'))).toEqual([]);
});

test('com as rodadas passadas abertas, a conversa rola e a página fica no lugar', async ({
  mesa,
}) => {
  const { ana, outros } = await jogar(mesa, { 'Falas por rodada': '1', Rodadas: '3' }, 8);
  await mesa.ate('escrita');
  await falar(mesa, outros);
  await mesa.relogio.ate(() => mesa.partida?.fase === 'escrita' && mesa.partida.rodada === 2);
  await ana.getByText('Rodadas passadas', { exact: true }).click();
  await expect(ana.getByRole('tabpanel').getByRole('listitem')).toHaveCount(10);

  await dizer(mesa, ana, 'sou a ana');
  await falar(mesa, outros, ' 2');
  await mesa.ate('leitura');
  await expect(mensagens(ana)).toHaveCount(10);
  await expect(mensagens(ana).first()).toBeInViewport();
  const moldura = await ana
    .locator('.app')
    .evaluate((app) => ({ rolou: app.scrollTop, sobra: app.scrollHeight - app.clientHeight }));
  expect(moldura).toEqual({ rolou: 0, sobra: 0 });
});

test('o voto é secreto, pode ser trocado, e no fim da rodada as cartas viram', async ({ mesa }) => {
  const { ana, outros } = await jogar(mesa, { 'Falas por rodada': '1', Rodadas: '3' });
  await mesa.ate('escrita');
  await dizer(mesa, ana, 'sou a ana');
  await falar(mesa, outros);
  await mesa.ate('votacao');
  await expect(titulo(ana)).toHaveText('Quem é a IA');
  await expect(titulo(ana)).toBeFocused();
  await expect(votar(ana)).toHaveText('Votar');
  await expect(votar(ana)).toHaveAttribute('aria-disabled', 'true');

  const carta = (nome: string) => mensagens(ana).filter({ hasText: nome });
  const nomeDe = (cartas: Locator) => cartas.locator('strong').innerText();
  const daGente = await nomeDe(mensagens(ana).filter({ hasText: 'da pessoa 1' }));
  const daIa = await nomeDe(mensagens(ana).filter({ hasNotText: 'da pessoa' }));
  await carta(daGente).getByRole('radio').check();
  await votar(ana).click();
  await expect(votar(ana)).toHaveText('Voto registrado');
  await expect(ana.getByText(`Seu voto: ${daGente}. Ainda dá para trocar`)).toBeVisible();
  await carta(daIa).getByRole('radio').check();
  await expect(votar(ana)).toHaveText(`Trocar para ${daIa}`);
  await mesa.receber({ tipo: 'votar' }, () => votar(ana).click());
  await expect(votar(ana)).toHaveText('Voto registrado');

  await mesa.ate('revelacao');
  await expect(titulo(ana)).toHaveText(`${daIa} era a IA`);
  await expect(titulo(ana)).toBeFocused();
  await expect(carta(daIa).getByText('IA', { exact: true })).toBeVisible();
  await expect(carta(daIa).getByText('Seu voto')).toBeVisible();
  await expect(ana.getByText(/^Você achou a IA \(\+3\)/)).toBeVisible();
  // A IA também vota, e o voto dela em Ana vale como o dos outros.
  const pontos = 3 + (await votosNa(carta('Você')));
  await expect(ana.locator('.av-kpi')).toHaveText(`+${pontos}`);
  await ana.getByRole('button', { name: 'Continuar' }).click();
  await expect(ana.getByRole('button', { name: 'Esperando os outros' })).toBeVisible();

  await mesa.ate('escrita');
  await expect(ana.getByText('Rodada 2 de 3')).toBeVisible();
  const lateral = ana.getByRole('complementary', { name: 'Partida e ajuda' });
  await expect(lateral.locator('dl > div').filter({ hasText: 'Seus pontos' })).toContainText(
    String(pontos),
  );

  // A rodada que passou fica à mão, com a IA à frente.
  await ana.getByText('Rodadas passadas', { exact: true }).click();
  const passada = ana.getByRole('tabpanel');
  await expect(passada).toContainText(`${daIa} era a IA. Você votou em ${daIa}.`);
  await expect(passada.getByRole('listitem').first()).toContainText(daIa);
  await expect(passada.getByRole('listitem').filter({ hasText: 'sou a ana' })).toBeVisible();
});

test('passar pela IA rende pontos, com ou sem voto certo', async ({ mesa }) => {
  const { ana, outros } = await jogar(mesa, { 'Falas por rodada': '1' });
  const explicacao = ana.getByRole('region', { name: 'Seus pontos' }).locator('.apoio');
  await mesa.ate('escrita');
  await dizer(mesa, ana, 'sou a ana');
  await falar(mesa, outros);
  await mesa.ate('votacao');
  await votarem(mesa, outros, 1, (m) => m.includes('sou a ana'));
  await mesa.ate('revelacao');
  await expect(titulo(ana)).toHaveText(/ era a IA$/);
  const votos = await votosNa(mensagens(ana).filter({ hasText: 'Você' }));
  expect(votos).toBeGreaterThanOrEqual(2);
  await expect(explicacao).toHaveText(
    `Você não votou e levou ${votos} votos no lugar dela (+${votos})`,
  );
  await expect(ana.locator('.av-kpi')).toHaveText(`+${votos}`);

  await mesa.ate('escrita');
  await dizer(mesa, ana, 'sou a ana');
  await falar(mesa, outros);
  await mesa.ate('votacao');
  await mensagens(ana).filter({ hasText: 'da pessoa 1' }).getByRole('radio').check();
  await mesa.receber({ tipo: 'votar' }, () => votar(ana).click());
  await mesa.ate('revelacao');
  await expect(explicacao).toHaveText(/^Você não achou a IA/);
});

test('com surpresa dá para dizer que não há IA, e ela pode sentar no lugar de alguém', async ({
  mesa,
}) => {
  const { ana, outros } = await jogar(
    mesa,
    { 'Falas por rodada': '1', 'IAs na mesa': 'Surpresa', Rodadas: '7' },
    4,
  );
  const vistos = new Set<string>();
  for (let rodada = 1; rodada <= 7 && vistos.size < 3; rodada++) {
    await mesa.relogio.ate(
      () => mesa.partida?.rodada === rodada && mesa.partida.fase === 'escrita',
    );
    await expect(ana.getByText(`Rodada ${rodada} de 7`)).toBeVisible();
    // Quem dá o lugar à IA lê e vota, mas não escreve.
    if (await ana.getByText('Uma IA sentou no seu lugar').isVisible()) vistos.add('banco');
    else await dizer(mesa, ana, 'sou a ana');
    await falar(mesa, outros);
    await mesa.ate('votacao');
    await ana.getByRole('radio', { name: /Nenhuma IA/ }).check();
    await expect(votar(ana)).toHaveText('Votar em nenhuma IA');
    await mesa.receber({ tipo: 'votar', em: 'nenhuma' }, () => votar(ana).click());
    await mesa.ate('revelacao');
    await expect(titulo(ana)).toHaveText(/^Só tinha gente nesta rodada$|era a IA$|eram as IAs$/);
    vistos.add((await titulo(ana).innerText()).startsWith('Só') ? 'gente' : 'ia');
  }
  expect([...vistos].sort()).toEqual(['banco', 'gente', 'ia']);
});

test('na eliminação a IA gasta a vida extra, e quem sai continua votando', async ({ mesa }) => {
  const { ana, outros } = await jogar(
    mesa,
    { 'Falas por rodada': '1', Modo: 'Eliminação', Rodadas: '5' },
    4,
  );
  await expect(ana.getByText('A IA ainda tem uma vida extra')).toBeVisible();
  await mesa.ate('escrita');
  await dizer(mesa, ana, 'sou a ana');
  await falar(mesa, outros);
  await mesa.ate('votacao');
  await votarem(mesa, outros, 1, (m) => !/sou a ana|da pessoa/.test(m));
  await mesa.ate('revelacao');
  await expect(titulo(ana)).toHaveText(/ era a IA, e gastou a vida extra$/);
  await expect(ana.getByText('Ela continua na mesa, com outro nome')).toBeVisible();

  await mesa.ate('escrita');
  await expect(ana.getByText('A IA já gastou a vida extra')).toBeVisible();
  await dizer(mesa, ana, 'sou a ana');
  await falar(mesa, outros);
  await mesa.ate('votacao');
  await votarem(mesa, outros, 2, (m) => m.includes('sou a ana'));
  await mesa.ate('revelacao');
  await expect(titulo(ana)).toHaveText('A sala achou que a IA era você');
  await expect(ana.getByText('Você sai da mesa, e continua lendo e votando')).toBeVisible();

  await mesa.ate('escrita');
  await expect(ana.getByText('Você saiu da mesa')).toBeVisible();
  await expect(campo(ana)).toBeHidden();
  await falar(mesa, outros);
  await mesa.ate('votacao');
  await mensagens(ana).first().getByRole('radio').check();
  await votar(ana).click();
  await expect(votar(ana)).toHaveText('Voto registrado');
});

test('quem chega no meio assiste da plateia, e sai sem pergunta', async ({ mesa }) => {
  const { sala, ana, outros } = await jogar(mesa, { 'Falas por rodada': '1' });
  await mesa.ate('escrita');
  const caio = await mesa.abrir(`?sala=${sala}`);
  await caio.getByLabel('Seu apelido').fill('Caio');
  await caio.getByRole('button', { name: 'Entrar na sala' }).click();
  await expect(caio.getByText('Você está na plateia')).toBeVisible();
  await dizer(mesa, ana, 'sou a ana');
  await falar(mesa, outros);
  await mesa.ate('votacao');
  await expect(titulo(caio)).toHaveText('A sala está votando');
  await expect(caio.getByRole('radio')).toHaveCount(0);
  await expect(mensagens(caio)).toHaveCount(4);
  await caio.getByRole('button', { name: 'Sair da sala' }).click();
  await expect(caio.getByRole('heading', { name: `Convite para a sala ${sala}` })).toBeVisible();
});

test('quem manda apaga uma mensagem ou tira alguém, sem saber quem é', async ({ mesa }) => {
  const { ana, outros } = await jogar(mesa);
  await mesa.ate('escrita');
  await dizer(mesa, ana, 'sou a ana');
  await falar(mesa, outros);
  await mesa.ate('leitura');
  const alvo = mensagens(ana).filter({ hasText: 'da pessoa 1' });
  const nome = await alvo.locator('strong').innerText();
  const abrir = ana.getByRole('button', { name: `Apagar mensagem de ${nome} ou tirar da sala` });
  await abrir.click();
  const janela = ana.getByRole('dialog', { name: `Mensagens de ${nome}` });
  await expect(janela).toBeVisible();
  await ana.keyboard.press('Escape');
  await expect(janela).toBeHidden();
  await expect(abrir).toBeFocused();

  await abrir.click();
  const apagar = janela.getByRole('button', { name: 'Apagar', exact: true });
  await apagar.click();
  await expect(janela).toContainText('mensagem apagada por quem comanda a sala');
  await expect(apagar).toHaveCount(0);
  // Some também do que ficou guardado para o leitor de tela.
  await expect(ana.locator('[role=log]')).toContainText(`${nome}: mensagem apagada`);
  await expect(ana.locator('[role=log]')).not.toContainText('da pessoa 1');
  await janela.getByRole('button', { name: 'Tirar da sala' }).click();
  await expect(janela).toBeHidden();
  await outros[0].tipo('fora');

  // A dela também se apaga, mas ninguém se tira da própria sala.
  await ana.getByRole('button', { name: 'Apagar mensagem sua' }).click();
  const minha = ana.getByRole('dialog', { name: 'Suas mensagens' });
  await expect(minha.getByRole('button')).toHaveText(['Apagar', 'Fechar']);
  await minha.getByRole('button', { name: 'Fechar' }).click();
  await expect(ana.getByRole('dialog')).toHaveCount(0);
});

test('sair ou encerrar no meio pede confirmação, e desistir não muda nada', async ({ mesa }) => {
  const { ana, outros } = await jogar(mesa);
  await mesa.ate('escrita');
  const janela = ana.getByRole('dialog');
  const lateral = ana.getByRole('complementary');
  const sair = lateral.getByRole('button', { name: 'Sair da partida' });
  await sair.click();
  await expect(janela).toContainText('Sair da partida?');
  await janela.getByRole('button', { name: 'Continuar jogando' }).click();
  await expect(janela).toBeHidden();
  await expect(sair).toBeFocused();
  await expect(campo(ana)).toBeEditable();

  await lateral.getByRole('button', { name: 'Encerrar partida' }).click();
  await expect(janela).toContainText('Todos vão para o placar');
  await janela.getByRole('button', { name: 'Encerrar partida' }).click();
  await expect(ana.getByRole('button', { name: 'Voltar à sala' })).toBeVisible();
  await outros[0].ate((r) => r.some((m) => m.tipo === 'sala' && m.partida?.fase === 'fim'));

  await ana.getByRole('button', { name: 'Jogar de novo' }).click();
  await sair.click();
  await janela.getByRole('button', { name: 'Sair da partida' }).click();
  await expect(ana.getByLabel('Seu apelido')).toBeVisible();
});

test('quem volta no meio de uma rodada vota só na próxima', async ({ mesa }) => {
  const { ana, outros } = await jogar(mesa, { 'Falas por rodada': '1' }, 3);
  await mesa.ate('revelacao');
  mesa.foraDoAr = true;
  mesa.conexoes[0].terminate();
  await expect(ana.getByText('Conexão perdida')).toBeVisible();
  await mesa.relogio.ate(() => mesa.partida?.rodada === 2 && mesa.partida.fase === 'escrita');
  mesa.foraDoAr = false;
  await expect(ana.getByText('Você volta a jogar na próxima rodada')).toBeVisible();
  await falar(mesa, outros);
  await mesa.ate('votacao');
  await expect(titulo(ana)).toHaveText('A sala está votando');
  await expect(
    ana.getByText('Você chegou depois do começo e vota na próxima rodada'),
  ).toBeVisible();
  await mesa.relogio.ate(() => mesa.partida?.rodada === 3 && mesa.partida.fase === 'escrita');
  await expect(campo(ana)).toBeEditable();
});

test('quem manda tranca a sala durante a partida', async ({ mesa }) => {
  const { ana, sala } = await jogar(mesa);
  await mesa.receber({ tipo: 'trancar', trancada: true }, () =>
    ana.getByRole('switch', { name: 'Trancar a sala' }).check(),
  );
  const beto = await mesa.abrir(`?sala=${sala}`);
  await beto.getByLabel('Seu apelido').fill('Beto');
  await beto.getByRole('button', { name: 'Entrar na sala' }).click();
  await expect(beto.getByText(/Esta sala está trancada/)).toBeVisible();
});
