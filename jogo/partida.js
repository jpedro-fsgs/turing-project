// @ts-check
import { TEMAS } from './conteudo/temas.js';
import { Digitador } from './digitador.js';
import { medirEstilo } from './estilo.js';
import { Fala } from './fala.js';
import { nomeDa, sortearMapa, verComo } from './identidades.js';
import { montarFim, totalDe } from './placar.js';
import { contarVotos, maisVotado, pontuarRodada } from './pontuacao.js';
import { LIMITE_TEXTO, RITMOS, TEMPOS, sugestoesPorPartida, tempoEscrita } from './regras.js';
import { aplicarSugestao } from './sugestoes.js';

/**
 * @typedef {import('./tipos.js').Alvo} Alvo
 * @typedef {import('./tipos.js').Cerebro} Cerebro
 * @typedef {import('./tipos.js').Config} Config
 * @typedef {import('./tipos.js').Contexto} Contexto
 * @typedef {import('./tipos.js').Fase} Fase
 * @typedef {import('./tipos.js').IdJogador} IdJogador
 * @typedef {import('./tipos.js').Identidade} Identidade
 * @typedef {import('./tipos.js').MapaObservador} MapaObservador
 * @typedef {import('./tipos.js').Mensagem} Mensagem
 * @typedef {import('./tipos.js').MotivoFim} MotivoFim
 * @typedef {import('./tipos.js').Participante} Participante
 * @typedef {import('./tipos.js').Publicacao} Publicacao
 * @typedef {import('./tipos.js').PublicacaoVista} PublicacaoVista
 * @typedef {import('./tipos.js').Relogio} Relogio
 * @typedef {import('./tipos.js').RespostaTexto} RespostaTexto
 * @typedef {import('./tipos.js').ResultadoRodada} ResultadoRodada
 * @typedef {import('./tipos.js').Sorteio} Sorteio
 * @typedef {import('./tipos.js').Tema} Tema
 * @typedef {import('./tipos.js').Tokenizador} Tokenizador
 * @typedef {import('./tipos.js').Trecho} Trecho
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
 * @property {Map<IdJogador, Fala>[]} falas
 * @property {Map<IdJogador, Alvo>} votos
 * @property {Set<IdJogador>} continuaram
 * @property {ResultadoRodada | null} resultado
 */

/** Segundos que sobram ao agente para digitar depois que a resposta chega. */
const TEMPO_DE_DIGITAR = 7_000;
const VAZIO = Object.freeze({ mensagem: '', incompleta: false, origem: 'nada' });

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
  #aoMudar;
  #aoPublicar;
  #aoFecharRodada;

  /** @type {Rodada} */
  #rodada = /** @type {any} */ (null);
  #inicioEm = 0;
  /** @type {number | null} */
  #fimEm = null;
  /** @type {(() => void) | null} */
  #cancelarPrazo = null;
  /** @type {(() => void) | null} */
  #cancelarAdiantar = null;
  /** @type {Set<IdJogador>} */
  #eliminados = new Set();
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
   * @param {ReadonlySet<string>} [o.temasVistos] temas que a sala já jogou, para ficarem no fim
   * @param {() => void} o.aoMudar as vistas mudaram
   * @param {(lote: Publicacao[]) => void} o.aoPublicar saíram tokens
   * @param {(resultado: ResultadoRodada) => void} [o.aoFecharRodada]
   */
  constructor(o) {
    this.#config = o.config;
    this.#relogio = o.relogio;
    this.#sorteio = o.sorteio;
    this.#tokenizador = o.tokenizador;
    this.#aoMudar = o.aoMudar;
    this.#aoPublicar = o.aoPublicar;
    this.#aoFecharRodada = o.aoFecharRodada ?? (() => {});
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

  /** @param {IdJogador} id @param {boolean} presente */
  definirPresenca(id, presente) {
    const p = this.#participantes.get(id);
    if (!p || p.presente === presente || this.#parada) return;
    p.presente = presente;
    if (presente) return;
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
    if (identidade === 'nenhuma') return this.#config.ias === 'surpresa' ? 'nenhuma' : null;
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
    if (this.#config.ias === 'surpresa') {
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
    this.#rodada = {
      numero,
      tema: this.#config.tema === 'pergunta' ? this.#temas[numero - 1] : null,
      escritores,
      ias: new Set(ias),
      banco,
      votantes,
      mapas: new Map(
        [...this.#participantes.keys()].map((id) => [
          id,
          sortearMapa(id, escritores, this.#sorteio),
        ]),
      ),
      falas: [],
      votos: new Map(),
      continuaram: new Set(),
      resultado: null,
    };
    this.#entrar('abertura', TEMPOS.abertura, () => this.#abrirFala());
    this.#pedirTextos(TEMPOS.abertura);
    this.#aoMudar();
  }

  #abrirFala() {
    const { falas, escritores, mapas } = this.#rodada;
    const normalizar = this.#config.estilo === 'normalizado';
    falas.push(
      new Map(
        escritores.map((id) => [
          id,
          new Fala({
            autor: id,
            mapa: /** @type {MapaObservador} */ (mapas.get(id)),
            tokenizador: this.#tokenizador,
            normalizar,
          }),
        ]),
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
    this.#entrar('votacao', TEMPOS.votacao, () => this.#revelar());
    this.#pedirVotos();
    this.#aoMudar();
    this.#talvezFecharVotacao();
  }

  #revelar() {
    this.#largarAgentes();
    const { numero, tema, escritores, ias, banco, votantes, votos, falas } = this.#rodada;
    const { pontos, recebidos } = pontuarRodada({ escritores, votantes, ias, votos });
    let contam = recebidos;
    /** @type {IdJogador | null} */
    let eliminado = null;
    if (this.#config.modo === 'eliminacao') {
      // Quem já saiu continua votando por pontos, mas não decide quem sai.
      const valem = new Map([...votos].filter(([id]) => !this.#eliminados.has(id)));
      contam = contarVotos(escritores, valem);
      eliminado = maisVotado(contam);
      if (eliminado) this.#eliminados.add(eliminado);
    }
    /** @type {ResultadoRodada} */
    const resultado = {
      numero,
      tema,
      escritores,
      ias: [...ias],
      banco,
      eliminado,
      falas: falas.map((fala) => [...fala.values()].map(emMensagem)),
      votantes,
      votos,
      recebidos: contam,
      pontos,
    };
    this.#rodada.resultado = resultado;
    this.historico.push(resultado);
    this.#entrar('revelacao', TEMPOS.revelacao, () => this.#seguir());
    this.#aoFecharRodada(resultado);
    this.#aoMudar();
    this.#talvezContinuar();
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
    this.#cancelarAdiantar = this.#relogio.depois(TEMPOS.adiantar, () => {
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
    const { votantes, votos } = this.#rodada;
    if (!this.#humanosPresentes(votantes).every((id) => votos.has(id))) return;
    // Os humanos já decidiram: os agentes que têm resposta votam agora.
    for (const votar of this.#votosGuardados.values()) votar();
    this.#votosGuardados.clear();
    const faltam = votantes.some((id) => this.#eAgente(id) && !votos.has(id));
    if (!faltam) this.#revelar();
  }

  #talvezContinuar() {
    if (this.fase !== 'revelacao' || !this.#temPublico()) return;
    const humanos = this.#humanosPresentes([...this.#participantes.keys()]);
    if (humanos.every((id) => this.#rodada.continuaram.has(id))) this.#seguir();
  }

  // ─── Agentes: a IA e os jogadores simulados ─────────────────────────────

  /** @param {IdJogador} id */
  #eAgente(id) {
    return this.#participantes.get(id)?.tipo !== 'humano';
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
    const fala = this.#rodada.falas.length;
    const escrita = tempoEscrita(this.#config, fala, this.#rodada.escritores.length);
    const prazo = antecedencia + escrita - TEMPO_DE_DIGITAR;
    /** @type {Map<IdJogador, RespostaTexto | null>} */
    const respostas = new Map();
    this.#respostas = respostas;
    for (const id of this.#rodada.escritores) {
      if (!this.#eAgente(id)) continue;
      respostas.set(id, null);
      const chegou = (/** @type {RespostaTexto} */ resposta) => {
        // Uma resposta atrasada pertence a uma fala que já passou.
        if (this.#parada || this.#respostas !== respostas) return;
        respostas.set(id, resposta);
        if (this.fase !== 'escrita') return;
        this.#digitar(id, resposta);
        this.#talvezAdiantar();
      };
      this.#cerebroDe(id)
        .escrever(this.#contextoDe(id, escrita), { sinal: this.#abortar.signal, prazo })
        .then(chegou, () => chegou(VAZIO));
    }
  }

  /** @param {IdJogador} id @param {RespostaTexto} resposta */
  #digitar(id, resposta) {
    const fala = this.#falasAtuais().get(id);
    if (!fala || this.#digitadores.has(id) || resposta.mensagem.trim() === '') return;
    const agora = this.#relogio.agora();
    const passou = agora - this.#inicioEm;
    // Da segunda fala em diante há o que ler antes de escrever.
    const pensar =
      this.#rodada.falas.length === 1
        ? this.#sorteio.entre(1_200, 4_500)
        : this.#sorteio.entre(3_000, 8_000);
    this.#digitadores.set(
      id,
      new Digitador({
        texto: resposta.mensagem,
        incompleta: resposta.incompleta,
        espera: Math.max(0, pensar - passou),
        prazo: (this.#fimEm ?? agora) - agora,
        relogio: this.#relogio,
        sorteio: this.#sorteio,
        aoEscrever: (texto) => void fala.escrever(texto),
        aoTerminar: (texto) => void fala.terminar(texto),
      }),
    );
    fala.blefe = resposta.incompleta;
    fala.origem = resposta.origem;
  }

  /**
   * O voto de um agente chega em segundos, mas só entra numa hora sorteada, como
   * o de quem para e pensa. Entra antes se os humanos já tiverem votado.
   */
  #pedirVotos() {
    const rodada = this.#rodada;
    const prazo = TEMPOS.votacao - 5_000;
    const valendo = () => !this.#parada && this.#rodada === rodada && this.fase === 'votacao';
    for (const id of rodada.votantes) {
      if (!this.#eAgente(id)) continue;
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
        );
    }
  }

  /**
   * O que um agente sabe. Sai do mapa dele, como a vista de qualquer jogador:
   * nem a IA conhece os nomes reais.
   * @param {IdJogador} id
   * @param {number} escrita ms de escrita que ele terá
   * @returns {Contexto}
   */
  #contextoDe(id, escrita) {
    const mapa = this.#mapaDe(id);
    const { numero, falas, tema } = this.#rodada;
    const antes = this.historico.flatMap((r) => r.falas.flat());
    const agora = falas.flatMap((fala) => [...fala.values()].map(emMensagem));
    const deOutros = [...antes, ...agora].filter((m) => m.autor !== id && !m.silencio);
    return {
      rodada: numero,
      totalRodadas: this.#config.rodadas,
      fala: falas.length,
      totalFalas: this.#config.falas,
      pergunta: tema?.pergunta ?? null,
      outros: mapa.ordem.map((outro) => {
        const identidade = /** @type {Identidade} */ (mapa.porJogador.get(outro));
        return { identidade, nome: nomeDa(identidade) };
      }),
      falas: falas.map((fala) =>
        [...mapa.ordem, id]
          .filter((autor) => fala.has(autor))
          .map((autor) => ({
            quem: verComo(mapa, id, autor),
            texto: this.#lerComo(id, /** @type {Fala} */ (fala.get(autor)).trechos),
          })),
      ),
      config: this.#config,
      medidas: medirEstilo(deOutros.map((m) => m.texto)),
      caracteres: Math.min(LIMITE_TEXTO, Math.round(((escrita - 5_000) / 1000) * 5.5)),
      semIaPossivel: this.#config.ias === 'surpresa',
      anteriores: this.historico
        .filter((r) => r.escritores.includes(id))
        .map((r) => ({
          mensagens: r.falas.flat().filter((m) => m.autor === id).map((m) => m.texto),
          votosContra: r.recebidos.get(id) ?? 0,
          votosPossiveis: r.votantes.length - 1,
        })),
    };
  }

  // ─── O que cada um vê ───────────────────────────────────────────────────

  #falasAtuais() {
    return /** @type {Map<IdJogador, Fala>} */ (this.#rodada.falas.at(-1));
  }

  /** @param {IdJogador} id */
  #mapaDe(id) {
    return /** @type {MapaObservador} */ (this.#rodada.mapas.get(id));
  }

  /** @param {IdJogador} observador @param {readonly Trecho[]} trechos */
  #lerComo(observador, trechos) {
    const mapa = this.#mapaDe(observador);
    return trechos
      .map((t) => ('texto' in t ? t.texto : `@${nomeDa(verComo(mapa, observador, t.mencao))}`))
      .join('');
  }

  /** @param {IdJogador} observador @param {Trecho} trecho */
  #traduzir(observador, trecho) {
    if ('texto' in trecho) return { texto: trecho.texto };
    return { mencao: verComo(this.#mapaDe(observador), observador, trecho.mencao) };
  }

  /** @param {IdJogador} id */
  participa(id) {
    return this.#participantes.has(id);
  }

  get rodadaAtual() {
    return this.#rodada.numero;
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
        return 'fim' in p ? { autor, fim: true } : { autor, trecho: this.#traduzir(id, p.trecho) };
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
            : 'assiste',
      outros: mapa.ordem.map((outro) => /** @type {Identidade} */ (mapa.porJogador.get(outro))),
      falas: visiveis.map((fala) =>
        [...mapa.ordem, id].flatMap((autor) => {
          const f = fala.get(autor);
          if (!f) return [];
          return {
            autor: verComo(mapa, id, autor),
            trechos: f.trechos.map((t) => this.#traduzir(id, t)),
            estado: f.silencio ? 'silencio' : f.encerrada ? 'encerrada' : 'correndo',
          };
        }),
      ),
      rascunho: this.rascunhoDe(id),
      saldo: this.saldoDe(id),
      podeVotar: votantes.includes(id),
      voto: voto === undefined ? null : voto === 'nenhuma' ? voto : verNoMapa(mapa, voto),
      votaram: eleitores.filter((v) => votos.has(v)).length,
      votantes: eleitores.length,
      pontos: classico ? totalDe(this.historico, id) : null,
      revelacao: this.#revelacaoPara(id),
      fim:
        this.fase === 'fim' && this.motivo
          ? montarFim([...this.#participantes.values()], this.historico, this.motivo, id)
          : null,
    };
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
      empate: !classico && r.eliminado === null && [...r.recebidos.values()].some((v) => v > 0),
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
    blefe: f.blefe,
    silencio: f.silencio,
    sugestoes: f.sugestoes,
    origem: f.origem,
  };
}
