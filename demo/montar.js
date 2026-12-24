// Junta a demonstração numa pasta que qualquer hospedagem de arquivos serve.
import { cp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const RAIZ = new URL('..', import.meta.url);
const PRONTA = new URL('demo/pronta/', RAIZ);
/** Do site, o que só faz sentido com o servidor ou com o editor aberto. */
const FORA = /(\/index\.html|\/app\/(principal|conexao|tema)\.js|\/img\/previa\.png|\.d\.ts|\.md)$/;

const caminho = (relativo, base) => fileURLToPath(new URL(relativo, base));

await rm(PRONTA, { recursive: true, force: true });
await cp(caminho('publico/', RAIZ), caminho('.', PRONTA), {
  recursive: true,
  filter: (origem) => !FORA.test(origem.replaceAll('\\', '/')),
});
await cp(caminho('demo/index.html', RAIZ), caminho('index.html', PRONTA));
console.log('Demonstração pronta em demo/pronta');
