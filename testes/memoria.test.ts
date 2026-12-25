import assert from 'node:assert/strict';
import test from 'node:test';
import { Partida } from '../jogo/partida.ts';
import { pedirElenco, pedirMensagem, pedirVoto } from '../jogo/prompt.ts';
import { CONFIG_PADRAO } from '../jogo/regras.ts';
import { RelogioFalso } from '../jogo/relogio.ts';
import { sorteioComSemente } from '../jogo/sorteio.ts';
import {
  cerebroFixo,
  existe,
  humano,
  semDefeito,
  simulado,
  textoDe,
  tokenizador,
} from './apoio.ts';
import type { Config, ContextoDoElenco, Elenco } from '../jogo/tipos.ts';

/** Três pessoas, dois simulados e uma IA que guarda tudo o que lhe contam. */
function montar({
  config = {},
  elenco,
  semente = 4,
}: { config?: Partial<Config>; elenco?: Elenco; semente?: number } = {}) {
  const relogio = new RelogioFalso();
  const daIa = cerebroFixo({ mensagem: 'fala da IA', plano: 'alguém com preguiça' });
  const dosSimulados = cerebroFixo({ mensagem: 'fala de simulado' });
  const partida = new Partida({
    jogadores: [
      ...['ana', 'beto', 'caio'].map((id) => humano(id)),
      simulado('bot-1'),
      simulado('bot-2'),
    ],
    config: { ...CONFIG_PADRAO, rodadas: 3, falas: 1, ...config },
    relogio,
    sorteio: sorteioComSemente(semente),
    tokenizador,
    cerebroDe: (p) => (p.tipo === 'ia' ? daIa : dosSimulados),
    elenco,
    aoMudar: () => {},
    aoPublicar: () => {},
    aoFalhar: semDefeito,
  });
  /** Joga até a rodada pedida começar, com todas as pessoas escrevendo e votando. */
  const ate = async (rodada: number) => {
    while (partida.fase !== 'fim' && partida.vistaDe('ana').rodada < rodada) {
      const numero = partida.vistaDe('ana').rodada;
      await relogio.ate(() => partida.fase === 'escrita');
      for (const id of ['ana', 'beto', 'caio']) partida.terminar(id, `${id} na rodada ${numero}`);
      await relogio.ate(() => partida.fase === 'votacao');
      for (const id of ['ana', 'beto', 'caio']) partida.votar(id, partida.vistaDe(id).outros[0]);
      await relogio.ate(() => partida.fase !== 'votacao');
      await relogio.ate(() => ['abertura', 'fim'].includes(partida.fase));
    }
  };
  return { partida, relogio, daIa, ate };
}

test('cada pessoa guarda as rodadas com os nomes que viu, e sabe quais mensagens eram da IA', async () => {
  const m = montar();
  m.partida.iniciar();
  assert.deepEqual(m.partida.passadasDe('ana'), []);
  await m.ate(3);
  const deAna = m.partida.passadasDe('ana');
  assert.deepEqual(
    deAna.map((r) => r.numero),
    [1, 2],
  );
  for (const r of deAna) {
    const [fala] = r.falas;
    assert.equal(fala.length, 6);
    const minha = existe(fala.at(-1));
    assert.equal(minha.autor, 'voce');
    assert.equal(textoDe(minha), `ana na rodada ${r.numero}`);
    assert.equal(r.todasReveladas, true);
    assert.equal(textoDe(existe(fala.find((f) => r.ias.includes(f.autor)))), 'fala da IA');
    assert.notEqual(r.voto, null);
    assert.equal(r.recebidos.length, 6);
  }
  assert.doesNotMatch(JSON.stringify(deAna), /Pessoa|"beto"|"ia-1"|bot-/);
});

test('os nomes não atravessam as rodadas: a memória não entrega quem é quem', async () => {
  let repetidos = 0;
  for (let semente = 1; semente <= 10; semente++) {
    const m = montar({ semente });
    m.partida.iniciar();
    await m.ate(3);
    const nomeDeBeto = (quem: string, r: number) => {
      const [fala] = m.partida.passadasDe(quem)[r].falas;
      return existe(fala.find((f) => textoDe(f).startsWith('beto'))).autor;
    };
    const vistos = [nomeDeBeto('ana', 0), nomeDeBeto('ana', 1), nomeDeBeto('caio', 0)];
    if (new Set(vistos).size < 3) repetidos += 1;
    assert.equal(nomeDeBeto('beto', 0), 'voce');
  }
  // Num sorteio, uma coincidência ou outra é normal. Com nomes fixos, seriam dez.
  assert.ok(repetidos <= 5, `${repetidos} de 10`);
});

test('na eliminação a memória só conta quem era IA depois que a sala a acha', async () => {
  const m = montar({ config: { modo: 'eliminacao', rodadas: 5 } });
  m.partida.iniciar();
  await m.relogio.ate(() => m.partida.fase === 'votacao');
  for (const id of ['ana', 'beto', 'caio']) {
    const v = m.partida.vistaDe(id);
    m.partida.votar(id, existe(v.falas[0].find((f) => textoDe(f) === 'fala de simulado')).autor);
  }
  await m.relogio.ate(() => m.partida.vistaDe('ana').rodada === 2);
  const [primeira] = m.partida.passadasDe('ana');
  assert.deepEqual([primeira.ias, primeira.todasReveladas], [[], false]);
});

test('quem chega no meio só lembra do que estava lá para ver', async () => {
  const m = montar();
  m.partida.iniciar();
  await m.ate(2);
  m.partida.assistir('davi');
  assert.deepEqual(m.partida.passadasDe('davi'), []);
  await m.ate(3);
  assert.deepEqual(
    m.partida.passadasDe('davi').map((r) => r.numero),
    [2],
  );
});

test('a IA recebe a memória como a viu, com o plano que fez, e o passado não muda de texto', async () => {
  const m = montar();
  m.partida.iniciar();
  await m.ate(3);
  const naSegunda = existe(m.daIa.contextos.find((c) => c.rodada === 2));
  const naTerceira = existe(m.daIa.contextos.find((c) => c.rodada === 3));
  assert.deepEqual(
    naTerceira.anteriores.map((r) => r.numero),
    [1, 2],
  );
  assert.deepEqual(naTerceira.anteriores[0].ias, ['voce']);
  assert.equal(naTerceira.anteriores[0].plano, 'alguém com preguiça');
  assert.doesNotMatch(JSON.stringify(naTerceira), /Pessoa|"ana"|ia-1|bot-1/);

  const antes = pedirMensagem(naSegunda);
  const depois = pedirMensagem(naTerceira);
  // Só assim a API reaproveita o que já leu: o começo é igual, letra por letra.
  assert.equal(depois.sistema, antes.sistema);
  assert.equal(depois.memoria[0], antes.memoria[0]);
  assert.equal(depois.memoria.length, 2);
  assert.match(depois.memoria[0], /a IA era você/);
  assert.match(depois.memoria[0], /O seu plano era: alguém com preguiça/);
  assert.match(depois.memoria[0], /ana na rodada 1/);
  assert.doesNotMatch(depois.agora, /ana na rodada/);
  assert.deepEqual(pedirVoto(naTerceira).memoria, depois.memoria);
});

test('o elenco escreve por todos os simulados numa chamada, e cada menção chega com o nome certo', async () => {
  const pedidos: ContextoDoElenco[] = [];
  const elenco: Elenco = {
    async escrever(ctx) {
      pedidos.push(ctx);
      const [um, dois] = ctx.personagens;
      return new Map([
        [
          um.identidade,
          {
            mensagem: `acho que é @${dois.nome} e não @${um.nome}`,
            incompleta: false,
            origem: 'elenco',
          },
        ],
        [dois.identidade, { mensagem: 'eu não', incompleta: false, origem: 'elenco' }],
      ]);
    },
  };
  const m = montar({ elenco });
  m.partida.iniciar();
  await m.ate(2);
  await m.relogio.ate(() => m.partida.fase === 'escrita');
  assert.equal(pedidos.length, 2, 'uma chamada por fala, e não uma por simulado');
  const [r] = m.partida.historico;
  const [um, dois] = ['bot-1', 'bot-2'].map((id) => existe(r.falas[0].find((f) => f.autor === id)));
  // Quem fala de si mesmo não se chama pelo nome: ninguém sabe o próprio.
  assert.deepEqual(um.trechos, [
    { texto: 'acho que é ' },
    { mencao: 'bot-2' },
    { texto: ' e não eu' },
  ]);
  assert.equal(dois.texto, 'eu não');
  assert.deepEqual([um.origem, dois.origem], ['elenco', 'elenco']);
  // Na segunda rodada ele sabe quais mensagens eram de quais personagens.
  const lembradas = pedidos[1].anteriores[0].falas[0];
  assert.deepEqual(new Set(lembradas.map((f) => f.personagem).filter(Boolean)), new Set([1, 2]));
  assert.match(pedirElenco(pedidos[1]).agora, /Os seus personagens:\n1\. /);
});

test('sem o elenco, ou com um personagem esquecido, cada simulado usa as próprias frases', async () => {
  const falhou = montar({ elenco: { escrever: async () => Promise.reject(new Error('caiu')) } });
  falhou.partida.iniciar();
  await falhou.ate(2);
  const textos = falhou.partida.historico[0].falas[0]
    .filter((f) => f.autor.startsWith('bot'))
    .map((f) => f.texto);
  assert.deepEqual(textos, ['fala de simulado', 'fala de simulado']);
});
