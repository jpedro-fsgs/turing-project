import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { criarDestinatario } from '../jogo/correio.ts';
import { RelogioFalso } from '../jogo/relogio.ts';
import { sorteioComSemente } from '../jogo/sorteio.ts';
import { abrirQuandoDer } from '../app/espera.ts';
import { ESTADO_INICIAL, aplicar } from '../app/estado.ts';
import { criarCanalLocal } from '../app/local.ts';
import { Loja } from '../app/loja.ts';
import { criarGuarda, criarMemoria } from '../app/memoria.ts';
import { Limites } from '../servidor/limites.ts';
import { Salas } from '../servidor/salas.ts';
import { existe, tokenizador } from './apoio.ts';
import type { WebSocket } from 'ws';
import type { Avisos, Canal, Loja as TipoDaLoja } from '../app/loja.ts';
import type { Cerebro, MensagemCliente, MensagemServidor, Relogio } from '../jogo/tipos.ts';

const casa = (relogio: Relogio, semente = 5) => ({
  relogio,
  sorteio: sorteioComSemente(semente),
  tokenizador,
  ia: { modelo: null },
  criarIA: (reserva: Cerebro) => reserva,
  criarElenco: () => null,
  registro: null,
});

/** Um WebSocket de mentira, visto do servidor. */
class Ponta extends EventEmitter {
  readyState = 1;
  bufferedAmount = 0;
  readonly #avisos: Avisos;
  readonly #ler = criarDestinatario();

  constructor(avisos: Avisos) {
    super();
    this.#avisos = avisos;
  }

  send(texto: string) {
    queueMicrotask(() => this.#avisos.aoReceber(this.#ler(texto)));
  }

  close(codigo: number) {
    if (this.readyState !== 1) return;
    this.largar();
    queueMicrotask(() => this.#avisos.aoFechar(codigo));
  }

  derrubar() {
    this.close(1006);
  }

  terminate() {
    this.derrubar();
  }

  /** A página fechou a conexão: só o servidor fica sabendo. */
  largar() {
    if (this.readyState !== 1) return;
    this.readyState = 3;
    this.emit('close');
  }
}

/** A rede entre uma página e o servidor, com as duas pontas na mão. */
class Rede {
  ligada = true;
  readonly conexoes: Ponta[] = [];
  readonly enviadas: MensagemCliente[] = [];
  readonly #salas: Salas;

  constructor(salas: Salas) {
    this.#salas = salas;
  }

  readonly abrirCanal = (avisos: Avisos): Canal => {
    const ws = new Ponta(avisos);
    this.conexoes.push(ws);
    queueMicrotask(() => {
      if (!this.ligada) return ws.derrubar();
      this.#salas.atender(ws as unknown as WebSocket, null);
      avisos.aoAbrir();
    });
    return {
      enviar: (msg) => {
        if (ws.readyState !== 1) return;
        this.enviadas.push(msg);
        ws.emit('message', JSON.stringify(msg), false);
      },
      fechar: () => ws.largar(),
    };
  };

  /** A conexão mais nova cai sem avisar. */
  cair() {
    existe(this.conexoes.at(-1)).derrubar();
  }
}

/** O que a tela tem agora, para os testes que já esperaram por isso. */
const salaDe = ({ jogo }: TipoDaLoja) => existe(jogo.sala);
const erroDe = ({ jogo }: TipoDaLoja) => existe(jogo.erro).codigo;

function montar() {
  const relogio = new RelogioFalso();
  const salas = new Salas({
    ...casa(relogio),
    maximo: 5,
    limites: new Limites({ salasPorEndereco: 0, relogio }),
    senha: null,
    avisar: (aviso) => assert.fail(aviso),
  });
  const pessoa = (guarda = criarGuarda(bloqueada(), bloqueada())) => {
    const rede = new Rede(salas);
    return { rede, guarda, loja: new Loja({ abrirCanal: rede.abrirCanal, guarda, relogio }) };
  };
  return { relogio, salas, pessoa };
}

/** Um navegador que não deixa guardar nada. */
const bloqueada = () =>
  criarMemoria(() => {
    throw new Error('memória bloqueada');
  });

/** O sessionStorage de uma aba, ou o localStorage de um navegador. */
function memoriaDeVerdade() {
  const itens = new Map<string, string>();
  return criarMemoria(() => ({
    getItem: (chave) => itens.get(chave) ?? null,
    setItem: (chave, valor) => void itens.set(chave, valor),
    removeItem: (chave) => void itens.delete(chave),
  }));
}

/** Ana numa partida com dois simulados, no momento de escrever. */
async function escrevendo() {
  const m = montar();
  const ana = m.pessoa();
  const { loja } = ana;
  loja.pedir({ tipo: 'criar', nome: 'Ana' });
  await m.relogio.avancar(0);
  for (let i = 0; i < 2; i++) loja.enviar({ tipo: 'adicionar-simulado' });
  loja.enviar({ tipo: 'iniciar' });
  await m.relogio.ate(() => loja.jogo.partida?.fase === 'escrita');
  return { ...m, ...ana };
}

test('abrir uma sala leva a ela e guarda o lugar, mesmo sem a memória do navegador', async () => {
  const { relogio, pessoa } = montar();
  const { loja, guarda } = pessoa();
  let avisos = 0;
  loja.assinar(() => avisos++);
  loja.pedir({ tipo: 'criar', nome: 'Ana' });
  assert.equal(loja.rede, 'ligando');
  await relogio.avancar(0);
  assert.equal(loja.rede, 'ligada');
  assert.equal(salaDe(loja).jogadores[0].nome, 'Ana');
  assert.equal(guarda.ler()?.codigo, salaDe(loja).codigo);
  assert.ok(avisos > 0);
});

test('um pedido recusado vira erro na tela, e dá para tentar de novo na mesma conexão', async () => {
  const { relogio, pessoa } = montar();
  const { loja, rede } = pessoa();
  loja.pedir({ tipo: 'criar', nome: 'IA' });
  await relogio.avancar(0);
  assert.equal(erroDe(loja), 'nome');
  assert.equal(loja.jogo.sala, null);
  loja.pedir({ tipo: 'criar', nome: 'Iara' });
  await relogio.avancar(0);
  assert.equal(loja.jogo.erro, null);
  assert.ok(loja.jogo.sala);
  assert.equal(rede.conexoes.length, 1);
});

test('trocar de ideia no meio do pedido larga a conexão que ainda abria', async () => {
  const { relogio, pessoa } = montar();
  const { loja, rede } = pessoa();
  loja.pedir({ tipo: 'criar', nome: 'Ana' });
  loja.entrar('Ana', 'ZZZZZ');
  await relogio.avancar(0);
  assert.equal(erroDe(loja), 'sala-inexistente');
  assert.equal(loja.jogo.sala, null);
  assert.deepEqual(
    rede.enviadas.map((m) => m.tipo),
    ['entrar'],
  );
  // A conexão que sobrou cai sozinha: não há o que explicar, porque nada se pedia.
  rede.cair();
  await relogio.avancar(0);
  assert.equal(loja.rede, 'parada');
  assert.equal(loja.jogo.erro, null);
  loja.tentarAgora();
  assert.equal(loja.rede, 'parada');
});

test('sem mudança no texto ou sem saldo, nada vai para o servidor', async () => {
  const { relogio, loja, rede } = await escrevendo();
  loja.escrever('isso é ');
  while (loja.jogo.saldo > 0) loja.usarSugestao('intrinsecamente');
  await relogio.avancar(1_000);
  const { texto } = loja.jogo.rascunho;
  const antes = rede.enviadas.length;
  loja.escrever(texto);
  loja.usarSugestao('intrinsecamente');
  loja.usarSugestao('palavra que ninguém ofereceu');
  await relogio.avancar(1_000);
  assert.equal(loja.jogo.rascunho.texto, texto);
  assert.equal(rede.enviadas.length, antes);
});

test('quem não lê o que recebe é desligado, para não encher a memória do servidor', async () => {
  const { relogio, salas, pessoa } = montar();
  const { loja, rede } = pessoa();
  loja.pedir({ tipo: 'criar', nome: 'Ana' });
  await relogio.avancar(0);
  existe(rede.conexoes[0]).bufferedAmount = 2 ** 24;
  loja.enviar({ tipo: 'adicionar-simulado' });
  await relogio.avancar(0);
  assert.equal(loja.rede, 'religando');
  await relogio.avancar(1_000);
  assert.equal(loja.rede, 'ligada');
  assert.equal(salaDe(loja).jogadores.length, 2);
  assert.equal(salas.resumo.salas, 1);
});

test('o erro some quando a pessoa tenta outra coisa', async () => {
  const { relogio, pessoa } = montar();
  const { loja } = pessoa();
  loja.pedir({ tipo: 'criar', nome: 'Ana' });
  await relogio.avancar(0);
  loja.enviar({ tipo: 'iniciar' });
  await relogio.avancar(0);
  assert.equal(erroDe(loja), 'poucos');
  loja.enviar({ tipo: 'adicionar-simulado' });
  await relogio.avancar(0);
  assert.equal(loja.jogo.erro, null, 'não pode reaparecer no fim da partida');
});

test('sem servidor, o pedido termina com uma explicação', async () => {
  const { relogio, pessoa } = montar();
  const { loja, rede } = pessoa();
  rede.ligada = false;
  loja.pedir({ tipo: 'criar', nome: 'Ana' });
  await relogio.avancar(0);
  assert.equal(loja.rede, 'parada');
  assert.equal(erroDe(loja), 'rede');
});

test('o que está guardado e não se entende é esquecido, sem atrapalhar o próximo lugar', () => {
  const lugar = { codigo: 'BCDFG', ficha: 'f' };
  for (const lixo of ['{', '"texto"', '[1, {"codigo": "BCDFG"}]', '{"codigo": 1, "ficha": "f"}']) {
    const [aba, navegador] = [memoriaDeVerdade(), memoriaDeVerdade()];
    aba.gravar('lugar', lixo);
    navegador.gravar('cadeiras', lixo);
    const guarda = criarGuarda(aba, navegador);
    assert.equal(guarda.ler(), null, lixo);
    assert.equal(guarda.cadeira('BCDFG'), undefined, lixo);
    guarda.gravar(lugar);
    assert.deepEqual(criarGuarda(aba, navegador).ler(), lugar);
    assert.equal(guarda.cadeira('BCDFG'), 'f');
  }
});

test('o que é da conexão, ou de uma partida que não está na tela, não mexe nela', () => {
  for (const msg of [{ tipo: 'pong' }, { tipo: 'ficha', codigo: 'BCDFG', ficha: 'f' }] as const) {
    assert.equal(aplicar(ESTADO_INICIAL, msg, 0), ESTADO_INICIAL);
  }
  const tokens: MensagemServidor = { tipo: 'tokens', itens: [{ autor: 'voce', fim: true }] };
  assert.equal(aplicar(ESTADO_INICIAL, tokens, 0), ESTADO_INICIAL);
});

test('recarregar a página devolve o mesmo lugar', async () => {
  const { relogio, pessoa } = montar();
  const antes = pessoa();
  antes.loja.pedir({ tipo: 'criar', nome: 'Ana' });
  await relogio.avancar(0);
  const { eu } = salaDe(antes.loja);
  antes.rede.cair();
  const depois = pessoa(antes.guarda);
  assert.equal(depois.loja.retomar(), true);
  assert.equal(depois.loja.rede, 'religando');
  await relogio.avancar(0);
  assert.equal(depois.loja.rede, 'ligada');
  assert.equal(salaDe(depois.loja).eu, eu);
});

test('se a sala guardada não existe mais, a tela inicial diz isso', async () => {
  const { relogio, pessoa } = montar();
  const { loja, guarda } = pessoa();
  assert.equal(loja.retomar(), false);
  guarda.gravar({ codigo: 'ZZZZZ', ficha: 'velha' });
  loja.retomar();
  await relogio.avancar(0);
  assert.equal(loja.jogo.fora, 'fechada');
  assert.equal(loja.jogo.volta, null);
  assert.equal(guarda.ler(), null);
  assert.equal(loja.rede, 'parada');
});

test('quem demora a voltar perde o lugar, mas não o caminho da sala', async () => {
  const { relogio, pessoa } = montar();
  const [ana, beto] = [pessoa(), pessoa()];
  ana.loja.pedir({ tipo: 'criar', nome: 'Ana' });
  await relogio.avancar(0);
  const { codigo } = salaDe(ana.loja);
  beto.loja.entrar('Beto', codigo);
  await relogio.avancar(0);
  beto.rede.ligada = false;
  beto.rede.cair();
  await relogio.avancar(10 * 60_000);
  assert.equal(salaDe(ana.loja).jogadores.length, 1);

  beto.rede.ligada = true;
  beto.loja.tentarAgora();
  await relogio.avancar(0);
  assert.equal(beto.loja.jogo.fora, 'expirou');
  assert.equal(beto.loja.jogo.volta, codigo);
  assert.equal(beto.guarda.ler(), null);
  beto.loja.entrar('Beto', codigo);
  await relogio.avancar(0);
  assert.equal(beto.loja.jogo.volta, null);
  assert.equal(salaDe(ana.loja).jogadores.length, 2);
});

test('uma página de antes da atualização não insiste, e fica com o convite', async () => {
  const { relogio, pessoa } = montar();
  const memoria = memoriaDeVerdade();
  let mudancas = 0;
  const { loja, rede, guarda } = pessoa(criarGuarda(memoria, memoria, () => mudancas++));
  rede.ligada = false;
  loja.entrar('Ana', 'BCDFG');
  existe(rede.conexoes[0]).close(4002);
  await relogio.avancar(60_000);
  assert.equal(erroDe(loja), 'versao');
  assert.equal(loja.rede, 'parada');
  assert.equal(rede.conexoes.length, 1);
  assert.equal(mudancas, 0, 'o convite saiu do endereço');

  // Quem estava numa sala a perdeu junto: elas não passam de uma versão para a outra.
  rede.ligada = true;
  loja.pedir({ tipo: 'criar', nome: 'Ana' });
  await relogio.avancar(0);
  assert.ok(guarda.ler());
  existe(rede.conexoes.at(-1)).close(4002);
  await relogio.avancar(60_000);
  assert.equal(erroDe(loja), 'versao');
  assert.equal(guarda.ler(), null);
  assert.equal(rede.conexoes.length, 2);
});

test('a queda no meio da escrita não perde o que se digitou enquanto isso', async () => {
  const { relogio, loja, rede } = await escrevendo();
  loja.escrever('comecei a escrever');
  await relogio.avancar(100);
  rede.cair();
  await relogio.avancar(0);
  assert.equal(loja.rede, 'religando');
  loja.escrever('comecei a escrever e continuei sem rede');
  await relogio.avancar(1_000);
  assert.equal(loja.rede, 'ligada');
  assert.equal(loja.jogo.rascunho.texto, 'comecei a escrever e continuei sem rede');
  assert.deepEqual(rede.enviadas.at(-1), {
    tipo: 'rascunho',
    texto: 'comecei a escrever e continuei sem rede',
  });
});

test('as tentativas espaçam, e a rede de volta não precisa esperar a próxima', async () => {
  const { relogio, loja, rede } = await escrevendo();
  rede.ligada = false;
  rede.cair();
  await relogio.avancar(20_000);
  const tentadas = rede.conexoes.length;
  assert.ok(tentadas >= 5 && tentadas <= 7, `tentou ${tentadas} vezes`);
  rede.ligada = true;
  loja.tentarAgora();
  await relogio.avancar(0);
  assert.equal(loja.rede, 'ligada');
});

test('teclas seguidas viram um envio só', async () => {
  const { relogio, loja, rede } = await escrevendo();
  const antes = rede.enviadas.length;
  for (const texto of ['o', 'oi', 'oi ', 'oi g', 'oi ge']) loja.escrever(texto);
  await relogio.avancar(200);
  assert.deepEqual(rede.enviadas.slice(antes), [{ tipo: 'rascunho', texto: 'oi ge' }]);
});

test('a sugestão gasta o saldo, e o que se digitou logo depois fica', async () => {
  const { relogio, loja } = await escrevendo();
  const { saldo } = loja.jogo;
  loja.escrever('isso é fundam');
  loja.usarSugestao('fundamental');
  assert.equal(loja.jogo.rascunho.texto, 'isso é fundamental ');
  loja.escrever('isso é fundamental para');
  await relogio.avancar(200);
  assert.equal(loja.jogo.saldo, saldo - 1);
  assert.equal(loja.jogo.rascunho.texto, 'isso é fundamental para');
});

test('alcançado pelo stream, o texto volta ao que o servidor travou', async () => {
  const { relogio, loja } = await escrevendo();
  loja.escrever('uma frase que ninguém termin');
  await relogio.ate(() => loja.jogo.rascunho.cortada);
  const { texto, publicado, marcas } = loja.jogo.rascunho;
  assert.equal(texto, 'uma frase que ninguém termin');
  assert.equal(publicado, texto.length);
  assert.equal(marcas.at(-1), publicado);
  loja.escrever(`${texto}ou`);
  await relogio.avancar(200);
  assert.equal(loja.jogo.rascunho.texto, texto);
});

test('terminada a mensagem, mexer nela volta a deixar em aberto', async () => {
  const { relogio, loja } = await escrevendo();
  loja.terminar();
  assert.equal(loja.jogo.rascunho.pronta, false, 'vazia não termina');
  loja.escrever('pronto');
  loja.terminar();
  await relogio.avancar(200);
  assert.equal(loja.jogo.rascunho.pronta, true);
  loja.escrever('pronto mesmo');
  assert.equal(loja.jogo.rascunho.pronta, false);
});

test('o mesmo lugar em duas abas fica com a mais nova, e dá para pegar de volta', async () => {
  const { relogio, pessoa } = montar();
  const a = pessoa();
  a.loja.pedir({ tipo: 'criar', nome: 'Ana' });
  await relogio.avancar(0);
  const b = pessoa(a.guarda);
  b.loja.retomar();
  await relogio.avancar(0);
  assert.equal(a.loja.rede, 'outra-aba');
  assert.equal(b.loja.rede, 'ligada');
  await relogio.avancar(60_000);
  assert.equal(b.loja.rede, 'ligada', 'as abas não podem ficar disputando');
  a.loja.retomar();
  await relogio.avancar(0);
  assert.equal(a.loja.rede, 'ligada');
  assert.equal(b.loja.rede, 'outra-aba');
});

test('a mesma sala em outra aba do navegador cai no mesmo lugar, e não numa segunda pessoa', async () => {
  const { relogio, pessoa } = montar();
  const navegador = memoriaDeVerdade();
  const aba = () => pessoa(criarGuarda(memoriaDeVerdade(), navegador));
  const primeira = aba();
  primeira.loja.pedir({ tipo: 'criar', nome: 'Ana' });
  await relogio.avancar(0);
  const { codigo, eu } = salaDe(primeira.loja);
  const segunda = aba();
  segunda.loja.entrar('Ana de novo', codigo);
  await relogio.avancar(0);
  assert.equal(salaDe(segunda.loja).eu, eu);
  assert.equal(salaDe(segunda.loja).jogadores.length, 1);
  assert.equal(primeira.loja.rede, 'outra-aba');
  const deOutraPessoa = pessoa(criarGuarda(memoriaDeVerdade(), memoriaDeVerdade()));
  deOutraPessoa.loja.entrar('Beto', codigo);
  await relogio.avancar(0);
  assert.notEqual(salaDe(deOutraPessoa.loja).eu, eu);
});

test('a memória das rodadas chega à tela e sobrevive a uma página recarregada', async () => {
  const { relogio, pessoa } = montar();
  const antes = pessoa();
  antes.loja.pedir({ tipo: 'treinar', nome: 'Ana' });
  await relogio.avancar(0);
  assert.deepEqual(antes.loja.jogo.passadas, []);
  await relogio.ate(() => antes.loja.jogo.partida?.rodada === 2);
  const { passadas } = antes.loja.jogo;
  assert.equal(passadas.length, 1);
  antes.rede.cair();
  const depois = pessoa(antes.guarda);
  depois.loja.retomar();
  await relogio.avancar(0);
  assert.deepEqual(depois.loja.jogo.passadas, passadas);
});

test('sair funciona com e sem conexão', async () => {
  const { relogio, pessoa } = montar();
  const { loja, rede, guarda } = pessoa();
  for (const derruba of [false, true]) {
    loja.pedir({ tipo: 'criar', nome: 'Ana' });
    await relogio.avancar(0);
    assert.ok(loja.jogo.sala);
    if (derruba) {
      rede.ligada = false;
      rede.cair();
      await relogio.avancar(0);
    }
    loja.sair();
    await relogio.avancar(0);
    assert.equal(loja.jogo.fora, 'saiu');
    assert.equal(loja.rede, 'parada');
    assert.equal(guarda.ler(), null);
  }
  assert.equal(relogio.pendentes > 0, true, 'a sala vazia ainda espera por quem caiu');
});

test('o treino dentro da página não vira lugar para voltar, nem atende outro pedido', async () => {
  const { relogio, pessoa } = montar();
  const { rede, guarda } = pessoa();
  const treino = criarCanalLocal(casa(relogio));
  const abertos: string[] = [];
  const loja = new Loja({
    guarda,
    relogio,
    abrirCanal(avisos, primeira) {
      abertos.push(primeira.tipo);
      if (primeira.tipo !== 'treinar') return rede.abrirCanal(avisos);
      return abrirQuandoDer(() => Promise.resolve(treino), avisos);
    },
  });
  assert.equal(loja.aqui, false);
  for (const nome of ['IA', 'Ana']) {
    loja.pedir({ tipo: 'treinar', nome });
    await relogio.avancar(0);
  }
  assert.ok(loja.jogo.partida);
  assert.equal(loja.aqui, true);
  assert.equal(guarda.ler(), null);
  assert.deepEqual(abertos, ['treinar'], 'a sala da página já estava aberta');

  loja.sair();
  await relogio.avancar(0);
  assert.equal(loja.jogo.fora, 'saiu');
  loja.pedir({ tipo: 'criar', nome: 'Ana' });
  await relogio.avancar(0);
  assert.equal(loja.aqui, false);
  assert.equal(guarda.ler()?.codigo, salaDe(loja).codigo);
  assert.deepEqual(abertos, ['treinar', 'criar']);
});

test('um canal que demora a existir abre tarde, avisa se falhar e some se ninguém o quer', async () => {
  const aberturas = [
    Promise.withResolvers<ReturnType<typeof criarCanalLocal>>(),
    Promise.withResolvers<ReturnType<typeof criarCanalLocal>>(),
    Promise.withResolvers<ReturnType<typeof criarCanalLocal>>(),
  ];
  const { relogio, pessoa } = montar();
  let vez = 0;
  const loja = new Loja({
    guarda: pessoa().guarda,
    relogio,
    abrirCanal: (avisos) => abrirQuandoDer(() => aberturas[vez++].promise, avisos),
  });
  const treinar = () => loja.pedir({ tipo: 'treinar', nome: 'Ana' });
  treinar();
  await relogio.avancar(1_000);
  assert.equal(loja.rede, 'ligando');
  aberturas[0].reject(new Error('sem internet'));
  await relogio.avancar(0);
  assert.equal(erroDe(loja), 'rede');
  assert.equal(loja.rede, 'parada');

  // A pessoa não esperou. O que chega depois é do pedido que ela trocou.
  treinar();
  treinar();
  let abriu = 0;
  const treino = criarCanalLocal(casa(relogio));
  const contar: typeof treino = (avisos) => {
    abriu++;
    return treino(avisos);
  };
  aberturas[1].resolve(contar);
  await relogio.avancar(0);
  assert.equal(abriu, 0);
  assert.equal(loja.rede, 'ligando');
  aberturas[2].resolve(contar);
  await relogio.avancar(0);
  assert.equal(abriu, 1);
  assert.equal(loja.rede, 'ligada');
  assert.ok(loja.jogo.partida);
  loja.sair();
  await relogio.avancar(0);
});

test('o treino inteiro roda dentro da página, até o placar', async () => {
  const relogio = new RelogioFalso();
  const guarda = criarGuarda(bloqueada(), bloqueada());
  const loja = new Loja({ abrirCanal: criarCanalLocal(casa(relogio)), guarda, relogio });
  loja.pedir({ tipo: 'treinar', nome: 'IA' });
  await relogio.avancar(0);
  assert.equal(erroDe(loja), 'nome');
  loja.pedir({ tipo: 'treinar', nome: 'Ana' });
  await relogio.avancar(0);
  assert.equal(loja.jogo.partida?.fase, 'abertura');
  loja.assinar(() => {
    const { partida, rascunho } = loja.jogo;
    if (partida?.fase === 'escrita' && rascunho.texto === '') loja.escrever('oi, sou gente ');
    if (partida?.podeVotar && partida.voto === null) {
      loja.enviar({ tipo: 'votar', em: partida.outros[0] });
    }
    if (partida?.revelacao?.continuou === false) loja.enviar({ tipo: 'continuar' });
  });
  await relogio.ate(() => loja.jogo.partida?.fase === 'fim');
  const fim = existe(loja.jogo.partida?.fim);
  assert.equal(fim.rodadas.length, 3);
  assert.equal(fim.placar.length, 5);
  assert.ok(fim.rodadas.every((r) => r.falas.flat().some((m) => m.voce && !m.silencio)));
  loja.sair();
  await relogio.avancar(0);
  assert.equal(loja.jogo.fora, 'saiu');
});
