import assert from 'node:assert/strict';
import test from 'node:test';
import { Partida } from '../publico/jogo/partida.js';
import { CONFIG_PADRAO, TEMPOS, tempoEscrita } from '../publico/jogo/regras.js';
import { RelogioFalso } from '../publico/jogo/relogio.js';
import { sorteioComSemente } from '../publico/jogo/sorteio.js';
import { cerebroFixo, humano, simulado, tokenizador } from './apoio.js';

function montar({ config = {}, jogadores, cerebro = cerebroFixo(), semente = 1 } = {}) {
  const relogio = new RelogioFalso();
  const lotes = [];
  const partida = new Partida({
    jogadores: jogadores ?? ['a', 'b', 'c'].map((id) => humano(id)),
    config: { ...CONFIG_PADRAO, rodadas: 3, falas: 1, ...config },
    relogio,
    sorteio: sorteioComSemente(semente),
    tokenizador,
    cerebroDe: () => cerebro,
    aoMudar: () => {},
    aoPublicar: (lote) => lotes.push(lote),
  });
  return { partida, relogio, lotes, cerebro };
}

const fase = (m, nome) => m.relogio.ate(() => m.partida.fase === nome);
/** A identidade com que `id` vê a IA: o único autor que nenhum humano assume. */
function iaPara(partida, id, humanos) {
  const vista = partida.vistaDe(id);
  const mensagens = vista.falas.at(-1);
  const dos = new Set(humanos.map((h) => partida.vistaDe(h).falas.at(-1).at(-1).trechos[0]?.texto));
  return mensagens.find((m) => m.autor !== 'voce' && !dos.has(m.trechos[0]?.texto)).autor;
}

async function escreverTodos(m, humanos, sufixo = '') {
  await fase(m, 'escrita');
  for (const id of humanos) assert.ok(m.partida.terminar(id, `mensagem de ${id}${sufixo}`));
}

test('uma rodada passa por todas as fases, na ordem', async () => {
  const m = montar();
  const vistas = [];
  m.partida.iniciar();
  assert.equal(m.partida.fase, 'abertura');
  for (const nome of ['escrita', 'stream', 'leitura', 'votacao', 'revelacao', 'abertura']) {
    await fase(m, nome);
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
  const { rascunho } = m.partida.vistaDe('a');
  assert.deepEqual([rascunho.texto, rascunho.cortada], [texto, true]);
  assert.equal(m.partida.escrever('a', `${texto}ou`), false);
  await fase(m, 'escrita');
  assert.equal(m.partida.vistaDe('a').rascunho.texto, '');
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
  const textos = m.partida.vistaDe('a').falas[0].map((f) => f.trechos.map((t) => t.texto).join(''));
  assert.ok(textos.includes(mensagem));
});

test('com alguém ainda escrevendo, o blefe sai cortado no meio de uma palavra', async () => {
  const mensagem = 'esta frase comprida fica pela metade porque a inteligência resolveu blefar';
  const m = montar({ cerebro: cerebroFixo({ mensagem, incompleta: true }) });
  m.partida.iniciar();
  await fase(m, 'votacao');
  const [dela] = m.partida.vistaDe('a').falas[0].filter((f) => f.trechos.length > 0);
  const texto = dela.trechos[0].texto;
  assert.ok(mensagem.startsWith(texto) && texto.length < mensagem.length, texto);
  assert.match(mensagem[texto.length], /\p{L}/u);
  assert.match(texto.at(-1), /\p{L}/u);
});

test('cada observador vê identidades próprias, e elas mudam a cada rodada', async () => {
  const humanos = ['a', 'b', 'c', 'd', 'e', 'f'];
  const m = montar({ jogadores: humanos.map((id) => humano(id)) });
  m.partida.iniciar();
  const mapas = [];
  for (let rodada = 1; rodada <= 3; rodada++) {
    await escreverTodos(m, humanos, ` na ${rodada}`);
    await fase(m, 'votacao');
    for (const id of humanos) {
      const vista = m.partida.vistaDe(id);
      const mensagens = vista.falas[0];
      const deA = mensagens.find((f) => f.trechos[0]?.texto.startsWith('mensagem de f'));
      if (id !== 'f') mapas.push(deA.autor);
      assert.equal(new Set(vista.outros).size, 6);
      assert.equal(mensagens.at(-1).autor, 'voce');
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
  const vista = m.partida.vistaDe('a');
  const b = vista.falas[0].find((f) => f.trechos[0].texto === 'mensagem de b').autor;
  m.partida.terminar('a', `concordo com @${b} demais`);
  await fase(m, 'votacao');
  const lida = (id) =>
    m.partida.vistaDe(id).falas[1].find((f) => f.trechos[0]?.texto === 'concordo com ').trechos[1];
  assert.deepEqual(lida('b'), { mencao: 'voce' });
  const bParaC = m.partida
    .vistaDe('c')
    .falas[0].find((f) => f.trechos[0].texto === 'mensagem de b').autor;
  assert.deepEqual(lida('c'), { mencao: bParaC });
  assert.deepEqual(lida('a'), { mencao: b });
});

test('o voto é traduzido de volta e pontua como no rascunho', async () => {
  const m = montar({ cerebro: cerebroFixo({ mensagem: 'sou a IA' }) });
  m.partida.iniciar();
  await escreverTodos(m, ['a', 'b', 'c']);
  await fase(m, 'votacao');
  const humanos = ['a', 'b', 'c'];
  const vota = (id, texto) => {
    const alvo = m.partida
      .vistaDe(id)
      .falas[0].find((f) => f.trechos[0].texto === texto).autor;
    assert.ok(m.partida.votar(id, alvo));
  };
  vota('a', 'sou a IA');
  vota('b', 'mensagem de c');
  vota('c', 'mensagem de b');
  assert.equal(m.partida.fase, 'revelacao');
  const r = m.partida.historico[0];
  const votoDaIa = r.votos.get('ia-1');
  const extra = (id) => (votoDaIa === id ? 1 : 0);
  assert.equal(r.pontos.get('a').total, 3 + extra('a'));
  assert.equal(r.pontos.get('b').total, 1 + extra('b'));
  assert.equal(r.pontos.get('c').total, 1 + extra('c'));
  // Dois humanos não votaram nela: dois pontos por cada um.
  assert.equal(r.pontos.get('ia-1').total, 4);
  const { revelacao } = m.partida.vistaDe('a');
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
  assert.equal(m.partida.rascunhoDe('a').texto, 'isso é intrinsecamente ');
  assert.equal(m.partida.saldoDe('a'), 3);
  assert.equal(m.partida.usarSugestao('a', 'isso é intrins', 'banana'), false);
  assert.equal(m.partida.saldoDe('a'), 3);
  for (const _ of [1, 2, 3]) assert.ok(m.partida.usarSugestao('a', 'fund', 'fundamental'));
  assert.equal(m.partida.usarSugestao('a', 'fund', 'fundamental'), false);
  assert.equal(m.partida.saldoDe('b'), 4);
});

test('surpresa: os lugares não mudam, e o banco vota', async () => {
  const humanos = ['a', 'b', 'c', 'd', 'e'];
  const quantas = new Set();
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
    const r = m.partida.historico[0];
    assert.equal(r.ias.length, banco);
    quantas.add(banco);
    for (const id of humanos) assert.equal(r.pontos.get(id).acerto, banco === 0 ? 3 : 0);
    assert.equal(m.partida.vistaDe('a').revelacao.ias.length, banco);
    m.partida.parar();
  }
  assert.deepEqual([...quantas].sort(), [0, 1, 2]);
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
  for (const id of ['a', 'b', 'c', 'd']) {
    const alvo = m.partida
      .vistaDe(id)
      .falas[0].find((f) => f.trechos[0].texto === 'mensagem de e').autor;
    m.partida.votar(id, alvo);
  }
  m.partida.votar('e', m.partida.vistaDe('e').outros[0]);
  assert.equal(m.partida.fase, 'revelacao');
  const v = m.partida.vistaDe('a');
  assert.equal(v.revelacao.ias, null);
  assert.equal(v.revelacao.acertou, null);
  assert.equal(v.revelacao.pontos, null);
  assert.equal(v.pontos, null);
  assert.equal(v.revelacao.eliminadoEraIa, false);
  assert.equal(m.partida.vistaDe('e').revelacao.eliminado, 'voce');
  await m.relogio.ate(() => m.partida.vistaDe('a').rodada === 2);
  assert.equal(m.partida.vistaDe('e').papel, 'eliminado');
  assert.equal(m.partida.vistaDe('e').outros.length, 5);
  assert.equal(m.partida.vistaDe('a').outros.length, 4);
});

test('eliminação: o voto de quem já saiu rende ponto, mas não decide', async () => {
  const humanos = ['a', 'b', 'c', 'd', 'e'];
  const m = montar({
    config: { modo: 'eliminacao', rodadas: 5 },
    cerebro: cerebroFixo({ mensagem: 'sou a IA' }),
    jogadores: humanos.map((id) => humano(id)),
  });
  m.partida.iniciar();
  const votar = (id, texto) =>
    m.partida.votar(
      id,
      m.partida.vistaDe(id).falas[0].find((f) => f.trechos[0]?.texto === texto).autor,
    );
  await escreverTodos(m, humanos);
  await fase(m, 'votacao');
  for (const id of ['a', 'b', 'c', 'd']) votar(id, 'mensagem de e');
  votar('e', 'mensagem de a');
  await m.relogio.ate(() => m.partida.vistaDe('a').rodada === 2);
  await escreverTodos(m, ['a', 'b', 'c', 'd']);
  await fase(m, 'votacao');
  votar('a', 'sou a IA');
  votar('b', 'sou a IA');
  votar('c', 'sou a IA');
  votar('d', 'mensagem de a');
  votar('e', 'sou a IA');
  const r = m.partida.historico[1];
  assert.equal(r.recebidos.get('ia-1'), 3);
  assert.equal(r.pontos.get('e').acerto, 3);
  assert.equal(r.eliminado, 'ia-1');
  await fase(m, 'fim');
  assert.equal(m.partida.motivo, 'ia-fora');
  assert.equal(m.partida.vistaDe('a').fim.veredito, 'sala');
});

test('eliminação: a IA vence quando sobra tanto humano quanto IA', async () => {
  const humanos = ['a', 'b', 'c'];
  const m = montar({ config: { modo: 'eliminacao', rodadas: 7 } });
  m.partida.iniciar();
  for (const alvo of ['c', 'b']) {
    const vivos = humanos.filter((h) => m.partida.vistaDe(h).papel === 'escreve');
    await escreverTodos(m, vivos);
    await fase(m, 'votacao');
    for (const id of vivos) {
      const v = m.partida.vistaDe(id);
      const em = v.falas[0].find((f) => f.trechos[0]?.texto === `mensagem de ${alvo}`);
      m.partida.votar(id, em.autor === 'voce' ? v.outros[0] : em.autor);
    }
    // Empate é possível por causa do voto da IA; nesse caso ninguém sai.
    if (m.partida.historico.at(-1).eliminado === null) return;
    await m.relogio.ate(() => ['abertura', 'fim'].includes(m.partida.fase));
  }
  assert.equal(m.partida.motivo, 'ia-venceu');
});

test('os temas não se repetem na partida, e os já vistos ficam para depois', async () => {
  const m = montar({ config: { rodadas: 3 } });
  m.partida.iniciar();
  const perguntas = [];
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
  const pendentes = [];
  const cerebro = {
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

test('se a IA falha, fica em silêncio e vota em alguém: o jogo não para', async () => {
  const cerebro = {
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
  const { fim } = m.partida.vistaDe('a');
  assert.deepEqual(fim.placar.map((l) => l.nome).sort(), ['Pessoa a', 'Pessoa b', 'Pessoa c']);
  assert.equal(fim.placar.find((l) => l.voce).nome, 'Pessoa a');
  assert.equal(fim.rodadas.length, 3);
  assert.equal(fim.rodadas[0].falas.length, 2);
  assert.deepEqual(fim.rodadas[0].ias, ['IA']);
  assert.equal(fim.ias[0].mensagens, 6);
  assert.ok(fim.tokens > fim.palavras);
  assert.equal(m.partida.vistaDe('b').fim.placar.find((l) => l.voce).nome, 'Pessoa b');
});
