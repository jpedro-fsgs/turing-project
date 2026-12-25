import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after, before } from 'node:test';
import { RAIZ } from '../ferramentas/construir.ts';
import { RelogioFalso } from '../jogo/relogio.ts';
import { apagarPartida, criarRegistro, juntarPartidas } from '../servidor/registro.ts';
import type { Registro } from '../jogo/registro.ts';

const DIA = 86_400_000;
let raiz: string;
before(async () => {
  raiz = await mkdtemp(join(tmpdir(), 'turing-dados-'));
});
after(() => rm(raiz, { recursive: true }));

/** Só o que interessa a quem grava. O que vai dentro de uma partida é conferido na sala. */
const partida = (numero: string, dia: string, textos = ['oi']) =>
  ({
    mensagens: textos.map((texto) => ({ partida: numero, texto })),
    resumo: { partida: numero, quando: `${dia}T12:00:00.000Z` },
  }) as unknown as Registro;
const arquivos = (pasta: string) => readdir(join(pasta, 'partidas'));
const semFalha = (erro: unknown) => assert.fail(String(erro));

/** A linha de comando, como quem cuida do servidor a usa. */
const rodar =
  (programa: string) =>
  (pasta: string, ...args: string[]) =>
    new Promise<{ codigo: unknown; saida: string; erros: string }>((ok) => {
      const env = { ...process.env, PASTA_DADOS: pasta };
      execFile(process.execPath, [join(RAIZ, programa), ...args], { env }, (erro, saida, erros) =>
        ok({ codigo: erro?.code ?? 0, saida, erros }),
      );
    });
const dados = rodar('servidor/dados.ts');
/** O que o build monta, e que é só o que há na imagem Docker. */
const dadosProntos = rodar('dist/dados.js');

test('cada partida é um arquivo, que só quem roda o servidor lê', async () => {
  const pasta = join(raiz, 'gravar');
  const registro = await criarRegistro({
    pasta,
    dias: 0,
    relogio: new RelogioFalso(),
    aoFalhar: semFalha,
  });
  registro.gravar(partida('K7QF-3MXD', '2026-12-20', ['a\nb', 'ç']));
  registro.gravar(partida('BBBB-2222', '2026-12-21'));
  await registro.fechar();
  assert.deepEqual(await arquivos(pasta), [
    '2026-12-20_K7QF-3MXD.json',
    '2026-12-21_BBBB-2222.json',
  ]);
  const arquivo = join(pasta, 'partidas', '2026-12-20_K7QF-3MXD.json');
  assert.equal((await stat(arquivo)).mode & 0o777, 0o600);
  assert.deepEqual(
    (JSON.parse(await readFile(arquivo, 'utf8')) as Registro).mensagens.map((m) => m.texto),
    ['a\nb', 'ç'],
  );

  const destino = join(raiz, 'juntas');
  assert.equal(await juntarPartidas(pasta, destino), 2);
  for (const [i, comando] of [dados, dadosProntos].entries()) {
    const copia = join(raiz, `juntas-pelo-comando-${i}`);
    const { codigo, saida } = await comando(pasta, 'juntar', copia);
    assert.equal(codigo, 0);
    assert.match(saida, /^2 partidas copiadas para .*juntas-pelo-comando-\d\.\n/);
    assert.deepEqual(await readdir(copia), ['mensagens.jsonl', 'partidas.jsonl']);
  }

  const linhas = async (nome: string) =>
    (await readFile(join(destino, nome), 'utf8'))
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as Record<string, unknown>);
  assert.deepEqual(
    (await linhas('mensagens.jsonl')).map((m) => m.texto),
    ['a\nb', 'ç', 'oi'],
  );
  assert.deepEqual(
    (await linhas('partidas.jsonl')).map((r) => r.partida),
    ['K7QF-3MXD', 'BBBB-2222'],
  );
});

test('apagar pelo número tira aquela partida, e só ela', async () => {
  const pasta = join(raiz, 'apagar');
  const registro = await criarRegistro({
    pasta,
    dias: 0,
    relogio: new RelogioFalso(),
    aoFalhar: semFalha,
  });
  for (const numero of ['K7QF-3MXD', 'BBBB-2222', 'CCCC-3333'])
    registro.gravar(partida(numero, '2026-12-20'));
  await registro.fechar();
  assert.equal(await apagarPartida(pasta, 'BBBB-2222'), true);
  assert.equal(await apagarPartida(pasta, 'BBBB-2222'), false);
  assert.equal(await apagarPartida(pasta, '../../etc'), false);

  const [certo, errado, uso, usoPronto] = [
    await dados(pasta, 'apagar', ' k7qf-3mxd '),
    ...(await Promise.all([
      dados(pasta, 'apagar', 'ZZZZ-9999'),
      dados(pasta),
      dadosProntos(pasta),
    ])),
  ];
  assert.deepEqual([certo.codigo, certo.saida], [0, 'Partida K7QF-3MXD apagada.\n']);
  assert.equal(errado.codigo, 1);
  assert.match(errado.erros, /Não há partida ZZZZ-9999/);
  assert.match(uso.erros, /npm run dados -- apagar NÚMERO/);
  assert.match(usoPronto.erros, /node dist\/dados\.js apagar NÚMERO/);
  assert.deepEqual(await arquivos(pasta), ['2026-12-20_CCCC-3333.json']);
});

test('passado o prazo, a partida some sozinha, com o servidor ligado ou ao ligar', async () => {
  const pasta = join(raiz, 'prazo');
  const relogio = new RelogioFalso();
  const dia = (n: number) => new Date(relogio.agora() + n * DIA).toISOString().slice(0, 10);
  const guardar = async (dias: number) =>
    criarRegistro({ pasta, dias, relogio, aoFalhar: semFalha });
  const primeiro = await guardar(0);
  primeiro.gravar(partida('AAAA-2222', dia(-40)));
  primeiro.gravar(partida('BBBB-2222', dia(-29)));
  primeiro.gravar(partida('CCCC-2222', dia(0)));
  await primeiro.fechar();
  assert.equal((await arquivos(pasta)).length, 3, '0 guarda para sempre');

  const segundo = await guardar(30);
  await segundo.fechar();
  assert.deepEqual(
    (await arquivos(pasta)).map((n) => n.slice(11, 15)),
    ['BBBB', 'CCCC'],
  );

  const terceiro = await guardar(30);
  await relogio.avancar(3 * DIA);
  await terceiro.fechar();
  assert.deepEqual(
    (await arquivos(pasta)).map((n) => n.slice(11, 15)),
    ['CCCC'],
  );
  assert.equal(relogio.pendentes, 0);
});

test('o pedaço que uma queda deixou some como uma partida inteira, e não estraga a cópia', async () => {
  const pasta = join(raiz, 'metade');
  const relogio = new RelogioFalso();
  const dia = (n: number) => new Date(relogio.agora() + n * DIA).toISOString().slice(0, 10);
  const ligar = (dias: number) => criarRegistro({ pasta, dias, relogio, aoFalhar: semFalha });
  const primeiro = await ligar(0);
  primeiro.gravar(partida('AAAA-2222', dia(0)));
  await primeiro.fechar();
  for (const nome of [`${dia(0)}_BBBB-2222`, `${dia(0)}_CCCC-2222`, `${dia(-40)}_DDDD-2222`]) {
    await writeFile(
      join(pasta, 'partidas', `${nome}.json.parte`),
      '{"mensagens":[{"texto":"oi, eu s',
    );
  }
  assert.equal(await juntarPartidas(pasta, join(raiz, 'juntas-sem-pedaco')), 1);
  assert.equal(await apagarPartida(pasta, 'BBBB-2222'), true);
  await (await ligar(30)).fechar();
  assert.deepEqual(
    (await arquivos(pasta)).map((n) => n.slice(11, 15)),
    ['AAAA', 'CCCC'],
  );
});

test('sem partida nenhuma não há o que apagar nem juntar, e arquivo alheio não conta', async () => {
  const pasta = join(raiz, 'nada');
  const destino = join(raiz, 'juntas-de-nada');
  assert.equal(await apagarPartida(pasta, 'K7QF-3MXD'), false);
  assert.equal(await juntarPartidas(pasta, destino), 0);
  await mkdir(join(pasta, 'partidas'), { recursive: true });
  await writeFile(join(pasta, 'partidas', 'leia-me.txt'), 'nada disto é partida');
  assert.equal(await juntarPartidas(pasta, destino), 0);
  assert.equal(await readFile(join(destino, 'partidas.jsonl'), 'utf8'), '');
});

test('disco com problema vira aviso, e as partidas seguintes ainda são gravadas', async () => {
  const pasta = join(raiz, 'falha');
  const falhas: unknown[] = [];
  const registro = await criarRegistro({
    pasta,
    dias: 0,
    relogio: new RelogioFalso(),
    aoFalhar: (e) => falhas.push(e),
  });
  // Um número com barra aponta para uma pasta que não existe.
  registro.gravar(partida('x/y', '2026-12-20'));
  registro.gravar(partida('BBBB-2222', '2026-12-20'));
  await registro.fechar();
  assert.equal(falhas.length, 1);
  assert.deepEqual(await arquivos(pasta), ['2026-12-20_BBBB-2222.json']);
});

test('sem onde gravar, ou sem conseguir ler, a linha de comando diz isso', async () => {
  const pasta = join(raiz, 'sem-leitura');
  await mkdir(pasta);
  // No lugar da pasta das partidas há outra coisa: não é o mesmo que não haver partidas.
  await writeFile(join(pasta, 'partidas'), '');
  const [nenhuma, ilegivel] = await Promise.all([
    dados('nenhuma', 'apagar', 'K7QF-3MXD'),
    dados(pasta, 'apagar', 'K7QF-3MXD'),
  ]);
  assert.equal(nenhuma.codigo, 1);
  assert.match(nenhuma.erros, /este servidor não grava partidas/);
  assert.equal(ilegivel.codigo, 1);
  assert.match(ilegivel.erros, /ENOTDIR/);
});
