import assert from 'node:assert/strict';
import test from 'node:test';
import { WebSocket } from 'ws';
import { RelogioFalso } from '../jogo/relogio.ts';
import { lerConfig } from '../servidor/config.ts';
import { enderecoDaPagina, enderecoDe, origemAceita } from '../servidor/endereco.ts';
import { subir } from '../servidor/index.ts';
import { Limites } from '../servidor/limites.ts';
import { mesmaSenha } from '../servidor/senha.ts';
import { existe, ligar } from './apoio.ts';
import type { IncomingHttpHeaders } from 'node:http';
import type { MensagemCliente } from '../jogo/tipos.ts';

const pedido = (remoteAddress: string | undefined, headers: IncomingHttpHeaders = {}) => ({
  socket: { remoteAddress },
  headers,
});

test('o endereço de quem chega: só se acredita no que um proxy de confiança anotou', () => {
  const casos: [
    direto: string | undefined,
    repassado: string | undefined,
    proxies: number,
    esperado: string | null,
    caso: string,
  ][] = [
    ['203.0.113.7', undefined, 1, '203.0.113.7', 'direto da internet'],
    ['::ffff:203.0.113.7', undefined, 1, '203.0.113.7', 'IPv4 dentro de IPv6'],
    ['203.0.113.7', '198.51.100.1', 1, '203.0.113.7', 'da internet, o cabeçalho é invenção'],
    ['172.18.0.1', '198.51.100.1', 1, '198.51.100.1', 'proxy na rede do contêiner'],
    ['127.0.0.1', '6.6.6.6, 198.51.100.1', 1, '198.51.100.1', 'o começo da lista é de quem quiser'],
    [
      '127.0.0.1',
      '6.6.6.6, 198.51.100.1, 203.0.113.9',
      2,
      '198.51.100.1',
      'CDN na frente do proxy',
    ],
    ['127.0.0.1', '198.51.100.1, 10.0.0.4', 1, '198.51.100.1', 'passagem interna não é a origem'],
    ['127.0.0.1', '198.51.100.1:5511', 1, '198.51.100.1', 'com porta'],
    ['10.0.0.1', '198.51.100.1', 0, null, 'sem proxy de confiança'],
    ['172.18.0.1', undefined, 1, null, 'a ponte do Docker no lugar de todo mundo'],
    ['127.0.0.1', 'lixo', 1, null, 'cabeçalho ilegível'],
    ['2001:db8:1:2:aaaa::1', undefined, 1, '2001:db8:1:2::/64', 'IPv6 vale pela faixa'],
    ['2001:db8:1:2::ffff', undefined, 1, '2001:db8:1:2::/64', 'outro da mesma casa'],
    ['2001:db8::', undefined, 1, '2001:db8:0:0::/64', 'IPv6 abreviado no fim'],
    ['::2', undefined, 1, '0:0:0:0::/64', 'IPv6 abreviado no começo'],
    [undefined, undefined, 1, null, 'conexão que já caiu'],
  ];
  for (const [direto, repassado, proxies, esperado, caso] of casos) {
    const cabecalhos = repassado ? { 'x-forwarded-for': repassado } : {};
    assert.equal(enderecoDe(pedido(direto, cabecalhos), proxies), esperado, caso);
  }
});

test('só a página do jogo abre conexão', () => {
  const aceita = (
    origin: string | undefined,
    extra: IncomingHttpHeaders = {},
    publico: string | null = null,
  ) => origemAceita(pedido('127.0.0.1', { host: 'jogo.exemplo.org', origin, ...extra }), publico);
  assert.equal(aceita('https://jogo.exemplo.org'), true);
  assert.equal(aceita(undefined), true, 'quem não é navegador não manda Origin');
  for (const alheia of ['https://outro.org', 'null', 'https://jogo.exemplo.org.outro.org', 'x']) {
    assert.equal(aceita(alheia), false, alheia);
  }
  assert.equal(
    aceita('https://jogo.com', { 'x-forwarded-host': 'jogo.com' }),
    true,
    'proxy que troca o Host',
  );
  assert.equal(aceita('https://jogo.com', {}, 'https://jogo.com/turing'), true, 'ENDERECO_PUBLICO');
});

test('o endereço da página não deixa ninguém escrever no HTML', () => {
  const de = (headers: IncomingHttpHeaders, publico: string | null = null) =>
    enderecoDaPagina(pedido('127.0.0.1', headers), publico);
  assert.equal(de({ host: 'localhost:3000' }), 'http://localhost:3000');
  assert.equal(
    de({ host: 'x', 'x-forwarded-host': 'jogo.org', 'x-forwarded-proto': 'https' }),
    'https://jogo.org',
  );
  assert.equal(de({ host: '"><script>alert(1)</script>' }), '');
  assert.equal(de({}), '', 'pedido sem dizer a quem');
  assert.equal(de({ host: 'qualquer' }, 'https://jogo.org'), 'https://jogo.org');
});

test('cada endereço tem um teto de salas, que volta quando uma fecha', () => {
  const limites = new Limites({ salasPorEndereco: 2, relogio: new RelogioFalso() });
  const fechar = existe(limites.ocuparSala('a'));
  assert.ok(limites.ocuparSala('a'));
  assert.equal(limites.ocuparSala('a'), null);
  assert.ok(limites.ocuparSala('b'), 'um endereço não gasta o do outro');
  fechar();
  assert.ok(limites.ocuparSala('a'));
  for (let i = 0; i < 10; i++)
    assert.ok(limites.ocuparSala(null), 'sem saber quem é, não se limita');
  const semLimite = new Limites({ salasPorEndereco: 0, relogio: new RelogioFalso() });
  for (let i = 0; i < 300; i++)
    assert.ok(semLimite.ocuparSala('a') && semLimite.ocuparConexao('a'));
});

test('errar demais bloqueia por um tempo, e só quem errou', async () => {
  const relogio = new RelogioFalso();
  const limites = new Limites({ salasPorEndereco: 2, relogio });
  const [uma, outra] = [{}, {}];
  for (let i = 0; i < 20; i++) {
    assert.equal(limites.bloqueado('a', uma), false);
    limites.errou('a', uma);
  }
  assert.equal(limites.bloqueado('a', outra), true, 'abrir outra conexão não zera a conta');
  assert.equal(limites.bloqueado('b', uma), false);
  await relogio.avancar(10 * 60_000);
  assert.equal(limites.bloqueado('a', uma), false);
  // Sem endereço, a conta é da conexão.
  for (let i = 0; i < 20; i++) limites.errou(null, uma);
  assert.deepEqual([limites.bloqueado(null, uma), limites.bloqueado(null, outra)], [true, false]);
});

test('a senha é comparada inteira', () => {
  assert.equal(mesmaSenha('abacate', 'abacate'), true);
  for (const errada of ['abacat', 'abacate ', 'Abacate', '', undefined, 42, ['abacate']]) {
    assert.equal(mesmaSenha(errada, 'abacate'), false, String(errada));
  }
});

test('no servidor: senha para abrir sala, teto por endereço, tentativas e origem', async () => {
  const avisos: string[] = [];
  const servidor = await subir(
    lerConfig({
      PORT: '0',
      MODELO_IA: 'nenhum',
      PASTA_DADOS: 'nenhuma',
      SENHA_SALAS: 'abacate',
      MAX_SALAS_POR_ENDERECO: '2',
    }),
    { avisar: (t) => avisos.push(t) },
  );
  const { porta } = servidor;
  const de = (ip: string) => ({ 'x-forwarded-for': ip });
  const pedir = async (msg: MensagemCliente, ip: string) =>
    (await ligar(porta, msg, de(ip))).resposta();
  try {
    // Senha: pede, confere, e entrar numa sala que existe não precisa dela.
    assert.equal((await pedir({ tipo: 'criar', nome: 'Ana' }, '198.51.100.1')).codigo, 'senha');
    assert.equal(
      (await pedir({ tipo: 'treinar', nome: 'Ana', senha: 'x' }, '198.51.100.1')).codigo,
      'senha',
    );
    const criar = { tipo: 'criar', nome: 'Ana', senha: 'abacate' } as const;
    const ana = await pedir(criar, '198.51.100.1');
    assert.ok(ana.tipo === 'ficha');
    assert.equal(
      (await pedir({ tipo: 'entrar', nome: 'Beto', codigo: ana.codigo }, '198.51.100.2')).tipo,
      'ficha',
    );

    // Teto de salas por endereço.
    assert.equal((await pedir(criar, '198.51.100.1')).tipo, 'ficha');
    assert.equal((await pedir(criar, '198.51.100.1')).codigo, 'salas-demais');
    assert.equal((await pedir(criar, '198.51.100.9')).tipo, 'ficha');

    // Chutar códigos para de funcionar, mas quem tem lugar volta a ele.
    const chute = await ligar(porta, null, de('198.51.100.2'));
    for (let i = 0; i < 25; i++) chute.mandar({ tipo: 'entrar', nome: 'X', codigo: 'ZZZZZ' });
    const recusas = () => chute.recebidas.flatMap((m) => (m.tipo === 'erro' ? [m.codigo] : []));
    await chute.ate(() => recusas().includes('tentativas'));
    assert.equal(recusas().filter((codigo) => codigo === 'sala-inexistente').length, 20);
    assert.equal(
      (await pedir({ tipo: 'entrar', nome: 'X', codigo: ana.codigo }, '198.51.100.2')).codigo,
      'tentativas',
    );
    const beto = await ligar(
      porta,
      { tipo: 'entrar', nome: '', codigo: ana.codigo, ficha: ana.ficha },
      de('198.51.100.2'),
    );
    assert.equal((await beto.resposta()).tipo, 'ficha');

    // Um site alheio não joga pelo navegador de quem o visita.
    const estado = (origin: string, caminho = '/ws', ip = '198.51.100.3') =>
      new Promise<number | undefined>((ok) => {
        const headers = { origin, ...de(ip) };
        const ws = new WebSocket(`ws://127.0.0.1:${porta}${caminho}`, { headers });
        ws.on('open', () => {
          ok(101);
          ws.close();
        });
        ws.on('unexpected-response', (_, res) => ok(res.statusCode));
        ws.on('error', () => {});
      });
    assert.equal(await estado(`http://127.0.0.1:${porta}`), 101);
    assert.equal(await estado('https://outro.exemplo'), 403);
    assert.equal(await estado('https://outro.exemplo'), 403);
    assert.equal(await estado(`http://127.0.0.1:${porta}`, '/outro-caminho'), 404);
    assert.equal(
      avisos.filter((a) => a.includes('ENDERECO_PUBLICO=https://outro.exemplo')).length,
      1,
    );

    // Nem abre conexão sem parar. Quem está em outro endereço não paga por isso.
    const casa = '198.51.100.4';
    await Promise.all(Array.from({ length: 120 }, () => ligar(porta, null, de(casa))));
    const pagina = `http://127.0.0.1:${porta}`;
    assert.equal(await estado(pagina, '/ws', casa), 429);
    assert.equal(await estado(pagina), 101);
  } finally {
    await servidor.desligar();
  }
});
