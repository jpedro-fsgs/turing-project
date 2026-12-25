import assert from 'node:assert/strict';
import test from 'node:test';
import {
  contarEscrita,
  contarMesa,
  contarPassada,
  contarRevelacao,
  contarRodada,
  contarVoto,
  explicarPontos,
} from '../app/rodada.ts';
import { CONFIG_PADRAO } from '../jogo/regras.ts';
import type {
  Config,
  Fase,
  Rascunho,
  Revelacao,
  RodadaAberta,
  RodadaPassada,
} from '../jogo/tipos.ts';

const regras = (mudanca: Partial<Config> = {}): Config => ({ ...CONFIG_PADRAO, ...mudanca });

const revelacao = (mudanca: Partial<Revelacao> = {}): Revelacao => ({
  modo: 'classico',
  ias: ['raposa'],
  recebidos: [],
  acertou: null,
  pontos: { acerto: 0, votosRecebidos: 0, enganados: 0, total: 0 },
  eliminado: null,
  eliminadoEraIa: false,
  poupada: null,
  empate: false,
  continuou: false,
  ...mudanca,
});

test('a conta da rodada só promete o fim onde ele é certo, e diz se a IA tem outra vida', () => {
  const contar = (config: Partial<Config>, vidas = 0) =>
    contarRodada({ rodada: 2, config: regras(config), vidas });
  assert.equal(contar({}), 'Rodada 2 de 5');
  assert.equal(
    contar({ modo: 'eliminacao' }, 1),
    'Rodada 2, no máximo 5. A IA ainda tem uma vida extra',
  );
  assert.equal(
    contar({ modo: 'eliminacao' }),
    'Rodada 2, no máximo 5. A IA já gastou a vida extra',
  );
  assert.equal(contar({ modo: 'eliminacao', ias: 2 }), 'Rodada 2, no máximo 5');
});

test('quem escreve sabe a cada passo em que pé está a mensagem', () => {
  const contar = (fase: Fase, r: Partial<Rascunho> = {}, fala = 1) =>
    contarEscrita(
      { fase, fala, config: regras() },
      {
        texto: 'uma frase com seis palavras inteiras',
        publicado: 0,
        marcas: [],
        pronta: false,
        cortada: false,
        encerrada: false,
        ...r,
      },
    );
  assert.deepEqual(contar('abertura'), ['neutra', 'A escrita abre em instantes']);
  assert.deepEqual(contar('escrita'), ['neutra', 'O stream começa em']);
  assert.deepEqual(contar('escrita', { pronta: true }), [
    'certa',
    'Terminada. Se mudar algo, termine de novo',
  ]);
  assert.deepEqual(contar('stream'), ['neutra', '5 palavras à frente do stream']);
  assert.deepEqual(contar('stream', { publicado: 'uma frase com seis'.length }), [
    'aviso',
    'O stream está a uma palavra de você',
  ]);
  assert.deepEqual(contar('stream', { publicado: 'uma frase com seis palavras'.length }), [
    'aviso',
    'O stream chegou: termine a mensagem',
  ]);
  assert.deepEqual(contar('stream', { pronta: true }), [
    'certa',
    'Terminada, o stream vai até o fim',
  ]);
  assert.deepEqual(contar('stream', { publicado: 36, encerrada: true }), [
    'certa',
    'Sua mensagem saiu inteira',
  ]);
  assert.deepEqual(contar('stream', { texto: '', encerrada: true }), [
    'neutra',
    'Você ficou em silêncio nesta fala',
  ]);
  const cortada = ['perigo', 'O stream alcançou você e a mensagem saiu cortada'];
  assert.deepEqual(contar('stream', { cortada: true, encerrada: true }), cortada);
  assert.deepEqual(contar('leitura', { cortada: true, encerrada: true }), cortada);
  assert.deepEqual(contar('leitura'), ['neutra', 'A próxima fala abre em instantes']);
  assert.deepEqual(contar('leitura', {}, 2), ['neutra', 'A votação abre em instantes']);
});

test('o título da revelação diz quem era a IA, ou por que ainda não diz', () => {
  const contar = (r: Partial<Revelacao>, config: Partial<Config> = {}) =>
    contarRevelacao({ config: regras(config) }, revelacao(r));
  assert.equal(contar({}), 'Raposa era a IA');
  assert.equal(contar({ ias: ['raposa', 'voce'] }), 'Raposa e Você eram as IAs');
  assert.equal(contar({ ias: [] }), 'Só tinha gente nesta rodada');

  const naEliminacao = (r: Partial<Revelacao>, ias: Config['ias'] = 1) =>
    contar({ modo: 'eliminacao', ias: null, ...r }, { modo: 'eliminacao', ias });
  assert.equal(naEliminacao({ poupada: 'raposa' }), 'Raposa era a IA, e gastou a vida extra');
  assert.equal(naEliminacao({ eliminado: 'voce' }), 'A sala achou que a IA era você');
  assert.equal(naEliminacao({ eliminado: 'raposa' }), 'Raposa saiu, e era gente');
  const eraIa = { eliminado: 'raposa', eliminadoEraIa: true } as const;
  assert.equal(naEliminacao(eraIa), 'Raposa saiu, e era a IA');
  assert.equal(naEliminacao(eraIa, 2), 'Raposa saiu, e era uma das IAs');
  assert.equal(naEliminacao({ empate: true }), 'Deu empate e ninguém saiu');
  assert.equal(naEliminacao({}), 'Ninguém votou e ninguém saiu');
});

test('os pontos da rodada contam os dois objetivos: achar a IA e passar por ela', () => {
  const contar = (
    acertou: boolean | null,
    votos: number | null,
    ias: Revelacao['ias'] = ['raposa'],
  ) =>
    explicarPontos(
      revelacao({
        acertou,
        ias,
        pontos: {
          acerto: acertou ? 3 : 0,
          votosRecebidos: Math.min(votos ?? 0, 3),
          enganados: 0,
          total: (acertou ? 3 : 0) + Math.min(votos ?? 0, 3),
        },
        recebidos: [
          { autor: 'raposa', votos: 1 },
          ...(votos === null ? [] : [{ autor: 'voce' as const, votos }]),
        ],
      }),
    );
  assert.equal(contar(true, 0), 'Você achou a IA (+3), e ninguém achou que a IA era você');
  assert.equal(contar(true, 1), 'Você achou a IA (+3) e levou 1 voto no lugar dela (+1)');
  assert.equal(contar(false, 4), 'Você não achou a IA e levou 4 votos no lugar dela (+3)');
  assert.equal(contar(null, 0), 'Você não votou, e ninguém achou que a IA era você');
  // Quem só votou não tinha como levar voto.
  assert.equal(contar(true, null), 'Você achou a IA (+3)');
  const duas = ['raposa', 'coruja'] as const;
  assert.equal(
    contar(true, 2, [...duas]),
    'Você achou uma IA (+3) e levou 2 votos no lugar delas (+2)',
  );
  assert.equal(contar(false, null, [...duas]), 'Você não achou uma IA');
  assert.equal(contar(true, 1, []), 'Você viu que só tinha gente (+3) e levou 1 voto (+1)');
  assert.equal(contar(false, null, []), 'Você viu IA onde não tinha');
});

test('na eliminação os pontos esperam o fim, e a tela diz o que muda na mesa', () => {
  const contar = (r: Partial<Revelacao>) => explicarPontos(revelacao({ pontos: null, ...r }));
  assert.equal(
    contar({ poupada: 'raposa' }),
    'Ela continua na mesa, com outro nome. Achem de novo para vencer',
  );
  assert.equal(contar({ eliminado: 'voce' }), 'Você sai da mesa, e continua lendo e votando');
  assert.equal(contar({}), 'Dizer agora quem acertou entregaria a IA');
});

test('a rodada passada lembra quem era a IA e em quem a pessoa votou', () => {
  const contar = (r: Partial<RodadaPassada>) =>
    contarPassada({
      numero: 1,
      pergunta: null,
      falas: [],
      ias: ['raposa'],
      todasReveladas: true,
      recebidos: [],
      voto: null,
      eliminado: null,
      ...r,
    });
  assert.equal(contar({}), 'Raposa era a IA. Você não votou.');
  assert.equal(contar({ voto: 'coruja' }), 'Raposa era a IA. Você votou em Coruja.');
  assert.equal(
    contar({ ias: [], voto: 'nenhuma' }),
    'Só tinha gente na mesa. Você disse que não tinha IA.',
  );
  assert.equal(
    contar({ ias: ['raposa', 'coruja'], voto: 'raposa' }),
    'Raposa e Coruja eram as IAs. Você votou em Raposa.',
  );
  const escondida = { ias: [], todasReveladas: false };
  assert.equal(
    contar({ ...escondida, eliminado: 'coruja', voto: 'coruja' }),
    'O jogo ainda não contou quem era a IA. Coruja saiu, e era gente. Você votou em Coruja.',
  );
  assert.equal(
    contar({ ...escondida, eliminado: 'voce' }),
    'O jogo ainda não contou quem era a IA. A sala tirou você, achando que era ela. Você não votou.',
  );
  // A IA que saiu já foi contada: não se repete.
  assert.equal(contar({ eliminado: 'raposa' }), 'Raposa era a IA. Você não votou.');
});

test('no fim, cada rodada conta o que teve de diferente e quem votou em quem', () => {
  const rodada = (mudanca: Partial<RodadaAberta> = {}): RodadaAberta => ({
    numero: 1,
    pergunta: null,
    interrompida: false,
    ias: ['IA'],
    banco: [],
    eliminado: null,
    poupada: null,
    falas: [],
    votos: [],
    ...mudanca,
  });
  assert.equal(contarMesa(rodada()), '');
  assert.equal(contarMesa(rodada({ ias: [] })), 'Só tinha gente na mesa.');
  assert.equal(contarMesa(rodada({ banco: ['Ana'] })), 'Ana deu lugar à IA.');
  assert.equal(
    contarMesa(rodada({ banco: ['Ana', 'Beto'], eliminado: 'Caio' })),
    'Ana e Beto deram lugar à IA. Caio saiu na votação.',
  );
  assert.equal(contarMesa(rodada({ poupada: 'IA' })), 'IA foi achada, e gastou a vida extra.');
  assert.equal(
    contarMesa(rodada({ interrompida: true })),
    'A partida foi encerrada aqui, antes da votação.',
  );
  const voto = (em: string | null) =>
    contarVoto(rodada(), { de: 'Ana', tipo: 'humano', em, certo: false });
  assert.equal(voto('IA'), 'votou na IA');
  assert.equal(voto('Beto'), 'votou em Beto');
  assert.equal(voto('Nenhuma IA'), 'disse que não tinha IA');
  assert.equal(voto(null), 'não votou');
});
