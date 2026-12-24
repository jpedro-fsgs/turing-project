// @ts-check
import { TEMAS } from './conteudo/temas.js';
import { Digitador } from './digitador.js';
import { medirEstilo, sortearJeito } from './estilo.js';
import { Fala } from './fala.js';
import { lerComo, nomeDa, sortearMapa, traduzirTrecho, verComo } from './identidades.js';
import { separarMencoes } from './mencoes.js';
import { lembrar, lembrarComoAgente } from './passado.js';
import { montarFim, totalDe } from './placar.js';
import { contarVotos, maisVotado, pontuarRodada } from './pontuacao.js';
import {
  LIMITE_TEXTO,
  RITMOS,
  TEMPOS,
  pontosPorAcerto,
  sugestoesPorPartida,
  tempoEscrita,
  vidasExtras,
} from './regras.js';
import { aplicarSugestao } from './sugestoes.js';

/**
 * @typedef {import('./tipos.js').Alvo} Alvo
 * @typedef {import('./tipos.js').Cerebro} Cerebro
 * @typedef {import('./tipos.js').Config} Config
 * @typedef {import('./tipos.js').Contexto} Contexto
 * @typedef {import('./tipos.js').ContextoDoElenco} ContextoDoElenco
 * @typedef {import('./tipos.js').Elenco} Elenco
 * @typedef {import('./tipos.js').Fase} Fase
 * @typedef {import('./tipos.js').IdJogador} IdJogador
 * @typedef {import('./tipos.js').Identidade} Identidade
 * @typedef {import('./tipos.js').Jeito} Jeito
 * @typedef {import('./tipos.js').MapaObservador} MapaObservador
 * @typedef {import('./tipos.js').Mensagem} Mensagem
 * @typedef {import('./tipos.js').MotivoFim} MotivoFim
 * @typedef {import('./tipos.js').Participante} Participante
 * @typedef {import('./tipos.js').Publicacao} Publicacao
 * @typedef {import('./tipos.js').PublicacaoVista} PublicacaoVista
 * @typedef {import('./tipos.js').Relogio} Relogio
 * @typedef {import('./tipos.js').RespostaTexto} RespostaTexto
 * @typedef {import('./tipos.js').ResultadoRodada} ResultadoRodada
 * @typedef {import('./tipos.js').RodadaPassada} RodadaPassada
 * @typedef {import('./tipos.js').Sorteio} Sorteio
 * @typedef {import('./tipos.js').Tema} Tema
 * @typedef {import('./tipos.js').Tokenizador} Tokenizador
 * @typedef {import('./tipos.js').VistaPartida} VistaPartida
 */

/**
 * @typedef {object} Rodada
 * @property {number} numero
 * @property {Tema | null} tema
 * @property {IdJogador[]} escritores
 * @property {Set<IdJogador>} ias
 * @property {IdJogador[]} banco humanos que cederam o lugar a uma IA
 * @property {IdJogador[]} votantes
 * @property {Map<IdJogador, MapaObservador>} mapas
 * @property {Map<IdJogador, Jeito>} jeitos como cada agente escreve nesta rodada
 * @property {Map<IdJogador, string>} planos quem cada agente decidiu ser nesta rodada
 * @property {Set<IdJogador>} fingem simulados que tentam se passar por IA
 * @property {Map<IdJogador, Fala>[]} falas
 * @property {Map<IdJogador, Alvo>} votos
 * @property {Set<IdJogador>} continuaram
 * @property {Set<IdJogador>} tirados quem o anfitrião tirou nesta rodada
 * @property {ResultadoRodada | null} resultado
 */

/** Tempo que sobra ao agente para digitar depois que a resposta chega, em ms. */
const TEMPO_DE_DIGITAR = 7_000;
/** Mesmo com tempo de sobra, não se espera mais que isto por um modelo. */
const PRAZO_MAXIMO = 30_000;
const VAZIO = Object.freeze({ mensagem: '', incompleta: false, origem: 'nada' });

/** Letras por segundo de quem digita bem no celular, e letras num token de conversa. */
const DIGITACAO = 5.2;
const LETRAS_POR_TOKEN = 3.6;

/** Com que frequência um simulado se distrai e não escreve nada. */
const DISTRACAO = 0.035;
/** Por mais calada que a sala seja, a IA fala na maioria das vezes. */
const DISTRACAO_MAXIMA = 0.25;

/** Quem escreve pelos simulados vê a mesa com nomes só dele, como qualquer observador. */
const ELENCO = 'elenco';

/**
 * Uma partida, do sorteio da primeira rodada ao placar. Não sabe de rede: a
 * sala entrega o que os jogadores fazem e pergunta o que cada um pode ver.
 *
 * Todo segredo mora aqui. Quem está de fora só recebe `vistaDe` e
 * `traduzirLote`, que falam em identidades do mapa de quem pergunta.
 */
export class Partida {
  /** @type {Fase} */
  fase = 'abertura';
  /** @type {ResultadoRodada[]} */
  historico = [];
  /** @type {MotivoFim | null} */
  motivo = null;

  /** @type {Map<IdJogador, Participante>} */
  #participantes;
  /** @type {Config} */
  #config;
  #relogio;
  #sorteio;
  #tokenizador;
  #cerebroDe;
  #elenco;
  #aoMudar;
  #aoPublicar;
  #aoFecharRodada;
  #aoFalhar;

  /** @type {Rodada} */
  #rodada = /** @type {any} */ (null);
  #inicioEm = 0;
  /** @type {number | null} */
  #fimEm = null;
  /** @type {(() => void) | null} */
  #cancelarPrazo = null;
  /** @type {(() => void) | null} */
  #cancelarAdiantar = null;
  /** Quem chegou com a partida andando e só assiste. @type {Set<IdJogador>} */
  #plateia = new Set();
  /** @type {Set<IdJogador>} */
  #eliminados = new Set();
  /** Quantas vezes a sala ainda precisa achar uma IA antes de ela sair. */
  #vidas;
  /** @type {Map<IdJogador, number>} */
  #saldos = new Map();
  /** @type {Tema[]} */
  #temas;
  /** @type {Map<IdJogador, number>} */
  #proximoToken = new Map();
  /** O texto de cada agente para a próxima fala, ou null enquanto não chega. @type {Map<IdJogador, RespostaTexto | null>} */
  #respostas = new Map();
  /** @type {Map<IdJogador, Digitador>} */
  #digitadores = new Map();
  /** Votos de agentes à espera da hora. @type {Map<IdJogador, () => void>} */
  #votosGuardados = new Map();
  #abortar = new AbortController();
  #parada = false;

  /**
   * @param {object} o
   * @param {Participante[]} o.jogadores humanos e simulados
   * @param {Config} o.config
   * @param {Relogio} o.relogio
   * @param {Sorteio} o.sorteio
   * @param {Tokenizador} o.tokenizador
   * @param {(p: Participante) => Cerebro} o.cerebroDe quem joga por uma IA ou por um simulado
   * @param {Elenco | null} [o.elenco] quem escreve por todos os simulados de uma vez, se houver
   * @param {ReadonlySet<string>} [o.temasVistos] temas que a sala já jogou, para ficarem no fim
   * @param {() => void} o.aoMudar as vistas mudaram
   * @param {(lote: Publicacao[]) => void} o.aoPublicar saíram tokens
   * @param {(resultado: ResultadoRodada) => void} [o.aoFecharRodada]
   * @param {(erro: unknown) => void} [o.aoFalhar] defeito do jogo numa tarefa que ninguém espera
   */
  constructor(o) {
    this.#config = o.config;
    this.#vidas = vidasExtras(o.config);
    this.#relogio = o.relogio;
    this.#sorteio = o.sorteio;
    this.#tokenizador = o.tokenizador;
    this.#aoMudar = o.aoMudar;
    this.#aoPublicar = o.aoPublicar;
    this.#aoFecharRodada = o.aoFecharRodada ?? (() => {});
    this.#elenco = o.elenco ?? null;
    this.#aoFalhar =
      o.aoFalhar ??
      ((/** @type {unknown} */ erro) => {
        throw erro;
      });
    const quantas = o.config.ias === 'surpresa' ? 2 : o.config.ias;
    /** @type {Participante[]} */
    const ias = Array.from({ length: quantas }, (_, i) => ({
      id: `ia-${i + 1}`,
      nome: quantas > 1 ? `IA ${i + 1}` : 'IA',
      tipo: 'ia',
      presente: true,
    }));
    this.#participantes = new Map([...o.jogadores, ...ias].map((p) => [p.id, { ...p }]));
    /** @type {Map<IdJogador, Cerebro>} */
    const cerebros = new Map();
    for (const p of this.#participantes.values()) {
      if (p.tipo !== 'ia') this.#saldos.set(p.id, sugestoesPorPartida(o.config));
      if (p.tipo !== 'humano') cerebros.set(p.id, o.cerebroDe(p));
    }
    this.#cerebroDe = (/** @type {IdJogador} */ id) => /** @type {Cerebro} */ (cerebros.get(id));
    const vistos = o.temasVistos ?? new Set();
    const temas = o.sorteio.embaralhar(TEMAS);
    this.#temas = [
      ...temas.filter((t) => !vistos.has(t.id)),
      ...temas.filter((t) => vistos.has(t.id)),
    ];
  }

  iniciar() {
    this.#abrirRodada(1);
  }

  /** Ninguém sabe quantas IAs há, então nada pode mudar conforme haja ou não. */
  get #surpresa() {
    return this.#config.ias === 'surpresa';
  }

  /**
   * Quem chega no meio vê a partida, com nomes só dele, sem escrever nem votar.
   * @param {IdJogador} id
   */
  assistir(id) {
    if (this.participa(id) || this.fase === 'fim') return;
    this.#plateia.add(id);
    const { mapas, escritores } = this.#rodada;
    mapas.set(id, sortearMapa(id, escritores, this.#sorteio));
  }

  /** @param {IdJogador} id */
  deixarDeAssistir(id) {
    this.#plateia.delete(id);
  }

  /** Quem comanda a sala desistiu no meio. O replay mostra até onde se chegou. */
  encerrar() {
    if (this.fase === 'fim' || this.#parada) return;
    const falas = this.fase === 'escrita' ? this.#rodada.falas.slice(0, -1) : this.#rodada.falas;
    if (!this.#rodada.resultado && falas.length > 0) {
      const resultado = this.#resultar({ falas: falas.map(emMensagens), interrompida: true });
      this.historico.push(resultado);
      this.#aoFecharRodada(resultado);
    }
    this.#encerrar('encerrada');
  }

  /** Larga tudo: nenhum temporizador nem pedido à IA fica para trás. */
  parar() {
    this.#parada = true;
    this.#abortar.abort();
    this.#cancelarPrazo?.();
    this.#cancelarAdiantar?.();
    this.#largarAgentes();
  }

  // ─── O que os jogadores fazem ───────────────────────────────────────────

  /**
   * Devolve falso quando o texto foi recusado e o cliente precisa voltar ao
   * rascunho que vale.
   * @param {IdJogador} id
   * @param {unknown} texto
   */
  escrever(id, texto) {
    const fala = this.#falaAberta(id);
    if (!fala) return false;
    const aceito = fala.escrever(texto);
    if (!fala.pronta) this.#desistirDeAdiantar();
    return aceito;
  }

  /** @param {IdJogador} id @param {unknown} texto */
  terminar(id, texto) {
    const fala = this.#falaAberta(id);
    if (!fala) return false;
    const aceito = fala.terminar(texto);
    this.#talvezAdiantar();
    return aceito;
  }

  /**
   * Troca a palavra em andamento por uma do vocabulário de IA e gasta uma do saldo.
   * @param {IdJogador} id
   * @param {unknown} texto o rascunho antes da troca
   * @param {unknown} palavra
   */
  usarSugestao(id, texto, palavra) {
    const fala = this.#falaAberta(id);
    const saldo = this.#saldos.get(id) ?? 0;
    if (!fala || saldo < 1 || !fala.escrever(texto)) return false;
    const novo = aplicarSugestao(fala.texto, palavra);
    if (novo === null || !fala.escrever(novo)) return false;
    fala.sugestoes.push(/** @type {string} */ (palavra));
    this.#saldos.set(id, saldo - 1);
    this.#desistirDeAdiantar();
    return true;
  }

  /**
   * O voto chega com a identidade que o eleitor vê, e aqui vira o jogador real.
   * @param {IdJogador} id
   * @param {unknown} identidade
   */
  votar(id, identidade) {
    if (this.fase !== 'votacao' || !this.#rodada.votantes.includes(id)) return false;
    const alvo = this.#alvoDe(id, identidade);
    if (alvo === null) return false;
    this.#rodada.votos.set(id, alvo);
    this.#aoMudar();
    this.#talvezFecharVotacao();
    return true;
  }

  /** @param {IdJogador} id */
  continuar(id) {
    if (this.fase !== 'revelacao') return false;
    this.#rodada.continuaram.add(id);
    this.#aoMudar();
    this.#talvezContinuar();
    return true;
  }

  /**
   * Quem está por trás de um nome que o observador vê. É para a sala agir: a
   * resposta nunca volta a quem perguntou. Os nomes mudam a cada rodada, então um
   * pedido que fala de outra rodada não vale: acertaria outra pessoa.
   * @param {IdJogador} observador
   * @param {unknown} identidade
   * @param {unknown} rodada a que estava na tela de quem pediu
   */
  quemE(observador, identidade, rodada) {
    if (rodada !== this.#rodada.numero) return null;
    if (identidade === 'voce') return observador;
    const alvo = this.#alvoDe(observador, identidade);
    return alvo === null || alvo === 'nenhuma' ? null : alvo;
  }

  /**
   * Apaga uma mensagem desta rodada, ou todas as de alguém, para todo mundo e da
   * memória da partida. Vale para gente e para agente, então não diz quem é quem.
   * @param {IdJogador} autor
   * @param {number} [numero] a fala, a partir de 1
   */
  apagar(autor, numero) {
    const { falas, resultado } = this.#rodada;
    const publicadas = this.fase === 'escrita' ? falas.length - 1 : falas.length;
    let mudou = false;
    for (let i = 0; i < publicadas; i++) {
      const fala = falas[i].get(autor);
      if (!fala || fala.removida || (numero !== undefined && numero !== i + 1)) continue;
      fala.apagar();
      const guardada = resultado?.falas[i].find((m) => m.autor === autor);
      if (guardada) Object.assign(guardada, emMensagem(fala));
      mudou = true;
    }
    if (mudou) this.#aoMudar();
    return mudou;
  }

  /**
   * Cala alguém até o fim da rodada e apaga o que escreveu, inclusive o que está
   * escrevendo. Com a IA acontece o mesmo que com uma pessoa, senão tirar alguém
   * seria um jeito de descobrir quem é ela. Na rodada seguinte ela volta à mesa,
   * com outro nome; a pessoa, a sala já terá tirado.
   * @param {IdJogador} id
   */
  tirar(id) {
    if (this.fase === 'fim' || !this.#rodada.escritores.includes(id)) return;
    this.#rodada.tirados.add(id);
    this.#respostas.delete(id);
    this.#votosGuardados.delete(id);
    this.#digitadores.get(id)?.parar();
    if (this.fase === 'escrita') this.#falasAtuais().get(id)?.apagar();
    if (!this.apagar(id)) this.#aoMudar();
    this.#talvezAdiantar();
    this.#talvezFecharVotacao();
  }

  /** @param {IdJogador} id @param {boolean} presente */
  definirPresenca(id, presente) {
    const p = this.#participantes.get(id);
    if (!p || p.presente === presente || this.#parada) return;
    p.presente = presente;
    if (presente) return;
    this.#digitadores.get(id)?.parar();
    // Quem caiu não segura os outros.
    if (this.fase === 'escrita') this.#talvezAdiantar();
    if (this.fase === 'votacao') this.#talvezFecharVotacao();
    if (this.fase === 'revelacao') this.#talvezContinuar();
  }

  /** @param {IdJogador} id @returns {Fala | null} */
  #falaAberta(id) {
    if (this.fase !== 'escrita' && this.fase !== 'stream') return null;
    return this.#rodada.falas.at(-1)?.get(id) ?? null;
  }

  /** @param {IdJogador} id @param {unknown} identidade @returns {Alvo | null} */
  #alvoDe(id, identidade) {
    if (identidade === 'nenhuma') return this.#surpresa ? 'nenhuma' : null;
    if (typeof identidade !== 'string') return null;
    return this.#mapaDe(id).porIdentidade.get(identidade) ?? null;
  }

  // ─── Fases ──────────────────────────────────────────────────────────────

  /**
   * @param {Fase} fase
   * @param {number | null} dura em ms, ou null se quem encerra não é o relógio
   * @param {() => void} [aoVencer]
   */
  #entrar(fase, dura, aoVencer) {
    this.#cancelarPrazo?.();
    this.#cancelarPrazo = null;
    this.fase = fase;
    this.#inicioEm = this.#relogio.agora();
    this.#fimEm = dura === null ? null : this.#inicioEm + dura;
    if (dura !== null && aoVencer) this.#cancelarPrazo = this.#relogio.depois(dura, aoVencer);
  }

  /** @param {number} numero */
  #abrirRodada(numero) {
    const vivos = this.#sentados();
    const humanos = vivos.filter((p) => p.tipo !== 'ia').map((p) => p.id);
    if (humanos.length < 2) {
      this.#encerrar('poucos');
      return;
    }
    const todosHumanos = [...this.#participantes.values()].filter(
      (p) => p.tipo !== 'ia' && p.presente,
    );
    /** @type {IdJogador[]} */
    let ias;
    /** @type {IdJogador[]} */
    let banco = [];
    if (this.#surpresa) {
      const quantas = Math.min(this.#sorteio.escolher([0, 1, 1, 2]), humanos.length - 2);
      ias = this.#sorteio.embaralhar(['ia-1', 'ia-2']).slice(0, quantas);
      banco = this.#sorteio.embaralhar(humanos).slice(0, quantas);
    } else {
      ias = vivos.filter((p) => p.tipo === 'ia').map((p) => p.id);
    }
    const escritores = this.#sorteio.embaralhar([
      ...humanos.filter((id) => !banco.includes(id)),
      ...ias,
    ]);
    const votantes = [...todosHumanos.map((p) => p.id), ...ias];
    const observadores = [...this.#participantes.keys(), ...this.#plateia, ELENCO];
    const simulados = vivos.filter((p) => p.tipo === 'simulado');
    this.#rodada = {
      numero,
      tema: this.#config.tema === 'pergunta' ? this.#temas[numero - 1] : null,
      escritores,
      ias: new Set(ias),
      banco,
      votantes,
      mapas: new Map(
        observadores.map((id) => [id, sortearMapa(id, escritores, this.#sorteio)]),
      ),
      jeitos: new Map(),
      planos: new Map(),
      fingem: new Set(
        simulados
          .filter((p) => this.#sorteio.chance(p.personagem?.imitacao ?? 0.5))
          .map((p) => p.id),
      ),
      falas: [],
      votos: new Map(),
      continuaram: new Set(),
      tirados: new Set(),
      resultado: null,
    };
    this.#entrar('abertura', TEMPOS.abertura, () => this.#abrirFala());
    this.#pedirTextos(TEMPOS.abertura);
    this.#aoMudar();
  }

  #abrirFala() {
    const { falas, escritores, mapas, tirados } = this.#rodada;
    const normalizar = this.#config.estilo === 'normalizado';
    falas.push(
      new Map(
        escritores.map((id) => {
          const fala = new Fala({
            autor: id,
            mapa: /** @type {MapaObservador} */ (mapas.get(id)),
            tokenizador: this.#tokenizador,
            normalizar,
          });
          if (tirados.has(id)) fala.apagar();
          return [id, fala];
        }),
      ),
    );
    const dura = tempoEscrita(this.#config, falas.length - 1, escritores.length);
    this.#entrar('escrita', dura, () => this.#correr());
    for (const [id, resposta] of this.#respostas) if (resposta) this.#digitar(id, resposta);
    this.#aoMudar();
    this.#talvezAdiantar();
  }

  /** Começa o stream: a partir daqui cada mensagem é publicada token a token. */
  #correr() {
    this.#desistirDeAdiantar();
    this.#entrar('stream', null);
    const agora = this.#relogio.agora();
    for (const [id, fala] of this.#falasAtuais()) {
      fala.correr();
      // Largadas desencontradas, para as mensagens não pulsarem juntas.
      this.#proximoToken.set(id, agora + this.#sorteio.entre(150, 1_500));
    }
    this.#aoMudar();
    this.#agendarPasso();
  }

  #agendarPasso() {
    this.#cancelarPrazo = this.#relogio.depois(TEMPOS.passoStream, () => this.#passoStream());
  }

  #passoStream() {
    const agora = this.#relogio.agora();
    /** @type {Publicacao[]} */
    const lote = [];
    let correndo = false;
    for (const [id, fala] of this.#falasAtuais()) {
      if (fala.encerrada) continue;
      if (/** @type {number} */ (this.#proximoToken.get(id)) <= agora) {
        const unidade = fala.passo();
        if (unidade) {
          lote.push({ autor: id, trecho: unidade.trecho });
          this.#proximoToken.set(id, agora + this.#atraso(unidade.custo));
        } else {
          lote.push({ autor: id, fim: true });
        }
      }
      correndo ||= !fala.encerrada;
    }
    if (lote.length > 0) this.#aoPublicar(lote);
    if (this.#parada) return;
    if (correndo) this.#agendarPasso();
    else this.#fecharFala();
  }

  /**
   * O ritmo é o mesmo para todo mundo: variação em torno da média e, de vez em
   * quando, uma pausa. Se a IA tivesse ritmo próprio, bastaria olhar.
   * @param {number} tokens
   */
  #atraso(tokens) {
    const media = RITMOS[this.#config.ritmo].token;
    let total = 0;
    for (let i = 0; i < tokens; i++) {
      total += media * this.#sorteio.lognormal(0.45);
      if (this.#sorteio.chance(0.04)) total += media * this.#sorteio.entre(1, 3);
    }
    return total;
  }

  #fecharFala() {
    this.#largarAgentes();
    const ultima = this.#rodada.falas.length >= this.#config.falas;
    this.#entrar('leitura', TEMPOS.entreFalas, () =>
      ultima ? this.#abrirVotacao() : this.#abrirFala(),
    );
    if (!ultima) this.#pedirTextos(TEMPOS.entreFalas);
    this.#aoMudar();
  }

  #abrirVotacao() {
    this.#entrar('votacao', RITMOS[this.#config.ritmo].votacao, () => this.#revelar());
    this.#pedirVotos();
    if (this.#surpresa) {
      this.#cancelarAdiantar = this.#relogio.depois(TEMPOS.minimoVotacao, () => {
        this.#cancelarAdiantar = null;
        this.#talvezFecharVotacao();
      });
    }
    this.#aoMudar();
    this.#talvezFecharVotacao();
  }

  #revelar() {
    this.#desistirDeAdiantar();
    this.#largarAgentes();
    const { escritores, ias, votantes, votos } = this.#rodada;
    const { pontos, recebidos } = pontuarRodada({ escritores, votantes, ias, votos });
    let contam = recebidos;
    /** @type {IdJogador | null} */
    let eliminado = null;
    /** @type {IdJogador | null} */
    let poupada = null;
    if (this.#config.modo === 'eliminacao') {
      // Quem já saiu continua votando por pontos, mas não decide quem sai.
      const valem = new Map([...votos].filter(([id]) => !this.#eliminados.has(id)));
      contam = contarVotos(escritores, valem);
      eliminado = maisVotado(contam);
      if (eliminado && ias.has(eliminado) && this.#vidas > 0) {
        this.#vidas -= 1;
        poupada = eliminado;
        eliminado = null;
      }
      if (eliminado) this.#eliminados.add(eliminado);
    }
    const resultado = this.#resultar({ eliminado, poupada, votos, recebidos: contam, pontos });
    this.#rodada.resultado = resultado;
    this.historico.push(resultado);
    this.#entrar('revelacao', RITMOS[this.#config.ritmo].revelacao, () => this.#seguir());
    this.#aoFecharRodada(resultado);
    this.#aoMudar();
    this.#talvezContinuar();
  }

  /** @param {Partial<ResultadoRodada>} desfecho @returns {ResultadoRodada} */
  #resultar(desfecho) {
    const { numero, tema, escritores, ias, banco, votantes, falas, mapas, planos } = this.#rodada;
    return {
      numero,
      tema,
      escritores,
      ias: [...ias],
      banco,
      eliminado: null,
      poupada: null,
      falas: falas.map(emMensagens),
      mapas,
      planos,
      interrompida: false,
      votantes,
      votos: new Map(),
      recebidos: new Map(),
      pontos: new Map(),
      ...desfecho,
    };
  }

  #seguir() {
    const { numero } = this.#rodada;
    if (this.#config.modo === 'eliminacao') {
      const vivos = this.#sentados();
      const ias = vivos.filter((p) => p.tipo === 'ia').length;
      if (ias === 0) return this.#encerrar('ia-fora');
      if (vivos.length - ias <= ias || numero >= this.#config.rodadas) {
        return this.#encerrar('ia-venceu');
      }
    } else if (numero >= this.#config.rodadas) {
      return this.#encerrar('rodadas');
    }
    this.#abrirRodada(numero + 1);
  }

  /** @param {MotivoFim} motivo */
  #encerrar(motivo) {
    this.motivo = motivo;
    this.#desistirDeAdiantar();
    this.#largarAgentes();
    this.#entrar('fim', null);
    this.#aoMudar();
  }

  /** Quem joga a próxima rodada: está presente e não foi eliminado. */
  #sentados() {
    return [...this.#participantes.values()].filter(
      (p) => p.presente && !this.#eliminados.has(p.id),
    );
  }

  // ─── Atalhos: ninguém espera o relógio à toa ────────────────────────────

  /** @param {readonly IdJogador[]} ids */
  #humanosPresentes(ids) {
    return ids.filter((id) => {
      const p = this.#participantes.get(id);
      return p?.tipo === 'humano' && p.presente;
    });
  }

  /** Sem ninguém conectado não há por que correr: a partida segue no tempo normal até a sala fechar. */
  #temPublico() {
    return this.#humanosPresentes([...this.#participantes.keys()]).length > 0;
  }

  /**
   * Se todos os humanos já terminaram, o stream começa antes. Os agentes
   * terminam junto, sem blefe: mensagem incompleta nessa hora só poderia ser de
   * um agente. A tela também não conta quantos já terminaram.
   */
  #talvezAdiantar() {
    if (this.fase !== 'escrita' || this.#cancelarAdiantar || !this.#todosProntos()) return;
    const passou = this.#relogio.agora() - this.#inicioEm;
    const falta = this.#surpresa ? TEMPOS.minimoEscrita - passou : 0;
    this.#cancelarAdiantar = this.#relogio.depois(Math.max(TEMPOS.adiantar, falta), () => {
      this.#cancelarAdiantar = null;
      if (this.fase !== 'escrita' || !this.#todosProntos()) return;
      for (const digitador of this.#digitadores.values()) digitador.concluir();
      this.#correr();
    });
  }

  #desistirDeAdiantar() {
    this.#cancelarAdiantar?.();
    this.#cancelarAdiantar = null;
  }

  #todosProntos() {
    if (!this.#temPublico()) return false;
    const falas = this.#falasAtuais();
    const humanos = this.#humanosPresentes([...falas.keys()]);
    const semResposta = [...this.#respostas.values()].includes(null);
    return !semResposta && humanos.every((id) => falas.get(id)?.pronta);
  }

  #talvezFecharVotacao() {
    if (this.fase !== 'votacao' || !this.#temPublico()) return;
    if (this.#surpresa && this.#relogio.agora() < this.#inicioEm + TEMPOS.minimoVotacao) return;
    const { votantes, votos } = this.#rodada;
    if (!this.#humanosPresentes(votantes).every((id) => votos.has(id))) return;
    // Os humanos já decidiram: os agentes que têm resposta votam agora.
    for (const votar of this.#votosGuardados.values()) votar();
    this.#votosGuardados.clear();
    const faltam = votantes.some((id) => this.#agePor(id) && !votos.has(id));
    if (!faltam) this.#revelar();
  }

  #talvezContinuar() {
    if (this.fase !== 'revelacao' || !this.#temPublico()) return;
    const humanos = this.#humanosPresentes([...this.#participantes.keys()]);
    if (humanos.every((id) => this.#rodada.continuaram.has(id))) this.#seguir();
  }

  // ─── Agentes: a IA e os jogadores simulados ─────────────────────────────

  /** Um agente que ainda pode agir: quem comanda a sala pode ter tirado. @param {IdJogador} id */
  #agePor(id) {
    const p = this.#participantes.get(id);
    return (
      p !== undefined && p.tipo !== 'humano' && p.presente && !this.#rodada.tirados.has(id)
    );
  }

  #largarAgentes() {
    for (const digitador of this.#digitadores.values()) digitador.parar();
    this.#digitadores.clear();
    this.#respostas = new Map();
    this.#votosGuardados.clear();
  }

  /**
   * Pede os textos da próxima fala antes de ela abrir, para a demora da IA
   * caber no tempo em que os outros ainda estão lendo.
   * @param {number} antecedencia ms até a escrita abrir
   */
  #pedirTextos(antecedencia) {
    const { falas, escritores } = this.#rodada;
    const escrita = tempoEscrita(this.#config, falas.length, escritores.length);
    const util = this.#surpresa ? TEMPOS.minimoEscrita - 1_000 : escrita - TEMPO_DE_DIGITAR;
    const pedido = {
      sinal: this.#abortar.signal,
      prazo: Math.min(PRAZO_MAXIMO, antecedencia + util),
    };
    const agentes = escritores.filter((id) => this.#agePor(id));
    const simulados = agentes.filter((id) => this.#participantes.get(id)?.tipo === 'simulado');
    /** @type {Map<IdJogador, RespostaTexto | null>} */
    const respostas = new Map(agentes.map((id) => [id, null]));
    this.#respostas = respostas;
    const doElenco =
      this.#elenco && simulados.length > 0
        ? this.#elenco
            .escrever(this.#contextoDoElenco(simulados, escrita), pedido)
            .catch(() => /** @type {Map<Identidade, RespostaTexto>} */ (new Map()))
        : null;
    for (const id of agentes) {
      const chegou = (/** @type {RespostaTexto} */ resposta) => {
        // Uma resposta atrasada pertence a uma fala que já passou.
        if (this.#parada || this.#respostas !== respostas) return;
        respostas.set(id, resposta);
        if (resposta.plano) this.#rodada.planos.set(id, resposta.plano);
        if (this.fase !== 'escrita') return;
        this.#digitar(id, resposta);
        this.#talvezAdiantar();
      };
      const sozinho = () => this.#cerebroDe(id).escrever(this.#contextoDe(id, escrita), pedido);
      const texto =
        doElenco && simulados.includes(id)
          ? doElenco.then((todos) => this.#lerDoElenco(id, todos) ?? sozinho())
          : sozinho();
      texto.then(chegou, () => chegou(VAZIO)).catch(this.#aoFalhar);
    }
  }

  /**
   * O texto que o elenco escreveu por um simulado, com as menções trocadas para
   * os nomes que ele vê.
   * @param {IdJogador} id
   * @param {ReadonlyMap<Identidade, RespostaTexto>} todos
   * @returns {RespostaTexto | null}
   */
  #lerDoElenco(id, todos) {
    const { porJogador, porIdentidade } = this.#mapaDe(ELENCO);
    const resposta = todos.get(/** @type {Identidade} */ (porJogador.get(id)));
    if (!resposta) return null;
    const mensagem = separarMencoes(resposta.mensagem, [...porIdentidade.keys()])
      .map((s) => {
        if (s.tipo === 'texto') return resposta.mensagem.slice(s.inicio, s.fim);
        const alvo = /** @type {IdJogador} */ (porIdentidade.get(s.identidade));
        return alvo === id ? 'eu' : `@${nomeDa(verNoMapa(this.#mapaDe(id), alvo))}`;
      })
      .join('');
    return { ...resposta, mensagem };
  }

  /** @param {IdJogador} id @param {RespostaTexto} resposta */
  #digitar(id, resposta) {
    const fala = this.#falasAtuais().get(id);
    if (!fala || this.#digitadores.has(id) || !this.#agePor(id)) return;
    if (resposta.mensagem.trim() === '') return;
    const agora = this.#relogio.agora();
    const passou = agora - this.#inicioEm;
    // Da segunda fala em diante há o que ler antes de escrever.
    const pensar =
      this.#rodada.falas.length === 1
        ? this.#sorteio.entre(1_200, 4_500)
        : this.#sorteio.entre(3_000, 8_000);
    // Quem é perseguido pelo stream continua digitando enquanto ele não chega.
    const corrida = (resposta.mensagem.length / this.#letrasPorSegundo()) * 1_000;
    const calado = this.#seDistrai(id);
    this.#digitadores.set(
      id,
      new Digitador({
        texto: resposta.mensagem,
        incompleta: resposta.incompleta,
        calado,
        espera: Math.max(0, pensar - passou),
        prazo: (this.#fimEm ?? agora) - agora + corrida * 0.7,
        relogio: this.#relogio,
        sorteio: this.#sorteio,
        aoEscrever: (texto) => void fala.escrever(texto),
        aoTerminar: (texto) => void fala.terminar(texto),
      }),
    );
    fala.blefe = resposta.incompleta || calado;
    fala.origem = resposta.origem;
  }

  /** A velocidade média com que o stream publica. */
  #letrasPorSegundo() {
    return LETRAS_POR_TOKEN / (RITMOS[this.#config.ritmo].token / 1_000);
  }

  /**
   * Gente às vezes não escreve nada. Se a IA respondesse sempre, um silêncio
   * provaria que alguém é humano, e ninguém calado poderia passar por ela. Então
   * ela se cala com a mesma frequência da sala, e nunca duas vezes na rodada.
   * @param {IdJogador} id
   */
  #seDistrai(id) {
    const { falas } = this.#rodada;
    if (falas.slice(0, -1).some((fala) => fala.get(id)?.silencio)) return false;
    const simulado = this.#participantes.get(id)?.tipo === 'simulado';
    const taxa = simulado ? DISTRACAO : Math.min(DISTRACAO_MAXIMA, this.#medirSala(id).silencio);
    return this.#sorteio.chance(taxa);
  }

  /**
   * O voto de um agente chega em segundos, mas só entra numa hora sorteada, como
   * o de quem para e pensa. Entra antes se os humanos já tiverem votado.
   */
  #pedirVotos() {
    const rodada = this.#rodada;
    const util = this.#surpresa
      ? TEMPOS.minimoVotacao - 1_000
      : RITMOS[this.#config.ritmo].votacao - 5_000;
    const prazo = Math.min(PRAZO_MAXIMO, util);
    for (const id of rodada.votantes) {
      const valendo = () =>
        !this.#parada && this.#rodada === rodada && this.fase === 'votacao' && this.#agePor(id);
      if (!valendo()) continue;
      const hora = this.#relogio.agora() + this.#sorteio.entre(6_000, 20_000);
      const chegou = (/** @type {unknown} */ identidade) => {
        if (!valendo()) return;
        const alvo = this.#alvoDe(id, identidade) ?? this.#sorteio.escolher(this.#mapaDe(id).ordem);
        const cancelar = this.#relogio.depois(hora - this.#relogio.agora(), () => {
          if (!valendo()) return;
          this.#votosGuardados.delete(id);
          rodada.votos.set(id, alvo);
          this.#aoMudar();
          this.#talvezFecharVotacao();
        });
        this.#votosGuardados.set(id, () => {
          cancelar();
          rodada.votos.set(id, alvo);
        });
        this.#talvezFecharVotacao();
      };
      this.#cerebroDe(id)
        .votar(this.#contextoDe(id, 0), { sinal: this.#abortar.signal, prazo })
        .then(
          (r) => chegou(r.voto),
          () => chegou(null),
        )
        .catch(this.#aoFalhar);
    }
  }

  /**
   * O que um agente sabe. Sai do mapa dele, como a vista de qualquer jogador:
   * nem a IA conhece os nomes reais. A memória também é a de qualquer um: as
   * rodadas passadas, com o que foi contado a todos.
   * @param {IdJogador} id
   * @param {number} escrita ms de escrita que ele terá
   * @param {ReadonlyMap<IdJogador, number>} [personagens] só para quem escreve pelos simulados
   * @returns {Contexto}
   */
  #contextoDe(id, escrita, personagens) {
    const mapa = this.#mapaDe(id);
    const { numero, falas, tema, planos } = this.#rodada;
    const medidas = this.#medirSala(id);
    const maior = Math.max(0, ...this.#mensagensDosOutros(id).map((m) => m.texto.length));
    return {
      rodada: numero,
      totalRodadas: this.#config.rodadas,
      fala: falas.length,
      totalFalas: this.#config.falas,
      pergunta: tema?.pergunta ?? null,
      outros: mapa.ordem.map((outro) => {
        const identidade = verNoMapa(mapa, outro);
        return { identidade, nome: nomeDa(identidade) };
      }),
      falas: falas.map((fala) =>
        [...mapa.ordem, id]
          .filter((autor) => fala.has(autor))
          .map((autor) => ({
            quem: verComo(mapa, id, autor),
            texto: lerComo(mapa, id, /** @type {Fala} */ (fala.get(autor)).trechos),
            ...(personagens?.has(autor) && { personagem: personagens.get(autor) }),
          })),
      ),
      config: this.#config,
      medidas,
      // Se alguém já escreveu mais que isso, dava tempo.
      caracteres: Math.min(LIMITE_TEXTO, Math.max(this.#folego(escrita), maior)),
      semIaPossivel: this.#surpresa,
      jeito: this.#jeitoDe(id, medidas),
      plano: planos.get(id) ?? '',
      anteriores: this.historico.flatMap(
        (r) => lembrarComoAgente(r, id, this.#config.modo, personagens) ?? [],
      ),
    };
  }

  /** @param {readonly IdJogador[]} simulados @param {number} escrita @returns {ContextoDoElenco} */
  #contextoDoElenco(simulados, escrita) {
    const todos = [...this.#participantes.values()].filter((p) => p.tipo === 'simulado');
    const numeros = new Map(todos.map((p, i) => [p.id, i + 1]));
    const contexto = this.#contextoDe(ELENCO, escrita, numeros);
    return {
      ...contexto,
      personagens: todos
        .filter((p) => simulados.includes(p.id))
        .map((p) => {
          const identidade = verNoMapa(this.#mapaDe(ELENCO), p.id);
          return {
            temperamento: 'fala pouco',
            imitacao: 0.5,
            criterio: 'capricho',
            ...p.personagem,
            jeito: this.#jeitoDe(p.id, contexto.medidas),
            numero: /** @type {number} */ (numeros.get(p.id)),
            identidade,
            nome: nomeDa(identidade),
            finge: this.#rodada.fingem.has(p.id),
          };
        }),
    };
  }

  /**
   * O simulado escreve sempre do mesmo jeito. O da IA é tirado do da sala e vale
   * pela rodada inteira.
   * @param {IdJogador} id
   * @param {import('./tipos.js').Medidas} medidas
   */
  #jeitoDe(id, medidas) {
    const { jeitos } = this.#rodada;
    const jeito =
      this.#participantes.get(id)?.personagem?.jeito ??
      jeitos.get(id) ??
      sortearJeito(medidas, this.#sorteio);
    jeitos.set(id, jeito);
    return jeito;
  }

  /** O que os outros escreveram até agora. O que foi apagado não conta. @param {IdJogador} id */
  #mensagensDosOutros(id) {
    const publicadas =
      this.fase === 'escrita' ? this.#rodada.falas.slice(0, -1) : this.#rodada.falas;
    return [
      ...this.historico.flatMap((r) => r.falas.flat()),
      ...publicadas.flatMap(emMensagens),
    ].filter((m) => m.autor !== id && !m.removida);
  }

  /** @param {IdJogador} id */
  #medirSala(id) {
    return medirEstilo(this.#mensagensDosOutros(id).map((m) => m.texto));
  }

  /**
   * Quantas letras uma pessoa consegue publicar: as que digita antes do stream
   * mais as que digita enquanto foge dele. A folga é para quem para e pensa.
   * @param {number} escrita ms
   */
  #folego(escrita) {
    const stream = this.#letrasPorSegundo();
    if (stream <= DIGITACAO) return LIMITE_TEXTO;
    const antes = (Math.max(0, escrita - 4_000) / 1_000) * DIGITACAO;
    return Math.round(((antes * stream) / (stream - DIGITACAO)) * 0.85);
  }

  // ─── O que cada um vê ───────────────────────────────────────────────────

  #falasAtuais() {
    return /** @type {Map<IdJogador, Fala>} */ (this.#rodada.falas.at(-1));
  }

  /** @param {IdJogador} id */
  #mapaDe(id) {
    return /** @type {MapaObservador} */ (this.#rodada.mapas.get(id));
  }

  /** Joga ou assiste: em qualquer caso, tem o que ver. @param {IdJogador} id */
  participa(id) {
    return this.#participantes.has(id) || this.#plateia.has(id);
  }

  /** @param {IdJogador} id */
  tipoDe(id) {
    return this.#participantes.get(id)?.tipo ?? null;
  }

  /**
   * As rodadas que já acabaram, como este jogador as viu. Quem quer passar por IA
   * estuda aqui o que ela escreveu, e quem procura a IA também.
   * @param {IdJogador} id
   * @returns {RodadaPassada[]}
   */
  passadasDe(id) {
    return this.historico.flatMap((r) => lembrar(r, id, this.#config.modo) ?? []);
  }

  /** Quem jogou, sem os nomes. */
  get elenco() {
    return [...this.#participantes.values()].map(({ id, tipo }) => ({ id, tipo }));
  }

  /**
   * Os tokens que acabaram de sair, para um observador. A ordem é a da lista
   * dele, e não a do servidor, que seria igual para todos.
   * @param {IdJogador} id
   * @param {readonly Publicacao[]} lote
   * @returns {PublicacaoVista[]}
   */
  traduzirLote(id, lote) {
    const mapa = this.#mapaDe(id);
    const posicao = new Map(mapa.ordem.map((outro, i) => [outro, i]));
    return [...lote]
      .sort((a, b) => (posicao.get(a.autor) ?? -1) - (posicao.get(b.autor) ?? -1))
      .map((p) => {
        const autor = verComo(mapa, id, p.autor);
        return 'fim' in p
          ? { autor, fim: true }
          : { autor, trecho: traduzirTrecho(mapa, id, p.trecho) };
      });
  }

  /**
   * O próprio rascunho, com o quanto dele já saiu. Fica à vista durante a
   * leitura: quem é alcançado por último também precisa saber que foi cortado.
   * @param {IdJogador} id
   */
  rascunhoDe(id) {
    if (!['escrita', 'stream', 'leitura'].includes(this.fase)) return null;
    const fala = this.#rodada.falas.at(-1)?.get(id);
    if (!fala) return null;
    const { texto, publicado, marcas, pronta, cortada, encerrada } = fala;
    return { texto, publicado, marcas, pronta, cortada, encerrada };
  }

  /** @param {IdJogador} id */
  saldoDe(id) {
    return this.#saldos.get(id) ?? 0;
  }

  /** @param {IdJogador} id @returns {VistaPartida} */
  vistaDe(id) {
    const { numero, tema, escritores, banco, votantes, votos, falas } = this.#rodada;
    const mapa = this.#mapaDe(id);
    const voto = votos.get(id);
    // Só os humanos entram na contagem. Com número de IAs desconhecido, contar
    // os votos delas diria quantas são.
    const eleitores = votantes.filter((v) => this.#participantes.get(v)?.tipo !== 'ia');
    const classico = this.#config.modo === 'classico';
    const visiveis = this.fase === 'escrita' ? falas.slice(0, -1) : falas;
    return {
      fase: this.fase,
      agora: this.#relogio.agora(),
      inicioEm: this.#inicioEm,
      fimEm: this.#fimEm,
      config: this.#config,
      rodada: numero,
      fala: Math.max(1, falas.length),
      pergunta: tema?.pergunta ?? null,
      papel: escritores.includes(id)
        ? 'escreve'
        : banco.includes(id)
          ? 'banco'
          : this.#eliminados.has(id)
            ? 'eliminado'
            : this.#plateia.has(id)
              ? 'plateia'
              : 'assiste',
      outros: mapa.ordem.map((outro) => /** @type {Identidade} */ (mapa.porJogador.get(outro))),
      falas: visiveis.map((fala) =>
        [...mapa.ordem, id].flatMap((autor) => {
          const f = fala.get(autor);
          if (!f) return [];
          return {
            autor: verComo(mapa, id, autor),
            trechos: f.trechos.map((t) => traduzirTrecho(mapa, id, t)),
            estado: f.removida
              ? 'removida'
              : f.silencio
                ? 'silencio'
                : f.encerrada
                  ? 'encerrada'
                  : 'correndo',
          };
        }),
      ),
      rascunho: this.rascunhoDe(id),
      saldo: this.saldoDe(id),
      podeVotar: votantes.includes(id),
      voto: voto === undefined ? null : voto === 'nenhuma' ? voto : verNoMapa(mapa, voto),
      votaram: this.#contarQuemVotou(eleitores),
      votantes: eleitores.length,
      pontos: classico && this.#participantes.has(id) ? totalDe(this.historico, id) : null,
      acerto: pontosPorAcerto(escritores.length),
      vidas: classico ? null : this.#vidas,
      revelacao: this.#revelacaoPara(id),
      fim:
        this.fase === 'fim' && this.motivo
          ? montarFim([...this.#participantes.values()], this.historico, this.motivo, id)
          : null,
    };
  }

  /**
   * Quem saiu no meio só entra na conta quando não falta mais ninguém. Uma conta
   * que para em 4 de 5 diria que quem se calou era gente.
   * @param {readonly IdJogador[]} eleitores
   */
  #contarQuemVotou(eleitores) {
    const faltam = eleitores.filter((id) => !this.#rodada.votos.has(id));
    const alguemVem = faltam.some((id) => this.#participantes.get(id)?.presente);
    return alguemVem ? eleitores.length - faltam.length : eleitores.length;
  }

  /** @param {IdJogador} id @returns {import('./tipos.js').Revelacao | null} */
  #revelacaoPara(id) {
    const r = this.#rodada.resultado;
    if (this.fase !== 'revelacao' || !r) return null;
    const mapa = this.#mapaDe(id);
    const classico = this.#config.modo === 'classico';
    const pontos = r.pontos.get(id) ?? null;
    return {
      modo: this.#config.modo,
      ias: classico ? r.ias.map((ia) => verComo(mapa, id, ia)) : null,
      recebidos: r.escritores
        .map((e) => ({ autor: verComo(mapa, id, e), votos: r.recebidos.get(e) ?? 0 }))
        .sort((a, b) => b.votos - a.votos || a.autor.localeCompare(b.autor)),
      // Na eliminação a IA segue na mesa, e dizer quem acertou a entregaria.
      acertou: classico && r.votos.has(id) ? (pontos?.acerto ?? 0) > 0 : null,
      pontos: classico ? pontos : null,
      eliminado: r.eliminado && verComo(mapa, id, r.eliminado),
      eliminadoEraIa: r.eliminado !== null && r.ias.includes(r.eliminado),
      poupada: r.poupada && verNoMapa(mapa, r.poupada),
      empate:
        !classico && !r.eliminado && !r.poupada && [...r.recebidos.values()].some((v) => v > 0),
      continuou: this.#rodada.continuaram.has(id),
    };
  }
}

/** @param {MapaObservador} mapa @param {IdJogador} jogador */
function verNoMapa(mapa, jogador) {
  return /** @type {Identidade} */ (mapa.porJogador.get(jogador));
}

/** @param {Fala} f @returns {Mensagem} */
function emMensagem(f) {
  return {
    autor: f.autor,
    trechos: f.trechos,
    texto: f.textoPublicado,
    tokens: f.tokens,
    cortada: f.cortada,
    blefe: f.blefe && (f.cortada || f.silencio),
    silencio: f.silencio,
    removida: f.removida,
    sugestoes: f.sugestoes,
    origem: f.origem,
  };
}

/** @param {ReadonlyMap<IdJogador, Fala>} fala */
const emMensagens = (fala) => [...fala.values()].map(emMensagem);
