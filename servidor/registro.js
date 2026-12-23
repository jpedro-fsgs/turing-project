// @ts-check
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** @typedef {import('../publico/jogo/registro.js').Registro} Registro */

const DIA = 86_400_000;
/**
 * O dia e o número da partida. O número é o que as pessoas veem no fim dela. O pedaço
 * que uma queda deixou também tem conversa de gente, e precisa sumir do mesmo jeito.
 */
const NOME = /^(\d{4}-\d{2}-\d{2})_([A-Z0-9]{4}-[A-Z0-9]{4})\.json(\.parte)?$/;

/** @param {string} pasta */
const pastaDasPartidas = (pasta) => join(pasta, 'partidas');

/**
 * Grava cada partida num arquivo, para dar para apagar uma sem mexer nas outras.
 * As que passam do prazo somem sozinhas.
 *
 * @param {object} o
 * @param {string} o.pasta
 * @param {number} o.dias quanto guardar; 0 guarda para sempre
 * @param {import('../publico/jogo/tipos.js').Relogio} o.relogio
 * @param {(erro: unknown) => void} o.aoFalhar
 */
export async function criarRegistro({ pasta, dias, relogio, aoFalhar }) {
  const destino = pastaDasPartidas(pasta);
  await mkdir(destino, { recursive: true });
  let fila = Promise.resolve();
  let cancelar = () => {};

  const limpar = () => {
    fila = fila.then(() => apagarAntigas(pasta, dias, relogio.agora())).catch(aoFalhar);
    cancelar = relogio.depois(DIA, limpar);
  };
  if (dias > 0) limpar();

  return {
    /** @param {Registro} registro */
    gravar(registro) {
      const { quando, partida } = registro.resumo;
      const arquivo = join(destino, `${quando.slice(0, 10)}_${partida}.json`);
      fila = fila
        .then(async () => {
          // São conversas de pessoas: só quem roda o servidor lê.
          await writeFile(`${arquivo}.parte`, `${JSON.stringify(registro)}\n`, { mode: 0o600 });
          await rename(`${arquivo}.parte`, arquivo);
        })
        .catch(aoFalhar);
    },
    /** Espera o que estiver na fila, antes de desligar. */
    fechar() {
      cancelar();
      return fila;
    },
  };
}

/** Os arquivos das partidas gravadas, da mais antiga para a mais nova. @param {string} pasta */
async function listar(pasta) {
  const nomes = await readdir(pastaDasPartidas(pasta)).catch((erro) => {
    if (erro.code === 'ENOENT') return [];
    throw erro;
  });
  return nomes.sort().flatMap((nome) => {
    const [, dia, numero, parte] = nome.match(NOME) ?? [];
    return dia ? [{ dia, numero, inteira: !parte, arquivo: join(pastaDasPartidas(pasta), nome) }] : [];
  });
}

/** @param {string} pasta @param {number} dias @param {number} agora */
async function apagarAntigas(pasta, dias, agora) {
  const limite = new Date(agora - dias * DIA).toISOString().slice(0, 10);
  for (const { dia, arquivo } of await listar(pasta)) if (dia < limite) await rm(arquivo);
}

/** Devolve se havia o que apagar. @param {string} pasta @param {string} numero */
export async function apagarPartida(pasta, numero) {
  const achadas = (await listar(pasta)).filter((p) => p.numero === numero);
  for (const { arquivo } of achadas) await rm(arquivo);
  return achadas.length > 0;
}

/**
 * Junta tudo em JSON Lines, para análise: um arquivo de mensagens e um de partidas.
 * @param {string} pasta
 * @param {string} destino
 * @returns {Promise<number>} quantas partidas foram
 */
export async function juntarPartidas(pasta, destino) {
  /** @type {Registro[]} */
  const registros = [];
  for (const { arquivo, inteira } of await listar(pasta)) {
    if (inteira) registros.push(JSON.parse(await readFile(arquivo, 'utf8')));
  }
  const linhas = (/** @type {unknown[]} */ itens) =>
    itens.map((item) => `${JSON.stringify(item)}\n`).join('');
  await mkdir(destino, { recursive: true });
  const soDono = { mode: 0o600 };
  await writeFile(join(destino, 'mensagens.jsonl'), linhas(registros.flatMap((r) => r.mensagens)), soDono);
  await writeFile(join(destino, 'partidas.jsonl'), linhas(registros.map((r) => r.resumo)), soDono);
  return registros.length;
}
