// Quem deixa a página aberta a noite toda joga muitas partidas nela. Nenhuma pode deixar
// resto: num celular com pouca memória, o navegador fecharia a aba.
import { test } from '../navegador/mesa.ts';
import { irAoPlacar, jogar } from '../navegador/jogadas.ts';
import { medir } from './medida.ts';

const PARTIDAS = 4;

test('a página não engorda de uma partida para a outra', async ({ mesa }) => {
  const { ana, outros } = await jogar(mesa, { Rodadas: '3', 'Falas por rodada': '1' }, 5);
  const cdp = await ana.context().newCDPSession(ana);
  await cdp.send('Performance.enable');
  /** O que está vivo na página depois de jogar fora o que ninguém usa mais. */
  const pesar = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    const { metrics } = await cdp.send('Performance.getMetrics');
    const valor = (nome: string) => metrics.find((m) => m.name === nome)?.value ?? 0;
    return {
      nos: valor('Nodes'),
      ouvintes: valor('JSEventListeners'),
      memoria: valor('JSHeapUsedSize') / 1e6,
    };
  };
  await irAoPlacar(mesa, ana, outros);
  const antes = await pesar();
  for (let i = 0; i < PARTIDAS; i++) {
    await mesa.receber({ tipo: 'iniciar' }, () =>
      ana.getByRole('button', { name: 'Jogar de novo' }).click(),
    );
    await irAoPlacar(mesa, ana, outros);
  }
  const depois = await pesar();
  medir('memória da página', depois.memoria, 'MB', 12);
  medir('memória a mais', depois.memoria - antes.memoria, 'MB', 2);
  medir('elementos a mais', depois.nos - antes.nos, '', 100);
  medir('ouvintes a mais', depois.ouvintes - antes.ouvintes, '', 10);
});
