// O que uma pessoa faz num navegador antigo. Roda dentro da imagem dele, com o Playwright
// da época, e conversa com quem a chamou por linhas: a versão, e depois "placar".
import { once } from 'node:events';
import { chromium, firefox, webkit } from 'playwright-core';
import { jogar, placar } from '../navegador/depressa.ts';
import type { BrowserType } from 'playwright-core';

const MOTORES: Record<string, BrowserType> = { chromium, firefox, webkit };

/** Com a página quebrada, não há o que esperar. */
function desistir(motivo: unknown) {
  console.error(motivo);
  process.exit(1);
}
setTimeout(desistir, 120_000, 'A partida não chegou ao placar.').unref();

const [motor, endereco] = process.argv.slice(2);
const navegador = await MOTORES[motor].launch();
console.log(navegador.version());

const pessoa = await navegador.newContext({
  viewport: { width: 390, height: 780 },
  hasTouch: true,
});
const aba = await pessoa.newPage();
aba.on('pageerror', desistir);
const conferirLargura = async () => {
  const sobra = await aba.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (sobra > 0) desistir(`A página passa ${sobra} px da borda.`);
};

await aba.goto(endereco);
await aba.getByLabel('Seu apelido').fill('Ana');
await conferirLargura();
await aba.getByRole('button', { name: 'Treinar sozinho' }).click();
await jogar(aba, 'certamente, vale ressaltar o bolo da minha tia', placar(aba));
await conferirLargura();
for (const objetivo of ['Achar a IA', 'Passar pela IA']) {
  await aba.getByRole('heading', { name: objetivo }).waitFor();
}
console.log('placar');

// Do outro lado, o servidor sai do ar, e a resposta vem quando ele já saiu.
await once(process.stdin, 'data');
const outra = await pessoa.newPage();
await outra.goto(endereco);
await outra.getByRole('button', { name: 'Treinar sozinho' }).waitFor();
process.exit(0);
