// @ts-check
/** @typedef {import('./tipos.js').Relogio} Relogio */
/** @typedef {import('./tipos.js').Sorteio} Sorteio */

const PASSO = 240;
const VELOCIDADE = Object.freeze({ min: 3.8, max: 6.5, limite: 9 });

/**
 * Digita por quem não tem mãos. O texto da IA sai pronto de uma vez, e
 * publicá-lo assim a colocaria fora da corrida: nunca seria alcançada, e
 * escreveria sempre até o fim. Aqui ele entra letra a letra, no ritmo de uma
 * pessoa, e o stream persegue a IA como persegue todo mundo.
 */
export class Digitador {
  #o;
  #escrito = 0;
  #velocidade;
  /** Onde para, quando a ideia é deixar incompleta. */
  #parada;
  /** @type {(() => void) | null} */
  #cancelar = null;
  #acabou = false;

  /**
   * @param {object} o
   * @param {string} o.texto
   * @param {boolean} o.incompleta para no meio de uma palavra e não termina
   * @param {boolean} [o.calado] não escreve nada, como quem se distraiu
   * @param {number} o.espera quanto demora para a primeira letra, em ms
   * @param {number} o.prazo quanto falta para ser alcançado, em ms
   * @param {Relogio} o.relogio
   * @param {Sorteio} o.sorteio
   * @param {(texto: string) => void} o.aoEscrever
   * @param {(texto: string) => void} o.aoTerminar
   */
  constructor(o) {
    this.#o = o;
    this.#parada = o.incompleta ? pontoDeParada(o.texto, o.sorteio) : o.texto.length;
    const natural = o.sorteio.entre(VELOCIDADE.min, VELOCIDADE.max);
    // Com o tempo curto, corre um pouco mais. Se nem assim couber, é alcançada, e tudo bem.
    const util = Math.max(1, (o.prazo - o.espera) / 1000);
    this.#velocidade = Math.min(VELOCIDADE.limite, Math.max(natural, this.#parada / util));
    if (o.calado) return;
    this.#cancelar = o.relogio.depois(Math.max(0, o.espera), () => this.#digitar());
  }

  /**
   * Escreve o que falta de uma vez, sem blefe. Só quando todos já terminaram:
   * nessa hora, silêncio ou corte só poderia ser de um agente.
   */
  concluir() {
    if (this.#acabou) return;
    this.parar();
    this.#o.aoTerminar(this.#o.texto);
  }

  parar() {
    this.#acabou = true;
    this.#cancelar?.();
    this.#cancelar = null;
  }

  #digitar() {
    const { texto, relogio, sorteio, aoEscrever, aoTerminar } = this.#o;
    const letras = (this.#velocidade * PASSO * sorteio.entre(0.5, 1.5)) / 1000;
    this.#escrito = Math.min(this.#parada, this.#escrito + letras);
    const saiu = Math.floor(this.#escrito);
    if (saiu >= texto.length) {
      this.#acabou = true;
      aoTerminar(texto);
      return;
    }
    aoEscrever(texto.slice(0, saiu));
    // No blefe, para aqui e espera o stream chegar.
    if (saiu >= this.#parada) return;
    this.#cancelar = relogio.depois(PASSO, () => this.#digitar());
  }
}

/**
 * Um ponto entre 45% e 85% do texto, dentro de uma palavra, para a mensagem
 * parecer que foi engolida pelo stream.
 * @param {string} texto
 * @param {Sorteio} sorteio
 */
function pontoDeParada(texto, sorteio) {
  const candidatos = [];
  for (let i = Math.ceil(texto.length * 0.45); i <= texto.length * 0.85; i++) {
    // Pelo menos duas letras da palavra já saíram e pelo menos uma ficou.
    if (/^\p{L}{3}$/u.test(texto.slice(i - 2, i + 1))) candidatos.push(i);
  }
  return candidatos.length > 0 ? sorteio.escolher(candidatos) : texto.length;
}
