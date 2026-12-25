// npm run dev: refaz o site quando a interface muda e reinicia o servidor quando ele muda.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, watch } from 'node:fs';
import { join } from 'node:path';
import { RAIZ, construirSite, construirVocabulario } from './construir.ts';

/** Salvar um arquivo costuma chegar aqui como vários avisos seguidos. */
const JUNTAR = 50;

let espera: NodeJS.Timeout | undefined;
let fila = construirSite({ minificar: false });
await Promise.all([fila, construirVocabulario()]);

const refazer = () => {
  fila = fila
    .then(() => construirSite({ minificar: false }))
    .then(
      () => console.log('Site refeito. Recarregue a página.'),
      // O esbuild já mostrou onde está o erro. O site anterior continua no ar.
      () => {},
    );
};
// Uma por uma: no Linux, o watch recursivo do Node perde de vista o arquivo que o editor
// salva trocando por outro.
for (const pasta of ['app', 'jogo', 'publico'].flatMap(comAsDeDentro)) {
  watch(pasta, () => {
    clearTimeout(espera);
    espera = setTimeout(refazer, JUNTAR);
  });
}

function comAsDeDentro(nome: string) {
  const pasta = join(RAIZ, nome);
  const itens = readdirSync(pasta, { recursive: true, withFileTypes: true });
  return [pasta, ...itens.filter((i) => i.isDirectory()).map((i) => join(i.parentPath, i.name))];
}

// Com --watch, o Node 22 não aceita um .env que não existe, nem com --env-file-if-exists.
const comEnv = existsSync(join(RAIZ, '.env')) ? ['--env-file=.env'] : [];
const servidor = spawn(process.execPath, ['--watch', ...comEnv, 'servidor/index.ts', '--dev'], {
  cwd: RAIZ,
  stdio: 'inherit',
});
for (const sinal of ['SIGINT', 'SIGTERM'] as const) process.on(sinal, () => servidor.kill(sinal));
servidor.on('exit', (codigo) => process.exit(codigo ?? 0));
