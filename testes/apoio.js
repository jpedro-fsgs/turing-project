import o200k from 'js-tiktoken/ranks/o200k_base';
import { WebSocket } from 'ws';
import { criarTokenizador } from '../publico/jogo/tokenizador.js';

/** Carregar o vocabulário leva quase um segundo, então os testes dividem um só. */
export const tokenizador = criarTokenizador(o200k);

/** Um cérebro que diz sempre o que mandarem. */
export function cerebroFixo({ mensagem = 'uma resposta qualquer', incompleta = false, voto, plano } = {}) {
  return {
    contextos: [],
    async escrever(ctx) {
      this.contextos.push(ctx);
      return { mensagem, incompleta, origem: 'teste', plano };
    },
    async votar(ctx) {
      this.contextos.push(ctx);
      return { voto: voto ?? ctx.outros[0].identidade };
    },
  };
}

export const humano = (id, nome = `Pessoa ${id}`) => ({ id, nome, tipo: 'humano', presente: true });
export const simulado = (id, nome = `Bot ${id}`) => ({ id, nome, tipo: 'simulado', presente: true });

/** O texto de uma mensagem como alguém a vê. */
export const textoDe = ({ trechos }) => trechos.map((t) => t.texto ?? `@${t.mencao}`).join('');

/** O relógio de verdade, só que mais depressa. */
export const relogioRapido = (vezes) => ({
  agora: () => performance.now() * vezes,
  depois(ms, tarefa) {
    const id = setTimeout(tarefa, Math.max(0, ms) / vezes);
    return () => clearTimeout(id);
  },
});

/**
 * Um navegador sem tela, ligado a um servidor de verdade: guarda o que chega e
 * espera pelo que interessa.
 * @param {number} porta
 * @param {object} [primeira] mensagem que vai assim que a conexão abre
 * @param {Record<string, string>} [cabecalhos]
 */
export async function ligar(porta, primeira, cabecalhos = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${porta}/ws`, { headers: cabecalhos });
  const recebidas = [];
  const espera = new Set();
  let fechamento = null;
  const conferirTodas = () => {
    for (const conferir of espera) conferir();
  };
  ws.on('message', (dados) => {
    recebidas.push(JSON.parse(String(dados)));
    conferirTodas();
  });
  ws.on('close', (codigo) => {
    fechamento = codigo;
    conferirTodas();
  });
  await new Promise((ok, erro) => ws.once('open', ok).once('error', erro));
  const c = {
    ws,
    recebidas,
    mandar: (msg) => ws.send(JSON.stringify(msg)),
    ate(condicao, ms = 5_000) {
      return new Promise((ok, erro) => {
        const limite = setTimeout(() => {
          const tipos = recebidas.map((m) => m.codigo ?? m.partida?.fase ?? m.tipo).join(' ');
          erro(new Error(`demorou demais; chegou: ${tipos}; fechou: ${fechamento}`));
        }, ms);
        const conferir = () => {
          const achado = condicao(recebidas, fechamento);
          if (!achado) return;
          clearTimeout(limite);
          espera.delete(conferir);
          ok(achado);
        };
        espera.add(conferir);
        conferir();
      });
    },
    /** A última mensagem deste tipo. */
    tipo: (tipo) => c.ate((r) => r.findLast((m) => m.tipo === tipo)),
    /** A primeira resposta a um pedido de entrar ou de abrir sala. */
    resposta: () => c.ate((r) => r.find((m) => m.tipo === 'ficha' || m.tipo === 'erro')),
    fechou: (codigo) => c.ate((_, fim) => fim === codigo),
  };
  if (primeira) c.mandar(primeira);
  return c;
}
