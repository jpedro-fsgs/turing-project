// @ts-check
import { criarCerebroLocal, criarMonte } from './cerebro-local.js';
import { Partida } from './partida.js';
import { montarRegistro } from './registro.js';
import {
  CONFIG_PADRAO,
  MAX_HUMANOS,
  aplicarConfig,
  duracaoEstimada,
  minimoHumanos,
} from './regras.js';
import { limparNome, semAcento } from './texto.js';

/**
 * @typedef {import('./tipos.js').Cerebro} Cerebro
 * @typedef {import('./tipos.js').IdJogador} IdJogador
 * @typedef {import('./tipos.js').InfoIA} InfoIA
 * @typedef {import('./tipos.js').MensagemServidor} MensagemServidor
 * @typedef {import('./tipos.js').Publicacao} Publicacao
 * @typedef {import('./tipos.js').Relogio} Relogio
 * @typedef {import('./tipos.js').Sorteio} Sorteio
 * @typedef {import('./tipos.js').Tokenizador} Tokenizador
 * @typedef {import('./tipos.js').VistaSala} VistaSala
 * @typedef {import('./registro.js').Registro} Registro
 */

/**
 * @typedef {object} Jogador
 * @property {IdJogador} id
 * @property {string} nome
 * @property {'humano' | 'simulado'} tipo
 * @property {boolean} presente
 * @property {string} ficha segredo que devolve o lugar a quem recarrega a página
 * @property {(() => void) | null} cancelarSaida
 */

const NOMES_SIMULADOS = Object.freeze([
  'Bia', 'Caio', 'Duda', 'Enzo', 'Flávia', 'Gui', 'Helô', 'Ícaro', 'Jô', 'Kauê', 'Lia', 'Mauro',
]);

const SIMULADOS_NO_TREINO = 4;

/** Quanto se espera por quem caiu antes de dar o lugar por vago. */
const ESPERA = Object.freeze({ anfitriao: 12_000, jogador: 90_000, salaVazia: 120_000 });

/** Recusa que vale mostrar a quem pediu. */
export class Recusa extends Error {
  /** @param {string} codigo @param {string} mensagem */
  constructor(codigo, mensagem) {
    super(mensagem);
    this.codigo = codigo;
  }
}

/**
 * Uma sala: quem está nela, a configuração e a partida em andamento. Não sabe
 * por onde as mensagens viajam. No servidor é por WebSocket; na demonstração
 * roda dentro da própria página.
 */
export class Sala {
  /** @type {Map<IdJogador, Jogador>} */
  #jogadores = new Map();
  /** @type {IdJogador} */
  #anfitriao = '';
  #config = { ...CONFIG_PADRAO };
  /** @type {Partida | null} */
  #partida = null;
  /** Vazio quando não há partida ou quando ela já foi gravada. */
  #partidaId = '';
  /** @type {Set<string>} */
  #temasVistos = new Set();
  #difusaoMarcada = false;
  /** @type {(() => void) | null} */
  #cancelarFechamento = null;
  /** @type {(() => void) | null} */
  #cancelarMigracao = null;
  #fechada = false;
  #o;

  /**
   * @param {object} o
   * @param {string} o.codigo
   * @param {Relogio} o.relogio
   * @param {Sorteio} o.sorteio
   * @param {Tokenizador} o.tokenizador
   * @param {InfoIA} o.ia
   * @param {(reserva: Cerebro) => Cerebro} o.criarIA o cérebro da IA; recebe a reserva de frases prontas
   * @param {(id: IdJogador, mensagem: MensagemServidor) => void} o.enviar
   * @param {((registro: Registro) => void) | null} o.gravar null quando não há onde gravar
   * @param {() => void} [o.aoFechar]
   */
  constructor(o) {
    this.#o = o;
    this.codigo = o.codigo;
    if (!o.gravar) this.#config.registrar = false;
  }

  get jogando() {
    return this.#partida !== null && this.#partida.fase !== 'fim';
  }

  get pessoas() {
    return [...this.#jogadores.values()].filter((j) => j.tipo === 'humano' && j.presente).length;
  }

  // ─── Entrar e sair ──────────────────────────────────────────────────────

  /**
   * Põe alguém na sala, ou devolve o lugar a quem traz a ficha de volta.
   * @param {{ nome: unknown, ficha?: unknown }} pedido
   * @returns {{ id: IdJogador, ficha: string }}
   */
  entrar({ nome: bruto, ficha }) {
    const antigo = [...this.#jogadores.values()].find(
      (j) => j.tipo === 'humano' && typeof ficha === 'string' && j.ficha === ficha,
    );
    if (antigo) {
      this.#voltou(antigo);
      return { id: antigo.id, ficha: antigo.ficha };
    }
    const nome = this.#conferirNome(bruto);
    if (this.#jogadores.size >= MAX_HUMANOS) {
      throw new Recusa('sala-cheia', `Esta sala já tem ${MAX_HUMANOS} jogadores, que é o máximo.`);
    }
    const jogador = this.#acrescentar(nome, 'humano');
    if (!this.#jogadores.has(this.#anfitriao)) this.#anfitriao = jogador.id;
    this.#cancelarFechamento?.();
    this.#cancelarFechamento = null;
    this.#difundir();
    return { id: jogador.id, ficha: jogador.ficha };
  }

  /** A conexão caiu. O lugar fica guardado por um tempo. @param {IdJogador} id */
  desconectar(id) {
    const jogador = this.#jogadores.get(id);
    if (!jogador?.presente || this.#fechada) return;
    jogador.presente = false;
    this.#partida?.definirPresenca(id, false);
    jogador.cancelarSaida = this.#o.relogio.depois(ESPERA.jogador, () => this.#retirar(id));
    if (id === this.#anfitriao) {
      this.#cancelarMigracao?.();
      this.#cancelarMigracao = this.#o.relogio.depois(ESPERA.anfitriao, () => this.#migrar());
    }
    this.#talvezFechar();
    this.#difundir();
  }

  fechar() {
    if (this.#fechada) return;
    this.#fechada = true;
    this.#cancelarFechamento?.();
    this.#cancelarMigracao?.();
    if (this.jogando) this.#gravar('interrompida');
    this.#partida?.parar();
    for (const j of this.#jogadores.values()) {
      j.cancelarSaida?.();
      if (j.tipo === 'humano' && j.presente) this.#o.enviar(j.id, { tipo: 'fora', motivo: 'fechada' });
    }
    this.#jogadores.clear();
    this.#o.aoFechar?.();
  }

  /** @param {Jogador} jogador */
  #voltou(jogador) {
    jogador.presente = true;
    jogador.cancelarSaida?.();
    jogador.cancelarSaida = null;
    this.#cancelarFechamento?.();
    this.#cancelarFechamento = null;
    if (jogador.id === this.#anfitriao) {
      this.#cancelarMigracao?.();
      this.#cancelarMigracao = null;
    }
    this.#partida?.definirPresenca(jogador.id, true);
    this.#difundir();
  }

  /** @param {IdJogador} id */
  #retirar(id) {
    const jogador = this.#jogadores.get(id);
    if (!jogador) return;
    jogador.cancelarSaida?.();
    this.#jogadores.delete(id);
    this.#partida?.definirPresenca(id, false);
    if (id === this.#anfitriao) this.#migrar();
    this.#talvezFechar();
    this.#difundir();
  }

  /** O próximo humano conectado passa a mandar na sala. */
  #migrar() {
    this.#cancelarMigracao?.();
    this.#cancelarMigracao = null;
    const proximo = [...this.#jogadores.values()].find((j) => j.tipo === 'humano' && j.presente);
    if (proximo) this.#anfitriao = proximo.id;
    this.#difundir();
  }

  #talvezFechar() {
    if (this.pessoas > 0 || this.#cancelarFechamento) return;
    this.#cancelarFechamento = this.#o.relogio.depois(ESPERA.salaVazia, () => this.fechar());
  }

  /** @param {unknown} bruto */
  #conferirNome(bruto) {
    const nome = limparNome(bruto);
    if (nome === '') throw new Recusa('nome', 'Escreva um nome para entrar.');
    if (/^ia( ?\d+)?$/i.test(semAcento(nome))) {
      throw new Recusa('nome', 'Escolha outro nome. “IA” é como o placar chama a IA.');
    }
    return this.#semRepetir(nome);
  }

  /** @param {string} nome */
  #semRepetir(nome) {
    const usados = new Set([...this.#jogadores.values()].map((j) => semAcento(j.nome)));
    if (!usados.has(semAcento(nome))) return nome;
    for (let n = 2; ; n++) if (!usados.has(semAcento(`${nome} ${n}`))) return `${nome} ${n}`;
  }

  /** @param {string} nome @param {Jogador['tipo']} tipo */
  #acrescentar(nome, tipo) {
    /** @type {Jogador} */
    const jogador = {
      id: globalThis.crypto.randomUUID(),
      nome,
      tipo,
      presente: true,
      ficha: globalThis.crypto.randomUUID(),
      cancelarSaida: null,
    };
    this.#jogadores.set(jogador.id, jogador);
    return jogador;
  }

  // ─── Mensagens ──────────────────────────────────────────────────────────

  /**
   * @param {IdJogador} id
   * @param {Record<string, unknown>} msg já lida do JSON, mas não conferida
   */
  tratar(id, msg) {
    if (this.#fechada || !this.#jogadores.has(id)) return;
    switch (msg.tipo) {
      case 'rascunho':
        if (this.#partida && !this.#partida.escrever(id, msg.texto)) this.#corrigir(id);
        return;
      case 'terminar':
        if (this.#partida && !this.#partida.terminar(id, msg.texto)) this.#corrigir(id);
        return;
      case 'sugestao':
        // A resposta vai nos dois casos: aceita, traz o saldo novo.
        this.#partida?.usarSugestao(id, msg.texto, msg.palavra);
        this.#corrigir(id);
        return;
      case 'votar':
        this.#partida?.votar(id, msg.em);
        return;
      case 'continuar':
        this.#partida?.continuar(id);
        return;
      case 'sair':
        this.#o.enviar(id, { tipo: 'fora', motivo: 'saiu' });
        this.#retirar(id);
        return;
      case 'config':
      case 'adicionar-simulado':
      case 'remover':
      case 'iniciar':
        this.#administrar(id, msg);
        return;
      default:
    }
  }

  /** O que só o anfitrião faz, e só entre partidas. @param {IdJogador} id @param {Record<string, unknown>} msg */
  #administrar(id, msg) {
    if (id !== this.#anfitriao) {
      throw new Recusa('anfitriao', 'Só quem comanda a sala pode mudar isso.');
    }
    if (this.jogando) throw new Recusa('jogando', 'Espere a partida acabar para mudar a sala.');
    if (msg.tipo === 'config') {
      this.#config = aplicarConfig(this.#config, msg.config);
      if (!this.#o.gravar) this.#config.registrar = false;
    } else if (msg.tipo === 'adicionar-simulado') {
      this.#adicionarSimulado();
    } else if (msg.tipo === 'remover') {
      this.#remover(msg.jogador);
    } else {
      this.#iniciar();
    }
    this.#difundir();
  }

  /**
   * Um humano contra a IA, com simulados de companhia, já começando. Vai no ritmo
   * calmo: quem treina está aprendendo, e a conversa anda assim que todos terminam.
   * @param {IdJogador} id
   */
  prepararTreino(id) {
    this.tratar(id, { tipo: 'config', config: { rodadas: 3, ritmo: 'calmo' } });
    for (let i = 0; i < SIMULADOS_NO_TREINO; i++) this.tratar(id, { tipo: 'adicionar-simulado' });
    this.tratar(id, { tipo: 'iniciar' });
  }

  #adicionarSimulado() {
    if (this.#jogadores.size >= MAX_HUMANOS) {
      throw new Recusa('sala-cheia', `A sala já tem ${MAX_HUMANOS} jogadores, que é o máximo.`);
    }
    const usados = new Set([...this.#jogadores.values()].map((j) => j.nome));
    const livres = NOMES_SIMULADOS.filter((n) => !usados.has(n));
    this.#acrescentar(this.#semRepetir(this.#o.sorteio.escolher(livres)), 'simulado');
  }

  /** @param {unknown} alvo */
  #remover(alvo) {
    const jogador = typeof alvo === 'string' ? this.#jogadores.get(alvo) : undefined;
    if (!jogador || jogador.id === this.#anfitriao) return;
    if (jogador.tipo === 'humano' && jogador.presente) {
      this.#o.enviar(jogador.id, { tipo: 'fora', motivo: 'removido' });
    }
    this.#retirar(jogador.id);
  }

  #iniciar() {
    const prontos = [...this.#jogadores.values()].filter((j) => j.presente);
    const minimo = minimoHumanos(this.#config);
    if (prontos.length < minimo) {
      throw new Recusa(
        'poucos',
        `Faltam jogadores: esta configuração pede ${minimo}. Chame mais gente ou adicione simulados.`,
      );
    }
    this.#partida?.parar();
    this.#partidaId = globalThis.crypto.randomUUID();
    const { sorteio, relogio, tokenizador, criarIA } = this.#o;
    const monte = criarMonte(sorteio);
    const local = (/** @type {number} */ imitacao) =>
      criarCerebroLocal({ sorteio, monte, imitacao });
    this.#partida = new Partida({
      jogadores: prontos.map(({ id, nome, tipo }) => ({ id, nome, tipo, presente: true })),
      config: { ...this.#config },
      relogio,
      sorteio,
      tokenizador,
      temasVistos: this.#temasVistos,
      cerebroDe: (p) => (p.tipo === 'ia' ? criarIA(local(0.45)) : local(sorteio.entre(0.3, 0.85))),
      aoMudar: () => this.#mudou(),
      aoPublicar: (lote) => this.#publicar(lote),
      aoFecharRodada: (r) => {
        if (r.tema) this.#temasVistos.add(r.tema.id);
      },
    });
    this.#partida.iniciar();
  }

  // ─── Saída ──────────────────────────────────────────────────────────────

  #mudou() {
    if (this.#partida?.fase === 'fim') this.#gravar(this.#partida.motivo ?? 'interrompida');
    this.#difundir();
  }

  /** @param {Parameters<typeof montarRegistro>[0]['motivo']} motivo */
  #gravar(motivo) {
    const partida = this.#partida;
    if (!partida || !this.#o.gravar || !this.#config.registrar || this.#partidaId === '') return;
    if (partida.historico.length === 0) return;
    this.#o.gravar(
      montarRegistro({
        partida: this.#partidaId,
        quando: new Date(this.#o.relogio.agora()).toISOString(),
        config: this.#config,
        participantes: partida.elenco,
        historico: partida.historico,
        motivo,
      }),
    );
    this.#partidaId = '';
  }

  /** Junta as mudanças do mesmo instante num envio só. */
  #difundir() {
    if (this.#difusaoMarcada || this.#fechada) return;
    this.#difusaoMarcada = true;
    queueMicrotask(() => {
      this.#difusaoMarcada = false;
      for (const j of this.#jogadores.values()) {
        if (j.tipo === 'humano' && j.presente) this.#o.enviar(j.id, this.vistaDe(j.id));
      }
    });
  }

  /** @param {Publicacao[]} lote */
  #publicar(lote) {
    const partida = /** @type {Partida} */ (this.#partida);
    for (const j of this.#jogadores.values()) {
      if (j.tipo !== 'humano' || !j.presente || !partida.participa(j.id)) continue;
      this.#o.enviar(j.id, { tipo: 'tokens', itens: partida.traduzirLote(j.id, lote) });
      if (!lote.some((p) => p.autor === j.id)) continue;
      const r = partida.rascunhoDe(j.id);
      if (!r) continue;
      const { texto, publicado, cortada, encerrada } = r;
      this.#o.enviar(j.id, { tipo: 'meu-stream', texto, publicado, cortada, encerrada });
    }
  }

  /** Manda o rascunho que vale, para o cliente voltar a ele. @param {IdJogador} id */
  #corrigir(id) {
    const r = this.#partida?.rascunhoDe(id);
    if (!r) return;
    const { texto, publicado, pronta } = r;
    const saldo = /** @type {Partida} */ (this.#partida).saldoDe(id);
    this.#o.enviar(id, { tipo: 'corrigir', texto, publicado, pronta, saldo });
  }

  /** @param {IdJogador} id @returns {Extract<MensagemServidor, { tipo: 'sala' }>} */
  vistaDe(id) {
    const participo = this.#partida?.participa(id) ?? false;
    const partida = participo ? /** @type {Partida} */ (this.#partida).vistaDe(id) : null;
    const jogando = this.jogando;
    const todos = [...this.#jogadores.values()];
    return {
      tipo: 'sala',
      sala: {
        codigo: this.codigo,
        eu: id,
        anfitriao: jogando && participo ? '' : this.#anfitriao,
        // Quem joga não recebe a lista: um nome que some junto com uma
        // identidade que se cala contaria quem ela era.
        jogadores:
          jogando && participo
            ? []
            : todos.map((j) => ({
                id: j.id,
                nome: j.nome,
                tipo: j.tipo,
                presente: jogando || j.presente,
                espera: jogando && !(this.#partida?.participa(j.id) ?? false),
              })),
        config: this.#config,
        minimo: minimoHumanos(this.#config),
        maximo: MAX_HUMANOS,
        jogando,
        participo,
        rodada: jogando && !participo ? (this.#partida?.rodadaAtual ?? null) : null,
        minutos: duracaoEstimada(this.#config, todos.length + 1),
        ia: this.#o.ia,
        registroDisponivel: this.#o.gravar !== null,
      },
      partida,
    };
  }
}
