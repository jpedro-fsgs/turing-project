// Uma partida inteira nos navegadores mais antigos em que o jogo diz abrir, e a página
// abrindo sem servidor depois dela: npm run navegador:antigos
//
// Cada um vem na imagem oficial do Playwright da época dele. Precisa do Docker.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { describe, test } from 'node:test';
import { promisify } from 'node:util';
import { build } from 'esbuild';
import { NAVEGADORES, RAIZ } from '../../ferramentas/construir.ts';
import { lerConfig } from '../../servidor/config.ts';
import { subir } from '../../servidor/index.ts';
import { relogioRapido } from '../apoio.ts';
import { PRESSA } from '../navegador/depressa.ts';

const ANTIGOS = [
  { nome: 'chrome', motor: 'chromium', playwright: '1.28.0' },
  { nome: 'firefox', motor: 'firefox', playwright: '1.41.0' },
  { nome: 'safari', motor: 'webkit', playwright: '1.27.0' },
];

const executar = promisify(execFile);

/** Uma pasta com o que roda dentro da imagem: a partida e o Playwright da mesma versão. */
async function montar(playwright: string) {
  const pasta = join(RAIZ, 'dist', 'antigos', playwright);
  await build({
    absWorkingDir: RAIZ,
    entryPoints: ['testes/antigos/partida.ts'],
    outfile: join(pasta, 'partida.mjs'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node16',
    packages: 'external',
  });
  const biblioteca = `playwright-core@${playwright}`;
  await executar('npm', ['install', '--prefix', pasta, '--no-save', '--no-audit', biblioteca]);
  return pasta;
}

describe('uma partida inteira, do começo ao placar', { concurrency: true }, () => {
  for (const { nome, motor, playwright } of ANTIGOS) {
    test(`no ${nome} mais antigo`, { timeout: 240_000 }, async (t) => {
      const pasta = await montar(playwright);
      const config = lerConfig({ PORT: '0', MODELO_IA: 'nenhum', PASTA_DADOS: 'nenhuma' });
      const servidor = await subir(config, { avisar() {}, relogio: relogioRapido(PRESSA) });
      t.after(() => servidor.desligar());
      const docker = spawn(
        'docker',
        // O navegador fala com o servidor daqui, e não com um de dentro da imagem.
        ['run', '--rm', '--init', '--interactive', '--network=host', '--ipc=host'].concat(
          [`--volume=${pasta}:/antigos:ro`, `mcr.microsoft.com/playwright:v${playwright}-jammy`],
          ['node', '/antigos/partida.mjs', motor, `http://localhost:${servidor.porta}/`],
        ),
        { stdio: ['pipe', 'pipe', 'inherit'], signal: t.signal },
      );
      const linhas: string[] = [];
      const ouvir = async () => {
        for await (const linha of createInterface(docker.stdout)) {
          linhas.push(linha);
          if (linha !== 'placar') continue;
          await servidor.desligar();
          docker.stdin.end('sem servidor\n');
        }
      };
      const fim = once(docker, 'close') as Promise<[number | null]>;
      const [[codigo]] = await Promise.all([fim, ouvir()]);
      assert.equal(codigo, 0, 'o motivo está logo acima');
      const [versao] = linhas[0].split('.');
      assert.ok(NAVEGADORES.includes(nome + versao), `${nome} ${versao} não é o mais antigo`);
      assert.equal(linhas[1], 'placar');
    });
  }
});
