import assert from 'node:assert/strict';
import test from 'node:test';
import { Partida } from '../jogo/partida.ts';
import { CONFIG_PADRAO, TEMPOS, tempoEscrita } from '../jogo/regras.ts';
import { RelogioFalso } from '../jogo/relogio.ts';
import { sorteioComSemente } from '../jogo/sorteio.ts';
import {
  cerebroFixo,
  criatura,
  existe,
  humano,
  semDefeito,
  simulado,
  textoDe,
  tokenizador,
} from './apoio.ts';
import type {
  Cerebro,
  Config,
  Contexto,
  Escolha,
  Fase,
  Participante,
  Publicacao,
  RespostaTexto,
} from '../jogo/tipos.ts';

function montar({
  config = {},
  jogadores = ['a', 'b', 'c'].map((id) => humano(id)),
  cerebro = cerebroFixo(),
  semente = 1,
  relogio = new RelogioFalso(),
}: {
  config?: Partial<Config>;
  jogadores?: Participante[];
  cerebro?: Cerebro;
  semente?: number;
  relogio?: RelogioFalso;
} = {}) {
  const lotes: Publicacao[][] = [];
  const partida = new Partida({
    jogadores,
    config: { ...CONFIG_PADRAO, rodadas: 3, falas: 1, ...config },
    relogio,
    sorteio: sorteioComSemente(semente),
    tokenizador,
    cerebroDe: () => cerebro,
    aoMudar: () => {},
    aoPublicar: (lote) => lotes.push(lote),
    aoFalhar: semDefeito,
  });
  return { partida, relogio, lotes };
}
type Montagem = ReturnType<typeof montar>;

const fase = (m: Montagem, nome: Fase) => m.relogio.ate(() => m.partida.fase === nome);
/** A identidade com que `id` vê a IA: o único autor que nenhum humano assume. */
function iaPara(partida: Partida, id: string, humanos: string[]) {
  const mensagens = (quem: string) => existe(partida.vistaDe(quem).falas.at(-1));
  const deGente = new Set(humanos.map((h) => textoDe(existe(mensagens(h).at(-1)))));
  const dela = mensagens(id).find((f) => f.autor !== 'voce' && !deGente.has(textoDe(f)));
  return existe(dela).autor;
}

async function escreverTodos(m: Montagem, humanos: string[], sufixo = '') {
  await fase(m, 'escrita');
  for (const id of humanos) assert.ok(m.partida.terminar(id, `mensagem de ${id}${sufixo}`));
}

/** O nome com que `id` vê quem escreveu este texto. Ninguém sabe o nome de ninguém. */
function autorDe(m: Montagem, id: string, texto: string) {
  const dita = m.partida.vistaDe(id).falas[0].find((f) => textoDe(f).startsWith(texto));
  return existe(dita, `${id} não viu "${texto}"`).autor;
}

const votarEm = (m: Montagem, eleitor: string, texto: string) =>
  m.partida.votar(eleitor, autorDe(m, eleitor, texto));

test('uma rodada passa por todas as fases, na ordem', async () => {
  const m = montar();
  m.partida.iniciar();
  assert.equal(m.partida.fase, 'abertura');
  const vistas: Fase[] = [];
  while (vistas.at(-1) !== 'abertura') {
    const antes = m.partida.fase;
    await m.relogio.ate(() => m.partida.fase !== antes);
    vistas.push(m.partida.vistaDe('a').fase);
  }
  assert.deepEqual(vistas, ['escrita', 'stream', 'leitura', 'votacao', 'revelacao', 'abertura']);
  assert.equal(m.partida.vistaDe('a').rodada, 2);
  m.partida.parar();
  assert.equal(m.relogio.pendentes, 0);
});

test('o tempo de escrita é o do ritmo quando alguém não termina', async () => {
  const m = montar();
  m.partida.iniciar();
  await fase(m, 'escrita');
  const inicio = m.relogio.agora();
  m.partida.terminar('a', 'pronto');
  m.partida.escrever('b', 'ainda escrevendo');
  await fase(m, 'stream');
  assert.equal(m.relogio.agora() - inicio, tempoEscrita(CONFIG_PADRAO, 0, 4));
});

test('quando todos os humanos terminam o stream começa antes', async () => {
  const m = montar();
  m.partida.iniciar();
  await escreverTodos(m, ['a', 'b', 'c']);
  const inicio = m.relogio.agora();
  await fase(m, 'stream');
  assert.equal(m.relogio.agora() - inicio, TEMPOS.adiantar);
});

test('quem é alcançado por último ainda vê, na leitura, que foi cortado', async () => {
  const m = montar();
  m.partida.iniciar();
  await fase(m, 'escrita');
  const texto = 'esta é de longe a mensagem mais comprida da rodada inteira e nunca termin';
  m.partida.escrever('a', texto);
  await fase(m, 'leitura');
  const rascunho = existe(m.partida.vistaDe('a').rascunho);
  assert.deepEqual([rascunho.texto, rascunho.cortada], [texto, true]);
  assert.equal(m.partida.escrever('a', `${texto}ou`), false);
  await fase(m, 'escrita');
  assert.equal(m.partida.vistaDe('a').rascunho?.texto, '');
  await fase(m, 'votacao');
  assert.equal(m.partida.vistaDe('a').rascunho, null);
});

test('editar depois de terminar segura o adiantamento', async () => {
  const m = montar();
  m.partida.iniciar();
  await escreverTodos(m, ['a', 'b', 'c']);
  m.partida.escrever('b', 'mudei de ideia');
  await m.relogio.avancar(TEMPOS.adiantar * 4);
  assert.equal(m.partida.fase, 'escrita');
});

test('se todos os humanos terminaram, o blefe da IA é desfeito', async () => {
  const mensagem = 'esta frase comprida ficaria pela metade se fosse blefe de verdade';
  const m = montar({ cerebro: cerebroFixo({ mensagem, incompleta: true }) });
  m.partida.iniciar();
  await fase(m, 'escrita');
  // Tempo de sobra para a IA parar de digitar no meio.
  await m.relogio.avancar(20_000);
  for (const id of ['a', 'b', 'c']) m.partida.terminar(id, `mensagem de ${id}`);
  await fase(m, 'votacao');
  const textos = m.partida.vistaDe('a').falas[0].map(textoDe);
  assert.ok(textos.includes(mensagem));
});

test('com alguém ainda escrevendo, o blefe sai cortado no meio de uma palavra', async () => {
  const mensagem = 'esta frase comprida fica pela metade porque a inteligência resolveu blefar';
  let faladas = 0;
  for (let semente = 1; semente <= 20; semente++) {
    const m = montar({ semente, cerebro: cerebroFixo({ mensagem, incompleta: true }) });
    m.partida.iniciar();
    await fase(m, 'votacao');
    const dela = m.partida.vistaDe('a').falas[0].find((f) => f.trechos.length > 0);
    // De vez em quando ela se cala, como qualquer pessoa.
    if (!dela) continue;
    faladas += 1;
    const texto = textoDe(dela);
    assert.ok(mensagem.startsWith(texto) && texto.length < mensagem.length, texto);
    assert.match(mensagem[texto.length], /\p{L}/u);
    assert.match(texto.slice(-1), /\p{L}/u);
  }
  assert.ok(faladas >= 14, `falou em ${faladas} de 20`);
});

test('cada observador vê identidades próprias, e elas mudam a cada rodada', async () => {
  const humanos = ['a', 'b', 'c', 'd', 'e', 'f'];
  const m = montar({ jogadores: humanos.map((id) => humano(id)) });
  m.partida.iniciar();
  const mapas: string[] = [];
  for (let rodada = 1; rodada <= 3; rodada++) {
    await escreverTodos(m, humanos, ` na ${rodada}`);
    await fase(m, 'votacao');
    for (const id of humanos) {
      const vista = m.partida.vistaDe(id);
      if (id !== 'f') mapas.push(autorDe(m, id, 'mensagem de f'));
      assert.equal(new Set(vista.outros).size, 6);
      assert.equal(vista.falas[0].at(-1)?.autor, 'voce');
    }
    await fase(m, rodada < 3 ? 'abertura' : 'fim');
  }
  // Quinze pares (observador, rodada): a mesma pessoa não pode ter cara fixa.
  assert.ok(new Set(mapas).size >= 6, mapas.join(' '));
});

test('a menção chega a cada um com o nome que ele usa', async () => {
  const m = montar({ config: { falas: 2 } });
  m.partida.iniciar();
  await escreverTodos(m, ['a', 'b', 'c']);
  await m.relogio.ate(() => m.partida.vistaDe('a').fala === 2 && m.partida.fase === 'escrita');
  const b = autorDe(m, 'a', 'mensagem de b');
  m.partida.terminar('a', `concordo com @${b} demais`);
  await fase(m, 'votacao');
  const lida = (id: string) => {
    const [, segunda] = m.partida.vistaDe(id).falas;
    return existe(segunda.find((f) => textoDe(f).startsWith('concordo com '))).trechos[1];
  };
  assert.deepEqual(lida('b'), { mencao: 'voce' });
  assert.deepEqual(lida('c'), { mencao: autorDe(m, 'c', 'mensagem de b') });
  assert.deepEqual(lida('a'), { mencao: b });
});

test('o voto é traduzido de volta e pontua como no rascunho', async () => {
  const m = montar({ cerebro: cerebroFixo({ mensagem: 'sou a IA' }) });
  m.partida.iniciar();
  await escreverTodos(m, ['a', 'b', 'c']);
  await fase(m, 'votacao');
  const humanos = ['a', 'b', 'c'];
  assert.ok(votarEm(m, 'a', 'sou a IA'));
  assert.ok(votarEm(m, 'b', 'mensagem de c'));
  assert.ok(votarEm(m, 'c', 'mensagem de b'));
  assert.equal(m.partida.fase, 'revelacao');
  const r = m.partida.historico[0];
  const votoDaIa = r.votos.get('ia-1');
  const extra = (id: string) => (votoDaIa === id ? 1 : 0);
  assert.equal(r.pontos.get('a')?.total, 3 + extra('a'));
  assert.equal(r.pontos.get('b')?.total, 1 + extra('b'));
  assert.equal(r.pontos.get('c')?.total, 1 + extra('c'));
  // Dois humanos não votaram nela: dois pontos por cada um.
  assert.equal(r.pontos.get('ia-1')?.total, 4);
  const revelacao = existe(m.partida.vistaDe('a').revelacao);
  assert.deepEqual(revelacao.ias, [iaPara(m.partida, 'a', humanos)]);
  assert.equal(revelacao.acertou, true);
});

test('votar em si mesmo, em quem não existe ou fora de hora não vale', async () => {
  const m = montar();
  m.partida.iniciar();
  assert.equal(m.partida.votar('a', m.partida.vistaDe('a').outros[0]), false);
  await fase(m, 'votacao');
  assert.equal(m.partida.votar('a', 'voce'), false);
  assert.equal(m.partida.votar('a', 'b'), false);
  assert.equal(m.partida.votar('a', 'nenhuma'), false);
  assert.equal(m.partida.votar('a', null), false);
  assert.equal(m.partida.vistaDe('a').voto, null);
});

test('a votação espera por quem falta e aceita troca de voto', async () => {
  const m = montar();
  m.partida.iniciar();
  await escreverTodos(m, ['a', 'b', 'c']);
  await fase(m, 'votacao');
  const { outros } = m.partida.vistaDe('a');
  m.partida.votar('a', outros[0]);
  m.partida.votar('a', outros[1]);
  assert.equal(m.partida.vistaDe('a').voto, outros[1]);
  assert.equal(m.partida.vistaDe('b').votaram, 1);
  assert.equal(m.partida.vistaDe('b').votantes, 3);
  await fase(m, 'revelacao');
  assert.equal(m.partida.historico[0].votos.size, 2);
});

test('quem caiu não segura os outros, e não entra na rodada seguinte', async () => {
  const m = montar({ jogadores: ['a', 'b', 'c', 'd'].map((id) => humano(id)) });
  m.partida.iniciar();
  await fase(m, 'escrita');
  for (const id of ['a', 'b', 'c']) m.partida.terminar(id, `mensagem de ${id}`);
  m.partida.definirPresenca('d', false);
  const inicio = m.relogio.agora();
  await fase(m, 'stream');
  assert.equal(m.relogio.agora() - inicio, TEMPOS.adiantar);
  await m.relogio.ate(() => m.partida.vistaDe('a').rodada === 2);
  assert.equal(m.partida.vistaDe('a').outros.length, 3);
  m.partida.definirPresenca('d', true);
  assert.equal(m.partida.vistaDe('d').papel, 'assiste');
  await m.relogio.ate(() => m.partida.vistaDe('a').rodada === 3);
  assert.equal(m.partida.vistaDe('d').papel, 'escreve');
});

test('com menos de dois humanos a partida acaba', async () => {
  const m = montar();
  m.partida.iniciar();
  m.partida.definirPresenca('b', false);
  m.partida.definirPresenca('c', false);
  await fase(m, 'fim');
  assert.equal(m.partida.motivo, 'poucos');
  assert.equal(m.partida.historico.length, 1);
});

test('sugestão gasta o saldo da partida inteira e troca a palavra', async () => {
  const m = montar({ config: { rodadas: 3 } });
  m.partida.iniciar();
  assert.equal(m.partida.saldoDe('a'), 4);
  await fase(m, 'escrita');
  assert.ok(m.partida.usarSugestao('a', 'isso é intrins', 'intrinsecamente'));
  assert.equal(m.partida.rascunhoDe('a')?.texto, 'isso é intrinsecamente ');
  assert.equal(m.partida.saldoDe('a'), 3);
  assert.equal(m.partida.usarSugestao('a', 'isso é intrins', 'banana'), false);
  assert.equal(m.partida.saldoDe('a'), 3);
  for (const _ of [1, 2, 3]) assert.ok(m.partida.usarSugestao('a', 'fund', 'fundamental'));
  assert.equal(m.partida.usarSugestao('a', 'fund', 'fundamental'), false);
  assert.equal(m.partida.saldoDe('b'), 4);
});

test('surpresa: os lugares não mudam, e o banco vota', async () => {
  const humanos = ['a', 'b', 'c', 'd', 'e'];
  const quantas = new Set<number>();
  for (let semente = 1; semente <= 40; semente++) {
    const m = montar({
      semente,
      config: { ias: 'surpresa' },
      jogadores: humanos.map((id) => humano(id)),
    });
    m.partida.iniciar();
    await fase(m, 'votacao');
    const papeis = humanos.map((id) => m.partida.vistaDe(id).papel);
    const banco = papeis.filter((p) => p === 'banco').length;
    for (const id of humanos) {
      const v = m.partida.vistaDe(id);
      assert.equal(v.falas[0].length, 5, 'o número de vozes entregaria o de IAs');
      assert.equal(v.votantes, 5);
      assert.equal(v.podeVotar, true);
      assert.ok(m.partida.votar(id, 'nenhuma'));
    }
    await fase(m, 'revelacao');
    const r = m.partida.historico[0];
    assert.equal(r.ias.length, banco);
    quantas.add(banco);
    for (const id of humanos) assert.equal(r.pontos.get(id)?.acerto, banco === 0 ? 3 : 0);
    assert.equal(m.partida.vistaDe('a').revelacao?.ias?.length, banco);
    m.partida.parar();
    assert.equal(m.relogio.pendentes, 0);
  }
  assert.deepEqual(quantas, new Set([0, 1, 2]));
});

test('surpresa: a demora da rodada é a mesma com ou sem IA', async () => {
  const humanos = ['a', 'b', 'c', 'd', 'e'];
  const demoras = new Map<number, Set<string>>();
  for (let semente = 1; semente <= 30; semente++) {
    // Uma IA lenta: sem o tempo mínimo, a espera por ela contaria que ela está na sala.
    const relogio = new RelogioFalso();
    const devagar = async <T>(resposta: T, ms: number) => {
      await new Promise<void>((ok) => void relogio.depois(ms, ok));
      return resposta;
    };
    const cerebro: Cerebro = {
      escrever: () => devagar({ mensagem: 'demorei', incompleta: false, origem: 'teste' }, 7_000),
      votar: (ctx) => devagar({ voto: ctx.outros[0].identidade }, 6_000),
    };
    const m = montar({
      semente,
      relogio,
      cerebro,
      config: { ias: 'surpresa' },
      jogadores: humanos.map((id) => humano(id)),
    });
    m.partida.iniciar();
    await fase(m, 'escrita');
    const escrita = m.relogio.agora();
    for (const id of humanos) m.partida.terminar(id, `mensagem de ${id}`);
    await fase(m, 'stream');
    const stream = m.relogio.agora();
    await fase(m, 'votacao');
    const votacao = m.relogio.agora();
    for (const id of humanos) m.partida.votar(id, 'nenhuma');
    await fase(m, 'revelacao');
    const { ias } = m.partida.historico[0];
    const demora = `${stream - escrita} ${m.relogio.agora() - votacao}`;
    demoras.set(ias.length, new Set([...(demoras.get(ias.length) ?? []), demora]));
    m.partida.parar();
  }
  assert.equal(demoras.size, 3);
  assert.deepEqual(
    new Set([...demoras.values()].flatMap((d) => [...d])),
    new Set([`${TEMPOS.minimoEscrita} ${TEMPOS.minimoVotacao}`]),
  );
});

test('eliminação: sai o mais votado, e a tela não entrega a IA que fica', async () => {
  const humanos = ['a', 'b', 'c', 'd', 'e'];
  const m = montar({
    config: { modo: 'eliminacao', rodadas: 5 },
    jogadores: humanos.map((id) => humano(id)),
  });
  m.partida.iniciar();
  await escreverTodos(m, humanos);
  await fase(m, 'votacao');
  for (const id of ['a', 'b', 'c', 'd']) votarEm(m, id, 'mensagem de e');
  m.partida.votar('e', m.partida.vistaDe('e').outros[0]);
  assert.equal(m.partida.fase, 'revelacao');
  const { revelacao, pontos } = m.partida.vistaDe('a');
  assert.deepEqual(
    [revelacao?.ias, revelacao?.acertou, revelacao?.pontos, pontos],
    [null, null, null, null],
  );
  assert.equal(revelacao?.eliminadoEraIa, false);
  assert.equal(m.partida.vistaDe('e').revelacao?.eliminado, 'voce');
  await m.relogio.ate(() => m.partida.vistaDe('a').rodada === 2);
  assert.equal(m.partida.vistaDe('e').papel, 'eliminado');
  assert.equal(m.partida.vistaDe('e').outros.length, 5);
  assert.equal(m.partida.vistaDe('a').outros.length, 4);
});

test('eliminação: achada uma vez, a IA continua com nome novo; na segunda, sai', async () => {
  const humanos = ['a', 'b', 'c', 'd', 'e'];
  const m = montar({
    config: { modo: 'eliminacao', rodadas: 5 },
    cerebro: cerebroFixo({ mensagem: 'sou a IA' }),
    jogadores: humanos.map((id) => humano(id)),
  });
  m.partida.iniciar();
  assert.equal(m.partida.vistaDe('a').vidas, 1);
  await escreverTodos(m, humanos);
  await fase(m, 'votacao');
  for (const id of humanos) votarEm(m, id, 'sou a IA');
  assert.equal(m.partida.fase, 'revelacao');
  const { revelacao, vidas } = m.partida.vistaDe('a');
  assert.deepEqual(
    [revelacao?.poupada, revelacao?.eliminado, revelacao?.empate, vidas],
    [autorDe(m, 'a', 'sou a IA'), null, false, 0],
  );
  // Todos ficam sabendo quais mensagens eram dela. É a memória que serve às duas buscas.
  assert.deepEqual(m.partida.passadasDe('b')[0].ias.length, 1);

  await m.relogio.ate(() => m.partida.vistaDe('a').rodada === 2);
  await escreverTodos(m, humanos);
  await fase(m, 'votacao');
  assert.equal(m.partida.vistaDe('a').outros.length, 5);
  for (const id of humanos) votarEm(m, id, 'sou a IA');
  assert.equal(m.partida.historico[1].eliminado, 'ia-1');
  await fase(m, 'fim');
  assert.equal(m.partida.motivo, 'ia-fora');
  const fim = existe(m.partida.vistaDe('a').fim);
  assert.equal(fim.veredito, 'sala');
  assert.deepEqual(
    fim.rodadas.map((r) => [r.poupada, r.eliminado]),
    [
      ['IA', null],
      [null, 'IA'],
    ],
  );
});

test('eliminação com duas IAs: a que é achada sai logo, sem vida extra', async () => {
  const humanos = ['a', 'b', 'c', 'd', 'e'];
  const m = montar({
    config: { modo: 'eliminacao', ias: 2, rodadas: 5 },
    cerebro: cerebroFixo({ mensagem: 'sou a IA' }),
    jogadores: humanos.map((id) => humano(id)),
  });
  m.partida.iniciar();
  assert.equal(m.partida.vistaDe('a').vidas, 0);
  await escreverTodos(m, humanos);
  await fase(m, 'votacao');
  const nomeDe = (eleitor: string, alvo: string) =>
    m.partida.vistaDe(eleitor).outros.find((nome) => m.partida.quemE(eleitor, nome, 1) === alvo);
  for (const id of humanos) m.partida.votar(id, nomeDe(id, 'ia-2'));
  assert.deepEqual(
    [m.partida.historico[0].eliminado, m.partida.historico[0].poupada],
    ['ia-2', null],
  );
  await m.relogio.ate(() => m.partida.vistaDe('a').rodada === 2);
  assert.equal(m.partida.vistaDe('a').outros.length, 5);
});

test('eliminação: o voto de quem já saiu rende ponto, mas não decide', async () => {
  const humanos = ['a', 'b', 'c', 'd', 'e'];
  const m = montar({
    config: { modo: 'eliminacao', rodadas: 5 },
    cerebro: cerebroFixo({ mensagem: 'sou a IA' }),
    jogadores: humanos.map((id) => humano(id)),
  });
  m.partida.iniciar();
  await escreverTodos(m, humanos);
  await fase(m, 'votacao');
  for (const id of ['a', 'b', 'c', 'd']) votarEm(m, id, 'mensagem de e');
  votarEm(m, 'e', 'mensagem de a');
  assert.equal(m.partida.historico[0].eliminado, 'e');
  await m.relogio.ate(() => m.partida.vistaDe('a').rodada === 2);
  await escreverTodos(m, ['a', 'b', 'c', 'd']);
  const antes = m.partida.vistaDe('a');
  m.partida.tirar('e');
  assert.deepEqual(m.partida.vistaDe('a'), antes, 'quem já saiu da mesa não sai de novo');
  await fase(m, 'votacao');
  for (const id of ['a', 'b', 'c', 'e']) votarEm(m, id, 'sou a IA');
  votarEm(m, 'd', 'mensagem de a');
  const r = m.partida.historico[1];
  assert.equal(r.recebidos.get('ia-1'), 3);
  assert.equal(r.pontos.get('e')?.acerto, 3);
  assert.equal(r.poupada, 'ia-1');
});

test('eliminação: a IA vence quando sobra tanto humano quanto IA', async () => {
  const humanos = ['a', 'b', 'c'];
  let alvo = '';
  // A IA vota junto com os outros: sem isso, um empate deixaria todo mundo na mesa.
  const cerebro: Cerebro = {
    ...cerebroFixo(),
    votar: async (ctx) => ({
      voto: criatura(existe(ctx.falas[0].find((f) => f.texto === `mensagem de ${alvo}`)).quem),
    }),
  };
  const m = montar({ cerebro, config: { modo: 'eliminacao', rodadas: 7 } });
  m.partida.iniciar();
  for (alvo of ['c', 'b']) {
    const vivos = humanos.filter((h) => m.partida.vistaDe(h).papel === 'escreve');
    await escreverTodos(m, vivos);
    await fase(m, 'votacao');
    for (const id of vivos) {
      const autor = autorDe(m, id, `mensagem de ${alvo}`);
      m.partida.votar(id, autor === 'voce' ? m.partida.vistaDe(id).outros[0] : autor);
    }
    await m.relogio.ate(() => ['abertura', 'fim'].includes(m.partida.fase));
    assert.equal(m.partida.historico.at(-1)?.eliminado, alvo);
  }
  assert.equal(m.partida.motivo, 'ia-venceu');
});

test('os temas não se repetem na partida, e os já vistos ficam para depois', async () => {
  const m = montar({ config: { rodadas: 3 } });
  m.partida.iniciar();
  const perguntas: (string | null)[] = [];
  for (let r = 1; r <= 3; r++) {
    await m.relogio.ate(() => m.partida.vistaDe('a').rodada === r);
    perguntas.push(m.partida.vistaDe('a').pergunta);
  }
  assert.equal(new Set(perguntas).size, 3);
});

test('o contexto da IA fala em identidades do mapa dela, nunca em nomes', async () => {
  const cerebro = cerebroFixo();
  const m = montar({ config: { falas: 2 }, cerebro });
  m.partida.iniciar();
  await escreverTodos(m, ['a', 'b', 'c']);
  await fase(m, 'votacao');
  const contextos = JSON.stringify(cerebro.contextos);
  assert.doesNotMatch(contextos, /Pessoa|"ia-1"/);
  assert.equal(cerebro.contextos.length, 3);
  assert.equal(cerebro.contextos[1].falas[0].length, 4);
  assert.ok(cerebro.contextos[1].falas[0].some((f) => f.quem === 'voce'));
});

test('resposta atrasada da IA não vaza para a fala seguinte', async () => {
  const pendentes: ((resposta: RespostaTexto) => void)[] = [];
  const cerebro: Cerebro = {
    escrever: () => new Promise((resolver) => pendentes.push(resolver)),
    votar: async (ctx) => ({ voto: ctx.outros[0].identidade }),
  };
  const m = montar({ config: { falas: 2 }, cerebro });
  m.partida.iniciar();
  await fase(m, 'leitura');
  pendentes[0]({ mensagem: 'resposta velha', incompleta: false, origem: 'teste' });
  await m.relogio.ate(() => pendentes.length === 2);
  pendentes[1]({ mensagem: 'resposta nova', incompleta: false, origem: 'teste' });
  await fase(m, 'votacao');
  const [primeira, segunda] = m.partida.vistaDe('a').falas;
  assert.ok(primeira.every((f) => f.estado === 'silencio'));
  assert.deepEqual(
    segunda.flatMap((f) => f.trechos),
    [{ texto: 'resposta nova' }],
  );
});

test('voto que chega depois da votação não conta em rodada nenhuma', async () => {
  const pendentes: { ctx: Contexto; votar: (r: { voto: Escolha }) => void }[] = [];
  const cerebro: Cerebro = {
    ...cerebroFixo(),
    votar: (ctx) => new Promise((votar) => pendentes.push({ ctx, votar })),
  };
  const m = montar({ cerebro });
  m.partida.iniciar();
  await fase(m, 'revelacao');
  const [{ ctx, votar }] = pendentes;
  votar({ voto: ctx.outros[0].identidade });
  await m.relogio.ate(() => m.partida.vistaDe('a').rodada === 2 && m.partida.fase === 'votacao');
  votar({ voto: ctx.outros[0].identidade });
  await fase(m, 'revelacao');
  assert.deepEqual(
    m.partida.historico.map((r) => r.votos.size),
    [0, 0],
  );
});

test('se a IA falha, fica em silêncio e vota em alguém: o jogo não para', async () => {
  const cerebro: Cerebro = {
    escrever: () => Promise.reject(new Error('fora do ar')),
    votar: () => Promise.reject(new Error('fora do ar')),
  };
  const m = montar({ cerebro, jogadores: [humano('a'), simulado('s'), simulado('t')] });
  m.partida.iniciar();
  await fase(m, 'fim');
  assert.equal(m.partida.historico.length, 3);
  for (const r of m.partida.historico) assert.equal(r.votos.size, 3);
});

test('o fim mostra os nomes de verdade e o replay completo', async () => {
  const m = montar({ config: { rodadas: 3, falas: 2 } });
  m.partida.iniciar();
  for (let r = 1; r <= 3; r++) {
    for (let f = 1; f <= 2; f++) {
      await m.relogio.ate(
        () =>
          m.partida.fase === 'escrita' &&
          m.partida.vistaDe('a').rodada === r &&
          m.partida.vistaDe('a').fala === f,
      );
      for (const id of ['a', 'b', 'c']) m.partida.terminar(id, `mensagem de ${id}`);
    }
  }
  await fase(m, 'fim');
  const fim = existe(m.partida.vistaDe('a').fim);
  assert.deepEqual(fim.placar.map((l) => l.nome).sort(), ['Pessoa a', 'Pessoa b', 'Pessoa c']);
  assert.equal(fim.placar.find((l) => l.voce)?.nome, 'Pessoa a');
  assert.equal(fim.rodadas.length, 3);
  assert.equal(fim.rodadas[0].falas.length, 2);
  assert.deepEqual(fim.rodadas[0].ias, ['IA']);
  assert.equal(fim.ias[0].mensagens, 6);
  assert.ok(fim.tokens > fim.palavras);
  assert.equal(m.partida.vistaDe('b').fim?.placar.find((l) => l.voce)?.nome, 'Pessoa b');
});

test('a plateia vê a partida com nomes próprios, sem escrever, votar nem segurar ninguém', async () => {
  const m = montar();
  m.partida.iniciar();
  await fase(m, 'escrita');
  m.partida.assistir('d');
  for (const id of ['a', 'b', 'c']) m.partida.terminar(id, `mensagem de ${id}`);
  const inicio = m.relogio.agora();
  await fase(m, 'stream');
  assert.equal(m.relogio.agora() - inicio, TEMPOS.adiantar);
  assert.ok(m.partida.traduzirLote('d', [{ autor: 'a', fim: true }])[0].autor);
  await fase(m, 'votacao');
  const v = m.partida.vistaDe('d');
  assert.deepEqual([v.papel, v.podeVotar, v.rascunho, v.pontos], ['plateia', false, null, null]);
  assert.equal(v.falas[0].length, 4);
  assert.ok(v.falas[0].every((f) => f.autor !== 'voce'));
  assert.equal(m.partida.votar('d', v.outros[0]), false);
  for (const id of ['a', 'b', 'c']) m.partida.votar(id, m.partida.vistaDe(id).outros[0]);
  assert.equal(m.partida.fase, 'revelacao');
  assert.equal(m.partida.vistaDe('d').revelacao?.ias?.length, 1);
  await fase(m, 'fim');
  assert.equal(m.partida.vistaDe('d').fim?.voce, null);
  assert.equal(m.partida.vistaDe('d').fim?.placar.length, 3);
});

test('encerrada no meio, a partida mostra até onde foi e não conta a rodada sem votação', async () => {
  const m = montar({ config: { falas: 2 } });
  m.partida.iniciar();
  await escreverTodos(m, ['a', 'b', 'c']);
  await fase(m, 'votacao');
  for (const id of ['a', 'b', 'c']) m.partida.votar(id, m.partida.vistaDe(id).outros[0]);
  await m.relogio.ate(() => m.partida.vistaDe('a').rodada === 2);
  await m.relogio.ate(() => m.partida.fase === 'escrita' && m.partida.vistaDe('a').fala === 2);
  m.partida.encerrar();
  assert.equal(m.partida.fase, 'fim');
  assert.equal(m.partida.motivo, 'encerrada');
  const fim = existe(m.partida.vistaDe('a').fim);
  assert.deepEqual(
    fim.rodadas.map((r) => [r.numero, r.interrompida, r.falas.length]),
    [
      [1, false, 2],
      [2, true, 1],
    ],
  );
  assert.equal(fim.voce?.rodadas, 1);
  assert.equal(m.relogio.pendentes, 0);
  m.partida.encerrar();
  assert.equal(m.partida.historico.length, 2);
});

test('encerrada antes da primeira votação, não há veredito', async () => {
  const m = montar();
  m.partida.iniciar();
  await fase(m, 'escrita');
  m.partida.encerrar();
  const fim = existe(m.partida.vistaDe('a').fim);
  assert.deepEqual([fim.veredito, fim.rodadas, fim.voce?.rodadas], [null, [], 0]);
});

test('mensagem apagada some para todos, da memória e do que fica guardado', async () => {
  const m = montar({ config: { falas: 2 } });
  m.partida.iniciar();
  await escreverTodos(m, ['a', 'b', 'c'], ' primeira');
  await m.relogio.ate(() => m.partida.vistaDe('a').fala === 2 && m.partida.fase === 'escrita');
  const alvo = autorDe(m, 'a', 'mensagem de b primeira');
  assert.equal(m.partida.quemE('a', alvo, 1), 'b');
  assert.equal(m.partida.quemE('a', 'voce', 1), 'a');
  assert.equal(m.partida.quemE('a', 'dragao', 1), null);
  assert.equal(m.partida.apagar('b', 1), true);
  assert.equal(m.partida.apagar('b', 1), false);
  // A fala que está sendo escrita ainda não é de ninguém ler.
  assert.equal(m.partida.apagar('c', 2), false);
  await escreverTodos(m, ['a', 'b', 'c'], ' segunda');
  await fase(m, 'revelacao');
  m.partida.apagar('c');
  const [r] = m.partida.historico;
  assert.doesNotMatch(JSON.stringify(r.falas), /mensagem de b primeira|mensagem de c/);
  assert.match(JSON.stringify(r.falas), /mensagem de b segunda/);
  assert.equal(m.partida.vistaDe('c').falas[0].at(-1)?.estado, 'removida');
  assert.equal(
    m.partida.passadasDe('a')[0].falas[0].filter((f) => f.estado === 'removida').length,
    2,
  );
});

test('apagar a mensagem que está correndo cala o autor até a próxima', async () => {
  const m = montar({ config: { falas: 1 } });
  m.partida.iniciar();
  await escreverTodos(m, ['a', 'b', 'c'], ' que é comprida o bastante para ainda estar correndo');
  await fase(m, 'stream');
  await m.relogio.avancar(3_000);
  assert.ok(m.partida.apagar('b'));
  assert.equal(m.partida.escrever('b', 'mais'), false);
  m.lotes.length = 0;
  await fase(m, 'votacao');
  assert.ok(m.lotes.flat().every((p) => p.autor !== 'b'));
});

test('tirar cala do mesmo jeito uma pessoa e a IA, até o fim da rodada', async () => {
  for (const alvo of ['b', 'ia-1']) {
    const m = montar({
      config: { falas: 2 },
      cerebro: cerebroFixo({ mensagem: 'mensagem da IA' }),
      jogadores: ['a', 'b', 'c', 'd'].map((id) => humano(id)),
    });
    m.partida.iniciar();
    await escreverTodos(m, ['a', 'b', 'c', 'd']);
    await m.relogio.ate(() => m.partida.vistaDe('a').fala === 2 && m.partida.fase === 'escrita');
    // Já escreveu a segunda, e ninguém leu ainda.
    if (alvo === 'b') m.partida.terminar('b', 'segunda de b');
    await m.relogio.avancar(2_000);
    const texto = alvo === 'b' ? 'mensagem de b' : 'mensagem da IA';
    const nome = criatura(autorDe(m, 'a', texto));
    m.partida.tirar(existe(m.partida.quemE('a', nome, 1)));
    if (alvo === 'b') m.partida.definirPresenca('b', false);
    const restam = ['a', 'c', 'd'].concat(alvo === 'b' ? [] : ['b']);
    for (const id of restam) m.partida.terminar(id, `outra de ${id}`);
    await fase(m, 'votacao');
    const v = m.partida.vistaDe('a');
    assert.deepEqual(
      v.falas.map((fala) => fala.find((f) => f.autor === nome)?.estado),
      ['removida', 'removida'],
      alvo,
    );
    assert.ok(v.outros.includes(nome), 'ainda dá para votar nela');
    assert.equal(v.votantes, 4);
    for (const id of restam.slice(1)) m.partida.votar(id, m.partida.vistaDe(id).outros[0]);
    assert.equal(m.partida.vistaDe('a').votaram, restam.length - 1);
    m.partida.votar('a', nome);
    assert.equal(m.partida.fase, 'revelacao', 'ninguém espera por quem foi tirado');
    assert.equal(m.partida.historico[0].votos.has(alvo), false);
    // Na rodada seguinte a IA volta com outro nome, e a pessoa não.
    await m.relogio.ate(() => m.partida.vistaDe('a').rodada === 2);
    assert.equal(m.partida.vistaDe('a').outros.length, alvo === 'b' ? 3 : 4);
    await fase(m, 'votacao');
    assert.ok(
      m.partida
        .vistaDe('a')
        .falas.flat()
        .every((f) => f.estado !== 'removida'),
    );
    m.partida.parar();
  }
});

test('quem é tirado durante a votação não vota mais, seja gente ou a IA', async () => {
  for (const alvo of ['b', 'ia-1']) {
    // O voto da IA já está decidido: entra na hora sorteada, ou quando as pessoas terminam.
    for (const espera of [0, 20_000]) {
      const m = montar();
      m.partida.iniciar();
      await escreverTodos(m, ['a', 'b', 'c']);
      await fase(m, 'votacao');
      await m.relogio.avancar(1_000);
      m.partida.tirar(alvo);
      if (alvo === 'b') m.partida.definirPresenca('b', false);
      await m.relogio.avancar(espera);
      for (const id of ['a', 'b', 'c']) {
        if (id !== alvo) m.partida.votar(id, m.partida.vistaDe(id).outros[0]);
      }
      assert.equal(m.partida.fase, 'revelacao', 'ninguém espera por quem foi tirado');
      assert.equal(m.partida.historico[0].votos.has(alvo), false, `${alvo}, ${espera} ms`);
      m.partida.parar();
    }
  }
});

test('a conta de votos não para por quem saiu: ela contaria que era gente', async () => {
  const m = montar({
    config: { ias: 'surpresa' },
    jogadores: ['a', 'b', 'c', 'd', 'e'].map((id) => humano(id)),
  });
  m.partida.iniciar();
  await fase(m, 'votacao');
  m.partida.definirPresenca('e', false);
  for (const id of ['a', 'b', 'c']) m.partida.votar(id, 'nenhuma');
  assert.equal(m.partida.vistaDe('a').votaram, 3);
  m.partida.votar('d', 'nenhuma');
  // O tempo mínimo da surpresa ainda corre, e dá para trocar de voto vendo a conta.
  assert.equal(m.partida.fase, 'votacao');
  assert.equal(m.partida.vistaDe('a').votaram, 5);
});
