import assert from 'node:assert/strict';
import test from 'node:test';
import { RelogioFalso } from '../jogo/relogio.ts';
import { Recusa, Sala } from '../jogo/sala.ts';
import { sorteioComSemente } from '../jogo/sorteio.ts';
import { criatura, existe, textoDe, tokenizador } from './apoio.ts';
import type { Registro } from '../jogo/registro.ts';
import type { CasaDaSala } from '../jogo/sala.ts';
import type { Config, Fase, MensagemServidor } from '../jogo/tipos.ts';
import type { DoTipo } from './apoio.ts';

type Opcoes = Partial<CasaDaSala> & { gravar?: (r: Registro) => void; semente?: number };

function montar({ gravar, semente = 3, ...resto }: Opcoes = {}) {
  const relogio = new RelogioFalso();
  const caixa = new Map<string, MensagemServidor[]>();
  let fechou = 0;
  const sala = new Sala({
    codigo: 'BCDF',
    relogio,
    sorteio: sorteioComSemente(semente),
    tokenizador,
    ia: { modelo: null },
    criarIA: (reserva) => reserva,
    enviar: (id, msg) => caixa.set(id, [...(caixa.get(id) ?? []), msg]),
    registro: gravar ? { gravar, dias: 180 } : null,
    aoFechar: () => fechou++,
    ...resto,
  });
  /** O que chegou a esta pessoa, e só o que for deste tipo. */
  const recebidas = (id: string) => caixa.get(id) ?? [];
  const doTipo = <T extends MensagemServidor['tipo']>(id: string, tipo: T) =>
    recebidas(id).filter((m): m is DoTipo<T> => m.tipo === tipo);
  const ultima = (id: string) => existe(doTipo(id, 'sala').at(-1));
  return {
    sala,
    relogio,
    recebidas,
    doTipo,
    ultima,
    partidaDe: (id: string) => existe(ultima(id).partida),
    fase: (id: string, nome: Fase) =>
      relogio.ate(() => doTipo(id, 'sala').at(-1)?.partida?.fase === nome),
    /** Esquece o que já chegou. */
    limpar: (id: string) => caixa.delete(id),
    fechou: () => fechou,
  };
}

/** Uma partida andando com estas pessoas, mais os simulados que faltarem para dar quatro. */
async function jogando(
  nomes: string[],
  { config = {}, ...o }: Opcoes & { config?: Partial<Config> } = {},
) {
  const m = montar(o);
  const pessoas = nomes.map((nome) => m.sala.entrar({ nome }));
  const [{ id }] = pessoas;
  for (let i = nomes.length; i < 4; i++) m.sala.tratar(id, { tipo: 'adicionar-simulado' });
  m.sala.tratar(id, { tipo: 'config', config: { rodadas: 3, falas: 1, ...config } });
  m.sala.tratar(id, { tipo: 'iniciar' });
  await m.relogio.avancar(0);
  return { ...m, pessoas, ids: pessoas.map((p) => p.id) };
}

const recusa = (codigo: string) => (e: unknown) => e instanceof Recusa && e.codigo === codigo;

test('quem entra primeiro é o anfitrião, e nomes repetidos ganham número', async () => {
  const m = montar();
  const ana = m.sala.entrar({ nome: '  Ana  ' });
  const outra = m.sala.entrar({ nome: 'ANA' });
  m.sala.entrar({ nome: 'Aná' });
  await m.relogio.avancar(0);
  const { sala } = m.ultima(outra.id);
  assert.equal(sala.anfitriao, ana.id);
  assert.deepEqual(
    sala.jogadores.map((j) => j.nome),
    ['Ana', 'ANA 2', 'Aná 3'],
  );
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

test('pedido fora de hora, sobre quem não existe ou de quem já saiu não muda nada', async () => {
  const m = montar();
  const ana = m.sala.entrar({ nome: 'Ana' });
  const beto = m.sala.entrar({ nome: 'Beto' });
  await m.relogio.avancar(0);
  const { sala } = m.ultima(ana.id);
  for (const msg of [
    { tipo: 'encerrar' },
    { tipo: 'apagar', quem: 'raposa', rodada: 1, fala: 0 },
    { tipo: 'tirar', quem: 'raposa', rodada: 1 },
    { tipo: 'rascunho', texto: 'oi' },
    { tipo: 'terminar', texto: 'oi' },
    { tipo: 'sugestao', texto: '', palavra: 'intrinsecamente' },
    { tipo: 'votar', em: 'raposa' },
    { tipo: 'continuar' },
    { tipo: 'remover', jogador: 'ninguém' },
    { tipo: 'remover', jogador: 42 },
    { tipo: 'config', config: 'rodadas' },
    { tipo: 'config' },
    { tipo: 'inventada' },
  ]) {
    m.sala.tratar(ana.id, msg);
    await m.relogio.avancar(0);
    assert.deepEqual(m.ultima(ana.id).sala, sala, JSON.stringify(msg));
  }
  m.sala.tratar(beto.id, { tipo: 'sair' });
  m.sala.fechar();
  for (const { id } of [ana, beto]) {
    m.limpar(id);
    m.sala.tratar(id, { tipo: 'trancar', trancada: true });
    await m.relogio.avancar(0);
    assert.deepEqual(m.recebidas(id), []);
  }
});

test('surpresa e eliminação não combinam: vale a escolha mais recente', async () => {
  const m = montar();
  const { id } = m.sala.entrar({ nome: 'Ana' });
  const muda = async (config: Partial<Config>) => {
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
  await m.fase(ana.id, 'escrita');
  m.sala.tratar(ana.id, { tipo: 'rascunho', texto: 'estava escrevendo' });
  m.sala.desconectar(ana.id);
  await m.relogio.avancar(3_000);
  const volta = m.sala.entrar({ nome: 'tanto faz', ficha: ana.ficha });
  assert.equal(volta.id, ana.id);
  await m.relogio.avancar(0);
  assert.equal(m.partidaDe(ana.id).rascunho?.texto, 'estava escrevendo');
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
  assert.deepEqual(
    m.ultima(beto.id).sala.jogadores.map((j) => j.nome),
    ['Beto'],
  );
});

test('quem chega no meio assiste, sem nomes de verdade, e joga a próxima', async () => {
  const m = await jogando(['Ana', 'Beto']);
  await m.relogio.avancar(6_000);
  const caio = m.sala.entrar({ nome: 'Caio' });
  await m.relogio.avancar(0);
  const { sala } = m.ultima(caio.id);
  const partida = m.partidaDe(caio.id);
  assert.equal(partida.papel, 'plateia');
  assert.equal(partida.outros.length, 5);
  assert.deepEqual(
    [sala.jogando, sala.comando, sala.anfitriao, sala.jogadores],
    [true, false, '', []],
  );
  assert.doesNotMatch(JSON.stringify(m.recebidas(caio.id)), /Ana|Beto/);
  await m.fase(caio.id, 'fim');
  assert.equal(m.partidaDe(caio.id).fim?.placar.length, 4);
  m.sala.tratar(m.ids[0], { tipo: 'iniciar' });
  await m.relogio.avancar(0);
  assert.equal(m.partidaDe(caio.id).papel, 'escreve');
});

test('quem estava fora no começo e volta também assiste', async () => {
  const m = montar();
  const ana = m.sala.entrar({ nome: 'Ana' });
  const beto = m.sala.entrar({ nome: 'Beto' });
  for (let i = 0; i < 3; i++) m.sala.tratar(ana.id, { tipo: 'adicionar-simulado' });
  m.sala.desconectar(beto.id);
  m.sala.tratar(ana.id, { tipo: 'iniciar' });
  await m.fase(ana.id, 'escrita');
  m.sala.entrar({ nome: 'Beto', ficha: beto.ficha });
  await m.relogio.avancar(0);
  const antes = m.partidaDe(beto.id);
  assert.equal(antes.papel, 'plateia');
  // Voltar outra vez não pode trocar os nomes no meio da rodada.
  m.sala.desconectar(beto.id);
  m.sala.entrar({ nome: 'Beto', ficha: beto.ficha });
  await m.relogio.avancar(0);
  assert.deepEqual(m.partidaDe(beto.id).outros, antes.outros);
});

test('recarregar no meio devolve também a memória das rodadas', async () => {
  const m = await jogando(['Ana', 'Beto']);
  const [ana] = m.pessoas;
  await m.relogio.ate(() => m.partidaDe(ana.id).rodada === 2);
  const passadas = () => m.doTipo(ana.id, 'passadas').map((x) => x.rodadas);
  assert.deepEqual(
    passadas().map((rodadas) => rodadas.length),
    [0, 1],
  );
  m.sala.desconectar(ana.id);
  m.limpar(ana.id);
  m.sala.entrar({ nome: 'Ana', ficha: ana.ficha });
  // Só depois que quem chamou `entrar` tiver onde receber.
  assert.equal(m.recebidas(ana.id).length, 0);
  await m.relogio.avancar(0);
  assert.deepEqual(
    m.recebidas(ana.id).map((x) => x.tipo),
    ['passadas', 'sala'],
  );
  assert.equal(passadas()[0][0].numero, 1);
  await m.fase(ana.id, 'fim');
  assert.equal(passadas().at(-1)?.length, 3);
  // Outra partida começa sem lembrança da anterior.
  m.sala.tratar(ana.id, { tipo: 'iniciar' });
  await m.relogio.avancar(0);
  assert.deepEqual(passadas().at(-1), []);
});

test('uma cadeira por navegador: a segunda aba pega o mesmo lugar', () => {
  const m = montar();
  const ana = m.sala.entrar({ nome: 'Ana' });
  assert.deepEqual(m.sala.entrar({ nome: 'Ana de novo', cadeira: ana.ficha }), ana);
  assert.equal(m.sala.reconhece({ cadeira: ana.ficha }), true);
  m.sala.tratar(ana.id, { tipo: 'config', config: { umPorNavegador: false } });
  const outra = m.sala.entrar({ nome: 'Bia', cadeira: ana.ficha });
  assert.notEqual(outra.id, ana.id);
  // A ficha da própria aba vale sempre: é ela que devolve o lugar a quem recarrega.
  assert.equal(m.sala.entrar({ nome: 'Ana', ficha: ana.ficha }).id, ana.id);
});

test('sala trancada só recebe quem já tem lugar', async () => {
  const m = montar();
  const ana = m.sala.entrar({ nome: 'Ana' });
  const beto = m.sala.entrar({ nome: 'Beto' });
  assert.throws(
    () => m.sala.tratar(beto.id, { tipo: 'trancar', trancada: true }),
    recusa('anfitriao'),
  );
  m.sala.tratar(ana.id, { tipo: 'trancar', trancada: true });
  await m.relogio.avancar(0);
  assert.equal(m.ultima(beto.id).sala.trancada, true);
  assert.throws(() => m.sala.entrar({ nome: 'Caio' }), recusa('trancada'));
  m.sala.desconectar(beto.id);
  assert.equal(m.sala.entrar({ nome: 'Beto', ficha: beto.ficha }).id, beto.id);
  m.sala.tratar(ana.id, { tipo: 'trancar', trancada: false });
  assert.ok(m.sala.entrar({ nome: 'Caio' }));
});

test('durante a partida, quem comanda apaga, tira e encerra, e mais ninguém', async () => {
  const m = await jogando(['Ana', 'Beto', 'Caio'], { config: { falas: 2 } });
  const [ana, beto, caio] = m.ids;
  await m.fase(ana, 'escrita');
  for (const id of m.ids)
    m.sala.tratar(id, {
      tipo: 'terminar',
      texto: `texto de ${id === beto ? 'beto' : 'outra pessoa'}`,
    });
  await m.relogio.ate(() => m.partidaDe(ana).fala === 2);
  const deBeto = () => m.partidaDe(ana).falas[0].find((f) => textoDe(f) === 'texto de beto');
  const quem = existe(deBeto()).autor;
  const nele = { rodada: 1, quem };
  for (const msg of [
    { tipo: 'encerrar' },
    { tipo: 'apagar', ...nele, fala: 1 },
    { tipo: 'tirar', ...nele },
  ]) {
    assert.throws(() => m.sala.tratar(caio, msg), recusa('anfitriao'));
  }
  for (const torta of [
    { quem: 'dragao', fala: 1 },
    { fala: 'x' },
    { fala: 9 },
    { rodada: 2, fala: 1 },
    {},
  ]) {
    m.sala.tratar(ana, { tipo: 'apagar', ...nele, ...torta });
  }
  // Os nomes mudam a cada rodada: um pedido que ficou para trás acertaria outra pessoa.
  m.sala.tratar(ana, { tipo: 'tirar', quem, rodada: 2 });
  m.sala.tratar(ana, { tipo: 'tirar', quem });
  await m.relogio.avancar(0);
  assert.ok(deBeto(), 'pedido torto não apaga nada');
  m.sala.tratar(ana, { tipo: 'apagar', ...nele, fala: 1 });
  await m.relogio.avancar(0);
  assert.equal(deBeto(), undefined);
  assert.equal(m.partidaDe(beto).falas[0].at(-1)?.estado, 'removida');

  m.sala.tratar(ana, { tipo: 'tirar', ...nele });
  await m.relogio.avancar(0);
  assert.deepEqual(m.recebidas(beto).at(-1), { tipo: 'fora', motivo: 'removido' });
  m.sala.tratar(ana, { tipo: 'tirar', rodada: 1, quem: 'voce' });
  assert.equal(m.sala.pessoas, 2, 'quem comanda não se tira');

  m.sala.tratar(ana, { tipo: 'encerrar' });
  await m.relogio.avancar(0);
  const { sala } = m.ultima(caio);
  const { fase, fim } = m.partidaDe(caio);
  assert.deepEqual([fase, fim?.motivo, sala.jogando], ['fim', 'encerrada', false]);
  assert.deepEqual(sala.jogadores.map((j) => j.nome).slice(0, 2), ['Ana', 'Caio']);
  m.sala.tratar(ana, { tipo: 'iniciar' });
});

test('só modera quem comanda uma partida com outra pessoa, mesmo depois que ela sai', async () => {
  const treino = montar();
  const { id } = treino.sala.entrar({ nome: 'Ana' });
  treino.sala.prepararTreino(id);
  await treino.relogio.avancar(0);
  assert.deepEqual([treino.ultima(id).sala.comando, treino.ultima(id).sala.modera], [true, false]);

  const m = await jogando(['Ana', 'Beto']);
  const modera = () => m.ids.map((quem) => m.ultima(quem).sala.modera);
  assert.deepEqual(modera(), [true, false]);
  m.sala.tratar(m.ids[1], { tipo: 'sair' });
  await m.fase(m.ids[0], 'votacao');
  assert.equal(modera()[0], true, 'se o botão sumisse, a saída contaria que era a última pessoa');
});

test('o que se apaga depois da votação some também da memória de todos', async () => {
  const m = await jogando(['Ana', 'Beto', 'Caio']);
  const [ana, beto] = m.ids;
  await m.fase(ana, 'escrita');
  for (const id of m.ids)
    m.sala.tratar(id, {
      tipo: 'terminar',
      texto: `texto de ${id === beto ? 'beto' : 'outra pessoa'}`,
    });
  await m.fase(ana, 'votacao');
  const [ditas] = m.partidaDe(ana).falas;
  const quem = existe(ditas.find((f) => textoDe(f) === 'texto de beto')).autor;
  const lembrado = (id: string) =>
    existe(m.doTipo(id, 'passadas').at(-1)).rodadas.flatMap((r) => r.falas.flat());
  await m.fase(ana, 'revelacao');
  assert.ok(lembrado(beto).some((f) => textoDe(f) === 'texto de beto'));
  m.sala.tratar(ana, { tipo: 'apagar', rodada: 1, quem, fala: 1 });
  await m.relogio.ate(() => m.partidaDe(ana).rodada === 2);
  for (const id of m.ids) {
    assert.ok(lembrado(id).every((f) => textoDe(f) !== 'texto de beto'));
    assert.equal(lembrado(id).filter((f) => f.estado === 'removida').length, 1);
  }
});

test('tirar a IA da mesa não conta a ninguém que era ela', async () => {
  const m = await jogando(['Ana', 'Beto', 'Caio', 'Duda']);
  const [ana, beto] = m.ids;
  await m.fase(ana, 'escrita');
  for (const id of m.ids) m.sala.tratar(id, { tipo: 'terminar', texto: 'texto de gente' });
  await m.fase(ana, 'votacao');
  const [ditas] = m.partidaDe(ana).falas;
  const daIa = criatura(existe(ditas.find((f) => textoDe(f) !== 'texto de gente')).autor);
  m.limpar(ana);
  m.sala.tratar(ana, { tipo: 'tirar', rodada: 1, quem: daIa });
  await m.relogio.avancar(0);
  assert.deepEqual(
    m.recebidas(ana).map((x) => x.tipo),
    ['sala'],
  );
  const vista = m.partidaDe(ana);
  assert.equal(vista.falas[0].find((f) => f.autor === daIa)?.estado, 'removida');
  assert.ok(vista.outros.includes(daIa));
  assert.equal(m.sala.pessoas, 4);
  assert.ok(m.partidaDe(beto).falas[0].some((f) => f.estado === 'removida'));
});

test('um defeito para a partida da sala, explica, e dá para começar outra', async () => {
  const falhas: unknown[] = [];
  let quebrar = true;
  const m = await jogando(['Ana', 'Beto'], {
    aoFalhar: (erro) => falhas.push(erro),
    criarIA: (reserva) => ({
      ...reserva,
      // O tipo não deixaria devolver nada: é um defeito, e é dele que se trata.
      escrever: (ctx, pedido) =>
        quebrar ? Promise.resolve(null as never) : reserva.escrever(ctx, pedido),
    }),
  });
  const [ana, beto] = m.ids;
  await m.relogio.ate(() => falhas.length > 0);
  await m.relogio.avancar(0);
  for (const id of [ana, beto]) {
    assert.equal(m.doTipo(id, 'erro')[0].codigo, 'defeito');
    assert.equal(m.ultima(id).partida, null);
    assert.equal(m.ultima(id).sala.jogando, false);
  }
  assert.equal(m.relogio.pendentes, 0);
  quebrar = false;
  m.sala.tratar(ana, { tipo: 'iniciar' });
  await m.fase(ana, 'fim');
  assert.equal(m.fechou(), 0);
  // Se não para de quebrar, a sala fecha em vez de insistir.
  quebrar = true;
  for (let i = 0; i < 2; i++) {
    m.sala.tratar(ana, { tipo: 'iniciar' });
    await m.relogio.ate(() => falhas.length >= i + 2);
  }
  assert.equal(m.fechou(), 1);
  assert.equal(m.recebidas(ana).at(-1)?.tipo, 'fora');
  assert.equal(m.relogio.pendentes, 0);
});

test('um defeito numa hora marcada, ou ao contar para as pessoas, também não sai da sala', async () => {
  const falhas: unknown[] = [];
  let quebra: MensagemServidor['tipo'] | null = null;
  const chegou: MensagemServidor[] = [];
  const montarQuebrada = () =>
    jogando(['Ana', 'Beto'], {
      aoFalhar: (erro) => falhas.push(erro),
      enviar: (_, msg) => {
        if (msg.tipo === quebra) throw new Error(`defeito em ${msg.tipo}`);
        chegou.push(msg);
      },
    });
  // Os tokens saem numa hora marcada: a partida para, e a sala continua.
  const m = await montarQuebrada();
  quebra = 'tokens';
  await m.relogio.ate(() => falhas.length > 0);
  await m.relogio.avancar(0);
  assert.ok(chegou.some((msg) => msg.tipo === 'erro' && msg.codigo === 'defeito'));
  assert.equal(m.sala.jogando, false);
  assert.equal(m.fechou(), 0);
  assert.equal(m.relogio.pendentes, 0);

  // Se nem dá para contar como a sala está, só resta fechar.
  quebra = null;
  const outra = await montarQuebrada();
  quebra = 'sala';
  await outra.relogio.ate(() => outra.fechou() > 0);
  assert.equal(chegou.at(-1)?.tipo, 'fora');
  assert.equal(outra.relogio.pendentes, 0);
});

test('com o servidor para desligar, ninguém começa outra partida', async () => {
  let fechando = false;
  const m = await jogando(['Ana', 'Beto'], { fechando: () => fechando });
  const [ana, beto] = m.ids;
  fechando = true;
  m.sala.avisarFechamento();
  await m.relogio.avancar(0);
  assert.equal(m.ultima(beto).sala.fechando, true);
  await m.fase(ana, 'fim');
  assert.throws(() => m.sala.tratar(ana, { tipo: 'iniciar' }), recusa('fechando'));
  m.sala.fechar('reinicio');
  assert.deepEqual(m.recebidas(beto).at(-1), { tipo: 'fora', motivo: 'reinicio' });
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
  assert.deepEqual(m.recebidas(beto.id).at(-1), { tipo: 'fora', motivo: 'removido' });
  m.sala.tratar(ana.id, { tipo: 'remover', jogador: ana.id });
  await m.relogio.avancar(0);
  assert.deepEqual(
    m.ultima(ana.id).sala.jogadores.map((j) => j.nome),
    ['Ana'],
  );
});

test('o registro sai uma vez, sem apelido, e só quando a sala deixa', async () => {
  for (const registrar of [true, false]) {
    const gravados: Registro[] = [];
    const m = montar({ gravar: (r) => gravados.push(r) });
    const ana = m.sala.entrar({ nome: 'Anastácia' });
    for (let i = 0; i < 3; i++) m.sala.tratar(ana.id, { tipo: 'adicionar-simulado' });
    m.sala.tratar(ana.id, { tipo: 'config', config: { rodadas: 3, falas: 2, registrar } });
    m.sala.tratar(ana.id, { tipo: 'iniciar' });
    await m.fase(ana.id, 'fim');
    await m.relogio.avancar(60_000);
    assert.equal(gravados.length, registrar ? 1 : 0);
    const { gravacao, registro } = m.ultima(ana.id).sala;
    assert.deepEqual(registro, { dias: 180 });
    if (!registrar) {
      assert.equal(gravacao, null);
      continue;
    }
    const [{ mensagens, resumo }] = gravados;
    // O número que aparece na tela é o que se dá a quem cuida do servidor para apagar.
    assert.match(existe(gravacao), /^[2-9B-DF-HJ-NP-TV-Z]{4}-[2-9B-DF-HJ-NP-TV-Z]{4}$/);
    assert.equal(resumo.partida, gravacao);
    assert.equal(mensagens.length, 3 * 2 * 5);
    assert.equal(resumo.rodadas.length, 3);
    const tudo = JSON.stringify(gravados);
    assert.doesNotMatch(tudo, /Anast|"nome"/);
    assert.ok(!tudo.includes(ana.id));
    assert.ok(mensagens.some((l) => l.tipo === 'ia' && l.origem === 'frases prontas'));
  }
});

test('partida encerrada antes da primeira mensagem não tem o que gravar', async () => {
  const gravados: Registro[] = [];
  const m = await jogando(['Ana', 'Beto'], { gravar: (r) => gravados.push(r) });
  m.sala.tratar(m.ids[0], { tipo: 'encerrar' });
  await m.relogio.avancar(0);
  assert.equal(m.partidaDe(m.ids[0]).fase, 'fim');
  assert.equal(m.ultima(m.ids[0]).sala.gravacao, null);
  assert.deepEqual(gravados, []);
});

test('sem onde gravar, a opção de registro fica desligada', async () => {
  const m = montar();
  const { id } = m.sala.entrar({ nome: 'Ana' });
  m.sala.tratar(id, { tipo: 'config', config: { registrar: true } });
  await m.relogio.avancar(0);
  assert.equal(m.ultima(id).sala.config.registrar, false);
  assert.equal(m.ultima(id).sala.registro, null);
});
