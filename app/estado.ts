import { juntar } from '../jogo/mencoes.ts';
import type {
  MensagemServidor,
  MensagemVista,
  Rascunho,
  RodadaPassada,
  VistaPartida,
  VistaSala,
} from '../jogo/tipos.ts';

/**
 * O que a tela sabe, e como cada mensagem do servidor muda isso. Funções puras:
 * a mesma conta roda no navegador e nos testes, contra a sala de verdade.
 */

/** A partida sem as mensagens, que mudam a cada token enquanto o resto fica parado. */
export type PartidaNaTela = Omit<VistaPartida, 'falas'>;

export interface Estado {
  sala: VistaSala | null;
  partida: PartidaNaTela | null;
  /** As mensagens da rodada, fala por fala, com tudo o que já chegou. */
  falas: readonly (readonly MensagemVista[])[];
  /** As rodadas que já acabaram, com os nomes que tinham para esta pessoa. */
  passadas: RodadaPassada[];
  /** O texto como está na tela, talvez à frente do servidor. */
  rascunho: Rascunho;
  /** Sugestões que restam. */
  saldo: number;
  /** Relógio daqui menos o do servidor, em ms. */
  deslocamento: number;
  erro: { codigo: string; mensagem: string; vez: number } | null;
  /** Por que não está mais na sala. */
  fora: 'removido' | 'saiu' | 'fechada' | 'reinicio' | 'expirou' | null;
  /** O código da sala que não esperou, enquanto ainda dá para entrar nela de novo. */
  volta: string | null;
}

const SEM_RASCUNHO: Readonly<Rascunho> = Object.freeze({
  texto: '',
  publicado: 0,
  marcas: [],
  pronta: false,
  cortada: false,
  encerrada: false,
});

export const ESTADO_INICIAL: Readonly<Estado> = Object.freeze({
  sala: null,
  partida: null,
  falas: [],
  passadas: [],
  rascunho: SEM_RASCUNHO,
  saldo: 0,
  deslocamento: 0,
  erro: null,
  fora: null,
  volta: null,
});

/** Muda quando abre uma fala nova. */
function chaveDaFala(p: PartidaNaTela | null) {
  return p?.rascunho ? `${p.rodada}.${p.fala}` : null;
}

/** @param agora relógio local */
export function aplicar(estado: Estado, msg: MensagemServidor, agora: number): Estado {
  switch (msg.tipo) {
    case 'sala': {
      const { falas = [], ...partida } = msg.partida ?? {};
      return {
        ...estado,
        sala: msg.sala,
        partida: msg.partida && (partida as PartidaNaTela),
        falas,
        rascunho: conciliar(estado, msg.partida),
        saldo: msg.partida?.saldo ?? 0,
        deslocamento: agora - msg.agora,
        fora: null,
        volta: null,
      };
    }

    case 'tokens': {
      const atual = estado.falas.at(-1);
      if (!atual) return estado;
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
      return { ...estado, falas: [...estado.falas.slice(0, -1), nova] };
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

    // Quem trata destas é a loja e a conexão.
    case 'ficha':
    case 'pong':
      return estado;
  }
}

/**
 * O rascunho que fica depois de uma vista completa. No meio da mesma fala o
 * texto da tela costuma estar um pouco à frente do que o servidor recebeu, e é
 * ele que vale. Numa fala nova, ou numa página recém-aberta, vale o do servidor.
 */
function conciliar(estado: Estado, partida: PartidaNaTela | null): Rascunho {
  const dele = partida?.rascunho;
  if (!dele) return SEM_RASCUNHO;
  const mesma = chaveDaFala(estado.partida) === chaveDaFala(partida);
  const meu = estado.rascunho.texto;
  if (!mesma || dele.cortada || dele.encerrada || !combina(meu, dele)) return dele;
  return { ...dele, texto: meu, pronta: dele.pronta && meu === dele.texto };
}

/** O texto da tela ainda pode valer: não mexe no que já foi publicado. */
function combina(meu: string, dele: { texto: string; publicado: number }) {
  return meu.startsWith(dele.texto.slice(0, dele.publicado));
}
