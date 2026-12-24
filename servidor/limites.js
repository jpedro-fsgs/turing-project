// @ts-check
/** @typedef {import('../publico/jogo/tipos.js').Relogio} Relogio */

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
  #salasPorEndereco;
  #relogio;
  /** @type {Map<string, number>} */
  #salas = new Map();
  /** @type {Map<string, number>} */
  #conexoes = new Map();
  /** @type {Map<unknown, { erros: number, ate: number }>} */
  #erros = new Map();

  /** @param {{ salasPorEndereco: number, relogio: Relogio }} o com 0, endereço nenhum é limitado */
  constructor({ salasPorEndereco, relogio }) {
    this.#salasPorEndereco = salasPorEndereco;
    this.#relogio = relogio;
  }

  /** Conta mais uma sala. Devolve como descontar, ou null se já são muitas. @param {string | null} endereco */
  ocuparSala(endereco) {
    return ocupar(this.#salas, this.#conhecido(endereco), this.#salasPorEndereco);
  }

  /** @param {string | null} endereco */
  ocuparConexao(endereco) {
    return ocupar(this.#conexoes, this.#conhecido(endereco), CONEXOES);
  }

  /** Errou código ou senha demais há pouco. @param {string | null} endereco @param {object} conexao */
  bloqueado(endereco, conexao) {
    const conta = this.#erros.get(this.#conhecido(endereco) ?? conexao);
    return conta !== undefined && conta.erros >= ERROS && conta.ate > this.#relogio.agora();
  }

  /** @param {string | null} endereco @param {object} conexao */
  errou(endereco, conexao) {
    const quem = this.#conhecido(endereco) ?? conexao;
    const agora = this.#relogio.agora();
    // Quem já cumpriu a espera sai da lista, para ela não crescer para sempre.
    for (const [outro, conta] of this.#erros) if (conta.ate <= agora) this.#erros.delete(outro);
    const conta = this.#erros.get(quem) ?? { erros: 0, ate: agora + JANELA };
    this.#erros.set(quem, { ...conta, erros: conta.erros + 1 });
  }

  /** @param {string | null} endereco */
  #conhecido(endereco) {
    return this.#salasPorEndereco > 0 ? endereco : null;
  }
}

/**
 * @param {Map<string, number>} contas
 * @param {string | null} endereco
 * @param {number} maximo
 * @returns {(() => void) | null}
 */
function ocupar(contas, endereco, maximo) {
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
