// @ts-check
import { ABERTURAS, EMENDAS, PALAVRAS } from './conteudo/lexico.js';
import { LIMITE_TEXTO } from './regras.js';
import { semAcento } from './texto.js';

/**
 * Autocomplete com vocabulário de IA. Ver sugestões é de graça; aceitar uma
 * gasta do saldo da partida, que quem controla é o servidor. O cliente roda a
 * mesma conta para mostrar o resultado na hora.
 */

const LISTA = Object.freeze([...PALAVRAS, ...ABERTURAS, ...EMENDAS]);
const PLANAS = LISTA.map((palavra) => ({ palavra, plana: semAcento(palavra) }));
const TODAS = new Set(LISTA);
/** Com menos letras, qualquer "de" ou "no" encheria a tela de sugestões. */
const MIN_LETRAS = 3;

/** As letras da palavra em andamento, no fim do texto. @param {string} texto */
function parcial(texto) {
  const achado = /(^|[^\p{L}])(\p{L}+)$/u.exec(texto);
  // Depois de "@" quem ajuda é a lista de menções.
  return achado && achado[1] !== '@' ? achado[2] : '';
}

/**
 * @param {string} texto o rascunho até o cursor
 * @param {number} [limite]
 * @returns {string[]}
 */
export function sugerir(texto, limite = 3) {
  const comeco = parcial(texto);
  if (comeco) {
    if (comeco.length < MIN_LETRAS) return [];
    const plano = semAcento(comeco);
    return PLANAS.filter((p) => p.plana.startsWith(plano) && p.plana !== plano)
      .slice(0, limite)
      .map((p) => p.palavra)
      .filter((palavra) => aplicarSugestao(texto, palavra) !== null);
  }
  if (texto !== '' && !/\s$/.test(texto)) return [];
  const novaFrase = texto === '' || /[.!?…]\s+$/.test(texto);
  const lista = novaFrase ? ABERTURAS : EMENDAS;
  // Gira a lista conforme a mensagem cresce, para não oferecer sempre as três primeiras.
  const giro = texto.split(/\s+/).length - 1;
  return Array.from({ length: limite }, (_, i) => lista[(giro + i) % lista.length]).filter(
    (palavra) => aplicarSugestao(texto, palavra) !== null,
  );
}

/**
 * O rascunho com a sugestão no lugar da palavra em andamento, mantida a
 * primeira letra como a pessoa escreveu. Devolve null se a sugestão não existe
 * na lista ou não cabe na mensagem.
 * @param {string} texto
 * @param {unknown} palavra
 * @returns {string | null}
 */
export function aplicarSugestao(texto, palavra) {
  if (typeof palavra !== 'string' || !TODAS.has(palavra)) return null;
  const comeco = parcial(texto);
  if (comeco && !semAcento(palavra).startsWith(semAcento(comeco))) return null;
  const encaixe = comeco ? comeco[0] + palavra.slice(1) : palavra;
  const novo = `${texto.slice(0, texto.length - comeco.length)}${encaixe} `;
  return novo.length <= LIMITE_TEXTO ? novo : null;
}
