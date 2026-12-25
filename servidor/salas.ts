import { WebSocket } from 'ws';
import { criarRemetente } from '../jogo/correio.ts';
import { CODIGO } from '../jogo/regras.ts';
import { Recusa, Sala } from '../jogo/sala.ts';
import { sortearCodigo } from '../jogo/sorteio.ts';
import { limparCodigo } from '../jogo/texto.ts';
import { mesmaSenha } from './senha.ts';
import type {
  Cerebro,
  Elenco,
  InfoIA,
  MensagemCrua,
  MensagemServidor,
  Relogio,
  Sorteio,
  Tokenizador,
} from '../jogo/tipos.ts';
import type { Registro } from '../jogo/registro.ts';
import type { Limites } from './limites.ts';

/** Folga para quem digita rápido, e pouco para quem quer entupir o servidor. */
const RITMO = Object.freeze({ porSegundo: 30, reserva: 90 });
const FILA_MAXIMA = 1_000_000;

interface CasaDasSalas {
  maximo: number;
  limites: Limites;
  /** A que se pede para abrir uma sala; null não pede. */
  senha: string | null;
  relogio: Relogio;
  sorteio: Sorteio;
  tokenizador: Tokenizador;
  ia: InfoIA;
  criarIA: (reserva: Cerebro) => Cerebro;
  criarElenco: () => Elenco | null;
  registro: { gravar: (registro: Registro) => void; dias: number } | null;
  avisar: (texto: string) => void;
}

/** As salas abertas e quem está ligado a elas. */
export class Salas {
  readonly #salas = new Map<string, Sala>();
  /** Conexão atual de cada jogador. */
  readonly #conexoes = new Map<string, Conexao>();
  #fechando = false;
  readonly #o: CasaDasSalas;

  constructor(o: CasaDasSalas) {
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
    for (const sala of this.#salas.values()) sala.fechar('reinicio');
  }

  /** @param endereco de onde vem, ou null se não dá para saber */
  atender(ws: WebSocket, endereco: string | null) {
    const conexao = new Conexao(ws);
    let sala: Sala | null = null;
    let id = '';
    let creditos: number = RITMO.reserva;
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

      const msg = lerMensagem((dados as Buffer).toString());
      if (!msg) {
        ws.close(1007, 'mensagem ilegível');
        return;
      }
      if (msg.tipo === 'ping') {
        conexao.mandar({ tipo: 'pong' });
        return;
      }
      try {
        if (sala && this.#conexoes.get(id) === conexao) {
          sala.tratar(id, msg);
          return;
        }
        const entrou = this.#receber(msg, endereco, ws);
        if (!entrou) return;
        ({ sala, id } = entrou);
        // A mesma pessoa em outra aba: a mais nova fica com o lugar.
        const antiga = this.#conexoes.get(id);
        this.#conexoes.set(id, conexao);
        if (antiga !== conexao) antiga?.ws.close(4001, 'aberto em outra aba');
        conexao.mandar({ tipo: 'ficha', codigo: sala.codigo, ficha: entrou.ficha });
        if (msg.tipo === 'treinar') sala.prepararTreino(id);
      } catch (erro) {
        if (erro instanceof Recusa) {
          conexao.mandar({ tipo: 'erro', codigo: erro.codigo, mensagem: erro.message });
          return;
        }
        // Defeito nosso: derruba só esta conexão, e não as outras salas.
        this.#o.avisar(`Erro ao tratar "${String(msg.tipo)}": ${detalhar(erro)}`);
        ws.close(1011, 'erro no servidor');
      }
    });

    ws.on('close', () => {
      if (!sala || this.#conexoes.get(id) !== conexao) return;
      this.#conexoes.delete(id);
      sala.desconectar(id);
    });
  }

  /** A primeira mensagem de uma conexão: abrir sala, treinar ou entrar numa. */
  #receber(msg: MensagemCrua, endereco: string | null, ws: WebSocket) {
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

  #conferirSenha(dada: unknown, endereco: string | null, ws: WebSocket) {
    const { senha, limites } = this.#o;
    if (senha === null) return;
    if (typeof dada !== 'string' || dada === '') {
      throw new Recusa(
        'senha',
        'Este servidor pede uma senha para abrir salas. Quem cuida dele sabe qual é.',
      );
    }
    this.#conferirTentativas(endereco, ws);
    if (mesmaSenha(dada, senha)) return;
    limites.errou(endereco, ws);
    throw new Recusa('senha', 'A senha não é essa. Confira e tente de novo.');
  }

  #conferirTentativas(endereco: string | null, ws: WebSocket) {
    if (!this.#o.limites.bloqueado(endereco, ws)) return;
    throw new Recusa(
      'tentativas',
      'Foram muitas tentativas erradas. Espere uns minutos e tente de novo.',
    );
  }

  #abrir(endereco: string | null) {
    const {
      maximo,
      limites,
      relogio,
      sorteio,
      tokenizador,
      ia,
      criarIA,
      criarElenco,
      registro,
      avisar,
    } = this.#o;
    if (this.#fechando) {
      throw new Recusa(
        'fechando',
        'O servidor vai reiniciar. Tente de novo daqui a alguns minutos.',
      );
    }
    if (this.#salas.size >= maximo) {
      throw new Recusa(
        'servidor-cheio',
        'O servidor está com todas as salas ocupadas. Tente daqui a pouco.',
      );
    }
    const desocupar = limites.ocuparSala(endereco);
    if (!desocupar) {
      throw new Recusa(
        'salas-demais',
        'Já há muitas salas abertas da sua rede. Feche uma antes de abrir outra.',
      );
    }
    let codigo: string;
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
      aoFalhar: (erro) => avisar(`Defeito na sala ${codigo}: ${detalhar(erro)}`),
      enviar: (id, msg) => {
        this.#conexoes.get(id)?.mandar(msg);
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

/** Um WebSocket e o que já foi dito por ele. */
class Conexao {
  readonly ws: WebSocket;
  readonly #escrever = criarRemetente();

  constructor(ws: WebSocket) {
    this.ws = ws;
  }

  mandar(msg: MensagemServidor) {
    if (this.ws.readyState !== WebSocket.OPEN) return;
    // Quem não lê o que recebe não pode acumular memória aqui.
    if (this.ws.bufferedAmount > FILA_MAXIMA) {
      this.ws.terminate();
      return;
    }
    const texto = this.#escrever(msg);
    if (texto !== null) this.ws.send(texto);
  }
}

/** Para o log: um defeito nosso interessa com o caminho até ele. */
const detalhar = (erro: unknown) =>
  erro instanceof Error ? (erro.stack ?? erro.message) : String(erro);

function lerMensagem(texto: string): MensagemCrua | null {
  try {
    const msg: unknown = JSON.parse(texto);
    const serve = msg !== null && typeof msg === 'object' && !Array.isArray(msg);
    return serve ? (msg as MensagemCrua) : null;
  } catch {
    return null;
  }
}
