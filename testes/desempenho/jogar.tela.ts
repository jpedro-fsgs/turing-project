// O pior momento do jogo num celular fraco: a mesa cheia, com onze mensagens saindo ao
// mesmo tempo, e a pessoa digitando.
import { test } from '../navegador/mesa.ts';
import { campo, jogar } from '../navegador/jogadas.ts';
import {
  CELULAR,
  anotar,
  deixarLento,
  lerNotas,
  ocupacao,
  percentil,
  travada,
  zerarNotas,
} from './aparelho.ts';
import { medir } from './medida.ts';
import type { Page } from 'playwright/test';
import type { Mesa } from '../navegador/mesa.ts';

/** Quanto de stream se mede, em ms. */
const STREAM = 8_000;
/** De quanto em quanto tempo o servidor publica. */
const PASSO = 40;

const MINHA =
  'eu acho que isso é uma questão bem interessante de se pensar, mas depende do contexto';
const DELES =
  'olha, eu penso que essa pergunta tem muitas respostas e nenhuma delas me convence de verdade';

/** Ana joga no celular fraco, com a mesa cheia. O relógio da página dela é o de verdade. */
async function sentarTodos(mesa: Mesa) {
  const abrir = mesa.abrir.bind(mesa);
  mesa.abrir = (caminho, opcoes) => abrir(caminho, { ...CELULAR, ...opcoes }, anotar);
  const { ana, outros } = await jogar(mesa, { Rodadas: '3' }, 9);
  const cdp = await ana.context().newCDPSession(ana);
  await deixarLento(cdp);
  await mesa.ate('escrita');
  await campo(ana).focus();
  return { ana, outros, cdp };
}

/** O relógio do jogo no passo do relógio de verdade. */
async function deixarCorrer(mesa: Mesa, ms: number) {
  const inicio = performance.now();
  for (let andou = PASSO; andou <= ms && mesa.partida?.fase === 'stream'; andou += PASSO) {
    await mesa.andar(PASSO);
    const falta = inicio + andou - performance.now();
    if (falta > 0) await new Promise((ok) => setTimeout(ok, falta));
  }
}

async function mostrarFluidez(aba: Page) {
  const { longas, quadros } = await lerNotas(aba);
  medir('99% dos quadros em até', percentil(quadros, 0.99), 'ms', 100);
  medir('página travada', travada(longas), 'ms', 200);
}

test('a letra aparece logo que se digita', async ({ mesa }) => {
  const { ana, cdp } = await sentarTodos(mesa);
  await zerarNotas(ana);
  const parar = await ocupacao(cdp);
  await campo(ana).pressSequentially(MINHA, { delay: 60 });
  medir('processador ocupado', await parar(), '%', 60);
  const { teclas } = await lerNotas(ana);
  medir('98% das teclas em até', percentil(teclas, 0.98), 'ms', 200);
  await mostrarFluidez(ana);
});

test('onze mensagens saindo juntas não engasgam a tela', async ({ mesa }) => {
  const { ana, outros, cdp } = await sentarTodos(mesa);
  await campo(ana).fill(MINHA);
  for (const [i, pessoa] of outros.entries()) {
    const texto = `${DELES} ${i + 1}`;
    await mesa.receber({ tipo: 'terminar', texto }, () =>
      pessoa.mandar({ tipo: 'terminar', texto }),
    );
  }
  await mesa.receber({ tipo: 'terminar', texto: MINHA }, () => campo(ana).press('Enter'));
  await mesa.ate('stream');
  await zerarNotas(ana);
  const parar = await ocupacao(cdp);
  await deixarCorrer(mesa, STREAM);
  medir('processador ocupado', await parar(), '%', 60);
  await mostrarFluidez(ana);
});
