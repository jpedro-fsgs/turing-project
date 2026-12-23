// @ts-check
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import o200k from 'js-tiktoken/ranks/o200k_base';
import { WebSocketServer } from 'ws';
import { comReserva } from '../publico/jogo/cerebro-reserva.js';
import { relogioReal } from '../publico/jogo/relogio.js';
import { sorteioSeguro } from '../publico/jogo/sorteio.js';
import { criarTokenizador } from '../publico/jogo/tokenizador.js';
import { conferirAcesso, criarCerebroClaude, explicar, semVolta } from './cerebro-claude.js';
import { lerConfig } from './config.js';
import { servir } from './estaticos.js';
import { criarRegistro } from './registro.js';
import { Salas } from './salas.js';

/**
 * @typedef {import('./config.js').ConfigServidor} ConfigServidor
 * @typedef {import('../publico/jogo/tipos.js').Cerebro} Cerebro
 */

const BATIMENTO = 25_000;

/**
 * Sobe o servidor. Devolve a porta e como desligar, para os testes usarem o
 * mesmo caminho que a produção.
 *
 * @param {ConfigServidor} config
 * @param {object} [extra]
 * @param {Anthropic} [extra.cliente]
 * @param {(texto: string) => void} [extra.avisar]
 * @param {import('../publico/jogo/tipos.js').Relogio} [extra.relogio]
 */
export async function subir(
  config,
  { cliente, avisar = console.log, relogio = relogioReal } = {},
) {
  const sorteio = sorteioSeguro();
  const tokenizador = criarTokenizador(o200k);
  const registro = config.pastaDados
    ? await criarRegistro(config.pastaDados, (erro) =>
        avisar(`Não foi possível gravar a partida: ${explicar(erro)}`),
      )
    : null;

  /** @type {import('../publico/jogo/tipos.js').InfoIA} */
  const ia = { modelo: null };
  const uso = { chamadas: 0, entrada: 0, saida: 0, cache: 0 };
  let falhas = 0;
  const claude = config.modelo ? await ligarClaude(config.modelo) : null;

  /** @param {string} modelo */
  async function ligarClaude(modelo) {
    const usado = cliente ?? new Anthropic();
    const acesso = await conferirAcesso(usado, modelo);
    if (!acesso.ok) {
      avisar(`Sem o Claude (${acesso.motivo}). A IA vai jogar com frases prontas.`);
      return null;
    }
    ia.modelo = modelo;
    avisar(`A IA joga com ${modelo}.`);
    return criarCerebroClaude({ cliente: usado, modelo, esforco: config.esforco, sorteio, uso });
  }

  const salas = new Salas({
    maximo: config.maxSalas,
    relogio,
    sorteio,
    tokenizador,
    ia,
    avisar,
    gravar: registro ? (r) => registro.gravar(r) : null,
    criarIA(/** @type {Cerebro} */ reserva) {
      if (!claude || !ia.modelo) return reserva;
      return comReserva({
        principal: claude,
        reserva,
        relogio,
        aoFalhar(erro) {
          falhas += 1;
          avisar(`A IA usou uma frase pronta: ${explicar(erro)}`);
          // As próximas salas já abrem avisando que é com frases prontas.
          if (semVolta(erro)) ia.modelo = null;
        },
      });
    },
  });

  const http = createServer((req, res) => {
    if (req.url === '/saude') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ ...salas.resumo, ia: { ...ia, ...uso, falhas } }));
      return;
    }
    servir(req, res).catch((erro) => {
      avisar(`Erro ao servir ${req.url}: ${explicar(erro)}`);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });

  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 8 * 1024 });
  /** @type {WeakSet<import('ws').WebSocket>} */
  const vivos = new WeakSet();
  wss.on('connection', (ws) => {
    vivos.add(ws);
    ws.on('pong', () => vivos.add(ws));
    // Sem ouvinte, um quadro malformado derrubaria o processo. O 'close' vem em seguida.
    ws.on('error', () => {});
    salas.atender(ws);
  });
  // Conexão que some sem avisar (celular sem sinal) só se nota perguntando.
  const batimento = setInterval(() => {
    for (const ws of wss.clients) {
      if (!vivos.has(ws)) {
        ws.terminate();
        continue;
      }
      vivos.delete(ws);
      ws.ping();
    }
  }, BATIMENTO);

  await new Promise((resolver, rejeitar) => {
    http.once('error', rejeitar);
    http.listen(config.porta, config.endereco, () => resolver(undefined));
  });
  const endereco = /** @type {import('node:net').AddressInfo} */ (http.address());

  return {
    porta: endereco.port,
    async desligar() {
      clearInterval(batimento);
      salas.fecharTodas();
      for (const ws of wss.clients) ws.close(1001, 'servidor desligando');
      wss.close();
      http.close();
      http.closeAllConnections();
      await registro?.fechar();
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const servidor = await subir(lerConfig(process.env));
  console.log(`Turing reverso em http://localhost:${servidor.porta}`);
  for (const sinal of /** @type {const} */ (['SIGINT', 'SIGTERM'])) {
    process.once(sinal, () => servidor.desligar().then(() => process.exit(0)));
  }
}
