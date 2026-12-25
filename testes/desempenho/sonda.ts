// Entra no processo do servidor com --import e conta, lá de dentro, o que ele gasta.
import { monitorEventLoopDelay } from 'node:perf_hooks';

/** O que o servidor gastou desde a última vez que perguntaram. */
export interface Gasto {
  /** % de um núcleo do processador. */
  processador: number;
  /** Em ms: quanto uma mensagem pode ter esperado o servidor acabar outra coisa. */
  espera: number;
  /** Em MB. */
  memoria: number;
}

/** O relógio desta conta acorda de tanto em tanto, em ms. O atraso é o que passar disso. */
const RESOLUCAO = 5;

const atraso = monitorEventLoopDelay({ resolution: RESOLUCAO });
atraso.enable();
let uso = process.cpuUsage();
let desde = performance.now();

process.on('message', () => {
  const { user, system } = process.cpuUsage(uso);
  const agora = performance.now();
  const gasto: Gasto = {
    processador: (100 * (user + system)) / 1_000 / (agora - desde),
    espera: Math.max(0, atraso.percentile(99) / 1e6 - RESOLUCAO),
    memoria: process.memoryUsage().rss / 1e6,
  };
  uso = process.cpuUsage();
  desde = agora;
  atraso.reset();
  process.send?.(gasto);
});
