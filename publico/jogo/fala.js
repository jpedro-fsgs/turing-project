// @ts-check
import { juntar, separarMencoes } from './mencoes.js';
import { achatar, inicioDaPalavra, limparRascunho } from './texto.js';

/** @typedef {import('./tipos.js').IdJogador} IdJogador */
/** @typedef {import('./tipos.js').MapaObservador} MapaObservador */
/** @typedef {import('./tipos.js').Tokenizador} Tokenizador */
/** @typedef {import('./tipos.js').Trecho} Trecho */
/** @typedef {{ inicio: number, fim: number, custo: number, trecho: Trecho }} Unidade */

/**
 * A mensagem de um jogador, do rascunho ao último token publicado.
 *
 * O stream persegue quem escreve. Cada passo publica o próximo token do
 * rascunho. Se o autor ainda não terminou e o token encosta na palavra que ele
 * está escrevendo, foi alcançado: o rascunho trava, sai o que havia da palavra
 * e a mensagem acaba ali. Terminar (Enter) é o que tira o autor da corrida.
 *
 * O que já foi publicado não muda mais. Um rascunho que mexa nesse começo é
 * recusado.
 */
export class Fala {
  /** Rascunho atual, com os nomes como o autor os vê. */
  texto = '';
  pronta = false;
  /** Quantos caracteres do rascunho já saíram. */
  publicado = 0;
  /** Onde cada token publicado terminou. @type {number[]} */
  marcas = [];
  /** O stream alcançou o autor: o rascunho não aceita mais nada. */
  cortada = false;
  encerrada = false;
  silencio = false;
  tokens = 0;
  /** @type {Trecho[]} */
  trechos = [];
  /** Palavras aceitas do autocomplete. @type {string[]} */
  sugestoes = [];
  /** O agente deixou incompleta de propósito, ou não escreveu de propósito. */
  blefe = false;
  /** Quem comanda a sala apagou. */
  removida = false;
  /** Quem escreveu, se foi um agente. @type {string | null} */
  origem = null;

  #mapa;
  #tokenizador;
  #normalizar;

  /**
   * @param {object} o
   * @param {IdJogador} o.autor
   * @param {MapaObservador} o.mapa o mapa do autor, que dá sentido aos nomes com @
   * @param {Tokenizador} o.tokenizador
   * @param {boolean} [o.normalizar] publica em minúsculas e sem acento
   */
  constructor({ autor, mapa, tokenizador, normalizar = false }) {
    this.autor = autor;
    this.#mapa = mapa;
    this.#tokenizador = tokenizador;
    this.#normalizar = normalizar;
  }

  /**
   * Troca o rascunho. Devolve falso quando a mudança não pode valer: a mensagem
   * já acabou, ou o texto novo mexe no que já foi publicado.
   * @param {unknown} bruto
   */
  escrever(bruto) {
    if (this.cortada || this.encerrada) return false;
    const texto = limparRascunho(bruto);
    if (!texto.startsWith(this.texto.slice(0, this.publicado))) return false;
    if (texto !== this.texto) {
      this.texto = texto;
      this.pronta = false;
    }
    return true;
  }

  /** @param {unknown} bruto */
  terminar(bruto) {
    if (!this.escrever(bruto)) return false;
    this.pronta = this.texto.trim() !== '';
    return true;
  }

  /** Chamada quando o stream começa. Quem não escreveu nada fica em silêncio. */
  correr() {
    if (this.texto.trim() === '') {
      this.silencio = true;
      this.encerrada = true;
    }
  }

  /**
   * Publica o próximo pedaço. Devolve null quando a mensagem acaba.
   * @returns {Unidade | null}
   */
  passo() {
    if (this.encerrada) return null;
    const unidade = this.#proxima();
    const alcancou = !unidade || unidade.fim > inicioDaPalavra(this.texto);
    if (!this.pronta && alcancou) this.cortada = true;
    if (!unidade) {
      this.encerrada = true;
      // Apagou tudo antes do primeiro token: é silêncio, não corte.
      if (this.publicado === 0) {
        this.silencio = true;
        this.cortada = false;
      }
      return null;
    }
    this.publicado = unidade.fim;
    this.marcas.push(unidade.fim);
    this.tokens += unidade.custo;
    juntar(this.trechos, unidade.trecho);
    return unidade;
  }

  /** Some com a mensagem. O texto sai daqui também, para nada o guardar. */
  apagar() {
    this.texto = '';
    this.publicado = 0;
    this.marcas = [];
    this.tokens = 0;
    this.trechos = [];
    this.sugestoes = [];
    this.pronta = false;
    this.cortada = false;
    this.blefe = false;
    this.encerrada = true;
    this.silencio = true;
    this.removida = true;
  }

  /** O que foi publicado, com os nomes que o autor usou. */
  get textoPublicado() {
    const saiu = this.texto.slice(0, this.publicado);
    return this.#normalizar ? achatar(saiu) : saiu;
  }

  /** @returns {Unidade | null} */
  #proxima() {
    if (this.publicado >= this.texto.trimEnd().length) return null;
    // Parte do texto inteiro para os tokens serem os mesmos de uma leitura só.
    // Se uma edição mudou os cortes e nenhum começa aqui, vale o que resta.
    const alinhada = this.#unidades(0).find((u) => u.inicio === this.publicado);
    return alinhada ?? this.#unidades(this.publicado)[0] ?? null;
  }

  /** @param {number} de @returns {Unidade[]} */
  #unidades(de) {
    const resto = this.texto.slice(de);
    const visivel = this.#normalizar ? achatar(resto) : resto;
    /** @type {Unidade[]} */
    const unidades = [];
    for (const s of separarMencoes(resto, [...this.#mapa.porIdentidade.keys()])) {
      if (s.tipo === 'mencao') {
        // A menção sai inteira: meio nome não diria a ninguém quem é.
        const id = /** @type {IdJogador} */ (this.#mapa.porIdentidade.get(s.identidade));
        unidades.push({ inicio: de + s.inicio, fim: de + s.fim, custo: 1, trecho: { mencao: id } });
        continue;
      }
      let em = de + s.inicio;
      for (const { texto, ids } of this.#tokenizador.pedacos(visivel.slice(s.inicio, s.fim))) {
        const fim = em + texto.length;
        unidades.push({ inicio: em, fim, custo: ids.length, trecho: { texto } });
        em = fim;
      }
    }
    return unidades;
  }
}
