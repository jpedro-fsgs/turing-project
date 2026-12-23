// @ts-check
import { relogioReal } from '../jogo/relogio.js';
import { aplicarSugestao } from '../jogo/sugestoes.js';
import { ESTADO_INICIAL, aplicar } from './estado.js';

/**
 * @typedef {import('../jogo/tipos.js').MensagemServidor} MensagemServidor
 * @typedef {import('../jogo/tipos.js').Rascunho} Rascunho
 * @typedef {import('../jogo/tipos.js').Relogio} Relogio
 * @typedef {import('./estado.js').Estado} Estado
 */

/**
 * Por onde as mensagens viajam: um WebSocket, ou uma sala dentro da página. Os
 * avisos só podem chegar depois que a função que abre o canal devolveu.
 *
 * @typedef {object} Avisos
 * @property {() => void} aoAbrir
 * @property {(msg: MensagemServidor) => void} aoReceber
 * @property {(codigo: number) => void} aoFechar
 *
 * @typedef {object} Canal
 * @property {(msg: Record<string, unknown>) => void} enviar
 * @property {() => void} fechar
 */

/**
 * O lugar guardado na sala, para sobreviver a uma página recarregada. `cadeira` é a
 * ficha que outra aba deste navegador recebeu naquela sala.
 * @typedef {{ codigo: string, ficha: string }} Lugar
 * @typedef {object} Guarda
 * @property {() => Lugar | null} ler
 * @property {(lugar: Lugar | null) => void} gravar
 * @property {(codigo: string) => string | undefined} cadeira
 */

/**
 * parada: sem sala e sem conexão. religando: caiu e está tentando voltar.
 * outra-aba: o mesmo lugar foi aberto em outra aba, que ficou com ele.
 * @typedef {'parada' | 'ligando' | 'ligada' | 'religando' | 'outra-aba'} Rede
 */

/** Várias teclas viram um envio só. O stream dá tempo de sobra para isso. */
const ATRASO_RASCUNHO = 80;
const ESPERAS = Object.freeze([400, 1_000, 2_000, 4_000, 8_000]);
const ABERTO_EM_OUTRA_ABA = 4001;

/**
 * Tudo o que a tela mostra, e o que ela pode pedir. Guarda o estado, fala com o
 * servidor e volta sozinha quando a conexão cai.
 */
export class Loja {
  /** @type {Estado} */
  jogo = ESTADO_INICIAL;
  /** @type {Rede} */
  rede = 'parada';

  #abrirCanal;
  #guarda;
  #relogio;
  /** @type {Set<() => void>} */
  #ouvintes = new Set();
  /** @type {Canal | null} */
  #canal = null;
  /** O que dizer assim que a conexão abrir. @type {Record<string, unknown> | null} */
  #primeira = null;
  #tentativas = 0;
  /** @type {(() => void) | null} */
  #cancelarRetorno = null;
  /** @type {(() => void) | null} */
  #cancelarRascunho = null;

  /**
   * @param {object} o
   * @param {(avisos: Avisos) => Canal} o.abrirCanal
   * @param {Guarda} o.guarda
   * @param {Relogio} [o.relogio]
   */
  constructor({ abrirCanal, guarda, relogio = relogioReal }) {
    this.#abrirCanal = abrirCanal;
    this.#guarda = guarda;
    this.#relogio = relogio;
  }

  /** @param {() => void} ouvinte @returns {() => void} */
  assinar(ouvinte) {
    this.#ouvintes.add(ouvinte);
    return () => void this.#ouvintes.delete(ouvinte);
  }

  // ─── Entrar, voltar e sair ──────────────────────────────────────────────

  /**
   * Abrir sala ou treinar. O resultado chega como mudança de estado: uma sala, ou
   * um erro.
   * @param {Record<string, unknown>} msg
   */
  pedir(msg) {
    this.#mudar({ ...this.jogo, erro: null, fora: null });
    if (this.rede === 'ligada') this.#canal?.enviar(msg);
    else this.#ligar(msg, 'ligando');
  }

  /** @param {string} nome @param {string} codigo */
  entrar(nome, codigo) {
    this.pedir({ tipo: 'entrar', nome, codigo, cadeira: this.#guarda.cadeira(codigo) });
  }

  /** Volta ao lugar guardado, se houver um. Devolve se há. */
  retomar() {
    const lugar = this.#guarda.ler();
    if (!lugar) return false;
    this.#tentativas = 0;
    this.#religar(lugar);
    return true;
  }

  sair() {
    this.enviar({ tipo: 'sair' });
    // Se a conexão caiu, ninguém vai responder: sai daqui mesmo.
    if (this.rede !== 'ligada') this.#esquecer({ ...ESTADO_INICIAL, fora: 'saiu' });
  }

  /** @param {Record<string, unknown>} msg */
  enviar(msg) {
    if (this.rede !== 'ligada') return;
    // O erro era sobre o que a pessoa tentou antes.
    if (this.jogo.erro) this.#mudar({ ...this.jogo, erro: null });
    this.#canal?.enviar(msg);
  }

  // ─── Escrever ───────────────────────────────────────────────────────────

  /** @param {string} texto já passado por `limparRascunho` */
  escrever(texto) {
    if (texto === this.jogo.rascunho.texto) return;
    this.#mudarRascunho({ texto, pronta: false });
    this.#agendarRascunho();
  }

  terminar() {
    const { texto } = this.jogo.rascunho;
    if (texto.trim() === '') return;
    this.#largarRascunho();
    this.enviar({ tipo: 'terminar', texto });
    this.#mudarRascunho({ pronta: true });
  }

  /** @param {string} palavra */
  usarSugestao(palavra) {
    const { rascunho, saldo } = this.jogo;
    const novo = aplicarSugestao(rascunho.texto, palavra);
    if (novo === null || saldo < 1) return;
    this.#largarRascunho();
    this.enviar({ tipo: 'sugestao', texto: rascunho.texto, palavra });
    this.#mudar({
      ...this.jogo,
      saldo: saldo - 1,
      rascunho: { ...rascunho, texto: novo, pronta: false },
    });
  }

  #agendarRascunho() {
    this.#cancelarRascunho ??= this.#relogio.depois(ATRASO_RASCUNHO, () => {
      this.#cancelarRascunho = null;
      this.enviar({ tipo: 'rascunho', texto: this.jogo.rascunho.texto });
    });
  }

  #largarRascunho() {
    this.#cancelarRascunho?.();
    this.#cancelarRascunho = null;
  }

  /** @param {Partial<Rascunho>} mudanca */
  #mudarRascunho(mudanca) {
    this.#mudar({ ...this.jogo, rascunho: { ...this.jogo.rascunho, ...mudanca } });
  }

  // ─── Conexão ────────────────────────────────────────────────────────────

  /** @param {Record<string, unknown>} primeira @param {Rede} rede */
  #ligar(primeira, rede) {
    this.#cancelarRetorno?.();
    this.#cancelarRetorno = null;
    this.#canal?.fechar();
    this.#primeira = primeira;
    this.rede = rede;
    /** Os avisos de um canal que já foi trocado são ignorados. @type {Canal} */
    const canal = this.#abrirCanal({
      aoAbrir: () => {
        if (this.#canal !== canal) return;
        this.rede = this.rede === 'religando' ? 'religando' : 'ligada';
        if (this.#primeira) canal.enviar(this.#primeira);
        this.#avisar();
      },
      aoReceber: (msg) => {
        if (this.#canal === canal) this.#receber(msg);
      },
      aoFechar: (codigo) => {
        if (this.#canal === canal) this.#caiu(codigo);
      },
    });
    this.#canal = canal;
    this.#avisar();
  }

  /** @param {Lugar} lugar */
  #religar({ codigo, ficha }) {
    this.#ligar({ tipo: 'entrar', nome: '', codigo, ficha }, 'religando');
  }

  /** @param {MensagemServidor} msg */
  #receber(msg) {
    if (msg.tipo === 'ficha') {
      this.rede = 'ligada';
      this.#tentativas = 0;
      this.#primeira = null;
      this.#guarda.gravar({ codigo: msg.codigo, ficha: msg.ficha });
      return;
    }
    if (msg.tipo === 'fora') {
      this.#esquecer({ ...ESTADO_INICIAL, fora: msg.motivo });
      return;
    }
    if (msg.tipo === 'erro' && this.rede === 'religando') {
      // O lugar não existe mais: a sala fechou, ou a espera acabou.
      this.#esquecer({ ...ESTADO_INICIAL, fora: 'expirou' });
      return;
    }
    if (msg.tipo === 'erro') this.#primeira = null;
    this.#mudar(aplicar(this.jogo, msg, this.#relogio.agora()));
    if (msg.tipo !== 'sala' && msg.tipo !== 'corrigir') return;
    // O texto da tela ficou à frente do que o servidor tem: manda de novo.
    const dele = msg.tipo === 'sala' ? msg.partida?.rascunho?.texto : msg.texto;
    if (dele !== undefined && dele !== this.jogo.rascunho.texto) this.#agendarRascunho();
  }

  /** @param {number} codigo */
  #caiu(codigo) {
    this.#canal = null;
    this.#largarRascunho();
    const lugar = this.#guarda.ler();
    if (codigo === ABERTO_EM_OUTRA_ABA) {
      this.rede = 'outra-aba';
      this.#avisar();
      return;
    }
    if (!lugar) {
      const pedia = this.#primeira !== null;
      this.#esquecer({
        ...ESTADO_INICIAL,
        erro: pedia
          ? {
              codigo: 'rede',
              mensagem: 'O servidor não respondeu. Confira a internet e tente de novo.',
              vez: (this.jogo.erro?.vez ?? 0) + 1,
            }
          : null,
      });
      return;
    }
    this.rede = 'religando';
    const espera = ESPERAS[Math.min(this.#tentativas, ESPERAS.length - 1)];
    this.#tentativas += 1;
    this.#cancelarRetorno = this.#relogio.depois(espera, () => this.#religar(lugar));
    this.#avisar();
  }

  /** A internet ou a aba voltou: não espera a próxima tentativa. */
  tentarAgora() {
    const lugar = this.#guarda.ler();
    if (this.rede !== 'religando' || !this.#cancelarRetorno || !lugar) return;
    this.#religar(lugar);
  }

  /** Volta à tela inicial, sem lugar guardado. @param {Estado} jogo */
  #esquecer(jogo) {
    this.#cancelarRetorno?.();
    this.#cancelarRetorno = null;
    this.#largarRascunho();
    this.#canal?.fechar();
    this.#canal = null;
    this.#primeira = null;
    this.#guarda.gravar(null);
    this.rede = 'parada';
    this.#mudar(jogo);
  }

  /** @param {Estado} jogo */
  #mudar(jogo) {
    this.jogo = jogo;
    this.#avisar();
  }

  #avisar() {
    for (const ouvinte of [...this.#ouvintes]) ouvinte();
  }
}
