// A tela inicial: abrir sala, entrar em uma, e o que ela conta a quem volta.
import { FUNDOS } from '../../app/tema.ts';
import { limparCodigo } from '../../jogo/texto.ts';
import { expect, test } from './mesa.ts';
import type { Page } from 'playwright/test';

const nome = (aba: Page) => aba.getByLabel('Seu apelido');
const codigo = (aba: Page) => aba.getByLabel('Código da sala');
const botao = (aba: Page, texto: string) => aba.getByRole('button', { name: texto, exact: true });
const naSala = (aba: Page) => aba.getByRole('heading', { name: /^Sala [A-Z]{5}$/ });

test('sem apelido, o erro aparece no campo, que recebe o foco, e dá para tentar de novo', async ({
  mesa,
}) => {
  const aba = await mesa.abrir();
  await expect(nome(aba)).toHaveAccessibleDescription('Só aparece antes e depois da partida');
  await botao(aba, 'Criar sala').click();
  await expect(nome(aba)).toHaveAccessibleDescription('Escreva um nome para entrar.');
  await expect(nome(aba)).toHaveAttribute('aria-invalid', 'true');
  await expect(nome(aba)).toBeFocused();
  await nome(aba).fill('IA');
  await nome(aba).press('Enter');
  await expect(nome(aba)).toHaveAccessibleDescription(/“IA” é como o placar chama a IA/);
  await nome(aba).fill('Ana');
  await nome(aba).press('Enter');
  await expect(naSala(aba)).toBeFocused();
});

test('o campo do código entende o convite inteiro, espaços e minúsculas', async ({ mesa }) => {
  const aba = await mesa.abrir();
  for (const colado of ['https://jogo.exemplo.org/?sala=bcdfg', ' b c-d f g ', 'BCDFGHJ']) {
    await codigo(aba).fill(colado);
    await expect(codigo(aba)).toHaveValue('BCDFG');
  }
  // Só sobrou o mesmo código: o campo muda mesmo assim.
  await codigo(aba).press('End');
  await codigo(aba).pressSequentially('9');
  await expect(codigo(aba)).toHaveValue('BCDFG');
});

test('o convite já traz o código, e leva à sala de quem chamou', async ({ mesa }) => {
  const ana = await mesa.abrir();
  const sala = await mesa.abrirSala(ana, 'Ana');
  expect(new URL(ana.url()).search).toBe(`?sala=${sala}`);

  const beto = await mesa.abrir(`?sala=${sala.toLowerCase()}`);
  await expect(beto.getByRole('heading', { name: `Convite para a sala ${sala}` })).toBeVisible();
  await expect(codigo(beto)).toHaveValue(sala);
  await nome(beto).fill('Beto');
  await nome(beto).press('Enter');
  await expect(naSala(beto)).toBeVisible();
  await expect(ana.getByRole('listitem').filter({ hasText: 'Beto' })).toBeVisible();
});

test('quem recebeu um convite também pode abrir outra sala', async ({ mesa }) => {
  const aba = await mesa.abrir('?sala=BCDFG');
  await nome(aba).fill('Ana');
  await botao(aba, 'Criar outra sala').click();
  await expect(naSala(aba)).toBeVisible();
  await expect(aba).not.toHaveURL(/BCDFG/);
});

test('sala que não existe, trancada ou cheia é explicada no campo do código', async ({ mesa }) => {
  const ana = await mesa.abrir();
  const sala = await mesa.abrirSala(ana, 'Ana');
  const beto = await mesa.abrir();
  await nome(beto).fill('Beto');
  const tentar = async (qual: string, explicacao: RegExp) => {
    await codigo(beto).fill(qual);
    await botao(beto, 'Entrar na sala').click();
    await expect(codigo(beto)).toHaveAccessibleDescription(explicacao);
    await expect(codigo(beto)).toBeFocused();
  };

  await tentar('ZZZZZ', /^Não há sala aberta com esse código/);
  await mesa.receber({ tipo: 'trancar', trancada: true }, () =>
    ana.getByRole('switch', { name: 'Trancar a sala' }).check(),
  );
  await tentar(sala, /^Esta sala está trancada/);
  await mesa.receber({ tipo: 'trancar', trancada: false }, () =>
    ana.getByRole('switch', { name: 'Trancar a sala' }).uncheck(),
  );
  for (let i = 1; i < 10; i++) await mesa.sentar(sala, `Pessoa ${i}`);
  await tentar(sala, /^Esta sala já tem 10 jogadores/);
});

test.describe('num servidor com senha', () => {
  test.use({ ambiente: { SENHA_SALAS: 'abre' } });

  test('a senha só é pedida a quem abre sala, e o campo dela chega com o foco', async ({
    mesa,
  }) => {
    const aba = await mesa.abrir();
    const senha = aba.getByLabel('Senha para abrir sala');
    await nome(aba).fill('Ana');
    await expect(senha).toBeHidden();
    await botao(aba, 'Criar sala').click();
    await expect(senha).toBeFocused();
    await expect(senha).toHaveAccessibleDescription(/pede uma senha/);
    await senha.fill('errada');
    await senha.press('Enter');
    await expect(senha).toHaveAccessibleDescription(/A senha não é essa/);
    await expect(senha).toHaveValue('errada');
    await senha.fill('abre');
    await senha.press('Enter');
    await expect(naSala(aba)).toBeVisible();

    const convite = new URL(aba.url()).search;
    const beto = await mesa.abrir(convite);
    await nome(beto).fill('Beto');
    await botao(beto, 'Entrar na sala').click();
    await expect(naSala(beto)).toBeVisible();
  });
});

test.describe('num servidor cheio', () => {
  test.use({ ambiente: { MAX_SALAS: '1' } });

  test('a recusa que não é de um campo aparece no alto, e o botão volta a servir', async ({
    mesa,
  }) => {
    const ana = await mesa.abrir();
    await mesa.abrirSala(ana, 'Ana');
    const beto = await mesa.abrir();
    await nome(beto).fill('Beto');
    await botao(beto, 'Criar sala').click();
    await expect(beto.getByRole('alert')).toContainText('todas as salas ocupadas');
    await mesa.receber({ tipo: 'sair' }, () =>
      ana.getByRole('button', { name: 'Sair da sala' }).click(),
    );
    // A sala vazia ainda espera um pouco por quem volte.
    await mesa.andar(121_000);
    await botao(beto, 'Criar sala').click();
    await expect(naSala(beto)).toBeVisible();
  });
});

test('treinar sozinho começa na hora: três rodadas, com quatro simulados e a IA', async ({
  mesa,
}) => {
  const aba = await mesa.abrir();
  await botao(aba, 'Treinar sozinho').click();
  await expect(nome(aba)).toHaveAccessibleDescription('Escreva um nome para entrar.');
  await nome(aba).fill('Ana');
  await botao(aba, 'Treinar sozinho').click();
  await expect(aba.getByText('Rodada 1 de 3')).toBeVisible();
  await expect(aba.locator('.mesa__gente > li')).toHaveCount(6);
  // Os simulados e a IA jogam sozinhos: basta a pessoa terminar.
  await mesa.ate('escrita');
  await aba.getByRole('textbox', { name: 'Sua mensagem' }).fill('oi');
  await mesa.receber({ tipo: 'terminar' }, () => aba.keyboard.press('Enter'));
  await mesa.ate('votacao');
  await expect(aba.getByRole('radio')).toHaveCount(5);
});

test('quem volta sem ter pedido fica sabendo por quê', async ({ mesa }) => {
  const ana = await mesa.abrir();
  const sala = await mesa.abrirSala(ana, 'Ana');
  const entrar = async () => {
    const aba = await mesa.abrir(`?sala=${sala}`);
    await nome(aba).fill('Beto');
    await botao(aba, 'Entrar na sala').click();
    await naSala(aba).waitFor();
    return aba;
  };
  const aviso = (aba: Page) => aba.getByRole('status').filter({ has: aba.locator('strong') });

  const removido = await entrar();
  await ana.getByRole('button', { name: 'Tirar Beto da sala' }).click();
  await expect(aviso(removido)).toContainText('Você não está mais na sala');
  // O leitor de tela recomeça do alto da página, onde está a explicação.
  await expect(removido.getByRole('heading', { level: 1 })).toBeFocused();

  const saiu = await entrar();
  await saiu.getByRole('button', { name: 'Sair da sala' }).click();
  // Quem saiu porque quis pode voltar pelo mesmo convite, e não precisa de explicação.
  await expect(saiu.getByRole('heading', { name: `Convite para a sala ${sala}` })).toBeVisible();
  await expect(aviso(saiu)).toBeHidden();

  const esquecido = await entrar();
  await esquecido.route('**/*', (rota) => rota.abort());
  mesa.conexoes.at(-1)?.terminate();
  await mesa.andar(0);
  await expect(ana.getByRole('listitem').filter({ hasText: 'Beto' })).toContainText('Sem conexão');
  await mesa.andar(91_000);
  await esquecido.unroute('**/*');
  await expect(aviso(esquecido)).toContainText('A sala não esperou por você');
  // Ela ainda está aberta, e o código já vem preenchido.
  await expect(esquecido.getByLabel('Código da sala')).toHaveValue(sala);

  mesa.desligar().catch(() => {});
  await expect(aviso(ana)).toContainText('O servidor reiniciou');
});

test('o apelido e o tema ficam para a próxima visita', async ({ mesa }) => {
  const aba = await mesa.abrir();
  const raiz = aba.locator('html');
  const barra = aba.locator('meta[name="theme-color"]');
  await expect(raiz).not.toHaveAttribute('data-theme', 'claro');
  await expect(barra).toHaveAttribute('content', FUNDOS.escuro);
  await botao(aba, 'Usar tema claro').click();
  await expect(raiz).toHaveAttribute('data-theme', 'claro');
  await expect(barra).toHaveAttribute('content', FUNDOS.claro);
  await mesa.abrirSala(aba, 'Ana');
  await aba.getByRole('button', { name: 'Sair da sala' }).click();
  await botao(aba, 'Criar sala').waitFor();
  await aba.reload();
  await expect(nome(aba)).toHaveValue('Ana');
  await expect(raiz).toHaveAttribute('data-theme', 'claro');
  await expect(barra).toHaveAttribute('content', FUNDOS.claro);
  await botao(aba, 'Usar tema escuro').click();
  await expect(raiz).toHaveAttribute('data-theme', 'escuro');
});

test('com a memória do navegador bloqueada, o jogo só esquece ao fechar', async ({ mesa }) => {
  const aba = await mesa.abrir();
  await aba.addInitScript(() => {
    for (const qual of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, qual, {
        get() {
          throw new DOMException('bloqueado', 'SecurityError');
        },
      });
    }
  });
  await aba.reload();
  await botao(aba, 'Usar tema claro').click();
  const sala = await mesa.abrirSala(aba, 'Ana');
  expect(limparCodigo(sala)).toBe(sala);
  await expect(aba.getByRole('listitem').filter({ hasText: 'Ana' })).toBeVisible();
  await botao(aba, 'Sair da sala').click();
  await expect(nome(aba)).toHaveValue('Ana');
  await aba.reload();
  await expect(nome(aba)).toHaveValue('');
});

test('a tela explica o jogo e quanto vale cada ponto', async ({ mesa }) => {
  const aba = await mesa.abrir();
  for (const passo of ['Fuja do stream', 'Passe pela IA', 'Ache a IA']) {
    await expect(aba.getByRole('heading', { name: passo })).toBeVisible();
  }
  const valores = aba.getByRole('region', { name: 'Como se joga' }).locator('dl');
  await expect(valores).toContainText('+3 a +5');
});
