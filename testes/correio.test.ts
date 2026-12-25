import assert from 'node:assert/strict';
import test from 'node:test';
import { criarDestinatario, criarRemetente } from '../jogo/correio.ts';
import { RelogioFalso } from '../jogo/relogio.ts';
import { Sala } from '../jogo/sala.ts';
import { sorteioComSemente } from '../jogo/sorteio.ts';
import { existe, tokenizador } from './apoio.ts';
import type { MensagemServidor } from '../jogo/tipos.ts';
import type { DoTipo } from './apoio.ts';

/** Uma sala com três pessoas, e o que ela manda à primeira. */
async function montar() {
  const relogio = new RelogioFalso();
  const chegadas: MensagemServidor[] = [];
  const sala = new Sala({
    codigo: 'BCDFG',
    relogio,
    sorteio: sorteioComSemente(1),
    tokenizador,
    ia: { modelo: null },
    criarIA: (reserva) => reserva,
    enviar: (id, msg) => id === ana.id && chegadas.push(msg),
    registro: null,
  });
  const ana = sala.entrar({ nome: 'Ana' });
  const outros = ['Beto', 'Caio'].map((nome) => sala.entrar({ nome }).id);
  await relogio.avancar(0);
  const vista = () => existe(chegadas.findLast((m): m is DoTipo<'sala'> => m.tipo === 'sala'));
  return { sala, relogio, vista, ana: ana.id, outros };
}

const abrir = (texto: string | null) => JSON.parse(existe(texto)) as DoTipo<'sala'>;

test('a primeira vista vai inteira, e as seguintes levam só o que mudou', async () => {
  const { sala, relogio, vista, ana } = await montar();
  const escrever = criarRemetente();
  assert.deepEqual(abrir(escrever(vista())), vista());

  sala.tratar(ana, { tipo: 'trancar', trancada: true });
  await relogio.avancar(5);
  const { agora } = vista();
  assert.deepEqual(abrir(escrever(vista())), {
    tipo: 'sala',
    agora,
    sala: { trancada: true },
    partida: null,
  });
});

test('um voto custa uma linha, e não a partida inteira', async () => {
  const { sala, relogio, vista, ana, outros } = await montar();
  sala.tratar(ana, { tipo: 'config', config: { falas: 1 } });
  sala.tratar(ana, { tipo: 'iniciar' });
  await relogio.ate(() => vista().partida?.fase === 'votacao');
  const escrever = criarRemetente();
  const inteira = existe(escrever(vista()));
  const { partida } = sala.vistaDe(outros[0]);
  sala.tratar(outros[0], { tipo: 'votar', em: partida?.outros[0] });
  await relogio.avancar(0);
  const { votaram } = existe(vista().partida);
  const voto = existe(escrever(vista()));
  assert.deepEqual(abrir(voto).partida, { votaram });
  assert.ok(voto.length * 10 < inteira.length, `${voto.length} de ${inteira.length}`);
});

test('se nada mudou, nada viaja, nem a hora', async () => {
  const { relogio, vista } = await montar();
  const escrever = criarRemetente();
  escrever(vista());
  await relogio.avancar(1_000);
  assert.equal(escrever({ ...vista(), agora: relogio.agora() }), null);
});

test('do outro lado a vista volta inteira, e o que não mudou é o mesmo objeto', async () => {
  const { sala, relogio, vista, ana } = await montar();
  const escrever = criarRemetente();
  const ler = criarDestinatario();
  const entregar = () => ler(existe(escrever(vista()))) as DoTipo<'sala'>;
  const saguao = entregar();
  assert.deepEqual(saguao, vista());

  sala.tratar(ana, { tipo: 'iniciar' });
  await relogio.avancar(0);
  const abertura = entregar();
  assert.deepEqual(abertura, vista());
  assert.equal(abertura.sala.config, saguao.sala.config);

  await relogio.ate(() => vista().partida?.fase === 'escrita');
  const escrita = entregar();
  assert.deepEqual(escrita, vista());
  assert.equal(escrita.partida?.outros, abertura.partida?.outros);

  // A partida que acaba de repente some, e a próxima começa do zero.
  assert.equal(entregarSemPartida(escrever, ler, vista()).partida, null);
  assert.deepEqual(entregar(), vista());
});

function entregarSemPartida(
  escrever: ReturnType<typeof criarRemetente>,
  ler: ReturnType<typeof criarDestinatario>,
  vista: DoTipo<'sala'>,
) {
  const sem = { ...vista, partida: null };
  const chegou = ler(existe(escrever(sem))) as DoTipo<'sala'>;
  assert.equal(escrever(sem), null);
  return chegou;
}

test('as outras mensagens passam como são', () => {
  const pong = { tipo: 'pong' } as const;
  assert.deepEqual(criarDestinatario()(existe(criarRemetente()(pong))), pong);
});
