import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after, before, mock } from 'node:test';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { WebSocket } from 'ws';
import { lerConfig } from '../servidor/config.ts';
import { Site } from '../servidor/estaticos.ts';
import { subir } from '../servidor/index.ts';
import { existe, ligar as ligarEm, pedirSaude, relogioRapido } from './apoio.ts';
import type { IncomingHttpHeaders, OutgoingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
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

test('o que faz do jogo um aplicativo vai com o tipo e o prazo certos', async () => {
  const ver = async (caminho: string) => {
    const resposta = await fetch(`http://${base}/${caminho}`);
    assert.equal(resposta.status, 200, caminho);
    return [cabecalho(resposta, 'content-type'), cabecalho(resposta, 'cache-control')];
  };
  assert.deepEqual(await ver('app.webmanifest'), ['application/manifest+json', 'no-cache']);
  // Guardado, este arquivo prenderia o aparelho na versão antiga do jogo.
  assert.deepEqual(await ver('sw.js'), ['text/javascript; charset=utf-8', 'no-cache']);
  const guarda = await (await fetch(`http://${base}/sw.js`)).text();
  const [vocabulario] = existe(guarda.match(/ativos\/vocabulario-\w+\.bin/));
  const [tipo, prazo] = await ver(vocabulario);
  assert.equal(tipo, 'application/octet-stream');
  assert.match(prazo, /immutable/);
});

test('uma página de outra versão é avisada, em vez de falar outra língua', async () => {
  const conectar = (pagina: string) =>
    new WebSocket(`ws://${base}/ws?${new URLSearchParams({ pagina })}`);
  for (const outra of ['principal-ANTIGA12.js', '../index.html', 'constructor']) {
    const [codigo] = (await once(conectar(outra), 'close')) as [number];
    assert.equal(codigo, 4002, outra);
  }
  const desta = conectar(existe((await programa()).split('/').pop()));
  await once(desta, 'open');
  desta.send('{"tipo":"ping"}');
  const [resposta] = (await once(desta, 'message')) as [Buffer];
  assert.equal(String(resposta), '{"tipo":"pong"}');
  desta.close();
});

test('quem só pergunta pela página recebe os cabeçalhos dela, sem o corpo', async () => {
  for (const [caminho, codigo] of [
    [await programa(), 200],
    ['nada-aqui', 404],
  ] as const) {
    const pedir = (method: string) => fetch(`http://${base}/${caminho}`, { method });
    const [so, inteira] = await Promise.all([pedir('HEAD'), pedir('GET')]);
    assert.deepEqual([so.status, inteira.status], [codigo, codigo]);
    assert.equal(await so.text(), '');
    assert.notEqual(await inteira.text(), '');
    for (const nome of ['content-type', 'content-length', 'content-security-policy', 'etag']) {
      assert.equal(so.headers.get(nome), inteira.headers.get(nome), nome);
    }
  }
});

test('sem o site montado, o servidor diz como montar', async () => {
  const vazia = await mkdtemp(join(tmpdir(), 'turing-site-'));
  try {
    await assert.rejects(Site.abrir({ pasta: vazia }), /Rode npm run build/);
    await writeFile(join(vazia, 'index.html'), '<title>primeira</title>');
    const site = await Site.abrir({ pasta: vazia, recarrega: true });
    const http = createServer((req, res) => void site.servir(req, res, null));
    await new Promise<void>((ok) => void http.listen(0, '127.0.0.1', ok));
    const { port } = http.address() as AddressInfo;
    const ler = async () => (await fetch(`http://127.0.0.1:${port}/`)).text();
    assert.equal(await ler(), '<title>primeira</title>');
    // Quem está mexendo no site vê a mudança sem reiniciar o servidor.
    await writeFile(join(vazia, 'index.html'), '<title>segunda</title>');
    assert.equal(await ler(), '<title>segunda</title>');
    http.close();
    http.closeAllConnections();
  } finally {
    await rm(vazia, { recursive: true });
  }
});

test('texto vai comprimido para quem aceita, e igual ao original', async () => {
  // O fetch descomprime sozinho e não conta o tamanho: aqui se olha o que passou na rede.
  const caminho = await programa();
  const pedir = (headers: OutgoingHttpHeaders) =>
    new Promise<{ cabecalhos: IncomingHttpHeaders; corpo: Buffer }>((ok, erro) => {
      request(`http://${base}/${caminho}`, { headers }, (res) => {
        const partes: Buffer[] = [];
        res.on('data', (d: Buffer) => partes.push(d));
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
      linha.setEncoding('utf8').on('data', (d: string) => (resposta += d));
      linha.on('end', () => ok(resposta.slice(9, 12))).on('error', erro);
    });
  for (const fuga of ['/../servidor.js', '/ativos/../../servidor.js', '/../../package.json']) {
    assert.equal(await cru(fuga), '404', fuga);
  }
  assert.equal((await fetch(`http://${base}/%E0%A4%A`)).status, 400);
});

test('/saude diz que está de pé, e os números só a quem tem a senha', async () => {
  const saude = (authorization?: string) => pedirSaude(servidor.porta, authorization);
  assert.deepEqual(await saude(), { ok: true });
  assert.deepEqual(await saude('Bearer errada'), { ok: true });
  const numeros = await saude('Bearer segredo');
  assert.equal(numeros.ia.modelo, null);
  for (const chave of ['salas', 'partidas', 'pessoas', 'conexoes'] as const) {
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

test('antes de entrar numa sala, só há resposta para quem pergunta se o servidor está lá', async () => {
  const c = await ligar({ tipo: 'terminar', texto: 'oi' });
  c.mandar({ tipo: 'ping' });
  await c.tipo('pong');
  assert.deepEqual(c.recebidas, [{ tipo: 'pong' }]);
  c.ws.close();
});

test('quem some sem avisar é desligado, e quem responde fica', async () => {
  const outro = await subir(CONFIG, { avisar: () => {}, batimento: 400 });
  try {
    const viva = await ligarEm(outro.porta);
    const muda = new WebSocket(`ws://127.0.0.1:${outro.porta}/ws`, { autoPong: false });
    const [codigo] = (await once(muda, 'close')) as [number];
    assert.equal(codigo, 1006);
    viva.mandar({ tipo: 'ping' });
    await viva.tipo('pong');
  } finally {
    await outro.desligar();
  }
});

test('um defeito ao servir um pedido é avisado, e não derruba o servidor', async () => {
  const avisos: string[] = [];
  const outro = await subir(CONFIG, { avisar: (t) => avisos.push(t) });
  const defeito = mock.method(Site.prototype, 'servir', () => Promise.reject(new Error('disco')), {
    times: 1,
  });
  try {
    const pedir = () => fetch(`http://127.0.0.1:${outro.porta}/`);
    assert.equal((await pedir()).status, 500);
    assert.deepEqual(avisos, ['Erro ao servir /: disco']);
    assert.equal((await pedir()).status, 200);
  } finally {
    defeito.mock.restore();
    await outro.desligar();
  }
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
  for (const endereco of ['jogo.org', 'ftp://jogo.org']) {
    assert.throws(() => lerConfig({ ENDERECO_PUBLICO: endereco }), /ENDERECO_PUBLICO/);
  }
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

test('a partida gravada vai para a pasta com o número que a tela mostra', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'turing-partidas-'));
  const outro = await subir(
    { ...CONFIG, pastaDados: pasta },
    { avisar: () => {}, relogio: relogioRapido(40) },
  );
  try {
    const ana = await ligarEm(outro.porta, { tipo: 'criar', nome: 'Ana' });
    for (let i = 0; i < 2; i++) ana.mandar({ tipo: 'adicionar-simulado' });
    ana.mandar({ tipo: 'config', config: { registrar: true, rodadas: 3 } });
    ana.mandar({ tipo: 'iniciar' });
    await jogarAte(ana, (p) => p.rodada === 2);
    ana.mandar({ tipo: 'encerrar' });
    const { gravacao, registro } = await ana
      .ate(
        (r) => r.findLast((m) => m.tipo === 'sala' && m.sala.gravacao !== null) as DoTipo<'sala'>,
      )
      .then((m) => m.sala);
    assert.deepEqual(registro, { dias: 180 });
    await outro.desligar();
    const [arquivo, ...mais] = await readdir(join(pasta, 'partidas'));
    assert.deepEqual(mais, []);
    assert.ok(arquivo.endsWith(`_${gravacao}.json`), arquivo);
  } finally {
    await outro.desligar();
    await rm(pasta, { recursive: true });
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
