// Uma medida com o limite dela: mostra o número e reclama se ele passou.
import assert from 'node:assert/strict';

const numero = new Intl.NumberFormat('pt-BR', { maximumSignificantDigits: 3 });

/** @param limite o que ainda é aceitável, com folga para uma máquina mais lenta que a nossa */
export function medir(nome: string, valor: number, unidade: string, limite: number) {
  const conta = `${numero.format(valor)} ${unidade}`.trim();
  const teto = `${numero.format(limite)} ${unidade}`.trim();
  console.log(`  ${nome.padEnd(30)} ${conta.padStart(10)}   (até ${teto})`);
  assert.ok(valor <= limite, `${nome}: ${conta}, e o limite é ${teto}`);
}

/** Quanto uma tarefa costuma demorar, em ms: a mediana de várias vezes. */
export async function cronometrar(vezes: number, tarefa: () => unknown) {
  const tempos: number[] = [];
  for (let i = 0; i < vezes; i++) {
    const inicio = performance.now();
    await tarefa();
    tempos.push(performance.now() - inicio);
  }
  return tempos.sort((a, b) => a - b)[Math.floor(vezes / 2)];
}
