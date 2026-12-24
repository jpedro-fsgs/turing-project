// @ts-check
import { juntar } from '../jogo/mencoes.js';

/**
 * O que a tela sabe, e como cada mensagem do servidor muda isso. Funções puras:
 * a mesma conta roda no navegador e nos testes, contra a sala de verdade.
 *
 * @typedef {import('../jogo/tipos.js').MensagemServidor} MensagemServidor
 * @typedef {import('../jogo/tipos.js').Rascunho} Rascunho
 * @typedef {import('../jogo/tipos.js').RodadaPassada} RodadaPassada
 * @typedef {import('../jogo/tipos.js').VistaPartida} VistaPartida
 * @typedef {import('../jogo/tipos.js').VistaSala} VistaSala
 */

/**
 * @typedef {object} Estado
 * @property {VistaSala | null} sala
 * @property {VistaPartida | null} partida
 * @property {RodadaPassada[]} passadas as rodadas que já acabaram, com os nomes que tinham para esta pessoa
 * @property {Rascunho} rascunho o texto como está na tela, talvez à frente do servidor
 * @property {number} saldo sugestões que restam
 * @property {number} deslocamento relógio daqui menos o do servidor, em ms
 * @property {{ codigo: string, mensagem: string, vez: number } | null} erro
 * @property {'removido' | 'saiu' | 'fechada' | 'reinicio' | 'expirou' | null} fora por que não está mais na sala
 */

/** @type {Readonly<Rascunho>} */
const SEM_RASCUNHO = Object.freeze({
  texto: '',
  publicado: 0,
  marcas: [],
  pronta: false,
  cortada: false,
  encerrada: false,
});

/** @type {Readonly<Estado>} */
export const ESTADO_INICIAL = Object.freeze({
  sala: null,
  partida: null,
  passadas: [],
  rascunho: SEM_RASCUNHO,
  saldo: 0,
  deslocamento: 0,
  erro: null,
  fora: null,
});

/** Muda quando abre uma fala nova. @param {VistaPartida | null} p */
function chaveDaFala(p) {
  return p?.rascunho ? `${p.rodada}.${p.fala}` : null;
}

/**
 * @param {Estado} estado
 * @param {MensagemServidor} msg
 * @param {number} agora relógio local
 * @returns {Estado}
 */
export function aplicar(estado, msg, agora) {
  switch (msg.tipo) {
    case 'sala':
      return {
        ...estado,
        sala: msg.sala,
        partida: msg.partida,
        rascunho: conciliar(estado, msg.partida),
        saldo: msg.partida?.saldo ?? 0,
        deslocamento: msg.partida ? agora - msg.partida.agora : estado.deslocamento,
        fora: null,
      };

    case 'tokens': {
      const { partida } = estado;
      const atual = partida?.falas.at(-1);
      if (!partida || !atual) return estado;
      const nova = atual.map((mensagem) => {
        const itens = msg.itens.filter((i) => i.autor === mensagem.autor);
        if (itens.length === 0) return mensagem;
        const trechos = [...mensagem.trechos];
        let { estado: situacao } = mensagem;
        for (const item of itens) {
          if ('fim' in item) situacao = trechos.length > 0 ? 'encerrada' : 'silencio';
          else juntar(trechos, item.trecho);
        }
        return { ...mensagem, trechos, estado: situacao };
      });
      return { ...estado, partida: { ...partida, falas: [...partida.falas.slice(0, -1), nova] } };
    }

    case 'meu-stream': {
      const { rascunho } = estado;
      const { publicado, cortada, encerrada } = msg;
      const andou = publicado > rascunho.publicado;
      return {
        ...estado,
        rascunho: {
          ...rascunho,
          // Alcançado: vale o texto do servidor, que travou antes do último toque.
          texto: cortada ? msg.texto : rascunho.texto,
          publicado,
          marcas: andou ? [...rascunho.marcas, publicado] : rascunho.marcas,
          cortada,
          encerrada,
        },
      };
    }

    case 'corrigir': {
      const { rascunho } = estado;
      // Quem seguiu digitando enquanto a resposta vinha não perde as letras.
      const aberto = !rascunho.cortada && !rascunho.encerrada;
      const adiante = aberto && combina(rascunho.texto, msg);
      return {
        ...estado,
        saldo: msg.saldo,
        rascunho: {
          ...rascunho,
          texto: adiante ? rascunho.texto : msg.texto,
          publicado: msg.publicado,
          pronta: msg.pronta && (!adiante || rascunho.texto === msg.texto),
        },
      };
    }

    case 'passadas':
      return { ...estado, passadas: msg.rodadas };

    case 'erro':
      return {
        ...estado,
        erro: { codigo: msg.codigo, mensagem: msg.mensagem, vez: (estado.erro?.vez ?? 0) + 1 },
      };

    case 'fora':
      return { ...ESTADO_INICIAL, fora: msg.motivo };

    default:
      return estado;
  }
}

/**
 * O rascunho que fica depois de uma vista completa. No meio da mesma fala o
 * texto da tela costuma estar um pouco à frente do que o servidor recebeu, e é
 * ele que vale. Numa fala nova, ou numa página recém-aberta, vale o do servidor.
 *
 * @param {Estado} estado
 * @param {VistaPartida | null} partida
 * @returns {Rascunho}
 */
function conciliar(estado, partida) {
  const dele = partida?.rascunho;
  if (!dele) return SEM_RASCUNHO;
  const mesma = chaveDaFala(estado.partida) === chaveDaFala(partida);
  const meu = estado.rascunho.texto;
  if (!mesma || dele.cortada || dele.encerrada || !combina(meu, dele)) return dele;
  return { ...dele, texto: meu, pronta: dele.pronta && meu === dele.texto };
}

/**
 * O texto da tela ainda pode valer: não mexe no que já foi publicado.
 * @param {string} meu
 * @param {{ texto: string, publicado: number }} dele
 */
function combina(meu, dele) {
  return meu.startsWith(dele.texto.slice(0, dele.publicado));
}
