// @ts-check
import {
  RespostaInutil,
  criarCerebroDeModelo,
  criarElencoDeModelo,
} from '../publico/jogo/cerebro-modelo.js';
import { comReserva, elencoComPrazo } from '../publico/jogo/cerebro-reserva.js';
import { conferirAcesso, explicar, perguntarAoClaude, semVolta } from './cerebro-claude.js';

/**
 * @typedef {import('../publico/jogo/tipos.js').Cerebro} Cerebro
 * @typedef {import('../publico/jogo/tipos.js').Elenco} Elenco
 */

/** Sem o Claude, de quanto em quanto tempo ver se ele voltou. */
const NOVA_TENTATIVA = 5 * 60_000;
/** Uma falha é tropeço. Tantas seguidas é a API fora do ar, e insistir só atrasa a IA. */
const FALHAS_SEGUIDAS = 5;

/** Nem adianta perguntar agora. A partida segue com frases prontas. */
class ForaDoAr extends Error {}

/**
 * O Claude deste servidor: se dá para jogar com ele agora, quanto já se gastou e
 * quem ele move. Quando não dá, a IA usa frases prontas e ele tenta voltar.
 */
export class Claude {
  #o;
  /** @type {Cerebro} */
  #cerebro;
  /** @type {Elenco} */
  #elenco;
  #uso = { chamadas: 0, entrada: 0, saida: 0, lidos: 0, gravados: 0 };
  #ligado = false;
  #motivo = '';
  #falhas = 0;
  #seguidas = 0;
  #dia = '';
  #hoje = 0;
  /** @type {(() => void) | null} */
  #cancelar = null;
  #fechado = false;

  /**
   * @param {object} o
   * @param {import('@anthropic-ai/sdk').default} o.cliente
   * @param {string} o.modelo
   * @param {'low' | 'medium' | 'high'} o.esforco
   * @param {number} o.chamadasPorDia 0 não limita
   * @param {import('../publico/jogo/tipos.js').Relogio} o.relogio
   * @param {import('../publico/jogo/tipos.js').Sorteio} o.sorteio
   * @param {(texto: string) => void} o.avisar
   */
  constructor(o) {
    this.#o = o;
    const chamar = perguntarAoClaude({ ...o, uso: this.#uso });
    /** @type {import('../publico/jogo/cerebro-modelo.js').Perguntar} */
    const perguntar = async (...pedido) => {
      if (!this.noAr) throw new ForaDoAr();
      this.#hoje += 1;
      if (this.#cheio) o.avisar(`Chegou a ${o.chamadasPorDia} chamadas hoje. Até amanhã, frases prontas.`);
      const resposta = await chamar(...pedido);
      this.#seguidas = 0;
      return resposta;
    };
    this.#cerebro = criarCerebroDeModelo({ perguntar, sorteio: o.sorteio });
    this.#elenco = criarElencoDeModelo({ perguntar, sorteio: o.sorteio });
  }

  get noAr() {
    const dia = new Date(this.#o.relogio.agora()).toDateString();
    if (dia !== this.#dia) {
      this.#dia = dia;
      this.#hoje = 0;
    }
    return this.#ligado && !this.#cheio;
  }

  get #cheio() {
    return this.#o.chamadasPorDia > 0 && this.#hoje >= this.#o.chamadasPorDia;
  }

  /** O modelo que joga agora, ou null se são frases prontas. */
  get modelo() {
    return this.noAr ? this.#o.modelo : null;
  }

  get numeros() {
    return { modelo: this.modelo, ...this.#uso, hoje: this.#hoje, falhas: this.#falhas };
  }

  /** Confere o acesso e, enquanto não houver, volta a conferir de tempos em tempos. */
  async ligar() {
    const { cliente, modelo, relogio, avisar } = this.#o;
    const acesso = await conferirAcesso(cliente, modelo);
    if (this.#fechado) return;
    this.#ligado = acesso.ok;
    if (acesso.ok) {
      this.#seguidas = 0;
      this.#motivo = '';
      avisar(`A IA joga com ${modelo}.`);
      return;
    }
    // O mesmo motivo a cada tentativa só encheria o log.
    if (acesso.motivo !== this.#motivo) {
      avisar(`Sem o Claude (${acesso.motivo}). A IA vai jogar com frases prontas.`);
      this.#motivo = acesso.motivo;
    }
    this.#cancelar = relogio.depois(NOVA_TENTATIVA, () => void this.ligar());
  }

  fechar() {
    this.#fechado = true;
    this.#ligado = false;
    this.#cancelar?.();
  }

  /** @param {Cerebro} reserva @returns {Cerebro} */
  criarIA(reserva) {
    return comReserva({ principal: this.#cerebro, reserva, ...this.#casa });
  }

  /** @returns {Elenco} */
  criarElenco() {
    return elencoComPrazo({ principal: this.#elenco, ...this.#casa });
  }

  get #casa() {
    return {
      relogio: this.#o.relogio,
      aoFalhar: (/** @type {unknown} */ erro) => this.#falhou(erro),
    };
  }

  /** @param {unknown} erro */
  #falhou(erro) {
    if (erro instanceof ForaDoAr) return;
    this.#falhas += 1;
    // Resposta que não serve ainda é resposta: a API está de pé.
    if (!(erro instanceof RespostaInutil)) this.#seguidas += 1;
    const motivo = explicar(erro);
    this.#o.avisar(`A IA usou uma frase pronta: ${motivo}`);
    if (!this.#ligado || (!semVolta(erro) && this.#seguidas < FALHAS_SEGUIDAS)) return;
    this.#ligado = false;
    this.#motivo = motivo;
    this.#o.avisar(`Sem o Claude (${motivo}). Nova tentativa em alguns minutos.`);
    this.#cancelar = this.#o.relogio.depois(NOVA_TENTATIVA, () => void this.ligar());
  }
}
