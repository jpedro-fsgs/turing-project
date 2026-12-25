import assert from 'node:assert/strict';
import test from 'node:test';
import { ABERTURAS, EMENDAS, PALAVRAS } from '../jogo/conteudo/lexico.ts';
import { REPLICAS } from '../jogo/conteudo/replicas.ts';
import { PAPO_LIVRE, TEMAS } from '../jogo/conteudo/temas.ts';
import { CRIATURAS, nomeDa, sortearMapa } from '../jogo/identidades.ts';
import { LIMITE_TEXTO, MAX_HUMANOS, OPCOES } from '../jogo/regras.ts';
import { sorteioComSemente } from '../jogo/sorteio.ts';
import { limparRascunho, semAcento } from '../jogo/texto.ts';

const semRepetir = (lista: readonly string[], nome: string) =>
  assert.equal(new Set(lista.map(semAcento)).size, lista.length, `repetição em ${nome}`);

test('cada tema tem pergunta única e resposta para a mesa mais cheia, sem repetir', () => {
  semRepetir(
    TEMAS.map((t) => t.id),
    'ids',
  );
  semRepetir(
    TEMAS.map((t) => t.pergunta),
    'perguntas',
  );
  // Uma pessoa, o resto da sala simulado e duas IAs sem modelo de linguagem.
  const vozes = MAX_HUMANOS - 1 + 2;
  for (const t of TEMAS) {
    assert.ok(t.pergunta.endsWith('?'), t.pergunta);
    assert.ok(t.naturais.length >= 5 && t.roboticas.length >= 5, t.id);
    assert.ok(t.naturais.length + t.roboticas.length >= vozes, t.id);
  }
});

test('nenhuma frase pronta se repete nem passa do limite', () => {
  const frases = [
    ...TEMAS.flatMap((t) => [...t.naturais, ...t.roboticas]),
    ...PAPO_LIVRE.naturais,
    ...PAPO_LIVRE.roboticas,
    ...Object.values(REPLICAS).flat(),
  ];
  semRepetir(frases, 'frases');
  for (const f of frases) {
    assert.ok(f.length <= LIMITE_TEXTO - 12, f);
    assert.equal(limparRascunho(f), f, 'a frase não passa intacta pela limpeza');
  }
});

test('as réplicas citam o alvo uma vez, sem artigo antes', () => {
  for (const [tipo, frases] of Object.entries(REPLICAS)) {
    for (const f of frases) {
      const vezes = f.split('{alvo}').length - 1;
      assert.equal(vezes, tipo === 'soltas' ? 0 : 1, f);
      assert.doesNotMatch(f, /(^|\s)(o|a|do|da|no|na|pro|pra|ao|à)\s\{alvo\}/i, f);
    }
  }
});

test('só a réplica que cita leva um trecho do que o outro disse', () => {
  for (const [tipo, frases] of Object.entries(REPLICAS)) {
    for (const f of frases)
      assert.equal(f.split('{trecho}').length - 1, tipo === 'citar' ? 1 : 0, f);
  }
});

test('há perguntas inéditas para uma noite de partidas na mesma sala', () => {
  const maisLonga = Math.max(...OPCOES.rodadas);
  assert.ok(TEMAS.length >= maisLonga * 10);
});

test('o vocabulário do autocomplete não se repete', () => {
  semRepetir([...ABERTURAS, ...EMENDAS, ...PALAVRAS], 'léxico');
});

test('há criaturas para a mesa mais cheia, e se faltassem isso seria dito', () => {
  const mesa = (quantos: number) => Array.from({ length: quantos }, (_, i) => `p${i}`);
  const sortear = (quantos: number) => sortearMapa('p0', mesa(quantos), sorteioComSemente(1));
  // Uma sala lotada, com as duas IAs.
  const { ordem } = sortear(MAX_HUMANOS + 2);
  assert.equal(new Set(ordem).size, MAX_HUMANOS + 1);
  assert.throws(() => sortear(CRIATURAS.length + 2), /Há 14 identidades para 15 jogadores/);
});

test('nenhum nome de criatura é começo de outro', () => {
  const nomes = CRIATURAS.map((c) => semAcento(nomeDa(c)));
  for (const a of nomes) {
    for (const b of nomes) assert.ok(a === b || !b.startsWith(a), `${a} ${b}`);
  }
});
