import o200k from 'js-tiktoken/ranks/o200k_base';
import { empacotar } from '../jogo/tokenizador.ts';

/**
 * O que não é de outro alfabeto: letras latinas com qualquer acento, números, pontuação,
 * símbolos e emoji. Um token que só leva parte de um caractere também passa.
 */
const LATINO = /^[\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]*$/u;

let todos: readonly Buffer[] | null = null;

/**
 * Os tokens do o200k_base, em ordem de posto. O pacote js-tiktoken os traz em linhas de
 * texto: "! <primeiro posto> <token em base64> <token em base64> ...".
 */
function lerTokens() {
  if (todos) return todos;
  const tokens: Buffer[] = [];
  for (const linha of o200k.bpe_ranks.split('\n')) {
    const [, primeiro, ...codigos] = linha.split(' ');
    const posto = Number.parseInt(primeiro, 10);
    for (const [i, codigo] of codigos.entries()) tokens[posto + i] = Buffer.from(codigo, 'base64');
  }
  todos = tokens;
  return todos;
}

/**
 * Para o treino dentro da página bastam os tokens que podem sair de um texto em letras
 * latinas, que são um terço a menos para baixar. Esse texto se corta como no servidor, e
 * o que estiver em outro alfabeto só custa mais tokens. Os números deles mudam, mas o jogo
 * só conta quantos são.
 */
const daPagina = () => lerTokens().filter((token) => LATINO.test(token.toString()));

/** O vocabulário do servidor, com todos os tokens. */
export const montarVocabulario = () => empacotar(lerTokens());

/** O vocabulário que o aplicativo guarda no aparelho. */
export const montarVocabularioDaPagina = () => empacotar(daPagina());

/**
 * O mesmo vocabulário em JSON, um token por linha, para a página só com o treino. Ela pode
 * ir para uma hospedagem que não comprime nem aceita um arquivo que ninguém consegue ler.
 */
export function escreverVocabularioDaPagina() {
  const linhas = daPagina().map((token) => {
    const texto = token.toString();
    return JSON.stringify(Buffer.from(texto).equals(token) ? texto : [...token]);
  });
  return `[\n${linhas.join(',\n')}\n]\n`;
}
