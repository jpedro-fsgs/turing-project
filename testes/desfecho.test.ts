import assert from 'node:assert/strict';
import test from 'node:test';
import { avaliar, contarIa, intitular, resumir } from '../app/desfecho.ts';
import type { Desempenho, Fim } from '../jogo/tipos.ts';

const IA = {
  nome: 'IA',
  pontos: 0,
  blefes: 0,
  silencios: 0,
  votosContra: 3,
  mensagens: 6,
  reservas: 0,
};
const VOCE = {
  rodadas: 3,
  achou: 0,
  votos: 3,
  escreveu: 3,
  confundida: 0,
  outrosNela: 0,
  outrosNaIa: 0,
  daIa: 0,
  saiuNa: null,
};

/** Um fim de partida com quatro pessoas, e o que o teste mudar. */
const fim = (mudanca: Partial<Fim> = {}): Fim => ({
  motivo: 'rodadas',
  veredito: 'ia',
  impostores: [],
  pessoas: 4,
  voce: VOCE,
  votosNaIa: 3,
  votosPossiveis: 12,
  ias: [IA],
  placar: [],
  rodadas: [],
  tokens: 0,
  palavras: 0,
  ...mudanca,
});
const gente = (...nomes: string[]) => nomes.map((nome) => ({ nome, voce: nome === 'Você' }));

test('o título diz quem levou a melhor', () => {
  assert.equal(intitular(fim()), 'A IA enganou a sala');
  assert.equal(intitular(fim({ ias: [IA, IA] })), 'As IAs enganaram a sala');
  assert.equal(intitular(fim({ veredito: 'sala' })), 'A sala achou a IA');
  assert.equal(
    intitular(fim({ motivo: 'ia-fora', veredito: 'sala' })),
    'A sala tirou a IA da mesa',
  );
  assert.equal(intitular(fim({ motivo: 'ia-venceu' })), 'A IA ficou até o fim');
});

test('passar pela IA ganha o título, com o nome de quem conseguiu', () => {
  const titulo = (...nomes: string[]) =>
    intitular(fim({ veredito: 'impostor', impostores: gente(...nomes) }));
  assert.equal(titulo('Ana'), 'Ana passou pela IA');
  assert.equal(titulo('Você'), 'Você passou pela IA');
  assert.equal(titulo('Ana', 'Beto'), 'Ana e Beto passaram pela IA');
  assert.equal(titulo('Ana', 'Você'), 'Você e Ana passaram pela IA');
  assert.equal(titulo('Ana', 'Beto', 'Caio', 'Duda'), '4 pessoas passaram pela IA');
  assert.equal(titulo('Ana', 'Beto', 'Caio', 'Você'), 'Você e mais 3 passaram pela IA');
});

test('no treino, os dois objetivos aparecem no título', () => {
  const treino = (achou: number, impostor: boolean) =>
    intitular(
      fim({
        pessoas: 1,
        voce: { ...VOCE, achou },
        impostores: gente(...(impostor ? ['Você'] : [])),
      }),
    );
  assert.equal(treino(3, true), 'Você achou a IA e ainda passou por ela');
  assert.equal(treino(1, true), 'Você passou pela IA');
  assert.equal(treino(2, false), 'Você achou a IA');
  assert.equal(treino(1, false), 'Desta vez a IA levou a melhor');
});

test('com duas IAs, o título e a conta vão para o plural', () => {
  const duas = (mudanca: Partial<Fim>) => fim({ ias: [IA, { ...IA, nome: 'IA 2' }], ...mudanca });
  assert.equal(intitular(duas({})), 'As IAs enganaram a sala');
  assert.equal(intitular(duas({ veredito: 'sala' })), 'A sala achou as IAs');
  assert.equal(intitular(duas({ motivo: 'ia-fora' })), 'A sala tirou as IAs da mesa');
  assert.equal(intitular(duas({ motivo: 'ia-venceu' })), 'As IAs ficaram até o fim');
  assert.equal(
    resumir(duas({ votosNaIa: 1, votosPossiveis: 9 }), false),
    'De 9 votos possíveis, 1 foi nas IAs.',
  );
});

test('a partida que acaba por falta de gente diz isso', () => {
  assert.match(resumir(fim({ motivo: 'poucos' }), true), /^A partida acabou antes, por falta de/);
});

test('sem votação não há vencedor', () => {
  const sem = { veredito: null, votosNaIa: 0, votosPossiveis: 0 };
  assert.equal(intitular(fim({ ...sem, motivo: 'encerrada' })), 'A partida acabou antes da hora');
  assert.equal(
    intitular(fim({ ...sem, motivo: 'rodadas', ias: [] })),
    'Nenhuma IA apareceu nesta partida',
  );
  assert.equal(
    resumir(fim({ ...sem, motivo: 'encerrada' }), true),
    'Você encerrou a partida antes do fim.',
  );
  assert.equal(
    resumir(fim({ ...sem, motivo: 'encerrada' }), false),
    'Quem comanda a sala encerrou a partida antes do fim.',
  );
});

test('quem passou pela IA aparece mesmo quando a sala venceu', () => {
  assert.equal(
    resumir(fim({ veredito: 'sala', impostores: gente('Ana') }), false),
    'De 12 votos possíveis, 3 foram na IA. Ana passou pela IA, com mais votos do que ela.',
  );
  const treino = { pessoas: 1, impostores: gente('Você') };
  assert.equal(
    resumir(fim({ ...treino, motivo: 'ia-venceu' }), true),
    'Você passou pela IA, com mais votos do que ela.',
  );
  // O título já disse.
  assert.equal(resumir(fim(treino), true), '');
  assert.equal(
    resumir(fim({ veredito: 'impostor', impostores: gente('Ana') }), false),
    'De 12 votos possíveis, 3 foram na IA.',
  );
});

test('cada pessoa vê como se saiu nos dois objetivos', () => {
  const [achar, passar] = avaliar({
    ...VOCE,
    achou: 2,
    confundida: 2,
    outrosNela: 5,
    outrosNaIa: 3,
  });
  assert.deepEqual(achar, {
    titulo: 'Achar a IA',
    conta: '2 de 3',
    texto: 'Você votou na IA em 2 das 3 rodadas.',
  });
  assert.deepEqual(passar, {
    titulo: 'Passar pela IA',
    conta: '5 a 3',
    texto:
      'Os outros deram 5 votos a você e 3 à IA de verdade. Aconteceu em 2 das 3 rodadas em que você escreveu.',
  });
  const texto = (d: Partial<Desempenho>) => avaliar({ ...VOCE, ...d })[1].texto;
  assert.equal(texto({ outrosNaIa: 4 }), 'Ninguém achou que a IA era você.');
  assert.match(texto({ daIa: 1 }), /Até a IA votou em você\.$/);
  const achou = (d: Partial<Desempenho>) => avaliar({ ...VOCE, ...d })[0].texto;
  assert.equal(achou({ rodadas: 1, achou: 1 }), 'Seu voto foi na IA.');
  assert.equal(achou({ rodadas: 3, achou: 3 }), 'Todos os seus votos foram na IA.');
  assert.match(
    texto({ outrosNela: 2, outrosNaIa: 2, confundida: 1 }),
    /^Empate com a IA: 2 votos para cada\./,
  );
  assert.match(
    texto({ outrosNela: 1, outrosNaIa: 3, confundida: 1 }),
    /^Os outros deram 1 voto a você, e a IA levou 3\./,
  );
  assert.match(
    texto({ outrosNela: 3, outrosNaIa: 1, confundida: 1, saiuNa: 2 }),
    /Na rodada 2, a sala tirou você da mesa achando que era ela\.$/,
  );
  assert.match(
    texto({ outrosNela: 3, outrosNaIa: 1, confundida: 3, daIa: 2 }),
    /Aconteceu em todas as rodadas em que você escreveu\. Até a IA votou em você, 2 vezes\.$/,
  );
  // Quem ficou no banco o tempo todo não teve como ser confundido.
  assert.equal(avaliar({ ...VOCE, escreveu: 0 }).length, 1);
  assert.deepEqual(avaliar({ ...VOCE, rodadas: 0, escreveu: 0 }), []);
});

test('conta o que a IA aprontou, e quando o modelo faltou', () => {
  assert.equal(contarIa(IA), '3 votos contra.');
  assert.equal(
    contarIa({ ...IA, votosContra: 1, blefes: 1, silencios: 2 }),
    '1 voto contra, 1 mensagem cortada de propósito e 2 silêncios de propósito.',
  );
  assert.match(contarIa({ ...IA, reservas: 6 }), /Jogou só com frases prontas\.$/);
  assert.match(contarIa({ ...IA, reservas: 2 }), /Em 2 de 6 mensagens o modelo não respondeu/);
});
