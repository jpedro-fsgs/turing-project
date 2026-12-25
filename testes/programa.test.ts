// O servidor como programa: o código-fonte, que roda em desenvolvimento, e o pronto,
// que vai para produção.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { RAIZ } from '../ferramentas/construir.ts';
import { ligar, pedirSaude } from './apoio.ts';
import type { TestContext } from 'node:test';

const PROGRAMAS = ['servidor/index.ts', 'dist/servidor.js'];

async function rodar(programa: string, t: TestContext, ...opcoes: string[]) {
  const env = { ...process.env, PORT: '0', MODELO_IA: 'nenhum', PASTA_DADOS: 'nenhuma' };
  const processo = spawn(process.execPath, [programa, ...opcoes], { cwd: RAIZ, env });
  t.after(() => processo.kill('SIGKILL'));
  const linhas: string[] = [];
  const saida = createInterface({ input: processo.stdout }).on('line', (l) => linhas.push(l));
  let erros = '';
  processo.stderr.setEncoding('utf8').on('data', (texto: string) => (erros += texto));
  const fim = once(processo, 'exit').then(([codigo]) => ({ codigo: codigo as number, erros }));
  await once(saida, 'line');
  const [, porta] = /^Turing & Turning em http:\/\/localhost:(\d+)$/.exec(linhas[0]) ?? [];
  assert.ok(porta, linhas[0]);
  return { processo, linhas, saida, fim, porta: Number(porta) };
}

test('o programa diz em que endereço está, atende e desliga quando pedem', async (t) => {
  const conferir = async (programa: string) => {
    const { processo, porta, fim } = await rodar(programa, t);
    assert.equal((await pedirSaude(porta)).ok, true);
    const pagina = await fetch(`http://127.0.0.1:${porta}/`);
    assert.match(await pagina.text(), /<title>/);
    processo.kill('SIGTERM');
    assert.deepEqual(await fim, { codigo: 0, erros: '' }, programa);
  };
  await Promise.all(PROGRAMAS.map(conferir));
});

test('com partida andando, o primeiro pedido espera por ela e o segundo não', async (t) => {
  const conferir = async (programa: string) => {
    const { processo, porta, linhas, saida, fim } = await rodar(programa, t);
    const ana = await ligar(porta, { tipo: 'treinar', nome: 'Ana' });
    await ana.ate((r) => r.some((m) => m.tipo === 'sala' && m.sala.jogando));
    processo.kill('SIGINT');
    await once(saida, 'line');
    assert.match(linhas[1], /^Desligando\. Partidas andando: 1\./);
    await ana.ate((r) => r.some((m) => m.tipo === 'sala' && m.sala.fechando && m.sala.jogando));
    processo.kill('SIGINT');
    assert.equal((await ana.tipo('fora')).motivo, 'reinicio');
    assert.deepEqual(await fim, { codigo: 0, erros: '' }, programa);
  };
  await Promise.all(PROGRAMAS.map(conferir));
});

test('em desenvolvimento, desliga na hora mesmo com partida andando', async (t) => {
  const { processo, porta, linhas, fim } = await rodar('servidor/index.ts', t, '--dev');
  const ana = await ligar(porta, { tipo: 'treinar', nome: 'Ana' });
  await ana.ate((r) => r.some((m) => m.tipo === 'sala' && m.sala.jogando));
  processo.kill('SIGTERM');
  assert.deepEqual(await fim, { codigo: 0, erros: '' });
  assert.equal(linhas.length, 1);
});
