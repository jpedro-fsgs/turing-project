// @ts-check
import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

/** @typedef {import('../publico/jogo/registro.js').Registro} Registro */

/**
 * Grava as partidas em JSON Lines, um arquivo de mensagens e um de partidas. As
 * gravações entram em fila, para duas salas que acabam juntas não se misturarem.
 *
 * @param {string} pasta
 * @param {(erro: unknown) => void} aoFalhar
 */
export async function criarRegistro(pasta, aoFalhar) {
  await mkdir(pasta, { recursive: true });
  let fila = Promise.resolve();
  const linhas = (/** @type {unknown[]} */ itens) =>
    itens.map((item) => `${JSON.stringify(item)}\n`).join('');

  return {
    /** @param {Registro} registro */
    gravar({ mensagens, resumo }) {
      fila = fila
        .then(async () => {
          await appendFile(join(pasta, 'mensagens.jsonl'), linhas(mensagens));
          await appendFile(join(pasta, 'partidas.jsonl'), linhas([resumo]));
        })
        .catch(aoFalhar);
    },
    /** Espera o que estiver na fila, antes de desligar. */
    fechar: () => fila,
  };
}
