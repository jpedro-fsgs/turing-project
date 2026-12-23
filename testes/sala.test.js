import assert from 'node:assert/strict';
import test from 'node:test';
import { RelogioFalso } from '../publico/jogo/relogio.js';
import { Recusa, Sala } from '../publico/jogo/sala.js';
import { sorteioComSemente } from '../publico/jogo/sorteio.js';
import { tokenizador } from './apoio.js';

function montar({ gravar, semente = 3 } = {}) {
  const relogio = new RelogioFalso();
  const caixa = new Map();
  let fechou = 0;
  const sala = new Sala({
    codigo: 'BCDF',
    relogio,
    sorteio: sorteioComSemente(semente),
    tokenizador,
    ia: { modelo: null },
    criarIA: (reserva) => reserva,
    enviar: (id, msg) => {
      if (!caixa.has(id)) caixa.set(id, []);
      caixa.get(id).push(msg);
    },
    gravar: gravar ?? null,
    aoFechar: () => fechou++,
  });
  const ultima = (id) => caixa.get(id).filter((m) => m.tipo === 'sala').at(-1);
  return { sala, relogio, caixa, ultima, fechou: () => fechou };
}

const recusa = (codigo) => (e) => e instanceof Recusa && e.codigo === codigo;

test('quem entra primeiro é o anfitrião, e nomes repetidos ganham número', async () => {
  const m = montar();
  const ana = m.sala.entrar({ nome: '  Ana  ' });
  const outra = m.sala.entrar({ nome: 'ANA' });
  await m.relogio.avancar(0);
  const { sala } = m.ultima(outra.id);
  assert.equal(sala.anfitriao, ana.id);
  assert.deepEqual(sala.jogadores.map((j) => j.nome), ['Ana', 'ANA 2']);
  assert.equal(sala.eu, outra.id);
});

test('nome vazio e nome de IA são recusados com explicação', () => {
  const m = montar();
  assert.throws(() => m.sala.entrar({ nome: '   ' }), recusa('nome'));
  assert.throws(() => m.sala.entrar({ nome: 'IA 2' }), recusa('nome'));
  assert.throws(() => m.sala.entrar({ nome: 42 }), recusa('nome'));
  assert.ok(m.sala.entrar({ nome: 'Iara' }));
});

test('só o anfitrião muda a sala, e só até a partida começar', async () => {
  const m = montar();
  const ana = m.sala.entrar({ nome: 'Ana' });
  const beto = m.sala.entrar({ nome: 'Beto' });
  const config = { tipo: 'config', config: { rodadas: 3, ritmo: 'calmo', rodadasX: 9, falas: 99 } };
  assert.throws(() => m.sala.tratar(beto.id, config), recusa('anfitriao'));
  m.sala.tratar(ana.id, config);
  await m.relogio.avancar(0);
  const { sala } = m.ultima(ana.id);
  assert.equal(sala.config.rodadas, 3);
  assert.equal(sala.config.ritmo, 'calmo');
  assert.equal(sala.config.falas, 2);
  assert.throws(() => m.sala.tratar(ana.id, { tipo: 'iniciar' }), recusa('poucos'));
  m.sala.tratar(ana.id, { tipo: 'adicionar-simulado' });
  m.sala.tratar(ana.id, { tipo: 'iniciar' });
  assert.throws(() => m.sala.tratar(ana.id, config), recusa('jogando'));
});

test('surpresa e eliminação não combinam: vale a escolha mais recente', async () => {
  const m = montar();
  const { id } = m.sala.entrar({ nome: 'Ana' });
  const muda = async (config) => {
    m.sala.tratar(id, { tipo: 'config', config });
    await m.relogio.avancar(0);
    return m.ultima(id).sala;
  };
  assert.equal((await muda({ ias: 'surpresa' })).minimo, 4);
  const elimina = await muda({ modo: 'eliminacao' });
  assert.deepEqual([elimina.config.modo, elimina.config.ias], ['eliminacao', 1]);
  const surpresa = await muda({ ias: 'surpresa' });
  assert.deepEqual([surpresa.config.modo, surpresa.config.ias], ['classico', 'surpresa']);
});

test('a sala tem teto de jogadores', () => {
  const m = montar();
  const { id } = m.sala.entrar({ nome: 'Ana' });
  for (let i = 0; i < 9; i++) m.sala.tratar(id, { tipo: 'adicionar-simulado' });
  assert.throws(() => m.sala.tratar(id, { tipo: 'adicionar-simulado' }), recusa('sala-cheia'));
  assert.throws(() => m.sala.entrar({ nome: 'Beto' }), recusa('sala-cheia'));
});

test('a ficha devolve o lugar e o rascunho a quem recarrega', async () => {
  const m = montar();
  const ana = m.sala.entrar({ nome: 'Ana' });
  m.sala.entrar({ nome: 'Beto' });
  m.sala.tratar(ana.id, { tipo: 'adicionar-simulado' });
  m.sala.tratar(ana.id, { tipo: 'iniciar' });
  await m.relogio.ate(() => m.ultima(ana.id)?.partida?.fase === 'escrita');
  m.sala.tratar(ana.id, { tipo: 'rascunho', texto: 'estava escrevendo' });
  m.sala.desconectar(ana.id);
  await m.relogio.avancar(3_000);
  const volta = m.sala.entrar({ nome: 'tanto faz', ficha: ana.ficha });
  assert.equal(volta.id, ana.id);
  await m.relogio.avancar(0);
  assert.equal(m.ultima(ana.id).partida.rascunho.texto, 'estava escrevendo');
  assert.throws(() => m.sala.entrar({ nome: '', ficha: 'ficha errada' }), recusa('nome'));
});

test('se o anfitrião não volta, outra pessoa assume', async () => {
  const m = montar();
  const ana = m.sala.entrar({ nome: 'Ana' });
  const beto = m.sala.entrar({ nome: 'Beto' });
  m.sala.desconectar(ana.id);
  await m.relogio.avancar(5_000);
  assert.equal(m.ultima(beto.id).sala.anfitriao, ana.id);
  await m.relogio.avancar(10_000);
  assert.equal(m.ultima(beto.id).sala.anfitriao, beto.id);
  await m.relogio.avancar(90_000);
  assert.deepEqual(m.ultima(beto.id).sala.jogadores.map((j) => j.nome), ['Beto']);
});

test('quem chega no meio espera a próxima, sem ver a partida', async () => {
  const m = montar();
  const ana = m.sala.entrar({ nome: 'Ana' });
  for (let i = 0; i < 3; i++) m.sala.tratar(ana.id, { tipo: 'adicionar-simulado' });
  m.sala.tratar(ana.id, { tipo: 'config', config: { rodadas: 3, falas: 1 } });
  m.sala.tratar(ana.id, { tipo: 'iniciar' });
  await m.relogio.avancar(6_000);
  const beto = m.sala.entrar({ nome: 'Beto' });
  await m.relogio.avancar(0);
  const vista = m.ultima(beto.id);
  assert.equal(vista.partida, null);
  assert.equal(vista.sala.jogando, true);
  assert.equal(vista.sala.rodada, 1);
  assert.equal(vista.sala.jogadores.find((j) => j.nome === 'Beto').espera, true);
  await m.relogio.ate(() => m.ultima(beto.id).sala.jogando === false);
  m.sala.tratar(ana.id, { tipo: 'iniciar' });
  await m.relogio.avancar(0);
  assert.equal(m.ultima(beto.id).partida.fase, 'abertura');
});

test('sala vazia fecha sozinha e não deixa temporizador', async () => {
  const m = montar();
  const ana = m.sala.entrar({ nome: 'Ana' });
  for (let i = 0; i < 3; i++) m.sala.tratar(ana.id, { tipo: 'adicionar-simulado' });
  m.sala.tratar(ana.id, { tipo: 'iniciar' });
  await m.relogio.avancar(10_000);
  m.sala.desconectar(ana.id);
  await m.relogio.avancar(150_000);
  assert.equal(m.fechou(), 1);
  assert.equal(m.relogio.pendentes, 0);
});

test('remover tira a pessoa e avisa', async () => {
  const m = montar();
  const ana = m.sala.entrar({ nome: 'Ana' });
  const beto = m.sala.entrar({ nome: 'Beto' });
  m.sala.tratar(ana.id, { tipo: 'remover', jogador: beto.id });
  assert.deepEqual(m.caixa.get(beto.id).at(-1), { tipo: 'fora', motivo: 'removido' });
  m.sala.tratar(ana.id, { tipo: 'remover', jogador: ana.id });
  await m.relogio.avancar(0);
  assert.deepEqual(m.ultima(ana.id).sala.jogadores.map((j) => j.nome), ['Ana']);
});

test('o registro sai uma vez, sem apelido, e só quando a sala deixa', async () => {
  for (const registrar of [true, false]) {
    const gravados = [];
    const m = montar({ gravar: (r) => gravados.push(r) });
    const ana = m.sala.entrar({ nome: 'Anastácia' });
    for (let i = 0; i < 3; i++) m.sala.tratar(ana.id, { tipo: 'adicionar-simulado' });
    m.sala.tratar(ana.id, { tipo: 'config', config: { rodadas: 3, falas: 2, registrar } });
    m.sala.tratar(ana.id, { tipo: 'iniciar' });
    await m.relogio.ate(() => m.ultima(ana.id)?.partida?.fase === 'fim');
    await m.relogio.avancar(60_000);
    assert.equal(gravados.length, registrar ? 1 : 0);
    if (!registrar) continue;
    const [{ mensagens, resumo }] = gravados;
    assert.equal(mensagens.length, 3 * 2 * 5);
    assert.equal(resumo.rodadas.length, 3);
    const tudo = JSON.stringify(gravados);
    assert.doesNotMatch(tudo, /Anast|"nome"/);
    assert.ok(!tudo.includes(ana.id));
    assert.ok(mensagens.some((l) => l.tipo === 'ia' && l.origem === 'frases prontas'));
  }
});

test('sem onde gravar, a opção de registro fica desligada', async () => {
  const m = montar();
  const { id } = m.sala.entrar({ nome: 'Ana' });
  m.sala.tratar(id, { tipo: 'config', config: { registrar: true } });
  await m.relogio.avancar(0);
  assert.equal(m.ultima(id).sala.config.registrar, false);
  assert.equal(m.ultima(id).sala.registroDisponivel, false);
});
