import assert from 'node:assert/strict';
import { request } from 'node:http';
import { connect } from 'node:net';
import test, { after, before } from 'node:test';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { lerConfig } from '../servidor/config.ts';
import { subir } from '../servidor/index.ts';
import { existe, ligar as ligarEm, relogioRapido } from './apoio.ts';
import type { IncomingHttpHeaders, OutgoingHttpHeaders } from 'node:http';
import type { MensagemCliente, VistaPartida } from '../jogo/tipos.ts';
import type { DoTipo, Ligacao } from './apoio.ts';

const CONFIG = lerConfig({
  PORT: '0',
  MODELO_IA: 'nenhum',
  PASTA_DADOS: 'nenhuma',
  SENHA_ADMIN: 'segredo',
  MAX_SALAS: '4',
});

let servidor: Awaited<ReturnType<typeof subir>>;
let base: string;

before(async () => {
  servidor = await subir(CONFIG, { avisar: () => {} });
  base = `127.0.0.1:${servidor.porta}`;
});
after(() => servidor.desligar());

const ligar = (primeira?: MensagemCliente) => ligarEm(servidor.porta, primeira);
const cabecalho = ({ headers }: Response, nome: string) => existe(headers.get(nome), nome);

/** O que a página pede, na ordem em que aparece nela. */
async function pedidosDaPagina() {
  const pagina = await (await fetch(`http://${base}/`)).text();
  return [...pagina.matchAll(/<(?:link|script)\b[^>]*?(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
}
const programa = async () => existe((await pedidosDaPagina()).find((p) => p.endsWith('.js')));

test('serve a página e os módulos, com cabeçalhos de segurança', async () => {
  const pagina = await fetch(`http://${base}/`);
  assert.equal(pagina.status, 200);
  assert.match(cabecalho(pagina, 'content-type'), /text\/html/);
  assert.match(cabecalho(pagina, 'content-security-policy'), /default-src 'self'/);
  const endereco = `http://${base}/${await programa()}`;
  const modulo = await fetch(endereco);
  assert.equal(modulo.status, 200);
  assert.match(cabecalho(modulo, 'content-type'), /javascript/);
  const deNovo = await fetch(endereco, {
    headers: { 'if-none-match': cabecalho(modulo, 'etag') },
  });
  assert.equal(deNovo.status, 304);
  assert.equal((await fetch(`http://${base}/`, { method: 'POST' })).status, 405);
});

test('texto vai comprimido para quem aceita, e igual ao original', async () => {
  // O fetch descomprime sozinho e não conta o tamanho: aqui se olha o que passou na rede.
  const caminho = await programa();
  const pedir = (headers: OutgoingHttpHeaders) =>
    new Promise<{ cabecalhos: IncomingHttpHeaders; corpo: Buffer }>((ok, erro) => {
      request(`http://${base}/${caminho}`, { headers }, (res) => {
        const partes: Buffer[] = [];
        res.on('data', (d) => partes.push(d));
        res.on('end', () => ok({ cabecalhos: res.headers, corpo: Buffer.concat(partes) }));
      })
        .on('error', erro)
        .end();
    });
  const inteiro = await pedir({});
  assert.equal(inteiro.cabecalhos['content-encoding'], undefined);
  for (const [aceita, usada, abrir] of [
    ['gzip, deflate', 'gzip', gunzipSync],
    ['gzip, deflate, br, zstd', 'br', brotliDecompressSync],
  ] as const) {
    const menor = await pedir({ 'accept-encoding': aceita });
    assert.equal(menor.cabecalhos['content-encoding'], usada);
    assert.equal(menor.cabecalhos.vary, 'Accept-Encoding');
    assert.ok(menor.corpo.length < inteiro.corpo.length / 2);
    assert.deepEqual(abrir(menor.corpo), inteiro.corpo);
    assert.equal(menor.cabecalhos.etag, inteiro.cabecalhos.etag);
  }
});

test('o convite chega com prévia: nome da sala, endereço completo e imagem', async () => {
  const marcas = async (caminho: string): Promise<Record<string, string>> => {
    const pagina = await (await fetch(`http://${base}${caminho}`)).text();
    assert.doesNotMatch(pagina, /\{\{\w+\}\}/, 'sobrou marca por preencher');
    const achadas = pagina.matchAll(/property="og:([\w:]+)"\s+content="([^"]*)"/g);
    return Object.fromEntries([...achadas].map(([, nome, valor]) => [nome, valor]));
  };
  const inicio = await marcas('/');
  assert.equal(inicio.title, 'Turing &amp; Turning');
  assert.equal(inicio.url, `http://${base}/`);
  const convite = await marcas('/?sala=bcdfg&outra=1');
  assert.equal(convite.title, 'Entre na sala BCDFG do Turing &amp; Turning');
  assert.equal(convite.url, `http://${base}/?sala=BCDFG`);
  assert.equal((await marcas('/?sala=%22%3E%3Cb%3E')).url, `http://${base}/`);

  const imagem = await fetch(convite.image);
  assert.equal(imagem.headers.get('content-type'), 'image/png');
  const png = Buffer.from(await imagem.arrayBuffer());
  assert.ok(png.length < 300_000, 'os apps de mensagem ignoram imagem pesada');
  // Num PNG, a largura e a altura ficam sempre no mesmo lugar.
  const medidas = [png.readUInt32BE(16), png.readUInt32BE(20)].map(String);
  assert.deepEqual(medidas, [convite['image:width'], convite['image:height']]);
});

test('a página se basta: fontes e estilos vêm do próprio servidor', async () => {
  const pedidos = await pedidosDaPagina();
  assert.ok(pedidos.length >= 5);
  for (const pedido of pedidos) assert.doesNotMatch(pedido, /^(\w+:|\/\/)/, pedido);

  const fontes = new Set<string>();
  for (const folha of pedidos.filter((p) => p.endsWith('.css'))) {
    const estilo = await (await fetch(`http://${base}/${folha}`)).text();
    for (const [, , url] of estilo.matchAll(/url\((['"]?)([^)]+?)\1\)/g)) {
      if (url.startsWith('data:')) continue;
      assert.match(url, /^\.\/[\w-]+\.woff2$/);
      fontes.add(new URL(url, `http://${base}/${folha}`).href);
    }
  }
  assert.equal(fontes.size, 5);
  for (const fonte of fontes) {
    const resposta = await fetch(fonte);
    assert.equal(resposta.status, 200, fonte);
    assert.equal(cabecalho(resposta, 'content-type'), 'font/woff2');
    const guardar = cabecalho(resposta, 'cache-control');
    assert.match(guardar, /max-age=\d{6}/, 'a fonte não é pedida a cada visita');
  }
});

test('nada fora da pasta pública é servido', async () => {
  const fora = [
    '/package.json',
    '/.env',
    '/servidor/index.ts',
    '/servidor.js',
    '/ativos/../../servidor.js',
    '/ativos/..%2f..%2fservidor.js',
    '/ativos/%2e%2e/%2e%2e/servidor.js',
    '/ativos/',
    '/ativos',
    '/__proto__/x.js',
    '/constructor',
    `/${await programa()}.map`,
    `/${await programa()}.br`,
  ];
  for (const caminho of fora) {
    assert.equal((await fetch(`http://${base}${caminho}`)).status, 404, caminho);
  }
  // O fetch arruma os ".." antes de mandar. Quem quer fugir da pasta não arruma.
  const cru = (caminho: string) =>
    new Promise<string>((ok, erro) => {
      const linha = connect(servidor.porta, '127.0.0.1', () =>
        linha.end(`GET ${caminho} HTTP/1.1\r\nHost: ${base}\r\nConnection: close\r\n\r\n`),
      );
      let resposta = '';
      linha.on('data', (d) => (resposta += d));
      linha.on('end', () => ok(resposta.slice(9, 12))).on('error', erro);
    });
  for (const fuga of ['/../servidor.js', '/ativos/../../servidor.js', '/../../package.json']) {
    assert.equal(await cru(fuga), '404', fuga);
  }
  assert.equal((await fetch(`http://${base}/%E0%A4%A`)).status, 400);
});

test('/saude diz que está de pé, e os números só a quem tem a senha', async () => {
  const saude = async (authorization?: string) =>
    (
      await fetch(`http://${base}/saude`, { headers: authorization ? { authorization } : {} })
    ).json();
  assert.deepEqual(await saude(), { ok: true });
  assert.deepEqual(await saude('Bearer errada'), { ok: true });
  const numeros = await saude('Bearer segredo');
  assert.equal(numeros.ia.modelo, null);
  for (const chave of ['salas', 'partidas', 'pessoas', 'conexoes']) {
    assert.equal(typeof numeros[chave], 'number', chave);
  }
});

test('duas pessoas se encontram pelo código', async () => {
  const ana = await ligar({ tipo: 'criar', nome: 'Ana' });
  const { codigo } = await ana.tipo('ficha');
  assert.match(codigo, /^[B-DF-HJ-NP-TV-Z]{5}$/);
  // Vale digitar em minúsculas e vale colar o convite inteiro.
  const caio = await ligar({
    tipo: 'entrar',
    nome: 'Caio',
    codigo: `https://jogo.org/?sala=${codigo}`,
  });
  await caio.tipo('sala');
  caio.mandar({ tipo: 'sair' });
  await caio.tipo('fora');
  const beto = await ligar({ tipo: 'entrar', nome: 'Beto', codigo: codigo.toLowerCase() });
  await beto.tipo('sala');
  const vista = await ana.ate((r) =>
    r.findLast(
      (m): m is DoTipo<'sala'> =>
        m.tipo === 'sala' && m.sala.jogadores.some((j) => j.nome === 'Beto'),
    ),
  );
  assert.deepEqual(
    vista.sala.jogadores.map((j) => j.nome),
    ['Ana', 'Beto'],
  );
  beto.mandar({ tipo: 'iniciar' });
  assert.equal((await beto.tipo('erro')).codigo, 'anfitriao');
  beto.mandar({ tipo: 'sair' });
  assert.equal((await beto.tipo('fora')).motivo, 'saiu');
  ana.ws.close();
  beto.ws.close();
});

test('código errado e nome vazio são explicados, e dá para tentar de novo', async () => {
  const c = await ligar({ tipo: 'entrar', nome: 'Ana', codigo: 'ZZZZZ' });
  assert.equal((await c.tipo('erro')).codigo, 'sala-inexistente');
  c.mandar({ tipo: 'criar', nome: ' ' });
  await c.ate((r) => r.some((m) => m.tipo === 'erro' && m.codigo === 'nome'));
  c.mandar({ tipo: 'criar', nome: 'Ana' });
  await c.tipo('ficha');
  c.ws.close();
});

test('a ficha devolve o lugar, e a aba antiga é avisada', async () => {
  const velha = await ligar({ tipo: 'criar', nome: 'Ana' });
  const { codigo, ficha } = await velha.tipo('ficha');
  const nova = await ligar({ tipo: 'entrar', codigo, ficha, nome: '' });
  const vista = await nova.tipo('sala');
  assert.deepEqual(
    vista.sala.jogadores.map((j) => j.nome),
    ['Ana'],
  );
  await velha.fechou(4001);
  nova.mandar({ tipo: 'config', config: { rodadas: 7 } });
  await nova.ate((r) => r.some((m) => m.tipo === 'sala' && m.sala.config.rodadas === 7));
  nova.ws.close();
});

test('mensagem ilegível, binária ou em enxurrada fecha a conexão, e o servidor segue', async () => {
  const a = await ligar();
  a.ws.send('isto não é json');
  await a.fechou(1007);
  const b = await ligar();
  b.ws.send(Buffer.from([1, 2, 3]));
  await b.fechou(1008);
  const c = await ligar({ tipo: 'criar', nome: 'Ana' });
  await c.tipo('ficha');
  for (let i = 0; i < 400; i++) c.mandar({ tipo: 'rascunho', texto: 'x' });
  await c.fechou(1008);
  const d = await ligar();
  d.ws.send('x'.repeat(20_000));
  await d.fechou(1009);
  assert.equal((await fetch(`http://${base}/saude`)).status, 200);
});

test('o servidor recusa salas além do limite', async () => {
  const abertas: Ligacao[] = [];
  let recusa: string | null = null;
  for (let i = 0; i < 6 && !recusa; i++) {
    const c = await ligar({ tipo: 'criar', nome: `P${i}` });
    abertas.push(c);
    const r = await c.resposta();
    if (r.tipo === 'erro') recusa = r.codigo;
  }
  assert.equal(recusa, 'servidor-cheio');
  for (const c of abertas) c.ws.close();
});

test('configuração inválida é recusada com o nome da variável', () => {
  assert.throws(() => lerConfig({ PORT: 'abc' }), /PORT/);
  assert.throws(() => lerConfig({ ESFORCO_IA: 'turbo' }), /ESFORCO_IA/);
  assert.throws(() => lerConfig({ ENDERECO_PUBLICO: 'jogo.org' }), /ENDERECO_PUBLICO/);
  assert.throws(() => lerConfig({ MAX_CHAMADAS_DIA: '-1' }), /MAX_CHAMADAS_DIA/);
  assert.equal(
    lerConfig({ ENDERECO_PUBLICO: 'https://jogo.org/' }).enderecoPublico,
    'https://jogo.org',
  );
  assert.equal(lerConfig({}).modelo, 'claude-opus-5-6');
  assert.equal(lerConfig({ MODELO_IA: 'nenhum' }).modelo, null);
  assert.equal(lerConfig({ PASTA_DADOS: 'nenhuma' }).pastaDados, null);
});

/** Joga pela pessoa até a condição valer: escreve, vota e segue adiante sem esperar o relógio. */
async function jogarAte(c: Ligacao, condicao: (partida: VistaPartida) => boolean) {
  let feito = '';
  await c.ate((recebidas) => {
    const partida = recebidas.findLast((m) => m.tipo === 'sala')?.partida;
    if (partida) {
      const agora = `${partida.fase} ${partida.rodada} ${partida.fala}`;
      if (agora !== feito) {
        feito = agora;
        if (partida.fase === 'escrita') c.mandar({ tipo: 'terminar', texto: 'oi, sou gente' });
        if (partida.fase === 'votacao') c.mandar({ tipo: 'votar', em: partida.outros[0] });
        if (partida.fase === 'revelacao') c.mandar({ tipo: 'continuar' });
      }
      if (condicao(partida)) return true;
    }
    return false;
  }, 20_000);
}

test('recarregar no meio da partida devolve a memória das rodadas, na conexão nova', async () => {
  const outro = await subir(CONFIG, { avisar: () => {}, relogio: relogioRapido(40) });
  try {
    const antes = await ligarEm(outro.porta, { tipo: 'treinar', nome: 'Ana' });
    const { codigo, ficha } = await antes.tipo('ficha');
    await jogarAte(antes, (p) => p.rodada === 2);
    antes.ws.terminate();
    const depois = await ligarEm(outro.porta, { tipo: 'entrar', codigo, ficha, nome: '' });
    const { rodadas } = await depois.tipo('passadas');
    assert.equal(rodadas[0].numero, 1);
    assert.equal(rodadas[0].ias.length, 1);
    assert.deepEqual(
      depois.recebidas.slice(0, 3).map((m) => m.tipo),
      ['ficha', 'passadas', 'sala'],
    );
  } finally {
    await outro.desligar();
  }
});

test('desligar com calma espera a partida acabar e não começa outra', async () => {
  const avisos: string[] = [];
  const outro = await subir(CONFIG, { avisar: (t) => avisos.push(t), relogio: relogioRapido(40) });
  const ana = await ligarEm(outro.porta, { tipo: 'treinar', nome: 'Ana' });
  await jogarAte(ana, (p) => p.fase === 'escrita');
  const atrasado = await ligarEm(outro.porta);
  let desligou = false;
  const fim = outro.encerrar().then(() => {
    desligou = true;
  });
  await ana.ate((r) => r.findLast((m) => m.tipo === 'sala')?.sala.fechando);
  atrasado.mandar({ tipo: 'criar', nome: 'Beto' });
  assert.equal((await atrasado.tipo('erro')).codigo, 'fechando');
  await jogarAte(ana, (p) => p.fase === 'fim');
  assert.equal(desligou, false, 'ainda há um placar para ler');
  ana.mandar({ tipo: 'iniciar' });
  assert.equal((await ana.tipo('erro')).codigo, 'fechando');
  await fim;
  assert.equal((await ana.tipo('fora')).motivo, 'reinicio');
  assert.match(avisos.join('\n'), /Partidas andando: 1/);
});

test('sem partida andando, desliga na hora', async () => {
  const outro = await subir(CONFIG, { avisar: () => {} });
  const ana = await ligarEm(outro.porta, { tipo: 'criar', nome: 'Ana' });
  await ana.tipo('sala');
  const inicio = performance.now();
  await outro.encerrar();
  assert.ok(performance.now() - inicio < 2_000);
  assert.equal((await ana.tipo('fora')).motivo, 'reinicio');
});
