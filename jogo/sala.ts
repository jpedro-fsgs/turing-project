import { criarCerebroLocal, criarMonte } from './cerebro-local.ts';
import { Partida } from './partida.ts';
import { sortearPersonagens } from './personagens.ts';
import { montarRegistro } from './registro.ts';
import {
  CONFIG_PADRAO,
  MAX_HUMANOS,
  aplicarConfig,
  duracaoEstimada,
  minimoHumanos,
} from './regras.ts';
import { relogioProtegido } from './relogio.ts';
import { sortearCodigo } from './sorteio.ts';
import { limparNome, semAcento } from './texto.ts';
import type {
  Cerebro,
  Config,
  Elenco,
  IdJogador,
  InfoIA,
  MensagemCrua,
  MensagemServidor,
  Publicacao,
  Relogio,
  Sorteio,
  Tokenizador,
} from './tipos.ts';
import type { Registro } from './registro.ts';

interface Jogador {
  id: IdJogador;
  nome: string;
  tipo: 'humano' | 'simulado';
  presente: boolean;
  /** Segredo que devolve o lugar a quem volta. */
  ficha: string;
  cancelarSaida: (() => void) | null;
}

/** O que uma sala precisa de quem a abriga: o servidor ou a própria página. */
export interface CasaDaSala {
  codigo: string;
  relogio: Relogio;
  sorteio: Sorteio;
  tokenizador: Tokenizador;
  ia: InfoIA;
  /** O cérebro da IA; recebe a reserva de frases prontas. */
  criarIA: (reserva: Cerebro) => Cerebro;
  /** Quem escreve pelos simulados, se houver modelo. */
  criarElenco?: () => Elenco | null;
  enviar: (id: IdJogador, mensagem: MensagemServidor) => void;
  /** Null quando não há onde gravar. */
  registro: { gravar: (registro: Registro) => void; dias: number } | null;
  /** O servidor vai desligar, e não se começa mais nada. */
  fechando?: () => boolean;
  /** Defeito do jogo, para o log de quem opera. */
  aoFalhar?: (erro: unknown) => void;
  aoFechar?: () => void;
}

const NOMES_SIMULADOS = Object.freeze([
  'Bia',
  'Caio',
  'Duda',
  'Enzo',
  'Flávia',
  'Gui',
  'Helô',
  'Ícaro',
  'Jô',
  'Kauê',
  'Lia',
  'Mauro',
]);

const SIMULADOS_NO_TREINO = 4;

/** Quanto se espera por quem caiu antes de dar o lugar por vago. */
const ESPERA = Object.freeze({ anfitriao: 12_000, jogador: 90_000, salaVazia: 120_000 });

/** Depois de tantos defeitos, a sala não tem conserto: fecha. */
const LIMITE_DEFEITOS = 3;

/** O número de uma partida gravada é para copiar à mão: sem 0 e O, sem 1 e I. */
const SIMBOLOS = 'BCDFGHJKLMNPQRSTVWXZ23456789';

/** Recusa que vale mostrar a quem pediu. */
export class Recusa extends Error {
  readonly codigo: string;

  constructor(codigo: string, mensagem: string) {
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
  readonly codigo: string;

  readonly #jogadores = new Map<IdJogador, Jogador>();
  #anfitriao: IdJogador = '';
  #config: Config = { ...CONFIG_PADRAO };
  #partida: Partida | null = null;
  /** Número da partida que está andando. Vazio quando não há ou quando já foi gravada. */
  #numero = '';
  /** Com que número a última partida foi gravada. */
  #gravacao: string | null = null;
  #trancada = false;
  #defeitos = 0;
  readonly #temasVistos = new Set<string>();
  #difusaoMarcada = false;
  /** Quem precisa receber a memória das rodadas no próximo envio. */
  readonly #semMemoria = new Set<IdJogador>();
  #cancelarFechamento: (() => void) | null = null;
  #cancelarMigracao: (() => void) | null = null;
  #fechada = false;
  readonly #relogio: Relogio;
  readonly #o: CasaDaSala;

  constructor(o: CasaDaSala) {
    this.#o = o;
    this.#relogio = relogioProtegido(o.relogio, (erro) => this.#quebrou(erro));
    this.codigo = o.codigo;
    if (!o.registro) this.#config.registrar = false;
  }

  get jogando() {
    return this.#partida !== null && this.#partida.fase !== 'fim';
  }

  get pessoas() {
    return [...this.#jogadores.values()].filter((j) => j.tipo === 'humano' && j.presente).length;
  }

  // ─── Entrar e sair ──────────────────────────────────────────────────────

  /**
   * Põe alguém na sala, ou devolve o lugar a quem já tinha um. Quem chega com a
   * partida andando assiste até a próxima.
   */
  entrar({
    nome: bruto,
    ficha,
    cadeira,
  }: {
    nome: unknown;
    /** A desta aba. */
    ficha?: unknown;
    /** A ficha que outra aba do mesmo navegador recebeu. */
    cadeira?: unknown;
  }): { id: IdJogador; ficha: string } {
    const antigo = this.#lugarDe(ficha, cadeira);
    if (antigo) {
      this.#voltou(antigo);
      return { id: antigo.id, ficha: antigo.ficha };
    }
    if (this.#trancada) {
      throw new Recusa(
        'trancada',
        'Esta sala está trancada. Peça a quem comanda para destrancar e tente de novo.',
      );
    }
    const nome = this.#conferirNome(bruto);
    if (this.#jogadores.size >= MAX_HUMANOS) {
      throw new Recusa('sala-cheia', `Esta sala já tem ${MAX_HUMANOS} jogadores, que é o máximo.`);
    }
    const jogador = this.#acrescentar(nome, 'humano');
    if (!this.#jogadores.has(this.#anfitriao)) this.#anfitriao = jogador.id;
    this.#cancelarFechamento?.();
    this.#cancelarFechamento = null;
    if (this.jogando) this.#partida?.assistir(jogador.id);
    this.#difundir();
    return { id: jogador.id, ficha: jogador.ficha };
  }

  /** Quem pede para entrar já tem lugar aqui. */
  reconhece({ ficha, cadeira }: { ficha?: unknown; cadeira?: unknown }) {
    return this.#lugarDe(ficha, cadeira) !== undefined;
  }

  #lugarDe(ficha: unknown, cadeira: unknown) {
    return this.#donoDa(ficha) ?? (this.#config.umPorNavegador ? this.#donoDa(cadeira) : undefined);
  }

  #donoDa(ficha: unknown) {
    return [...this.#jogadores.values()].find((j) => j.tipo === 'humano' && j.ficha === ficha);
  }

  /** A conexão caiu. O lugar fica guardado por um tempo. */
  desconectar(id: IdJogador) {
    const jogador = this.#jogadores.get(id);
    if (!jogador?.presente || this.#fechada) return;
    jogador.presente = false;
    this.#partida?.definirPresenca(id, false);
    jogador.cancelarSaida = this.#relogio.depois(ESPERA.jogador, () => this.#retirar(id));
    if (id === this.#anfitriao) {
      this.#cancelarMigracao?.();
      this.#cancelarMigracao = this.#relogio.depois(ESPERA.anfitriao, () => this.#migrar());
    }
    this.#talvezFechar();
    this.#difundir();
  }

  /** O servidor vai desligar, ou desistiu de desligar: quem está na sala precisa saber. */
  avisarFechamento() {
    this.#difundir();
  }

  fechar(motivo: 'fechada' | 'reinicio' = 'fechada') {
    if (this.#fechada) return;
    this.#fechada = true;
    this.#cancelarFechamento?.();
    this.#cancelarMigracao?.();
    if (this.jogando) this.#gravar('interrompida');
    this.#partida?.parar();
    for (const j of this.#jogadores.values()) {
      j.cancelarSaida?.();
      if (j.tipo === 'humano' && j.presente) this.#o.enviar(j.id, { tipo: 'fora', motivo });
    }
    this.#jogadores.clear();
    this.#o.aoFechar?.();
  }

  #voltou(jogador: Jogador) {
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
    // Quem estava fora quando a partida começou não joga, mas pode ver.
    if (this.jogando) this.#partida?.assistir(jogador.id);
    this.#semMemoria.add(jogador.id);
    this.#difundir();
  }

  #retirar(id: IdJogador) {
    const jogador = this.#jogadores.get(id);
    if (!jogador) return;
    jogador.cancelarSaida?.();
    this.#jogadores.delete(id);
    this.#partida?.definirPresenca(id, false);
    this.#partida?.deixarDeAssistir(id);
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
    this.#cancelarFechamento = this.#relogio.depois(ESPERA.salaVazia, () => this.fechar());
  }

  #conferirNome(bruto: unknown) {
    const nome = limparNome(bruto);
    if (nome === '') throw new Recusa('nome', 'Escreva um nome para entrar.');
    if (/^ia( ?\d+)?$/i.test(semAcento(nome))) {
      throw new Recusa('nome', 'Escolha outro nome. “IA” é como o placar chama a IA.');
    }
    return this.#semRepetir(nome);
  }

  #semRepetir(nome: string) {
    const usados = new Set([...this.#jogadores.values()].map((j) => semAcento(j.nome)));
    if (!usados.has(semAcento(nome))) return nome;
    for (let n = 2; ; n++) if (!usados.has(semAcento(`${nome} ${n}`))) return `${nome} ${n}`;
  }

  #acrescentar(nome: string, tipo: Jogador['tipo']) {
    const jogador: Jogador = {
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
   * Lança `Recusa` quando há o que dizer a quem pediu. Qualquer outro erro é
   * defeito do jogo, e para só esta sala.
   * @param msg já lida do JSON, mas não conferida
   */
  tratar(id: IdJogador, msg: MensagemCrua) {
    if (this.#fechada || !this.#jogadores.has(id)) return;
    try {
      this.#atender(id, msg);
    } catch (erro) {
      if (erro instanceof Recusa) throw erro;
      this.#quebrou(erro);
    }
  }

  #atender(id: IdJogador, msg: MensagemCrua) {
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
      case 'trancar':
      case 'encerrar':
      case 'apagar':
      case 'tirar':
        this.#comandar(id, msg);
        return;
      case 'config':
      case 'adicionar-simulado':
      case 'remover':
      case 'iniciar':
        this.#conferirComando(id);
        if (this.jogando) throw new Recusa('jogando', 'Espere a partida acabar para mudar a sala.');
        this.#administrar(msg);
        return;
      default:
    }
  }

  #conferirComando(id: IdJogador) {
    if (id !== this.#anfitriao) {
      throw new Recusa('anfitriao', 'Só quem comanda a sala pode mudar isso.');
    }
  }

  /**
   * O que o anfitrião faz a qualquer hora. Durante a partida ele só conhece nomes
   * de criatura, como todo mundo, e a resposta nunca conta quem estava atrás de
   * um: tirar a IA da mesa apaga as mensagens dela, igual às de qualquer pessoa.
   */
  #comandar(id: IdJogador, msg: MensagemCrua) {
    this.#conferirComando(id);
    if (msg.tipo === 'trancar') {
      this.#trancada = msg.trancada === true;
      this.#difundir();
      return;
    }
    const partida = this.#partida;
    if (!partida || !this.jogando) return;
    if (msg.tipo === 'encerrar') {
      partida.encerrar();
      return;
    }
    const alvo = partida.quemE(id, msg.quem, msg.rodada);
    if (!alvo) return;
    // Na revelação a rodada já foi para a memória de todos: vai de novo, sem o que se apagar agora.
    if (partida.fase === 'revelacao') this.#contarPassadas();
    if (msg.tipo === 'apagar') {
      if (Number.isInteger(msg.fala)) partida.apagar(alvo, Number(msg.fala));
    } else if (alvo !== id) {
      partida.tirar(alvo);
      if (this.#jogadores.has(alvo)) this.#remover(alvo);
    }
  }

  /** O que o anfitrião só faz entre partidas. */
  #administrar(msg: MensagemCrua) {
    if (msg.tipo === 'config') {
      this.#config = aplicarConfig(this.#config, msg.config);
      if (!this.#o.registro) this.#config.registrar = false;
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
   */
  prepararTreino(id: IdJogador) {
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

  #remover(alvo: unknown) {
    const jogador = typeof alvo === 'string' ? this.#jogadores.get(alvo) : undefined;
    if (!jogador || jogador.id === this.#anfitriao) return;
    if (jogador.tipo === 'humano' && jogador.presente) {
      this.#o.enviar(jogador.id, { tipo: 'fora', motivo: 'removido' });
    }
    this.#retirar(jogador.id);
  }

  #iniciar() {
    if (this.#o.fechando?.()) {
      throw new Recusa(
        'fechando',
        'O servidor vai reiniciar e não começa outra partida. Crie uma sala nova daqui a alguns minutos.',
      );
    }
    const prontos = [...this.#jogadores.values()].filter((j) => j.presente);
    const minimo = minimoHumanos(this.#config);
    if (prontos.length < minimo) {
      throw new Recusa(
        'poucos',
        `Faltam jogadores: esta configuração pede ${minimo}. Chame mais gente ou adicione simulados.`,
      );
    }
    this.#partida?.parar();
    const { sorteio, tokenizador, criarIA, criarElenco } = this.#o;
    this.#numero = `${sortearCodigo(sorteio, SIMBOLOS, 4)}-${sortearCodigo(sorteio, SIMBOLOS, 4)}`;
    this.#gravacao = null;
    const monte = criarMonte(sorteio);
    const simulados = prontos.filter((j) => j.tipo === 'simulado');
    const personagens = sortearPersonagens(simulados.length, sorteio);
    this.#partida = new Partida({
      jogadores: prontos.map((j) => ({
        id: j.id,
        nome: j.nome,
        tipo: j.tipo,
        presente: true,
        personagem: personagens[simulados.indexOf(j)],
      })),
      config: { ...this.#config },
      relogio: this.#relogio,
      sorteio,
      tokenizador,
      temasVistos: this.#temasVistos,
      elenco: criarElenco?.() ?? null,
      cerebroDe: ({ personagem }) =>
        personagem
          ? criarCerebroLocal({ sorteio, monte, ...personagem })
          : criarIA(criarCerebroLocal({ sorteio, monte, imitacao: 0.45 })),
      aoMudar: () => this.#mudou(),
      aoPublicar: (lote) => this.#publicar(lote),
      aoFecharRodada: (r) => {
        if (r.tema) this.#temasVistos.add(r.tema.id);
        this.#contarPassadas();
      },
      aoFalhar: (erro) => this.#quebrou(erro),
    });
    this.#contarPassadas();
    this.#partida.iniciar();
  }

  /**
   * Um defeito do jogo para a partida desta sala, e só dela: todos voltam para o
   * saguão e podem começar outra. Sem partida para parar, ou se não para de
   * acontecer, a sala fecha.
   */
  #quebrou(erro: unknown) {
    this.#o.aoFalhar?.(erro);
    if (this.#fechada) return;
    const partida = this.#partida;
    this.#partida = null;
    this.#numero = '';
    partida?.parar();
    this.#defeitos += 1;
    if (!partida || this.#defeitos >= LIMITE_DEFEITOS) {
      this.fechar();
      return;
    }
    for (const j of this.#ligados()) {
      this.#o.enviar(j.id, {
        tipo: 'erro',
        codigo: 'defeito',
        mensagem: 'A partida parou por um defeito do jogo. A sala continua aberta para outra.',
      });
    }
    this.#difundir();
  }

  // ─── Saída ──────────────────────────────────────────────────────────────

  #mudou() {
    if (this.#partida?.fase === 'fim') this.#gravar(this.#partida.motivo ?? 'interrompida');
    this.#difundir();
  }

  #gravar(motivo: Parameters<typeof montarRegistro>[0]['motivo']) {
    const partida = this.#partida;
    if (!partida || !this.#o.registro || !this.#config.registrar || this.#numero === '') return;
    if (partida.historico.length === 0) return;
    this.#o.registro.gravar(
      montarRegistro({
        partida: this.#numero,
        quando: new Date(this.#relogio.agora()).toISOString(),
        config: this.#config,
        participantes: partida.elenco,
        historico: partida.historico,
        motivo,
      }),
    );
    this.#gravacao = this.#numero;
    this.#numero = '';
  }

  /**
   * Se mais alguém é gente na partida. Conta também quem já saiu: uma resposta que
   * mudasse no meio diria que era a última pessoa.
   */
  #temOutraPessoa(id: IdJogador) {
    return this.#partida?.elenco.some((p) => p.tipo === 'humano' && p.id !== id) ?? false;
  }

  /** As pessoas que estão com a sala aberta agora. */
  #ligados() {
    return [...this.#jogadores.values()].filter((j) => j.tipo === 'humano' && j.presente);
  }

  /** Junta as mudanças do mesmo instante num envio só. */
  #difundir() {
    if (this.#difusaoMarcada || this.#fechada) return;
    this.#difusaoMarcada = true;
    queueMicrotask(() => {
      this.#difusaoMarcada = false;
      try {
        for (const j of this.#ligados()) {
          if (this.#semMemoria.delete(j.id)) {
            const rodadas = this.#partida?.passadasDe(j.id) ?? [];
            this.#o.enviar(j.id, { tipo: 'passadas', rodadas });
          }
          this.#o.enviar(j.id, this.vistaDe(j.id));
        }
      } catch (erro) {
        this.#quebrou(erro);
      }
    });
  }

  /** Acabou uma rodada, ou começou outra partida: a memória de todos mudou. */
  #contarPassadas() {
    for (const j of this.#ligados()) this.#semMemoria.add(j.id);
    this.#difundir();
  }

  #publicar(lote: Publicacao[]) {
    const partida = this.#partida as Partida;
    for (const j of this.#ligados()) {
      if (!partida.participa(j.id)) continue;
      this.#o.enviar(j.id, { tipo: 'tokens', itens: partida.traduzirLote(j.id, lote) });
      if (!lote.some((p) => p.autor === j.id)) continue;
      const r = partida.rascunhoDe(j.id);
      if (!r) continue;
      const { texto, publicado, cortada, encerrada } = r;
      this.#o.enviar(j.id, { tipo: 'meu-stream', texto, publicado, cortada, encerrada });
    }
  }

  /** Manda o rascunho que vale, para o cliente voltar a ele. */
  #corrigir(id: IdJogador) {
    const r = this.#partida?.rascunhoDe(id);
    if (!r) return;
    const { texto, publicado, pronta } = r;
    const saldo = (this.#partida as Partida).saldoDe(id);
    this.#o.enviar(id, { tipo: 'corrigir', texto, publicado, pronta, saldo });
  }

  vistaDe(id: IdJogador): Extract<MensagemServidor, { tipo: 'sala' }> {
    const participo = this.#partida?.participa(id) ?? false;
    const partida = participo ? (this.#partida as Partida).vistaDe(id) : null;
    const jogando = this.jogando;
    const todos = [...this.#jogadores.values()];
    return {
      tipo: 'sala',
      agora: this.#relogio.agora(),
      sala: {
        codigo: this.codigo,
        eu: id,
        // Durante a partida ninguém confere nomes: um que some junto com uma
        // identidade que se cala contaria quem ela era.
        anfitriao: jogando ? '' : this.#anfitriao,
        comando: id === this.#anfitriao,
        modera: id === this.#anfitriao && this.#temOutraPessoa(id),
        jogadores: jogando
          ? []
          : todos.map(({ id: quem, nome, tipo, presente }) => ({ id: quem, nome, tipo, presente })),
        config: this.#config,
        minimo: minimoHumanos(this.#config),
        maximo: MAX_HUMANOS,
        jogando,
        trancada: this.#trancada,
        fechando: this.#o.fechando?.() ?? false,
        minutos: duracaoEstimada(this.#config, todos.length + 1),
        ia: { modelo: this.#o.ia.modelo },
        registro: this.#o.registro && { dias: this.#o.registro.dias },
        gravacao: this.#gravacao,
      },
      partida,
    };
  }
}
