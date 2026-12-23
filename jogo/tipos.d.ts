/**
 * Tipos compartilhados do jogo. Só documentação e checagem: nada aqui existe
 * em tempo de execução.
 */

export type IdJogador = string;

/** Chave de uma criatura ("raposa"). É o que um observador vê no lugar de um jogador. */
export type Identidade = string;

export type TipoParticipante = 'humano' | 'simulado' | 'ia';

export interface Participante {
  id: IdJogador;
  nome: string;
  tipo: TipoParticipante;
  /** Falso quando a conexão caiu ou a pessoa saiu. Agentes estão sempre presentes. */
  presente: boolean;
}

export interface Config {
  modo: 'classico' | 'eliminacao';
  /** Quantas IAs entram: um número fixo, ou "surpresa" (0 a 2, sorteado a cada rodada). */
  ias: 1 | 2 | 'surpresa';
  rodadas: number;
  falas: number;
  ritmo: 'rapido' | 'normal' | 'calmo';
  /** Com tema, toda rodada abre com uma pergunta. Livre é conversa sem assunto dado. */
  tema: 'pergunta' | 'livre';
  /** Livre: a IA imita o estilo da sala. Normalizado: todos saem em minúsculas e sem acento. */
  estilo: 'livre' | 'normalizado';
  sugestoes: boolean;
  registrar: boolean;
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
  contar(texto: string): number;
}

/** Trecho de mensagem com o jogador real, como o servidor guarda. */
export type Trecho = { texto: string } | { mencao: IdJogador };

/** O mesmo trecho traduzido para um observador ("voce" quando a menção é a ele). */
export type TrechoVisto = { texto: string } | { mencao: Identidade | 'voce' };

export interface MapaObservador {
  porJogador: Map<IdJogador, Identidade>;
  porIdentidade: Map<Identidade, IdJogador>;
  /** Ordem em que este observador vê os outros. Também é sorteada. */
  ordem: IdJogador[];
}

export type Alvo = IdJogador | 'nenhuma';

export interface Medidas {
  amostras: number;
  tamanhoMedio: number;
  minusculaInicial: number;
  pontoFinal: number;
  semAcento: number;
  girias: number;
  emoji: number;
}

export interface FalaContada {
  quem: string;
  texto: string;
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
  /** Como o próprio agente se saiu nas rodadas anteriores. */
  anteriores: { mensagens: string[]; votosContra: number; votosPossiveis: number }[];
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
}

export interface RespostaVoto {
  /** Identidade no mapa do agente, ou "nenhuma". */
  voto: Identidade | 'nenhuma';
}

export interface Cerebro {
  escrever(contexto: Contexto, pedido: Pedido): Promise<RespostaTexto>;
  votar(contexto: Contexto, pedido: Pedido): Promise<RespostaVoto>;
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
  blefe: boolean;
  silencio: boolean;
  sugestoes: string[];
  /** Só nos agentes: o modelo que escreveu, ou "frases prontas". */
  origem: string | null;
}

export type Fase =
  | 'abertura'
  | 'escrita'
  | 'stream'
  | 'leitura'
  | 'votacao'
  | 'revelacao'
  | 'fim';

export type MotivoFim = 'rodadas' | 'ia-fora' | 'ia-venceu' | 'poucos';

/** Um passo do stream de um autor: um trecho novo, ou o fim da mensagem. */
export type Publicacao = { autor: IdJogador; trecho: Trecho } | { autor: IdJogador; fim: true };

export type PublicacaoVista =
  | { autor: Identidade | 'voce'; trecho: TrechoVisto }
  | { autor: Identidade | 'voce'; fim: true };

export interface MensagemVista {
  autor: Identidade | 'voce';
  trechos: TrechoVisto[];
  estado: 'correndo' | 'encerrada' | 'silencio';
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
  ias: (Identidade | 'voce')[] | null;
  recebidos: { autor: Identidade | 'voce'; votos: number }[];
  acertou: boolean | null;
  pontos: PontosRodada | null;
  eliminado: Identidade | 'voce' | null;
  eliminadoEraIa: boolean;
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
  sugestoes: string[];
}

export interface RodadaAberta {
  numero: number;
  pergunta: string | null;
  ias: string[];
  banco: string[];
  eliminado: string | null;
  falas: MensagemAberta[][];
  votos: { de: string; tipo: TipoParticipante; em: string | null; certo: boolean }[];
}

export interface Fim {
  motivo: MotivoFim;
  /** Quem levou a melhor, ou null se nenhuma IA chegou a jogar. */
  veredito: 'sala' | 'ia' | null;
  votosNaIa: number;
  votosPossiveis: number;
  placar: LinhaPlacar[];
  ias: {
    nome: string;
    pontos: number;
    blefes: number;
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
  agora: number;
  inicioEm: number;
  fimEm: number | null;
  config: Config;
  rodada: number;
  fala: number;
  pergunta: string | null;
  papel: 'escreve' | 'banco' | 'eliminado' | 'assiste';
  outros: Identidade[];
  falas: MensagemVista[][];
  rascunho: Rascunho | null;
  saldo: number;
  podeVotar: boolean;
  voto: Identidade | 'nenhuma' | null;
  votaram: number;
  votantes: number;
  pontos: number | null;
  revelacao: Revelacao | null;
  fim: Fim | null;
}

export interface JogadorNaSala {
  id: IdJogador;
  nome: string;
  tipo: 'humano' | 'simulado';
  presente: boolean;
  /** Chegou com a partida andando e entra na próxima. */
  espera: boolean;
}

export interface VistaSala {
  codigo: string;
  eu: IdJogador;
  anfitriao: IdJogador;
  /** Vazia para quem está jogando: durante a partida ninguém confere nomes. */
  jogadores: JogadorNaSala[];
  config: Config;
  minimo: number;
  maximo: number;
  jogando: boolean;
  /** Este jogador está na partida que está andando ou que acabou de acabar. */
  participo: boolean;
  /** Em que ponto está a partida, para quem espera do lado de fora. */
  rodada: number | null;
  minutos: number;
  ia: InfoIA;
  registroDisponivel: boolean;
}

export interface InfoIA {
  /** Falso quando a IA joga com frases prontas. */
  modelo: string | null;
}

/** O que o servidor manda. */
export type MensagemServidor =
  | { tipo: 'ficha'; codigo: string; ficha: string }
  | { tipo: 'sala'; sala: VistaSala; partida: VistaPartida | null }
  | { tipo: 'tokens'; itens: PublicacaoVista[] }
  | { tipo: 'meu-stream'; texto: string; publicado: number; cortada: boolean; encerrada: boolean }
  | { tipo: 'corrigir'; texto: string; publicado: number; pronta: boolean; saldo: number }
  | { tipo: 'erro'; codigo: string; mensagem: string }
  | { tipo: 'fora'; motivo: 'removido' | 'saiu' | 'fechada' }
  | { tipo: 'pong' };

export interface ResultadoRodada {
  numero: number;
  tema: Tema | null;
  escritores: IdJogador[];
  ias: IdJogador[];
  banco: IdJogador[];
  eliminado: IdJogador | null;
  falas: Mensagem[][];
  votantes: IdJogador[];
  votos: Map<IdJogador, Alvo>;
  recebidos: Map<IdJogador, number>;
  pontos: Map<IdJogador, PontosRodada>;
}
