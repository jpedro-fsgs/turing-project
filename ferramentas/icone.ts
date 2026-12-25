// A logo como ícone: no meio de um quadrado com o fundo do jogo, nas cores do tema escuro.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LOGO_PEQUENA, tracar } from '../app/desenhos.ts';
import { RAIZ } from './construir.ts';

interface Medidas {
  /** Do ícone inteiro, em px. */
  lado: number;
  /** De cada ponto do desenho. Só números inteiros, para nenhum sair borrado. */
  ponto: number;
  cantos: boolean;
}

/**
 * Cada sistema recorta o ícone de um jeito. O iPhone arredonda os cantos e pinta de preto o
 * que for transparente. O Android pode cortar um círculo com 80% do lado.
 */
export const ICONES: Readonly<Record<string, Medidas>> = {
  'app-192.png': { lado: 192, ponto: 6, cantos: true },
  'app-512.png': { lado: 512, ponto: 16, cantos: true },
  'app-cheio.png': { lado: 512, ponto: 13, cantos: false },
  'app-apple.png': { lado: 180, ponto: 6, cantos: false },
};

/** Cada tinta do desenho, com o nome da cor dela no Alvorada. */
const TINTAS = { '#': 'texto', '+': 'primaria', o: 'sinal' };

/** O tema escuro é o primeiro da folha. */
async function lerCores() {
  const tokens = await readFile(join(RAIZ, 'app/estilo/tokens.css'), 'utf8');
  return (nome: string) => {
    const cor = tokens.match(new RegExp(`--${nome}:\\s*(#\\w+)`))?.[1];
    if (!cor) throw new Error(`Não há a cor "${nome}" em tokens.css.`);
    return cor;
  };
}

export async function montarIcone(linhas: readonly string[], { lado, ponto, cantos }: Medidas) {
  const cor = await lerCores();
  const [x, y] = [linhas[0].length, linhas.length].map((n) => Math.floor((lado - n * ponto) / 2));
  const pontos = Object.entries(TINTAS).map(
    ([tinta, nome]) => `<path fill="${cor(nome)}" d="${tracar(linhas, tinta)}"/>`,
  );
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}">`,
    `<rect width="${lado}" height="${lado}" rx="${cantos ? lado * 0.22 : 0}" fill="${cor('fundo')}"/>`,
    `<g transform="translate(${x} ${y}) scale(${ponto})" shape-rendering="crispEdges">`,
    ...pontos,
    '</g></svg>\n',
  ].join('');
}

/** O ícone da aba do navegador, que aparece com 16 px: cada ponto cai em um px da tela. */
export const montarFavicon = () => montarIcone(LOGO_PEQUENA, { lado: 16, ponto: 1, cantos: true });
