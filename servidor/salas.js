// @ts-check
import { WebSocket } from 'ws';
import { CODIGO } from '../publico/jogo/regras.js';
import { Recusa, Sala } from '../publico/jogo/sala.js';
import { sortearCodigo } from '../publico/jogo/sorteio.js';
import { limparCodigo } from '../publico/jogo/texto.js';
import { mesmaSenha } from './senha.js';

/**
 * @typedef {import('../publico/jogo/tipos.js').Cerebro} Cerebro
 * @typedef {import('../publico/jogo/tipos.js').Elenco} Elenco
 * @typedef {import('../publico/jogo/tipos.js').InfoIA} InfoIA
 * @typedef {import('../publico/jogo/tipos.js').MensagemServidor} MensagemServidor
 * @typedef {import('../publico/jogo/registro.js').Registro} Registro
 */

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
  #fechando = false;
  #o;

  /**
   * @param {object} o
   * @param {number} o.maximo
   * @param {import('./limites.js').Limites} o.limites
   * @param {string | null} o.senha a que se pede para abrir uma sala; null não pede
   * @param {import('../publico/jogo/tipos.js').Relogio} o.relogio
   * @param {import('../publico/jogo/tipos.js').Sorteio} o.sorteio
   * @param {import('../publico/jogo/tipos.js').Tokenizador} o.tokenizador
   * @param {InfoIA} o.ia
   * @param {(reserva: Cerebro) => Cerebro} o.criarIA
   * @param {() => Elenco | null} o.criarElenco
   * @param {{ gravar: (registro: Registro) => void, dias: number } | null} o.registro
   * @param {(texto: string) => void} o.avisar
   */
  constructor(o) {
    this.#o = o;
  }

  get resumo() {
    let pessoas = 0;
    for (const sala of this.#salas.values()) pessoas += sala.pessoas;
    return { salas: this.#salas.size, partidas: this.partidas, pessoas };
  }

  /** Quantas partidas estão andando. */
  get partidas() {
    return [...this.#salas.values()].filter((sala) => sala.jogando).length;
  }

  /** O servidor vai desligar: não abre sala nem partida, e avisa quem já está em uma. */
  pararDeAbrir() {
    this.#fechando = true;
    for (const sala of this.#salas.values()) sala.avisarFechamento();
  }

  fecharTodas() {
    for (const sala of [...this.#salas.values()]) sala.fechar('reinicio');
  }

  /** @param {WebSocket} ws @param {string | null} endereco de onde vem, ou null se não dá para saber */
  atender(ws, endereco) {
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
        const entrou = this.#receber(msg, endereco, ws);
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
   * @param {string | null} endereco
   * @param {WebSocket} ws
   */
  #receber(msg, endereco, ws) {
    const { limites } = this.#o;
    if (msg.tipo === 'criar' || msg.tipo === 'treinar') {
      this.#conferirSenha(msg.senha, endereco, ws);
      const sala = this.#abrir(endereco);
      try {
        return { sala, ...sala.entrar({ nome: msg.nome }) };
      } catch (erro) {
        sala.fechar();
        throw erro;
      }
    }
    if (msg.tipo === 'entrar') {
      const sala = this.#salas.get(limparCodigo(msg.codigo));
      // Quem já tem lugar volta a ele, mesmo que alguém da mesma rede ande chutando códigos.
      if (!sala?.reconhece(msg)) this.#conferirTentativas(endereco, ws);
      if (!sala) {
        limites.errou(endereco, ws);
        throw new Recusa(
          'sala-inexistente',
          'Não há sala aberta com esse código. Confira as letras ou crie uma sala.',
        );
      }
      return { sala, ...sala.entrar({ nome: msg.nome, ficha: msg.ficha, cadeira: msg.cadeira }) };
    }
    return null;
  }

  /** @param {unknown} dada @param {string | null} endereco @param {WebSocket} ws */
  #conferirSenha(dada, endereco, ws) {
    const { senha, limites } = this.#o;
    if (senha === null) return;
    if (typeof dada !== 'string' || dada === '') {
      throw new Recusa('senha', 'Este servidor pede uma senha para abrir salas. Quem cuida dele sabe qual é.');
    }
    this.#conferirTentativas(endereco, ws);
    if (mesmaSenha(dada, senha)) return;
    limites.errou(endereco, ws);
    throw new Recusa('senha', 'A senha não é essa. Confira e tente de novo.');
  }

  /** @param {string | null} endereco @param {WebSocket} ws */
  #conferirTentativas(endereco, ws) {
    if (!this.#o.limites.bloqueado(endereco, ws)) return;
    throw new Recusa('tentativas', 'Foram muitas tentativas erradas. Espere uns minutos e tente de novo.');
  }

  /** @param {string | null} endereco */
  #abrir(endereco) {
    const { maximo, limites, relogio, sorteio, tokenizador, ia, criarIA, criarElenco, registro, avisar } =
      this.#o;
    if (this.#fechando) {
      throw new Recusa('fechando', 'O servidor vai reiniciar. Tente de novo daqui a alguns minutos.');
    }
    if (this.#salas.size >= maximo) {
      throw new Recusa('servidor-cheio', 'O servidor está com todas as salas ocupadas. Tente daqui a pouco.');
    }
    const desocupar = limites.ocuparSala(endereco);
    if (!desocupar) {
      throw new Recusa('salas-demais', 'Já há muitas salas abertas da sua rede. Feche uma antes de abrir outra.');
    }
    let codigo;
    do {
      codigo = sortearCodigo(sorteio, CODIGO.letras, CODIGO.tamanho);
    } while (this.#salas.has(codigo));
    const sala = new Sala({
      codigo,
      relogio,
      sorteio,
      tokenizador,
      ia,
      criarIA,
      criarElenco,
      registro,
      fechando: () => this.#fechando,
      aoFalhar: (erro) => avisar(`Defeito na sala ${codigo}: ${erro instanceof Error ? erro.stack : erro}`),
      enviar: (id, msg) => {
        const ws = this.#conexoes.get(id);
        if (!ws) return;
        mandar(ws, msg);
        if (msg.tipo === 'fora') this.#conexoes.delete(id);
      },
      aoFechar: () => {
        this.#salas.delete(codigo);
        desocupar();
      },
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
