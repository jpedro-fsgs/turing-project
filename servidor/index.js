// @ts-check
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import o200k from 'js-tiktoken/ranks/o200k_base';
import { WebSocketServer } from 'ws';
import { relogioReal } from '../publico/jogo/relogio.js';
import { sorteioSeguro } from '../publico/jogo/sorteio.js';
import { criarTokenizador } from '../publico/jogo/tokenizador.js';
import { explicar } from './cerebro-claude.js';
import { Claude } from './claude.js';
import { lerConfig } from './config.js';
import { enderecoDe, origemAceita } from './endereco.js';
import { servir } from './estaticos.js';
import { Limites } from './limites.js';
import { criarRegistro } from './registro.js';
import { Salas } from './salas.js';
import { mesmaSenha } from './senha.js';

/**
 * @typedef {import('./config.js').ConfigServidor} ConfigServidor
 * @typedef {import('node:http').IncomingMessage} Pedido
 */

const BATIMENTO = 25_000;
/** Depois da última partida ainda há um placar para ler. */
const PLACAR = 60_000;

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
    ? await criarRegistro({
        pasta: config.pastaDados,
        dias: config.diasDados,
        relogio,
        aoFalhar: (erro) => avisar(`Problema com as partidas gravadas: ${explicar(erro)}`),
      })
    : null;
  const claude = config.modelo
    ? new Claude({
        cliente: cliente ?? new Anthropic(),
        modelo: config.modelo,
        esforco: config.esforco,
        chamadasPorDia: config.chamadasPorDia,
        relogio,
        sorteio,
        avisar,
      })
    : null;
  await claude?.ligar();

  const limites = new Limites({ salasPorEndereco: config.salasPorEndereco, relogio });
  const salas = new Salas({
    maximo: config.maxSalas,
    limites,
    senha: config.senhaSalas,
    relogio,
    sorteio,
    tokenizador,
    ia: claude ?? { modelo: null },
    criarIA: (reserva) => claude?.criarIA(reserva) ?? reserva,
    criarElenco: () => claude?.criarElenco() ?? null,
    registro: registro && { gravar: registro.gravar, dias: config.diasDados },
    avisar,
  });

  const http = createServer((req, res) => {
    if (req.url === '/saude') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ ok: true, ...(administra(req) && numeros()) }));
      return;
    }
    servir(req, res, config.enderecoPublico).catch((erro) => {
      avisar(`Erro ao servir ${req.url}: ${explicar(erro)}`);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });

  /**
   * Os números ficam com quem cuida do servidor: por eles daria para saber, no meio
   * de uma partida, se a IA da sala está escrevendo.
   * @param {Pedido} req
   */
  function administra(req) {
    const dada = req.headers.authorization?.replace(/^Bearer /i, '');
    return config.senhaAdmin !== null && mesmaSenha(dada, config.senhaAdmin);
  }

  const numeros = () => ({
    ...salas.resumo,
    conexoes: wss.clients.size,
    ia: claude?.numeros ?? { modelo: null },
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 });
  /** @type {WeakSet<import('ws').WebSocket>} */
  const vivos = new WeakSet();
  /** Origens recusadas que já foram para o log. @type {Set<string>} */
  const estranhas = new Set();

  http.on('upgrade', (req, socket, head) => {
    // Sem ouvinte, uma conexão que cai aqui derrubaria o processo.
    socket.on('error', () => socket.destroy());
    const recusar = (/** @type {string} */ motivo) =>
      socket.end(`HTTP/1.1 ${motivo}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);

    if (req.url?.split('?')[0] !== '/ws') return recusar('404 Not Found');
    if (!origemAceita(req, config.enderecoPublico)) {
      const { origin = '', host } = req.headers;
      if (!estranhas.has(origin) && estranhas.size < 50) {
        estranhas.add(origin);
        avisar(
          `Conexão recusada: a página é de ${origin} e o servidor atende por ${host}. ` +
            `Se o jogo fica mesmo nesse endereço, ponha ENDERECO_PUBLICO=${origin} no .env.`,
        );
      }
      return recusar('403 Forbidden');
    }
    const endereco = enderecoDe(req, config.proxies);
    const desocupar = limites.ocuparConexao(endereco);
    if (!desocupar) return recusar('429 Too Many Requests');
    socket.once('close', desocupar);

    wss.handleUpgrade(req, socket, head, (ws) => {
      vivos.add(ws);
      ws.on('pong', () => vivos.add(ws));
      // O mesmo vale para um quadro malformado. O 'close' vem em seguida.
      ws.on('error', () => {});
      salas.atender(ws, endereco);
    });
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
  const local = /** @type {import('node:net').AddressInfo} */ (http.address());

  /** @param {number} ms */
  const esperar = (ms) => new Promise((resolver) => relogio.depois(ms, () => resolver(undefined)));

  async function desligar() {
    clearInterval(batimento);
    claude?.fechar();
    salas.fecharTodas();
    for (const ws of wss.clients) ws.close(1001, 'servidor desligando');
    wss.close();
    http.close();
    http.closeAllConnections();
    await registro?.fechar();
  }

  return {
    porta: local.port,
    desligar,

    /** Não começa mais nada, espera as partidas acabarem e desliga. */
    async encerrar() {
      salas.pararDeAbrir();
      const { partidas } = salas;
      if (partidas > 0) {
        const minutos = config.minutosParaDesligar;
        avisar(`Desligando. Partidas andando: ${partidas}. Espero até ${minutos} min por elas.`);
        const limite = relogio.agora() + minutos * 60_000;
        while (salas.partidas > 0 && relogio.agora() < limite) await esperar(1_000);
        if (minutos > 0) await esperar(PLACAR);
      }
      await desligar();
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const servidor = await subir(lerConfig(process.env));
  console.log(`Turing & Turning em http://localhost:${servidor.porta}`);
  // Em desenvolvimento, cada arquivo salvo reinicia o servidor: não há por quem esperar.
  let avisos = process.argv.includes('--dev') ? 1 : 0;
  for (const sinal of /** @type {const} */ (['SIGINT', 'SIGTERM'])) {
    process.on(sinal, () => {
      avisos += 1;
      // O segundo aviso é de quem não quer esperar.
      const fim = avisos === 1 ? servidor.encerrar() : servidor.desligar();
      fim.then(() => process.exit(0));
    });
  }
}
