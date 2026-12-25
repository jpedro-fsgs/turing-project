import type { Relogio } from '../jogo/tipos.ts';

/** Cabe uma escola inteira atrás do mesmo endereço, e não quem abre conexão sem parar. */
const CONEXOES = 120;
/** Errar o código algumas vezes é normal. Vinte em dez minutos é procurar sala alheia. */
const ERROS = 20;
const JANELA = 10 * 60_000;

/**
 * Quanto cada endereço pode ocupar do servidor. De um endereço desconhecido
 * (null) só se contam os erros, e por conexão.
 */
export class Limites {
  readonly #salasPorEndereco: number;
  readonly #relogio: Relogio;
  readonly #salas = new Map<string, number>();
  readonly #conexoes = new Map<string, number>();
  readonly #erros = new Map<unknown, { erros: number; ate: number }>();

  /** @param o com 0, endereço nenhum é limitado */
  constructor({ salasPorEndereco, relogio }: { salasPorEndereco: number; relogio: Relogio }) {
    this.#salasPorEndereco = salasPorEndereco;
    this.#relogio = relogio;
  }

  /** Conta mais uma sala. Devolve como descontar, ou null se já são muitas. */
  ocuparSala(endereco: string | null) {
    return ocupar(this.#salas, this.#conhecido(endereco), this.#salasPorEndereco);
  }

  ocuparConexao(endereco: string | null) {
    return ocupar(this.#conexoes, this.#conhecido(endereco), CONEXOES);
  }

  /** Errou código ou senha demais há pouco. */
  bloqueado(endereco: string | null, conexao: object) {
    const conta = this.#erros.get(this.#conhecido(endereco) ?? conexao);
    return conta !== undefined && conta.erros >= ERROS && conta.ate > this.#relogio.agora();
  }

  errou(endereco: string | null, conexao: object) {
    const quem = this.#conhecido(endereco) ?? conexao;
    const agora = this.#relogio.agora();
    // Quem já cumpriu a espera sai da lista, para ela não crescer para sempre.
    for (const [outro, conta] of this.#erros) if (conta.ate <= agora) this.#erros.delete(outro);
    const conta = this.#erros.get(quem) ?? { erros: 0, ate: agora + JANELA };
    this.#erros.set(quem, { ...conta, erros: conta.erros + 1 });
  }

  #conhecido(endereco: string | null) {
    return this.#salasPorEndereco > 0 ? endereco : null;
  }
}

function ocupar(
  contas: Map<string, number>,
  endereco: string | null,
  maximo: number,
): (() => void) | null {
  if (endereco === null) return () => {};
  const atual = contas.get(endereco) ?? 0;
  if (atual >= maximo) return null;
  contas.set(endereco, atual + 1);
  return () => {
    const resta = (contas.get(endereco) ?? 1) - 1;
    if (resta > 0) contas.set(endereco, resta);
    else contas.delete(endereco);
  };
}
