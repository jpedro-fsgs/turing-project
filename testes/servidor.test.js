import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after, before } from 'node:test';
import { WebSocket } from 'ws';
import { lerConfig } from '../servidor/config.js';
import { localizar } from '../servidor/estaticos.js';
import { subir } from '../servidor/index.js';

let pasta;
let servidor;
let base;

before(async () => {
  pasta = await mkdtemp(join(tmpdir(), 'turing-'));
  servidor = await subir(
    { ...lerConfig({ PORT: '0', MODELO_IA: 'nenhum', PASTA_DADOS: pasta }), maxSalas: 4 },
    { avisar: () => {} },
  );
  base = `127.0.0.1:${servidor.porta}`;
});
after(async () => {
  await servidor.desligar();
  await rm(pasta, { recursive: true });
});

/** Um navegador sem tela: guarda o que chega e espera pelo que interessa. */
async function ligar(primeira) {
  const ws = new WebSocket(`ws://${base}/ws`);
  const recebidas = [];
  const espera = new Set();
  let fechamento = null;
  ws.on('message', (dados) => {
    recebidas.push(JSON.parse(String(dados)));
    for (const conferir of espera) conferir();
  });
  ws.on('close', (codigo) => {
    fechamento = codigo;
    for (const conferir of espera) conferir();
  });
  await new Promise((ok, erro) => ws.once('open', ok).once('error', erro));
  const c = {
    ws,
    recebidas,
    mandar: (msg) => ws.send(JSON.stringify(msg)),
    fechamento: () => fechamento,
    ate(condicao, ms = 5_000) {
      return new Promise((ok, erro) => {
        const limite = setTimeout(() => erro(new Error('demorou demais')), ms);
        const conferir = () => {
          const achado = condicao(recebidas, fechamento);
          if (!achado) return;
          clearTimeout(limite);
          espera.delete(conferir);
          ok(achado);
        };
        espera.add(conferir);
        conferir();
      });
    },
    tipo: (tipo) => c.ate((r) => r.findLast((m) => m.tipo === tipo)),
  };
  if (primeira) c.mandar(primeira);
  return c;
}

test('serve a página e os módulos, com cabeçalhos de segurança', async () => {
  const pagina = await fetch(`http://${base}/`);
  assert.equal(pagina.status, 200);
  assert.match(pagina.headers.get('content-type'), /text\/html/);
  assert.match(pagina.headers.get('content-security-policy'), /default-src 'self'/);
  const modulo = await fetch(`http://${base}/jogo/sugestoes.js`);
  assert.equal(modulo.status, 200);
  assert.match(modulo.headers.get('content-type'), /javascript/);
  const de_novo = await fetch(`http://${base}/jogo/sugestoes.js`, {
    headers: { 'if-none-match': modulo.headers.get('etag') },
  });
  assert.equal(de_novo.status, 304);
  assert.equal((await fetch(`http://${base}/`, { method: 'POST' })).status, 405);
});

test('nada fora da pasta pública é servido', async () => {
  const fora = [
    '/package.json',
    '/.env',
    '/servidor/index.js',
    '/jogo/../servidor/index.js',
    '/jogo/..%2f..%2fetc%2fpasswd',
    '/app/%2e%2e/%2e%2e/package.json',
    '/jogo/',
    '/jogo',
    '/__proto__/x.js',
    '/vendor/LEIA.md',
    '/jogo/tipos.d.ts',
  ];
  for (const caminho of fora) {
    assert.equal((await fetch(`http://${base}${caminho}`)).status, 404, caminho);
  }
  // O fetch arruma os ".." antes de mandar, então a conta se confere aqui também.
  for (const fuga of ['/../servidor/index.js', '/app/../../servidor/index.js', '/../publico2/a.js']) {
    assert.equal(localizar(fuga), null, fuga);
  }
  assert.equal((await fetch(`http://${base}/%E0%A4%A`)).status, 400);
});

test('/saude diz quantas salas há e com que IA', async () => {
  const saude = await (await fetch(`http://${base}/saude`)).json();
  assert.equal(saude.ia.modelo, null);
  assert.equal(typeof saude.salas, 'number');
});

test('duas pessoas se encontram pelo código', async () => {
  const ana = await ligar({ tipo: 'criar', nome: 'Ana' });
  const { codigo } = await ana.tipo('ficha');
  assert.match(codigo, /^[B-Z]{4}$/);
  const beto = await ligar({ tipo: 'entrar', nome: 'Beto', codigo: codigo.toLowerCase() });
  await beto.tipo('sala');
  const vista = await ana.ate((r) =>
    r.findLast((m) => m.tipo === 'sala' && m.sala.jogadores.length === 2),
  );
  assert.deepEqual(vista.sala.jogadores.map((j) => j.nome), ['Ana', 'Beto']);
  beto.mandar({ tipo: 'iniciar' });
  assert.equal((await beto.tipo('erro')).codigo, 'anfitriao');
  beto.mandar({ tipo: 'sair' });
  assert.equal((await beto.tipo('fora')).motivo, 'saiu');
  ana.ws.close();
  beto.ws.close();
});

test('código errado e nome vazio são explicados, e dá para tentar de novo', async () => {
  const c = await ligar({ tipo: 'entrar', nome: 'Ana', codigo: 'ZZZZ' });
  assert.equal((await c.tipo('erro')).codigo, 'sala-inexistente');
  c.mandar({ tipo: 'criar', nome: ' ' });
  await c.ate((r) => r.some((m) => m.codigo === 'nome'));
  c.mandar({ tipo: 'criar', nome: 'Ana' });
  await c.tipo('ficha');
  c.ws.close();
});

test('a ficha devolve o lugar, e a aba antiga é avisada', async () => {
  const velha = await ligar({ tipo: 'criar', nome: 'Ana' });
  const { codigo, ficha } = await velha.tipo('ficha');
  const nova = await ligar({ tipo: 'entrar', codigo, ficha, nome: '' });
  const vista = await nova.tipo('sala');
  assert.deepEqual(vista.sala.jogadores.map((j) => j.nome), ['Ana']);
  await velha.ate((_, codigoFim) => codigoFim === 4001);
  nova.mandar({ tipo: 'config', config: { rodadas: 7 } });
  await nova.ate((r) => r.some((m) => m.sala?.config.rodadas === 7));
  nova.ws.close();
});

test('mensagem ilegível, binária ou em enxurrada fecha a conexão, e o servidor segue', async () => {
  const a = await ligar();
  a.ws.send('isto não é json');
  await a.ate((_, codigo) => codigo === 1007);
  const b = await ligar();
  b.ws.send(Buffer.from([1, 2, 3]));
  await b.ate((_, codigo) => codigo === 1008);
  const c = await ligar({ tipo: 'criar', nome: 'Ana' });
  await c.tipo('ficha');
  for (let i = 0; i < 400; i++) c.mandar({ tipo: 'rascunho', texto: 'x' });
  await c.ate((_, codigo) => codigo === 1008);
  const d = await ligar();
  d.ws.send('x'.repeat(20_000));
  await d.ate((_, codigo) => codigo === 1009);
  assert.equal((await fetch(`http://${base}/saude`)).status, 200);
});

test('o servidor recusa salas além do limite', async () => {
  const abertas = [];
  let recusada = null;
  for (let i = 0; i < 6 && !recusada; i++) {
    const c = await ligar({ tipo: 'criar', nome: `P${i}` });
    abertas.push(c);
    const r = await c.ate((l) => l.find((m) => m.tipo === 'ficha' || m.tipo === 'erro'));
    if (r.tipo === 'erro') recusada = r;
  }
  assert.equal(recusada.codigo, 'servidor-cheio');
  for (const c of abertas) c.ws.close();
});

test('configuração inválida é recusada com o nome da variável', () => {
  assert.throws(() => lerConfig({ PORT: 'abc' }), /PORT/);
  assert.throws(() => lerConfig({ ESFORCO_IA: 'turbo' }), /ESFORCO_IA/);
  assert.equal(lerConfig({}).modelo, 'claude-opus-5-6');
  assert.equal(lerConfig({ MODELO_IA: 'nenhum' }).modelo, null);
  assert.equal(lerConfig({ PASTA_DADOS: 'nenhuma' }).pastaDados, null);
});

test('o registro chega ao disco em JSON Lines', async () => {
  const { criarRegistro } = await import('../servidor/registro.js');
  const destino = join(pasta, 'registro');
  const registro = await criarRegistro(destino, (e) => assert.fail(e));
  registro.gravar({ mensagens: [{ texto: 'a\nb' }, { texto: 'ç' }], resumo: { partida: '1' } });
  registro.gravar({ mensagens: [{ texto: 'c' }], resumo: { partida: '2' } });
  await registro.fechar();
  const linhas = (await readFile(join(destino, 'mensagens.jsonl'), 'utf8')).trim().split('\n');
  assert.deepEqual(linhas.map((l) => JSON.parse(l).texto), ['a\nb', 'ç', 'c']);
  const partidas = (await readFile(join(destino, 'partidas.jsonl'), 'utf8')).trim().split('\n');
  assert.equal(partidas.length, 2);
});
