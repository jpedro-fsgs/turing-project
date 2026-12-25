import assert from 'node:assert/strict';
import test from 'node:test';
import { montarFim } from '../jogo/placar.ts';
import { pontuarRodada } from '../jogo/pontuacao.ts';
import { FAIXA_ACERTO, PONTOS, pontosPorAcerto } from '../jogo/regras.ts';
import { existe, humano, simulado } from './apoio.ts';
import type { MotivoFim, Participante, ResultadoRodada } from '../jogo/tipos.ts';

const IA: Participante = { id: 'ia-1', nome: 'IA', tipo: 'ia', presente: true };
const IA2: Participante = { id: 'ia-2', nome: 'IA 2', tipo: 'ia', presente: true };

/** Uma rodada em que cada um votou em quem o objeto diz, sem mensagens. */
function rodada(
  numero: number,
  participantes: Participante[],
  votos: Record<string, string>,
  extra: Partial<ResultadoRodada> = {},
): ResultadoRodada {
  const escritores = participantes.map((p) => p.id);
  const ias = participantes.filter((p) => p.tipo === 'ia').map((p) => p.id);
  const mapa = new Map(Object.entries(votos));
  const { pontos, recebidos } = pontuarRodada({
    escritores,
    votantes: escritores,
    ias: new Set(ias),
    votos: mapa,
  });
  return {
    numero,
    tema: null,
    escritores,
    ias,
    banco: [],
    eliminado: null,
    poupada: null,
    falas: [],
    mapas: new Map(),
    planos: new Map(),
    interrompida: false,
    votantes: escritores,
    votos: mapa,
    recebidos,
    pontos,
    ...extra,
  };
}
const fimPara = (
  participantes: Participante[],
  rodadas: ResultadoRodada[],
  quem = 'ana',
  motivo: MotivoFim = 'rodadas',
) => montarFim(participantes, rodadas, motivo, quem);

const SALA = [humano('ana', 'Ana'), humano('beto', 'Beto'), humano('caio', 'Caio'), IA];

test('achar a IA e passar por ela valem o mesmo, em qualquer mesa', () => {
  assert.deepEqual([4, 6, 7, 9, 10, 11].map(pontosPorAcerto), [3, 3, 4, 4, 5, 5]);
  assert.deepEqual(FAIXA_ACERTO, [3, 5]);
  for (const mesa of [4, 7, 11]) {
    const ids = Array.from({ length: mesa - 1 }, (_, i) => `p${i}`);
    const escritores = [...ids, 'ia-1'];
    // Todo mundo vota em p0, menos p0, que acha a IA.
    const votos = new Map(ids.map((id) => [id, id === 'p0' ? 'ia-1' : 'p0']));
    const { pontos } = pontuarRodada({
      escritores,
      votantes: escritores,
      ias: new Set(['ia-1']),
      votos,
    });
    const p0 = existe(pontos.get('p0'));
    const teto = pontosPorAcerto(mesa);
    assert.equal(p0.acerto, teto);
    assert.equal(p0.votosRecebidos, Math.min(teto, mesa - 2));
    assert.equal(existe(pontos.get('ia-1')).total, (mesa - 2) * PONTOS.enganado);
  }
});

test('a sala leva quando a maioria dos votos das pessoas foi na IA', () => {
  const fim = fimPara(SALA, [
    rodada(1, SALA, { ana: 'ia-1', beto: 'ia-1', caio: 'ana', 'ia-1': 'beto' }),
    rodada(2, SALA, { ana: 'ia-1', beto: 'caio', caio: 'ia-1', 'ia-1': 'beto' }),
  ]);
  assert.deepEqual([fim.veredito, fim.votosNaIa, fim.votosPossiveis], ['sala', 4, 6]);
  assert.deepEqual(fim.impostores, []);
});

test('quem recebeu mais votos que a própria IA passou por ela, e o fim diz quem foi', () => {
  const rodadas = [
    rodada(1, SALA, { ana: 'ia-1', beto: 'ana', caio: 'ana', 'ia-1': 'beto' }),
    rodada(2, SALA, { ana: 'beto', beto: 'ana', caio: 'ia-1', 'ia-1': 'ana' }),
  ];
  const deAna = fimPara(SALA, rodadas);
  assert.equal(deAna.veredito, 'impostor');
  assert.deepEqual(deAna.impostores, [{ nome: 'Ana', voce: true }]);
  assert.deepEqual(deAna.voce, {
    rodadas: 2,
    achou: 1,
    votos: 4,
    escreveu: 2,
    confundida: 2,
    // O voto da IA vale ponto, mas não prova nada: ela sabe quem é a IA.
    outrosNela: 3,
    outrosNaIa: 1,
    daIa: 1,
    saiuNa: null,
  });
  assert.deepEqual(fimPara(SALA, rodadas, 'beto').impostores, [{ nome: 'Ana', voce: false }]);
});

test('se ninguém achou a IA nem passou por ela, foi ela quem enganou a sala', () => {
  const rodadas = [rodada(1, SALA, { ana: 'ia-1', beto: 'caio', caio: 'beto', 'ia-1': 'ana' })];
  const fim = fimPara(SALA, rodadas, 'beto');
  assert.deepEqual([fim.veredito, fim.impostores], ['ia', []]);
  // Um a um não é passar por ela.
  const voce = existe(fim.voce);
  assert.deepEqual([voce.outrosNela, voce.outrosNaIa], [1, 1]);
});

test('no treino, os dois resultados saem do que você fez e do que votaram em você', () => {
  const treino = [humano('ana', 'Ana'), simulado('b1'), simulado('b2'), simulado('b3'), IA];
  const fim = fimPara(treino, [
    rodada(1, treino, { ana: 'ia-1', b1: 'ana', b2: 'ana', b3: 'ia-1', 'ia-1': 'b1' }),
    rodada(2, treino, { ana: 'ia-1', b1: 'ana', b2: 'b3', b3: 'b1', 'ia-1': 'b1' }),
  ]);
  assert.equal(fim.pessoas, 1);
  // Os simulados não contam como sala: o voto deles não faz a sala achar nem errar.
  assert.deepEqual([fim.votosNaIa, fim.votosPossiveis, fim.veredito], [2, 2, 'sala']);
  assert.deepEqual(fim.impostores, [{ nome: 'Ana', voce: true }]);
  const { achou, rodadas, outrosNela, outrosNaIa } = existe(fim.voce);
  assert.deepEqual([achou, rodadas, outrosNela, outrosNaIa], [2, 2, 3, 1]);
});

test('com duas IAs, passar por uma é passar pela mais votada das duas', () => {
  const sala = [...SALA, IA2];
  const contaDe = (quem: string, votos: Record<string, string>) =>
    existe(fimPara(sala, [rodada(1, sala, votos)], quem).voce);
  const dividida = contaDe('ana', { beto: 'ana', caio: 'ana', ana: 'ia-2' });
  assert.deepEqual([dividida.outrosNela, dividida.outrosNaIa], [2, 0]);
  const deBeto = contaDe('beto', { ana: 'ia-1', caio: 'ia-2' });
  assert.equal(deBeto.outrosNaIa, 1, 'um voto em cada IA não vira dois');
});

test('a eliminação decide pelo motivo, e ainda conta quem passou pela IA', () => {
  const primeira = rodada(1, SALA, { ana: 'ia-1', beto: 'ana', caio: 'ana' }, { eliminado: 'ana' });
  const venceu = fimPara(SALA, [primeira], 'ana', 'ia-venceu');
  assert.equal(venceu.veredito, 'ia');
  assert.equal(existe(venceu.voce).saiuNa, 1);
  assert.deepEqual(venceu.impostores, [{ nome: 'Ana', voce: true }]);
  assert.equal(fimPara(SALA, [primeira], 'ana', 'ia-fora').veredito, 'sala');
});

test('empate no placar divide a posição, e a rodada interrompida não pontua', () => {
  const cortada = { ...rodada(2, SALA, {}), interrompida: true, votantes: SALA.map((p) => p.id) };
  const fim = fimPara(SALA, [
    rodada(1, SALA, { ana: 'ia-1', beto: 'ia-1', caio: 'beto', 'ia-1': 'ana' }),
    cortada,
  ]);
  assert.deepEqual(
    fim.placar.map((l) => [l.nome, l.posicao, l.pontos]),
    [
      ['Ana', 1, 4],
      ['Beto', 1, 4],
      ['Caio', 3, 0],
    ],
  );
  assert.equal(existe(fim.voce).rodadas, 1);
  assert.equal(fimPara(SALA, [cortada]).veredito, null);
});
