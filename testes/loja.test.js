import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { RelogioFalso } from '../publico/jogo/relogio.js';
import { sorteioComSemente } from '../publico/jogo/sorteio.js';
import { criarCanalLocal } from '../publico/app/local.js';
import { Loja } from '../publico/app/loja.js';
import { criarGuarda, criarMemoria } from '../publico/app/memoria.js';
import { Limites } from '../servidor/limites.js';
import { Salas } from '../servidor/salas.js';
import { tokenizador } from './apoio.js';

const casa = (relogio, semente = 5) => ({
  relogio,
  sorteio: sorteioComSemente(semente),
  tokenizador,
  ia: { modelo: null },
  criarIA: (reserva) => reserva,
  criarElenco: () => null,
  registro: null,
});

/** Um WebSocket de mentira, com as duas pontas na mão. */
function criarRede(salas) {
  const rede = { ligada: true, conexoes: [], enviadas: [] };
  rede.abrirCanal = ({ aoAbrir, aoReceber, aoFechar }) => {
    const ws = Object.assign(new EventEmitter(), { readyState: 1, bufferedAmount: 0 });
    const acabar = (codigo) => {
      if (ws.readyState !== 1) return;
      ws.readyState = 3;
      ws.emit('close');
      queueMicrotask(() => aoFechar(codigo));
    };
    ws.send = (texto) => queueMicrotask(() => aoReceber(JSON.parse(texto)));
    ws.close = acabar;
    ws.derrubar = () => acabar(1006);
    rede.conexoes.push(ws);
    queueMicrotask(() => {
      if (!rede.ligada) return acabar(1006);
      salas.atender(ws, null);
      aoAbrir();
    });
    return {
      enviar(msg) {
        if (ws.readyState !== 1) return;
        rede.enviadas.push(msg);
        ws.emit('message', JSON.stringify(msg), false);
      },
      fechar() {
        if (ws.readyState !== 1) return;
        ws.readyState = 3;
        ws.emit('close');
      },
    };
  };
  return rede;
}

function montar() {
  const relogio = new RelogioFalso();
  const salas = new Salas({
    ...casa(relogio),
    maximo: 5,
    limites: new Limites({ salasPorEndereco: 0, relogio }),
    senha: null,
    avisar: assert.fail,
  });
  const pessoa = (guarda = criarGuarda(bloqueada, bloqueada)) => {
    const rede = criarRede(salas);
    return { rede, guarda, loja: new Loja({ abrirCanal: rede.abrirCanal, guarda, relogio }) };
  };
  return { relogio, salas, pessoa };
}

/** Um navegador que não deixa guardar nada. */
const bloqueada = criarMemoria(() => {
  throw new Error('memória bloqueada');
});

/** O sessionStorage de uma aba, ou o localStorage de um navegador. */
function memoriaDeVerdade() {
  const itens = new Map();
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
  assert.equal(loja.jogo.sala.jogadores[0].nome, 'Ana');
  assert.equal(guarda.ler().codigo, loja.jogo.sala.codigo);
  assert.ok(avisos > 0);
});

test('um pedido recusado vira erro na tela, e dá para tentar de novo na mesma conexão', async () => {
  const { relogio, pessoa } = montar();
  const { loja, rede } = pessoa();
  loja.pedir({ tipo: 'criar', nome: 'IA' });
  await relogio.avancar(0);
  assert.equal(loja.jogo.erro.codigo, 'nome');
  assert.equal(loja.jogo.sala, null);
  loja.pedir({ tipo: 'criar', nome: 'Iara' });
  await relogio.avancar(0);
  assert.equal(loja.jogo.erro, null);
  assert.ok(loja.jogo.sala);
  assert.equal(rede.conexoes.length, 1);
});

test('o erro some quando a pessoa tenta outra coisa', async () => {
  const { relogio, pessoa } = montar();
  const { loja } = pessoa();
  loja.pedir({ tipo: 'criar', nome: 'Ana' });
  await relogio.avancar(0);
  loja.enviar({ tipo: 'iniciar' });
  await relogio.avancar(0);
  assert.equal(loja.jogo.erro.codigo, 'poucos');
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
  assert.equal(loja.jogo.erro.codigo, 'rede');
});

test('recarregar a página devolve o mesmo lugar', async () => {
  const { relogio, pessoa } = montar();
  const antes = pessoa();
  antes.loja.pedir({ tipo: 'criar', nome: 'Ana' });
  await relogio.avancar(0);
  const { eu } = antes.loja.jogo.sala;
  antes.rede.conexoes[0].derrubar();
  const depois = pessoa(antes.guarda);
  assert.equal(depois.loja.retomar(), true);
  assert.equal(depois.loja.rede, 'religando');
  await relogio.avancar(0);
  assert.equal(depois.loja.rede, 'ligada');
  assert.equal(depois.loja.jogo.sala.eu, eu);
});

test('se a sala guardada não existe mais, a tela inicial diz isso', async () => {
  const { relogio, pessoa } = montar();
  const { loja, guarda } = pessoa();
  assert.equal(loja.retomar(), false);
  guarda.gravar({ codigo: 'ZZZZZ', ficha: 'velha' });
  loja.retomar();
  await relogio.avancar(0);
  assert.equal(loja.jogo.fora, 'expirou');
  assert.equal(guarda.ler(), null);
  assert.equal(loja.rede, 'parada');
});

test('a queda no meio da escrita não perde o que se digitou enquanto isso', async () => {
  const { relogio, loja, rede } = await escrevendo();
  loja.escrever('comecei a escrever');
  await relogio.avancar(100);
  rede.conexoes.at(-1).derrubar();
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
  rede.conexoes.at(-1).derrubar();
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
  const { codigo, eu } = primeira.loja.jogo.sala;
  const segunda = aba();
  segunda.loja.entrar('Ana de novo', codigo);
  await relogio.avancar(0);
  assert.equal(segunda.loja.jogo.sala.eu, eu);
  assert.equal(segunda.loja.jogo.sala.jogadores.length, 1);
  assert.equal(primeira.loja.rede, 'outra-aba');
  const deOutraPessoa = pessoa(criarGuarda(memoriaDeVerdade(), memoriaDeVerdade()));
  deOutraPessoa.loja.entrar('Beto', codigo);
  await relogio.avancar(0);
  assert.notEqual(deOutraPessoa.loja.jogo.sala.eu, eu);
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
  antes.rede.conexoes[0].derrubar();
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
      rede.conexoes.at(-1).derrubar();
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

test('o treino inteiro roda dentro da página, até o placar', async () => {
  const relogio = new RelogioFalso();
  const guarda = criarGuarda(bloqueada, bloqueada);
  const loja = new Loja({ abrirCanal: criarCanalLocal(casa(relogio)), guarda, relogio });
  loja.pedir({ tipo: 'treinar', nome: 'IA' });
  await relogio.avancar(0);
  assert.equal(loja.jogo.erro.codigo, 'nome');
  loja.pedir({ tipo: 'treinar', nome: 'Ana' });
  await relogio.avancar(0);
  assert.equal(loja.jogo.partida.fase, 'abertura');
  loja.assinar(() => {
    const { partida, rascunho } = loja.jogo;
    if (partida?.fase === 'escrita' && rascunho.texto === '') loja.escrever('oi, sou gente ');
    if (partida?.podeVotar && partida.voto === null) {
      loja.enviar({ tipo: 'votar', em: partida.outros[0] });
    }
    if (partida?.revelacao?.continuou === false) loja.enviar({ tipo: 'continuar' });
  });
  await relogio.ate(() => loja.jogo.partida.fase === 'fim');
  const { fim } = loja.jogo.partida;
  assert.equal(fim.rodadas.length, 3);
  assert.equal(fim.placar.length, 5);
  assert.ok(fim.rodadas.every((r) => r.falas.flat().some((m) => m.voce && !m.silencio)));
  loja.sair();
  await relogio.avancar(0);
  assert.equal(loja.jogo.fora, 'saiu');
});
