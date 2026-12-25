import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { WebSocketServer } from 'ws';
import type { IncomingMessage as Pedido } from 'node:http';
import type { WebSocket } from 'ws';
import type { AddressInfo } from 'node:net';
import { relogioReal } from '../jogo/relogio.ts';
import { sorteioSeguro } from '../jogo/sorteio.ts';
import { criarTokenizador } from '../jogo/tokenizador.ts';
import { explicar } from './cerebro-claude.ts';
import { Claude } from './claude.ts';
import { lerConfig } from './config.ts';
import { enderecoDe, origemAceita } from './endereco.ts';
import { Site } from './estaticos.ts';
import { Limites } from './limites.ts';
import { criarRegistro } from './registro.ts';
import { Salas } from './salas.ts';
import { mesmaSenha } from './senha.ts';
import type { ConfigServidor } from './config.ts';
import type { Relogio, Sorteio } from '../jogo/tipos.ts';

/** Onde o build deixa o vocabulário. O caminho vale daqui e também de dist/servidor.js. */
const VOCABULARIO = new URL('../dist/vocabulario.bin', import.meta.url);

/** De quanto em quanto tempo se pergunta a cada conexão se ela ainda está lá. */
const BATIMENTO = 25_000;
/** Depois da última partida ainda há um placar para ler. */
const PLACAR = 60_000;

/**
 * Sobe o servidor. Devolve a porta e como desligar, para os testes usarem o
 * mesmo caminho que a produção.
 */
export async function subir(
  config: ConfigServidor,
  {
    cliente,
    avisar = console.log,
    relogio = relogioReal,
    sorteio = sorteioSeguro(),
    emObras = false,
    batimento = BATIMENTO,
  }: {
    cliente?: Anthropic;
    avisar?: (texto: string) => void;
    relogio?: Relogio;
    sorteio?: Sorteio;
    /** O site muda enquanto o servidor roda. */
    emObras?: boolean;
    /** Em ms, e sempre pelo relógio de verdade: do outro lado há uma rede. */
    batimento?: number;
  } = {},
) {
  const site = await Site.abrir({ recarrega: emObras });
  const tokenizador = criarTokenizador(await readFile(VOCABULARIO));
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
    registro: registro && { gravar: (r) => registro.gravar(r), dias: config.diasDados },
    avisar,
  });

  const http = createServer((req, res) => {
    if (req.url === '/saude') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ ok: true, ...(administra(req) && numeros()) }));
      return;
    }
    site.servir(req, res, config.enderecoPublico).catch((erro) => {
      avisar(`Erro ao servir ${req.url}: ${explicar(erro)}`);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });

  /**
   * Os números ficam com quem cuida do servidor: por eles daria para saber, no meio
   * de uma partida, se a IA da sala está escrevendo.
   */
  function administra(req: Pedido) {
    const dada = req.headers.authorization?.replace(/^Bearer /i, '');
    return config.senhaAdmin !== null && mesmaSenha(dada, config.senhaAdmin);
  }

  const numeros = () => ({
    ...salas.resumo,
    conexoes: wss.clients.size,
    ia: claude?.numeros ?? { modelo: null },
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 });
  const vivos = new WeakSet<WebSocket>();
  /** Origens recusadas que já foram para o log. */
  const estranhas = new Set<string>();

  http.on('upgrade', (req, socket, head) => {
    // Sem ouvinte, uma conexão que cai aqui derrubaria o processo.
    socket.on('error', () => socket.destroy());
    const recusar = (motivo: string) =>
      socket.end(`HTTP/1.1 ${motivo}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);

    const [caminho, busca] = (req.url ?? '').split('?');
    if (caminho !== '/ws') return recusar('404 Not Found');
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
      const pagina = new URLSearchParams(busca).get('pagina');
      if (pagina && !site.tem(`/ativos/${pagina}`)) {
        ws.close(4002, 'a página é de outra versão');
        return;
      }
      salas.atender(ws, endereco);
    });
  });

  // Conexão que some sem avisar (celular sem sinal) só se nota perguntando.
  const perguntar = setInterval(() => {
    for (const ws of wss.clients) {
      if (!vivos.has(ws)) {
        ws.terminate();
        continue;
      }
      vivos.delete(ws);
      ws.ping();
    }
  }, batimento);

  await new Promise<void>((resolver, rejeitar) => {
    http.once('error', rejeitar);
    http.listen(config.porta, config.endereco, resolver);
  });
  const local = http.address() as AddressInfo;

  const esperar = (ms: number) => new Promise<void>((resolver) => relogio.depois(ms, resolver));

  async function desligar() {
    clearInterval(perguntar);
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
  const emObras = process.argv.includes('--dev');
  const servidor = await subir(lerConfig(process.env), { emObras });
  console.log(`Turing & Turning em http://localhost:${servidor.porta}`);
  // Em desenvolvimento, cada arquivo salvo reinicia o servidor: não há por quem esperar.
  let avisos = emObras ? 1 : 0;
  for (const sinal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sinal, () => {
      avisos += 1;
      // O segundo aviso é de quem não quer esperar.
      const fim = avisos === 1 ? servidor.encerrar() : servidor.desligar();
      fim.then(
        () => process.exit(0),
        (erro: unknown) => {
          console.error(erro);
          process.exit(1);
        },
      );
    });
  }
}
