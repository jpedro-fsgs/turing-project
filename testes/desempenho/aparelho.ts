// O aparelho em que se mede: um celular de entrada, numa rede ruim. É sempre o mesmo, num
// computador rápido ou num lento.
import { connect, createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import type { CDPSession, Page } from 'playwright/test';

export const CELULAR = Object.freeze({
  viewport: { width: 360, height: 740 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});

/** Quanto o processador do celular demora em `fazerConta`, em ms. */
const CONTA_NO_CELULAR = 550;

/** Um pouco do que toda página faz: textos, listas e objetos. Devolve quantos ms levou. */
function fazerConta() {
  const inicio = performance.now();
  const vistos = new Map<string, number>();
  for (let i = 0; i < 1_500_000; i++) {
    const chave = `palavra ${i % 5_000}`;
    vistos.set(chave, (vistos.get(chave) ?? 0) + chave.length);
  }
  const ordem = Array.from(vistos, ([texto, vezes]) => ({ texto, vezes }));
  ordem.sort((a, b) => a.vezes - b.vezes || a.texto.localeCompare(b.texto));
  return performance.now() - inicio;
}

/** 4G ruim: 150 ms de ida e volta e 1,6 Mbps, como no Lighthouse. */
const REDE_RUIM = Object.freeze({
  offline: false,
  latency: 150,
  downloadThroughput: 1_600_000 / 8,
  uploadThroughput: 750_000 / 8,
});

export async function deixarLento(cdp: CDPSession, { rede = false } = {}) {
  const tempos: number[] = [];
  for (let i = 0; i < 5; i++) {
    const expression = `(${fazerConta.toString()})()`;
    const { result } = await cdp.send('Runtime.evaluate', { expression });
    tempos.push(result.value as number);
  }
  // A mais rápida é a que nada atrapalhou.
  const rate = Math.max(1, CONTA_NO_CELULAR / Math.min(...tempos));
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  if (!rede) return;
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', REDE_RUIM);
}

/**
 * Outro endereço para o mesmo servidor, que conta o que ele manda. A página não serve
 * para isso: ela não vê o que o service worker baixa, e conta como baixado o que não foi.
 */
export async function contarRede(porta: number) {
  let kb = 0;
  const cano = createServer((navegador) => {
    const servidor = connect(porta, 'localhost');
    servidor.on('data', (dados) => (kb += dados.length / 1000));
    navegador.on('error', () => servidor.destroy()).pipe(servidor);
    servidor.on('error', () => navegador.destroy()).pipe(navegador);
  });
  await new Promise<void>((pronto) => cano.listen(0, 'localhost', pronto));
  return {
    endereco: `http://localhost:${(cano.address() as AddressInfo).port}/`,
    /** Quantos KB vieram desde a última vez. */
    ler() {
      const vieram = kb;
      kb = 0;
      return vieram;
    },
    fechar: () => cano.close(),
  };
}

/** Começa a contar quanto do tempo a página ocupa o processador. O que devolve diz a conta, em %. */
export async function ocupacao(cdp: CDPSession) {
  await cdp.send('Performance.enable');
  const ler = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics');
    const valor = (nome: string) => metrics.find((m) => m.name === nome)?.value ?? 0;
    return { ocupada: valor('TaskDuration'), agora: valor('Timestamp') };
  };
  const antes = await ler();
  return async () => {
    const depois = await ler();
    return (100 * (depois.ocupada - antes.ocupada)) / (depois.agora - antes.agora);
  };
}

/** O que o navegador anota enquanto a página roda. Tempos em ms. */
export interface Anotacoes {
  /** Primeira vez em que algo aparece, e quando aparece o maior pedaço da tela. */
  primeira: number;
  maior: number;
  /** Tarefas de mais de 50 ms: enquanto uma roda, a página não responde. */
  longas: number[];
  /** Da tecla à tela que mostra a letra. */
  teclas: number[];
  /** De um quadro ao seguinte. */
  quadros: number[];
  /** Quanto da tela mudou de lugar sem a pessoa ter tocado em nada. */
  saltos: number;
}

/** Começa a anotar. Precisa vir antes de abrir a página. */
export async function anotar(aba: Page) {
  await aba.addInitScript(() => {
    const notas: Anotacoes = {
      primeira: 0,
      maior: 0,
      longas: [],
      teclas: [],
      quadros: [],
      saltos: 0,
    };
    Object.assign(globalThis, { notas });
    const ouvir = (type: string, usar: (e: PerformanceEntry) => void, mais = {}) =>
      new PerformanceObserver((lista) => lista.getEntries().forEach(usar)).observe({
        type,
        buffered: true,
        ...mais,
      });
    ouvir('paint', (e) => {
      if (e.name === 'first-contentful-paint') notas.primeira = e.startTime;
    });
    ouvir('largest-contentful-paint', (e) => {
      notas.maior = e.startTime;
    });
    ouvir('longtask', (e) => notas.longas.push(e.duration));
    ouvir('layout-shift', (e) => {
      const { value, hadRecentInput } = e as PerformanceEntry & {
        value: number;
        hadRecentInput: boolean;
      };
      if (!hadRecentInput) notas.saltos += value;
    });
    ouvir(
      'event',
      (e) => {
        if (['keydown', 'keypress', 'input', 'keyup'].includes(e.name))
          notas.teclas.push(e.duration);
      },
      { durationThreshold: 16 },
    );
    let antes = performance.now();
    const contar = (agora: number) => {
      notas.quadros.push(agora - antes);
      antes = agora;
      requestAnimationFrame(contar);
    };
    requestAnimationFrame(contar);
  });
}

export const lerNotas = (aba: Page) =>
  aba.evaluate(() => (globalThis as unknown as { notas: Anotacoes }).notas);

/** Joga fora o que foi anotado até aqui, para medir só o que vem agora. */
export const zerarNotas = (aba: Page) =>
  aba.evaluate(() => {
    const { notas } = globalThis as unknown as { notas: Anotacoes };
    Object.assign(notas, { longas: [], teclas: [], quadros: [], saltos: 0 });
  });

/** O valor que uma fração das medidas não passa. */
export function percentil(medidas: readonly number[], fracao: number) {
  const ordem = [...medidas].sort((a, b) => a - b);
  return ordem[Math.min(ordem.length - 1, Math.floor(fracao * ordem.length))] ?? 0;
}

/** O tempo em que a página ficou travada além dos 50 ms que ninguém nota. */
export const travada = (longas: readonly number[]) =>
  longas.reduce((soma, ms) => soma + Math.max(0, ms - 50), 0);
