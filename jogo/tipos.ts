/**
 * Tipos compartilhados do jogo. Só documentação e checagem: nada aqui existe
 * em tempo de execução.
 */

export type IdJogador = string;

/** Chave de uma criatura. É o que um observador vê no lugar de um jogador. */
export type Identidade =
  | 'raposa'
  | 'coruja'
  | 'sapo'
  | 'morcego'
  | 'caranguejo'
  | 'polvo'
  | 'coelho'
  | 'touro'
  | 'gato'
  | 'borboleta'
  | 'aranha'
  | 'tartaruga'
  | 'arraia'
  | 'macaco';

/** Quem escreveu, para um observador: uma criatura, ou ele mesmo. */
export type Autor = Identidade | 'voce';

/** Em quem um observador vota: uma criatura, ou ninguém. */
export type Escolha = Identidade | 'nenhuma';

export type TipoParticipante = 'humano' | 'simulado' | 'ia';

export interface Participante {
  id: IdJogador;
  nome: string;
  tipo: TipoParticipante;
  /** Falso quando a conexão caiu ou a pessoa saiu. A IA está sempre presente. */
  presente: boolean;
  /** Só nos simulados: quem ele é, da primeira à última rodada. */
  personagem?: Personagem;
}

/** Por que um simulado desconfia de alguém. */
export type Criterio = 'vocabulario' | 'capricho' | 'destoa' | 'memoria';

/** Um jogador simulado não muda no meio da partida, como uma pessoa não muda. */
export interface Personagem {
  temperamento: string;
  jeito: Jeito;
  /** De 0 a 1, quanto gosta de fingir que é IA. */
  imitacao: number;
  criterio: Criterio;
}

export interface Config {
  modo: 'classico' | 'eliminacao';
  /** Quantas IAs entram: um número fixo, ou "surpresa" (0 a 2, sorteado a cada rodada). */
  ias: 1 | 2 | 'surpresa';
  rodadas: number;
  falas: number;
  ritmo: 'rapido' | 'normal' | 'calmo' | 'sem-pressa';
  /** Com tema, toda rodada abre com uma pergunta. Livre é conversa sem assunto dado. */
  tema: 'pergunta' | 'livre';
  /** Livre: a IA imita o estilo da sala. Normalizado: todos saem em minúsculas e sem acento. */
  estilo: 'livre' | 'normalizado';
  sugestoes: boolean;
  registrar: boolean;
  /** Abrir a sala em outra aba devolve o mesmo lugar, em vez de criar outra pessoa. */
  umPorNavegador: boolean;
}

export interface Relogio {
  agora(): number;
  /** Agenda e devolve a função que cancela. */
  depois(ms: number, tarefa: () => void): () => void;
}

export interface Sorteio {
  /** Real em [0, 1). */
  real(): number;
  /** Inteiro em [min, max]. */
  inteiro(min: number, max: number): number;
  chance(p: number): boolean;
  escolher<T>(itens: readonly T[]): T;
  embaralhar<T>(itens: readonly T[]): T[];
  entre(min: number, max: number): number;
  /** Variação multiplicativa em torno de 1, com cauda à direita. */
  lognormal(sigma: number): number;
}

export interface Pedaco {
  /** Texto inteiro em UTF-8: nunca meio caractere. */
  texto: string;
  /** Tokens que formam o pedaço. Um emoji pode custar dois ou mais. */
  ids: number[];
}

export interface Tokenizador {
  pedacos(texto: string): Pedaco[];
}

/** Trecho de mensagem com o jogador real, como o servidor guarda. */
export type Trecho = { texto: string } | { mencao: IdJogador };

/** O mesmo trecho traduzido para um observador ("voce" quando a menção é a ele). */
export type TrechoVisto = { texto: string } | { mencao: Autor };

export interface MapaObservador {
  porJogador: Map<IdJogador, Identidade>;
  porIdentidade: Map<Identidade, IdJogador>;
  /** Ordem em que este observador vê os outros. Também é sorteada. */
  ordem: IdJogador[];
}

/** Para o compilador é só texto. O segundo nome conta o que mais pode vir. */
// oxlint-disable-next-line typescript/no-redundant-type-constituents
export type Alvo = IdJogador | 'nenhuma';

export interface Medidas {
  amostras: number;
  tamanhoMedio: number;
  minusculaInicial: number;
  pontoFinal: number;
  semAcento: number;
  girias: number;
  emoji: number;
  /** Fração de mensagens com erro de digitação. */
  erros: number;
  /** Fração de vezes em que alguém não escreveu nada. */
  silencio: number;
}

/** Como um agente escreve. A IA troca a cada rodada, e o simulado nunca. */
export interface Jeito {
  minuscula: boolean;
  ponto: boolean;
  girias: boolean;
  semAcento: boolean;
  emoji: boolean;
  /** Chance de uma mensagem sair com erro de digitação. */
  erros: number;
}

export interface FalaContada {
  quem: Autor;
  texto: string;
  /** Só para quem escreve pelos simulados: qual deles falou. */
  personagem?: number;
}

/** Tudo o que um agente sabe ao jogar. Só nomes do mapa dele, como qualquer jogador. */
export interface Contexto {
  rodada: number;
  totalRodadas: number;
  fala: number;
  totalFalas: number;
  pergunta: string | null;
  outros: { identidade: Identidade; nome: string }[];
  falas: FalaContada[][];
  config: Config;
  medidas: Medidas;
  /** Limite prático de caracteres para o tempo que resta. */
  caracteres: number;
  semIaPossivel: boolean;
  jeito: Jeito;
  /** Quem o agente decidiu ser nesta rodada, nas palavras dele. Vazio antes da primeira fala. */
  plano: string;
  /** As rodadas que já acabaram, inteiras, como o agente as viu. */
  anteriores: RodadaLembrada[];
}

/** O que um agente guarda de uma rodada: o mesmo que uma pessoa, e o plano que tinha. */
export interface RodadaLembrada extends Omit<RodadaPassada, 'falas'> {
  falas: FalaContada[][];
  plano: string;
}

/** O que sabe quem escreve por todos os simulados de uma vez. Quem é a IA, não sabe. */
export interface ContextoDoElenco extends Contexto {
  personagens: (Personagem & {
    /** O número dele, igual em todas as rodadas. */
    numero: number;
    identidade: Identidade;
    nome: string;
    /** Nesta rodada tenta se passar por IA. */
    finge: boolean;
  })[];
}

export interface Pedido {
  sinal: AbortSignal;
  /** Em quanto tempo a resposta ainda serve, em ms. */
  prazo: number;
}

export interface RespostaTexto {
  mensagem: string;
  incompleta: boolean;
  /** Quem escreveu: o nome do modelo, ou "frases prontas". */
  origem: string;
  plano?: string;
}

export interface RespostaVoto {
  /** Com os nomes do mapa do agente. */
  voto: Escolha;
}

export interface Cerebro {
  escrever(contexto: Contexto, pedido: Pedido): Promise<RespostaTexto>;
  votar(contexto: Contexto, pedido: Pedido): Promise<RespostaVoto>;
}

/** Escreve por todos os simulados numa chamada só. Quem faltar na resposta usa frase pronta. */
export interface Elenco {
  escrever(contexto: ContextoDoElenco, pedido: Pedido): Promise<Map<Identidade, RespostaTexto>>;
}

export interface Tema {
  id: string;
  pergunta: string;
  /** Respostas de quem escreve como gente. */
  naturais: string[];
  /** Respostas de quem tenta soar como IA. */
  roboticas: string[];
}

export interface PontosRodada {
  acerto: number;
  votosRecebidos: number;
  enganados: number;
  total: number;
}

export interface Mensagem {
  autor: IdJogador;
  trechos: Trecho[];
  texto: string;
  tokens: number;
  cortada: boolean;
  /** O agente quis que ela saísse cortada, ou que não saísse. */
  blefe: boolean;
  silencio: boolean;
  /** Quem comanda a sala apagou. Conta como silêncio, e o texto não fica em lugar nenhum. */
  removida: boolean;
  sugestoes: string[];
  /** Só nos agentes: o modelo que escreveu, ou "frases prontas". */
  origem: string | null;
}

export type Fase = 'abertura' | 'escrita' | 'stream' | 'leitura' | 'votacao' | 'revelacao' | 'fim';

export type MotivoFim = 'rodadas' | 'ia-fora' | 'ia-venceu' | 'poucos' | 'encerrada';

/** Um passo do stream de um autor: um trecho novo, ou o fim da mensagem. */
export type Publicacao = { autor: IdJogador; trecho: Trecho } | { autor: IdJogador; fim: true };

export type PublicacaoVista = { autor: Autor; trecho: TrechoVisto } | { autor: Autor; fim: true };

export interface MensagemVista {
  autor: Autor;
  trechos: TrechoVisto[];
  estado: 'correndo' | 'encerrada' | 'silencio' | 'removida';
}

/**
 * Uma rodada que já acabou, como quem estava lá a viu. Os nomes são os daquela
 * rodada: a Raposa de antes não é a de agora.
 */
export interface RodadaPassada {
  numero: number;
  pergunta: string | null;
  falas: MensagemVista[][];
  /** Quem o jogo contou que era IA. Na eliminação, só a que foi achada. */
  ias: Autor[];
  /** Falso se ainda havia IA que o jogo não contou quem era. */
  todasReveladas: boolean;
  recebidos: { autor: Autor; votos: number }[];
  voto: Escolha | null;
  eliminado: Autor | null;
}

export interface Rascunho {
  texto: string;
  publicado: number;
  /** Onde cada token publicado terminou, para desenhar os cortes. */
  marcas: number[];
  pronta: boolean;
  cortada: boolean;
  encerrada: boolean;
}

export interface Revelacao {
  modo: 'classico' | 'eliminacao';
  /** Quem era IA nesta rodada. Na eliminação fica de fora. */
  ias: Autor[] | null;
  recebidos: { autor: Autor; votos: number }[];
  acertou: boolean | null;
  pontos: PontosRodada | null;
  eliminado: Autor | null;
  eliminadoEraIa: boolean;
  /** A IA que a sala achou e que ficou por ter vida extra. */
  poupada: Identidade | null;
  empate: boolean;
  /** Já apertou para continuar. */
  continuou: boolean;
}

export interface LinhaPlacar {
  nome: string;
  tipo: TipoParticipante;
  voce: boolean;
  posicao: number;
  pontos: number;
  acertos: number;
  votosRecebidos: number;
  cortes: number;
  sugestoes: number;
}

export interface MensagemAberta {
  nome: string;
  tipo: TipoParticipante;
  voce: boolean;
  trechos: ({ texto: string } | { mencao: string })[];
  tokens: number;
  cortada: boolean;
  blefe: boolean;
  silencio: boolean;
  removida: boolean;
  sugestoes: string[];
}

export interface RodadaAberta {
  numero: number;
  pergunta: string | null;
  interrompida: boolean;
  ias: string[];
  banco: string[];
  eliminado: string | null;
  poupada: string | null;
  falas: MensagemAberta[][];
  votos: { de: string; tipo: TipoParticipante; em: string | null; certo: boolean }[];
}

/** Como uma pessoa se saiu nas duas coisas que o jogo pede. */
export interface Desempenho {
  /** Rodadas com IA em que ela pôde votar, e em quantas o voto foi na IA. */
  rodadas: number;
  achou: number;
  /** Todos os votos que levou. */
  votos: number;
  /** Rodadas em que escreveu, e em quantas alguém votou nela. */
  escreveu: number;
  confundida: number;
  /** Para onde foram os votos dos outros, sem o dela e sem o das IAs. */
  outrosNela: number;
  outrosNaIa: number;
  /** Quantas vezes a própria IA votou nela. */
  daIa: number;
  /** A rodada em que a sala a tirou da mesa, na eliminação. */
  saiuNa: number | null;
}

export interface Fim {
  motivo: MotivoFim;
  /**
   * Quem levou a melhor: a sala, que achou a IA; uma pessoa, que levou mais votos
   * que ela; ou a própria IA. Null se nenhuma IA chegou a jogar.
   */
  veredito: 'sala' | 'impostor' | 'ia' | null;
  /** Quem a sala confundiu com a IA mais vezes do que achou a de verdade. */
  impostores: { nome: string; voce: boolean }[];
  /** Quantas pessoas jogaram, sem os simulados. Uma só é treino. */
  pessoas: number;
  /** De quem está olhando, se jogou. */
  voce: Desempenho | null;
  /** Só os votos de gente. */
  votosNaIa: number;
  votosPossiveis: number;
  placar: LinhaPlacar[];
  ias: {
    nome: string;
    pontos: number;
    /** Mensagens que ela cortou no meio de propósito, e vezes em que se calou. */
    blefes: number;
    silencios: number;
    votosContra: number;
    mensagens: number;
    /** Quantas dessas mensagens saíram das frases prontas, e não do modelo. */
    reservas: number;
  }[];
  rodadas: RodadaAberta[];
  tokens: number;
  palavras: number;
}

/** A partida como um participante a enxerga. Nunca leva id nem nome real antes do fim. */
export interface VistaPartida {
  fase: Fase;
  inicioEm: number;
  fimEm: number | null;
  config: Config;
  rodada: number;
  fala: number;
  pergunta: string | null;
  papel: 'escreve' | 'banco' | 'eliminado' | 'assiste' | 'plateia';
  outros: Identidade[];
  falas: MensagemVista[][];
  rascunho: Rascunho | null;
  saldo: number;
  podeVotar: boolean;
  voto: Escolha | null;
  votaram: number;
  votantes: number;
  pontos: number | null;
  /** Quanto vale achar a IA nesta mesa. */
  acerto: number;
  /** Vidas extras que as IAs ainda têm. Null fora da eliminação. */
  vidas: number | null;
  revelacao: Revelacao | null;
  fim: Fim | null;
}

export interface JogadorNaSala {
  id: IdJogador;
  nome: string;
  tipo: 'humano' | 'simulado';
  presente: boolean;
}

export interface VistaSala {
  codigo: string;
  eu: IdJogador;
  /** Vazio durante a partida. */
  anfitriao: IdJogador;
  /** Quem olha comanda a sala. */
  comando: boolean;
  /** Quem olha comanda a sala, e a partida tem outra pessoa. No treino não há o que moderar. */
  modera: boolean;
  /** Vazia durante a partida: nessa hora ninguém confere nomes. */
  jogadores: JogadorNaSala[];
  config: Config;
  minimo: number;
  maximo: number;
  jogando: boolean;
  /** Ninguém mais entra. */
  trancada: boolean;
  /** O servidor vai desligar: não começa outra partida. */
  fechando: boolean;
  minutos: number;
  ia: InfoIA;
  /** Se as partidas podem ser gravadas, e por quantos dias ficam. 0 é para sempre. */
  registro: { dias: number } | null;
  /** Com que número a última partida foi gravada. É o que se informa para apagar. */
  gravacao: string | null;
}

export interface InfoIA {
  /** Falso quando a IA joga com frases prontas. */
  modelo: string | null;
}

/** O que a página manda. Quem recebe não confia: confere campo por campo. */
export type MensagemCliente =
  | { tipo: 'criar' | 'treinar'; nome: string; senha?: string }
  | { tipo: 'entrar'; nome: string; codigo: string; ficha?: string; cadeira?: string }
  | { tipo: 'sair' }
  | { tipo: 'rascunho' | 'terminar'; texto: string }
  | { tipo: 'sugestao'; texto: string; palavra: string }
  | { tipo: 'votar'; em: Escolha }
  | { tipo: 'continuar' }
  /** Daqui para baixo, só quem comanda a sala. */
  | { tipo: 'trancar'; trancada: boolean }
  | { tipo: 'encerrar' }
  | { tipo: 'apagar'; quem: Autor; rodada: number; fala: number }
  | { tipo: 'tirar'; quem: Identidade; rodada: number }
  | { tipo: 'config'; config: Partial<Config> }
  | { tipo: 'adicionar-simulado' }
  | { tipo: 'remover'; jogador: IdJogador }
  | { tipo: 'iniciar' }
  | { tipo: 'ping' };

/** Uma mensagem que chegou de fora: já é um objeto, e nada mais se sabe dela. */
export type MensagemCrua = Record<string, unknown>;

/** O que o servidor manda. */
export type MensagemServidor =
  | { tipo: 'ficha'; codigo: string; ficha: string }
  /** `agora` é a hora do servidor, para a página acertar o relógio dela. */
  | { tipo: 'sala'; agora: number; sala: VistaSala; partida: VistaPartida | null }
  /** Chega quando uma rodada acaba, e de novo para quem recarrega a página. */
  | { tipo: 'passadas'; rodadas: RodadaPassada[] }
  | { tipo: 'tokens'; itens: PublicacaoVista[] }
  | { tipo: 'meu-stream'; texto: string; publicado: number; cortada: boolean; encerrada: boolean }
  | { tipo: 'corrigir'; texto: string; publicado: number; pronta: boolean; saldo: number }
  | { tipo: 'erro'; codigo: string; mensagem: string }
  | { tipo: 'fora'; motivo: 'removido' | 'saiu' | 'fechada' | 'reinicio' }
  | { tipo: 'pong' };

export interface ResultadoRodada {
  numero: number;
  tema: Tema | null;
  escritores: IdJogador[];
  ias: IdJogador[];
  banco: IdJogador[];
  eliminado: IdJogador | null;
  /** A IA que seria eliminada e gastou a vida extra. */
  poupada: IdJogador | null;
  falas: Mensagem[][];
  /** Como cada um via a mesa. É daqui que sai a memória da rodada. */
  mapas: ReadonlyMap<IdJogador, MapaObservador>;
  /** O que cada agente disse a si mesmo que ia fazer. */
  planos: ReadonlyMap<IdJogador, string>;
  /** A partida foi encerrada no meio dela: não houve votação nem pontos. */
  interrompida: boolean;
  votantes: IdJogador[];
  votos: Map<IdJogador, Alvo>;
  recebidos: Map<IdJogador, number>;
  pontos: Map<IdJogador, PontosRodada>;
}
