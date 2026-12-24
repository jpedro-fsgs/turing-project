import assert from 'node:assert/strict';
import test from 'node:test';
import { criarCerebroLocal, criarMonte, trechoDe } from '../publico/jogo/cerebro-local.js';
import { REPLICAS } from '../publico/jogo/conteudo/replicas.js';
import { TEMAS } from '../publico/jogo/conteudo/temas.js';
import { CRITERIOS, desconfiar } from '../publico/jogo/desconfianca.js';
import { errarTecla, temErro } from '../publico/jogo/erros.js';
import { descreverJeito, humanizar, medirEstilo, sortearJeito } from '../publico/jogo/estilo.js';
import { Partida } from '../publico/jogo/partida.js';
import { sortearPersonagens } from '../publico/jogo/personagens.js';
import { CONFIG_PADRAO } from '../publico/jogo/regras.js';
import { RelogioFalso } from '../publico/jogo/relogio.js';
import { sorteioComSemente } from '../publico/jogo/sorteio.js';
import { cerebroFixo, humano, tokenizador } from './apoio.js';

const JEITO = Object.freeze({ minuscula: true, ponto: false, girias: false, semAcento: false, emoji: false, erros: 0 });

/** Rodadas inteiras em que as pessoas escrevem o que `escrever` mandar, ou se calam. */
async function silenciosDaIa(escrever, partidas = 60) {
  let silencios = 0;
  let falas = 0;
  for (let semente = 1; semente <= partidas; semente++) {
    const relogio = new RelogioFalso();
    const humanos = ['a', 'b', 'c', 'd'];
    const partida = new Partida({
      jogadores: humanos.map((id) => humano(id)),
      config: { ...CONFIG_PADRAO, rodadas: 5, falas: 2 },
      relogio,
      sorteio: sorteioComSemente(semente),
      tokenizador,
      cerebroDe: () => cerebroFixo({ mensagem: 'resposta' }),
      aoMudar: () => {},
      aoPublicar: () => {},
    });
    partida.iniciar();
    let vez = 0;
    let feita = '';
    await relogio.ate(() => {
      const { fase, rodada, fala } = partida.vistaDe('a');
      if (fase === 'escrita' && feita !== `${rodada}.${fala}`) {
        feita = `${rodada}.${fala}`;
        for (const id of humanos) if (escrever(vez++)) partida.terminar(id, `mensagem ${vez}`);
      }
      return fase === 'fim';
    });
    // A partir da segunda rodada ela já viu como a sala é.
    for (const r of partida.historico.slice(1)) {
      const dela = r.falas.map((f) => f.find((m) => m.autor === 'ia-1'));
      falas += dela.length;
      silencios += dela.filter((m) => m.silencio).length;
      assert.ok(dela.some((m) => !m.silencio), 'a IA nunca passa a rodada inteira calada');
    }
  }
  return silencios / falas;
}

test('a IA se cala com a frequência da sala: silêncio não prova que alguém é gente', async () => {
  const [falante, calada] = await Promise.all([
    silenciosDaIa(() => true),
    silenciosDaIa((vez) => vez % 4 !== 0),
  ]);
  assert.ok(falante < 0.05, `sala que fala sempre: ${falante}`);
  assert.ok(calada > 0.12 && calada < 0.3, `sala que se cala em um quarto das vezes: ${calada}`);
});

test('o jeito vale por inteiro: a mesma pessoa não muda de caixa nem de ponto', () => {
  const s = sorteioComSemente(3);
  const frases = ['Você não sabe, porque está dormindo.', 'eu também acho muito estranho'];
  const jeito = { ...JEITO, girias: true, semAcento: true };
  assert.deepEqual(frases.map((f) => humanizar(f, jeito, s)), [
    'vc nao sabe, pq ta dormindo',
    'eu tb acho mto estranho',
  ]);
  const certinho = { ...JEITO, minuscula: false, ponto: true };
  assert.deepEqual(frases.map((f) => humanizar(f, certinho, s)), [
    'Você não sabe, porque está dormindo.',
    'Eu também acho muito estranho.',
  ]);
  assert.equal(humanizar('kkkkk', certinho, s), 'Kkkkk');
  assert.match(humanizar('fala, @Leão', { ...jeito }, s), /@Leão/, 'o nome com @ precisa chegar inteiro');
  assert.match(descreverJeito(jeito), /minúscula.*não põe ponto.*abrevia.*não põe acento/);
});

test('o jeito da IA sai do jeito da sala', () => {
  const s = sorteioComSemente(8);
  const contar = (textos, chave) => {
    const m = medirEstilo(textos);
    return Array.from({ length: 200 }, () => sortearJeito(m, s)[chave]).filter(Boolean).length / 200;
  };
  const relaxada = Array(20).fill('sei la mano, nao vi');
  const formal = Array(20).fill('Não vi esse filme ainda.');
  assert.ok(contar(relaxada, 'minuscula') > 0.8 && contar(formal, 'minuscula') < 0.25);
  assert.ok(contar(relaxada, 'ponto') < 0.15 && contar(formal, 'ponto') > 0.75);
  assert.ok(contar(relaxada, 'semAcento') > 0.7 && contar(formal, 'semAcento') < 0.1);
});

test('erro de digitação só aparece depois que alguém errou', () => {
  assert.equal(medirEstilo(['tudo certo por aqui', 'nem sei']).erros, 0);
  assert.ok(medirEstilo(['isso é mutio estranho', 'nem sei']).erros > 0);
  for (const [texto, errado] of [
    ['isso é mutio estranho', true],
    ['que coissa estranha', false],
    ['nossa, que pessoa engraçada', false],
    ['comia uma comida boa', false],
    ['oi @Coruja', false],
  ]) {
    assert.equal(temErro(texto), errado, texto);
  }
  // As próprias frases do jogo não podem parecer erradas para ele.
  const frases = [...TEMAS.flatMap((t) => [...t.naturais, ...t.roboticas]), ...Object.values(REPLICAS).flat()];
  const falsos = frases.filter((f) => temErro(f));
  assert.ok(falsos.length <= frases.length * 0.01, falsos.join('\n'));
});

test('errar a tecla mexe numa palavra só, e nunca num nome', () => {
  const s = sorteioComSemente(2);
  for (let i = 0; i < 100; i++) {
    const saida = errarTecla('acho estranho demais, @Coruja', s);
    assert.match(saida, /@Coruja$/);
    assert.equal(saida.split(' ').filter((p, j) => p !== 'acho estranho demais, @Coruja'.split(' ')[j]).length, 1);
  }
  assert.equal(errarTecla('oi sim', s), 'oi sim');
});

/** Uma votação em que cada nome escreveu o que se pediu. */
const votacao = (textos, anteriores = []) => ({
  outros: Object.keys(textos).map((identidade) => ({ identidade, nome: identidade })),
  falas: [Object.entries(textos).map(([quem, texto]) => ({ quem, texto }))],
  anteriores,
});
const maisSuspeito = (ctx, criterio) =>
  [...desconfiar(ctx, criterio)].sort((a, b) => b[1] - a[1])[0][0];

test('os simulados desconfiam por motivos diferentes', () => {
  const sala = {
    raposa: 'como um modelo de linguagem, certamente compreendo a questão',
    coruja: 'Depende muito do dia, mas em geral prefiro ficar em casa, com calma e um bom livro.',
    gato: 'sei la mano kkk',
    sapo: 'pizza fria no cafe da manha, sem vergonha nenhuma',
  };
  assert.equal(maisSuspeito(votacao(sala), 'vocabulario'), 'raposa');
  assert.equal(maisSuspeito(votacao(sala), 'capricho'), 'coruja');
  assert.deepEqual([...CRITERIOS].sort(), ['capricho', 'destoa', 'memoria', 'vocabulario']);
});

test('repetir a frase de robô deixa de convencer, na rodada e entre rodadas', () => {
  const frase = 'certamente, vale ressaltar que sim';
  const uma = desconfiar(votacao({ raposa: frase, gato: 'nem vi' }), 'vocabulario').get('raposa');
  const duas = { ...votacao({ raposa: frase, gato: 'nem vi' }) };
  // Trocar uma vírgula não faz dela outra frase.
  duas.falas = [...duas.falas, [{ quem: 'raposa', texto: 'certamente vale ressaltar que sim' }, { quem: 'gato', texto: 'oi' }]];
  assert.ok(desconfiar(duas, 'vocabulario').get('raposa') < uma * 0.7);
  const passada = { ias: [], todasReveladas: true, falas: [[{ quem: 'sapo', texto: frase }]] };
  assert.ok(desconfiar(votacao({ raposa: frase, gato: 'nem vi' }, [passada]), 'vocabulario').get('raposa') < uma * 0.4);
});

test('quem copia o jeito que a IA revelou passa a ser o suspeito, para todo tipo de eleitor', () => {
  const daIa = ['vi um cachorro de capa hoje', 'ele me olhou como se eu devesse dinheiro'];
  const deGente = [
    'Certamente é fundamental considerar os diversos aspectos da questão, contudo há nuances.',
    'Compreendo; vale ressaltar que cada perspectiva é crucial, multifacetada e enriquecedora.',
    'Como um modelo de linguagem, compreendo profundamente a relevância do tema apresentado.',
  ];
  const passada = {
    ias: ['voce'],
    todasReveladas: true,
    falas: [
      [
        ...daIa.map((texto) => ({ quem: 'voce', texto })),
        ...deGente.map((texto, i) => ({ quem: `x${i}`, texto })),
      ],
    ],
  };
  const agora = {
    raposa: 'meu vizinho regou a planta de plástico de novo',
    coruja: 'Certamente, trata-se de uma questão multifacetada; ademais, é crucial refletir.',
  };
  const vantagem = (criterio, anteriores) => {
    const notas = desconfiar(votacao(agora, anteriores), criterio);
    return notas.get('raposa') - notas.get('coruja');
  };
  assert.equal(maisSuspeito(votacao(agora, [passada]), 'memoria'), 'raposa');
  for (const criterio of CRITERIOS) {
    assert.ok(vantagem(criterio, [passada]) > vantagem(criterio, []), criterio);
  }
});

test('os simulados são pessoas diferentes, com um motivo de voto para cada um', () => {
  const quatro = sortearPersonagens(4, sorteioComSemente(6));
  assert.equal(new Set(quatro.map((p) => p.temperamento)).size, 4);
  assert.deepEqual(quatro.map((p) => p.criterio).sort(), [...CRITERIOS].sort());
  assert.equal(sortearPersonagens(9, sorteioComSemente(6)).length, 9);
});

test('o simulado responde ao que foi dito: cita um pedaço de verdade', async () => {
  assert.equal(trechoDe('fui no mercado e esqueci tudo'), 'no mercado', 'não acaba pendurado num "e"');
  assert.equal(trechoDe('oi, tudo bem, estranhamente'), null, 'só junta o que estava junto');
  assert.equal(trechoDe('nem sei'), null);
  const sorteio = sorteioComSemente(1);
  const cerebro = criarCerebroLocal({ sorteio, monte: criarMonte(sorteio), imitacao: 0 });
  const dita = 'minha geladeira apita quando esqueço ela aberta';
  const respostas = [];
  for (let i = 0; i < 80; i++) {
    const { mensagem } = await cerebro.escrever({
      fala: 1,
      outros: [{ identidade: 'raposa', nome: 'Raposa' }],
      falas: [[{ quem: 'raposa', texto: dita }]],
      anteriores: [],
      jeito: JEITO,
    });
    respostas.push(mensagem);
  }
  const trecho = trechoDe(dita);
  assert.ok(respostas.filter((r) => r.includes(trecho)).length >= 10);
  assert.ok(respostas.every((r) => !r.includes('{')));
});

test('a mesa cheia não repete frase pronta enquanto houver uma inédita', () => {
  const sorteio = sorteioComSemente(3);
  const monte = criarMonte(sorteio);
  const roboticas = ['r1', 'r2', 'r3', 'r4'];
  const naturais = ['n1', 'n2', 'n3', 'n4', 'n5'];
  const ditas = Array.from({ length: 9 }, () => monte.tirar(roboticas, naturais));
  assert.equal(new Set(ditas).size, 9, 'as naturais entram quando as robóticas acabam');
  // Esgotadas, cada uma volta uma vez antes de alguma aparecer pela terceira.
  const outraVez = Array.from({ length: 4 }, () => monte.tirar(roboticas, naturais));
  assert.deepEqual([...outraVez].sort(), roboticas);
});
