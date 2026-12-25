import { relogioReal } from '../jogo/relogio.ts';
import { aplicarSugestao } from '../jogo/sugestoes.ts';
import { ESTADO_INICIAL, aplicar } from './estado.ts';
import type { MensagemCliente, MensagemServidor, Rascunho, Relogio } from '../jogo/tipos.ts';
import type { Estado } from './estado.ts';

/**
 * Por onde as mensagens viajam: um WebSocket, ou uma sala dentro da página. Os
 * avisos só podem chegar depois que a função que abre o canal devolveu.
 */
export interface Avisos {
  aoAbrir: () => void;
  aoReceber: (msg: MensagemServidor) => void;
  aoFechar: (codigo: number) => void;
}
export interface Canal {
  /** A sala roda nesta página, e não num servidor. */
  readonly aqui?: boolean;
  enviar: (msg: MensagemCliente) => void;
  fechar: () => void;
}

/**
 * O lugar guardado na sala, para sobreviver a uma página recarregada. `cadeira` é a
 * ficha que outra aba deste navegador recebeu naquela sala.
 */
export interface Lugar {
  codigo: string;
  ficha: string;
}
export interface Guarda {
  ler: () => Lugar | null;
  gravar: (lugar: Lugar | null) => void;
  cadeira: (codigo: string) => string | undefined;
}

/**
 * parada: sem sala e sem conexão. religando: caiu e está tentando voltar.
 * outra-aba: o mesmo lugar foi aberto em outra aba, que ficou com ele.
 */
type Rede = 'parada' | 'ligando' | 'ligada' | 'religando' | 'outra-aba';

/** Várias teclas viram um envio só. O stream dá tempo de sobra para isso. */
const ATRASO_RASCUNHO = 80;
const ESPERAS = Object.freeze([400, 1_000, 2_000, 4_000, 8_000]);
/** Por que o servidor desligou, nos códigos que ele usa. */
const ABERTO_EM_OUTRA_ABA = 4001;
const PAGINA_ANTIGA = 4002;

/**
 * Tudo o que a tela mostra, e o que ela pode pedir. Guarda o estado, fala com o
 * servidor e volta sozinha quando a conexão cai.
 */
export class Loja {
  jogo: Estado = ESTADO_INICIAL;
  rede: Rede = 'parada';

  readonly #abrirCanal: (avisos: Avisos, primeira: MensagemCliente) => Canal;
  readonly #guarda: Guarda;
  readonly #relogio: Relogio;
  readonly #ouvintes = new Set<() => void>();
  #canal: Canal | null = null;
  /** O que dizer assim que a conexão abrir. */
  #primeira: MensagemCliente | null = null;
  #tentativas = 0;
  #cancelarRetorno: (() => void) | null = null;
  #cancelarRascunho: (() => void) | null = null;

  constructor({
    abrirCanal,
    guarda,
    relogio = relogioReal,
  }: {
    /** @param primeira o que vai ser pedido assim que o canal abrir */
    abrirCanal: (avisos: Avisos, primeira: MensagemCliente) => Canal;
    guarda: Guarda;
    relogio?: Relogio;
  }) {
    this.#abrirCanal = abrirCanal;
    this.#guarda = guarda;
    this.#relogio = relogio;
  }

  /** A sala roda nesta página: ninguém mais entra nela, e não há para onde voltar. */
  get aqui() {
    return this.#canal?.aqui === true;
  }

  assinar(ouvinte: () => void): () => void {
    this.#ouvintes.add(ouvinte);
    return () => void this.#ouvintes.delete(ouvinte);
  }

  // ─── Entrar, voltar e sair ──────────────────────────────────────────────

  /**
   * Abrir sala ou treinar. O resultado chega como mudança de estado: uma sala, ou
   * um erro.
   */
  pedir(msg: MensagemCliente) {
    this.#mudar({ ...this.jogo, erro: null, fora: null });
    const serve = this.rede === 'ligada' && (!this.aqui || msg.tipo === 'treinar');
    if (serve) this.#canal?.enviar(msg);
    else this.#ligar(msg, 'ligando');
  }

  entrar(nome: string, codigo: string) {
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

  enviar(msg: MensagemCliente) {
    if (this.rede !== 'ligada') return;
    // O erro era sobre o que a pessoa tentou antes.
    if (this.jogo.erro) this.#mudar({ ...this.jogo, erro: null });
    this.#canal?.enviar(msg);
  }

  // ─── Escrever ───────────────────────────────────────────────────────────

  /** @param texto já passado por `limparRascunho` */
  escrever(texto: string) {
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

  usarSugestao(palavra: string) {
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

  #mudarRascunho(mudanca: Partial<Rascunho>) {
    this.#mudar({ ...this.jogo, rascunho: { ...this.jogo.rascunho, ...mudanca } });
  }

  // ─── Conexão ────────────────────────────────────────────────────────────

  #ligar(primeira: MensagemCliente, rede: Rede) {
    this.#cancelarRetorno?.();
    this.#cancelarRetorno = null;
    this.#canal?.fechar();
    this.#primeira = primeira;
    this.rede = rede;
    /** Os avisos de um canal que já foi trocado são ignorados. */
    const avisos: Avisos = {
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
    };
    const canal: Canal = this.#abrirCanal(avisos, primeira);
    this.#canal = canal;
    this.#avisar();
  }

  #religar({ codigo, ficha }: Lugar) {
    this.#ligar({ tipo: 'entrar', nome: '', codigo, ficha }, 'religando');
  }

  #receber(msg: MensagemServidor) {
    if (msg.tipo === 'ficha') {
      this.rede = 'ligada';
      this.#tentativas = 0;
      this.#primeira = null;
      if (!this.aqui) this.#guarda.gravar({ codigo: msg.codigo, ficha: msg.ficha });
      return;
    }
    if (msg.tipo === 'fora') {
      this.#esquecer({ ...ESTADO_INICIAL, fora: msg.motivo });
      return;
    }
    if (msg.tipo === 'erro' && this.rede === 'religando') {
      // O lugar não existe mais. A sala, talvez.
      const acabou = msg.codigo === 'sala-inexistente';
      const volta = acabou ? null : (this.#guarda.ler()?.codigo ?? null);
      this.#esquecer({ ...ESTADO_INICIAL, fora: acabou ? 'fechada' : 'expirou', volta });
      return;
    }
    if (msg.tipo === 'erro') this.#primeira = null;
    this.#mudar(aplicar(this.jogo, msg, this.#relogio.agora()));
    if (msg.tipo !== 'sala' && msg.tipo !== 'corrigir') return;
    // O texto da tela ficou à frente do que o servidor tem: manda de novo.
    const dele = msg.tipo === 'sala' ? msg.partida?.rascunho?.texto : msg.texto;
    if (dele !== undefined && dele !== this.jogo.rascunho.texto) this.#agendarRascunho();
  }

  #caiu(codigo: number) {
    this.#canal = null;
    this.#largarRascunho();
    const lugar = this.#guarda.ler();
    if (codigo === ABERTO_EM_OUTRA_ABA) {
      this.rede = 'outra-aba';
      this.#avisar();
      return;
    }
    if (codigo === PAGINA_ANTIGA) {
      this.#desistir('versao', 'Esta página ainda é a versão de antes.');
      return;
    }
    if (!lugar) {
      if (this.#primeira) {
        this.#desistir('rede', 'O servidor não respondeu. Confira a internet e tente de novo.');
      } else {
        this.#esquecer(ESTADO_INICIAL);
      }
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

  /** Volta à tela inicial para contar o que houve com a conexão. */
  #desistir(codigo: 'rede' | 'versao', mensagem: string) {
    const { erro, volta } = this.jogo;
    this.#esquecer({
      ...ESTADO_INICIAL,
      volta,
      erro: { codigo, mensagem, vez: (erro?.vez ?? 0) + 1 },
    });
  }

  /** Volta à tela inicial, sem lugar guardado. */
  #esquecer(jogo: Estado) {
    this.#cancelarRetorno?.();
    this.#cancelarRetorno = null;
    this.#largarRascunho();
    this.#canal?.fechar();
    this.#canal = null;
    this.#primeira = null;
    // Sem lugar para largar, o convite do endereço continua valendo.
    if (this.#guarda.ler()) this.#guarda.gravar(null);
    this.rede = 'parada';
    this.#mudar(jogo);
  }

  #mudar(jogo: Estado) {
    this.jogo = jogo;
    this.#avisar();
  }

  #avisar() {
    for (const ouvinte of Array.from(this.#ouvintes)) ouvinte();
  }
}
