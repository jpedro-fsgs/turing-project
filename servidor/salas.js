// @ts-check
import { WebSocket } from 'ws';
import { Recusa, Sala } from '../publico/jogo/sala.js';

/**
 * @typedef {import('../publico/jogo/tipos.js').Cerebro} Cerebro
 * @typedef {import('../publico/jogo/tipos.js').InfoIA} InfoIA
 * @typedef {import('../publico/jogo/tipos.js').MensagemServidor} MensagemServidor
 * @typedef {import('../publico/jogo/registro.js').Registro} Registro
 */

/** Consoantes sem par parecido: o código é para ditar em voz alta. */
const LETRAS = 'BCDFGHJKLMNPQRSTVWXZ';
const TAMANHO_CODIGO = 4;

/** Folga para quem digita rápido, e pouco para quem quer entupir o servidor. */
const RITMO = Object.freeze({ porSegundo: 30, reserva: 90 });
const FILA_MAXIMA = 1_000_000;

/**
 * As salas abertas e quem está ligado a elas.
 */
export class Salas {
  /** @type {Map<string, Sala>} */
  #salas = new Map();
  /** Conexão atual de cada jogador. @type {Map<string, WebSocket>} */
  #conexoes = new Map();
  #o;

  /**
   * @param {object} o
   * @param {number} o.maximo
   * @param {import('../publico/jogo/tipos.js').Relogio} o.relogio
   * @param {import('../publico/jogo/tipos.js').Sorteio} o.sorteio
   * @param {import('../publico/jogo/tipos.js').Tokenizador} o.tokenizador
   * @param {InfoIA} o.ia
   * @param {(reserva: Cerebro) => Cerebro} o.criarIA
   * @param {((registro: Registro) => void) | null} o.gravar
   * @param {(texto: string) => void} o.avisar
   */
  constructor(o) {
    this.#o = o;
  }

  get resumo() {
    let pessoas = 0;
    for (const sala of this.#salas.values()) pessoas += sala.pessoas;
    return { salas: this.#salas.size, pessoas };
  }

  fecharTodas() {
    for (const sala of [...this.#salas.values()]) sala.fechar();
  }

  /** @param {WebSocket} ws */
  atender(ws) {
    /** @type {Sala | null} */
    let sala = null;
    let id = '';
    let creditos = Number(RITMO.reserva);
    let ultima = Date.now();

    ws.on('message', (dados, binario) => {
      const agora = Date.now();
      creditos = Math.min(RITMO.reserva, creditos + ((agora - ultima) / 1000) * RITMO.porSegundo);
      ultima = agora;
      if (binario || creditos < 1) {
        ws.close(1008, 'mensagens demais');
        return;
      }
      creditos -= 1;

      const msg = lerMensagem(String(dados));
      if (!msg) {
        ws.close(1007, 'mensagem ilegível');
        return;
      }
      if (msg.tipo === 'ping') {
        mandar(ws, { tipo: 'pong' });
        return;
      }
      try {
        if (sala && this.#conexoes.get(id) === ws) {
          sala.tratar(id, msg);
          return;
        }
        const entrou = this.#receber(msg);
        if (!entrou) return;
        ({ sala, id } = entrou);
        // A mesma pessoa em outra aba: a mais nova fica com o lugar.
        const antiga = this.#conexoes.get(id);
        this.#conexoes.set(id, ws);
        if (antiga && antiga !== ws) antiga.close(4001, 'aberto em outra aba');
        mandar(ws, { tipo: 'ficha', codigo: sala.codigo, ficha: entrou.ficha });
        if (msg.tipo === 'treinar') sala.prepararTreino(id);
      } catch (erro) {
        if (erro instanceof Recusa) {
          mandar(ws, { tipo: 'erro', codigo: erro.codigo, mensagem: erro.message });
          return;
        }
        // Defeito nosso: derruba só esta conexão, e não as outras salas.
        this.#o.avisar(`Erro ao tratar "${msg.tipo}": ${/** @type {Error} */ (erro).stack}`);
        ws.close(1011, 'erro no servidor');
      }
    });

    ws.on('close', () => {
      if (!sala || this.#conexoes.get(id) !== ws) return;
      this.#conexoes.delete(id);
      sala.desconectar(id);
    });
  }

  /**
   * A primeira mensagem de uma conexão: abrir sala, treinar ou entrar numa.
   * @param {Record<string, unknown>} msg
   */
  #receber(msg) {
    if (msg.tipo === 'criar' || msg.tipo === 'treinar') {
      if (this.#salas.size >= this.#o.maximo) {
        throw new Recusa('servidor-cheio', 'O servidor está com todas as salas ocupadas. Tente daqui a pouco.');
      }
      const sala = this.#abrir();
      try {
        return { sala, ...sala.entrar({ nome: msg.nome }) };
      } catch (erro) {
        sala.fechar();
        throw erro;
      }
    }
    if (msg.tipo === 'entrar') {
      const codigo = typeof msg.codigo === 'string' ? msg.codigo.trim().toUpperCase() : '';
      const sala = this.#salas.get(codigo);
      if (!sala) {
        throw new Recusa(
          'sala-inexistente',
          'Não há sala aberta com esse código. Confira as letras ou crie uma sala.',
        );
      }
      return { sala, ...sala.entrar({ nome: msg.nome, ficha: msg.ficha }) };
    }
    return null;
  }

  #abrir() {
    const { relogio, sorteio, tokenizador, ia, criarIA, gravar } = this.#o;
    let codigo;
    do {
      codigo = Array.from({ length: TAMANHO_CODIGO }, () => sorteio.escolher([...LETRAS])).join('');
    } while (this.#salas.has(codigo));
    const sala = new Sala({
      codigo,
      relogio,
      sorteio,
      tokenizador,
      ia,
      criarIA,
      gravar,
      enviar: (id, msg) => {
        const ws = this.#conexoes.get(id);
        if (!ws) return;
        mandar(ws, msg);
        if (msg.tipo === 'fora') this.#conexoes.delete(id);
      },
      aoFechar: () => this.#salas.delete(codigo),
    });
    this.#salas.set(codigo, sala);
    return sala;
  }
}

/** @param {WebSocket} ws @param {MensagemServidor} msg */
function mandar(ws, msg) {
  if (ws.readyState !== WebSocket.OPEN) return;
  // Quem não lê o que recebe não pode acumular memória aqui.
  if (ws.bufferedAmount > FILA_MAXIMA) ws.terminate();
  else ws.send(JSON.stringify(msg));
}

/** @param {string} texto @returns {Record<string, unknown> | null} */
function lerMensagem(texto) {
  try {
    const msg = JSON.parse(texto);
    return msg && typeof msg === 'object' && !Array.isArray(msg) ? msg : null;
  } catch {
    return null;
  }
}
