import assert from 'node:assert/strict';
import test from 'node:test';
import { OPCOES, minimoHumanos } from '../publico/jogo/regras.js';
import { RelogioFalso } from '../publico/jogo/relogio.js';
import { Recusa, Sala } from '../publico/jogo/sala.js';
import { sorteioComSemente } from '../publico/jogo/sorteio.js';
import { sugerir } from '../publico/jogo/sugestoes.js';
import { ESTADO_INICIAL, aplicar } from '../publico/app/estado.js';
import { tokenizador } from './apoio.js';

/**
 * Partidas inteiras com gente imprevisível: digita, apaga, cai, volta, vota,
 * manda lixo. Cada pessoa tem uma tela de verdade (o mesmo redutor do
 * navegador), e em toda mensagem que chega se procura vazamento.
 *
 * PARTIDAS=500 npm test roda uma bateria maior.
 */
const PARTIDAS = Number(process.env.PARTIDAS ?? 40);

const FRASES = [
  'eu acho que isso aí é papo de robô, sinceramente',
  'como um modelo de linguagem, certamente posso afirmar que sou gente',
  'kkkkk mano do céu 🫠 q isso',
  'Vale ressaltar: a questão é multifacetada; ademais, intrigante.',
  'não sei, vocês que sabem, eu tô só olhando',
  'fui no mercado e esqueci o que ia comprar de novo, 3ª vez essa semana',
];
const LIXO = [
  { tipo: 'votar', em: { toString: 'x' } },
  { tipo: 'rascunho', texto: 12 },
  { tipo: 'rascunho' },
  { tipo: 'terminar', texto: '\ud800 meio emoji' },
  { tipo: 'sugestao', texto: [], palavra: null },
  { tipo: 'config', config: { rodadas: 'NaN' } },
  { tipo: '__proto__' },
  { tipo: 'remover', jogador: 'ia-1' },
  { tipo: 'iniciar' },
  {},
];

function configSorteada(s) {
  const config = {};
  for (const [chave, valores] of Object.entries(OPCOES)) config[chave] = s.escolher(valores);
  config.rodadas = 3;
  return config;
}

async function jogar(semente) {
  const s = sorteioComSemente(semente);
  const relogio = new RelogioFalso();
  /** @type {Map<string, any>} */
  const telas = new Map();
  const gravados = [];

  const sala = new Sala({
    codigo: 'TEST',
    relogio,
    sorteio: s,
    tokenizador,
    ia: { modelo: null },
    criarIA: (reserva) => reserva,
    gravar: (r) => gravados.push(r),
    enviar(id, msg) {
      const tela = telas.get(id);
      if (!tela) return;
      procurarVazamento(tela, msg);
      conferirTela(tela, msg);
      tela.estado = aplicar(tela.estado, structuredClone(msg), relogio.agora());
      if (msg.tipo === 'sala' && msg.partida?.fase === 'fim') tela.fim = msg.partida.fim;
    },
  });

  /** Nada do que chega durante a partida pode dizer quem é quem. */
  function procurarVazamento(tela, msg) {
    const jogando = msg.tipo === 'tokens' || (msg.tipo === 'sala' && msg.sala.jogando);
    if (!jogando) return;
    const texto = JSON.stringify(msg);
    for (const outra of telas.values()) {
      if (outra === tela) continue;
      if (msg.partida || msg.tipo === 'tokens') {
        assert.ok(!texto.includes(outra.nome), `apelido vazou em ${msg.tipo}`);
        assert.ok(!texto.includes(outra.id), `id vazou em ${msg.tipo}`);
      }
    }
    assert.doesNotMatch(texto, /"ia-\d"|"blefe"|"origem"|"ficha"/, 'segredo vazou');
    const falas = msg.partida?.falas.flat() ?? [];
    for (const f of falas) assert.deepEqual(Object.keys(f), ['autor', 'trechos', 'estado']);
  }

  /** O que a tela montou com os tokens é o que o servidor mostra depois. */
  function conferirTela(tela, msg) {
    if (msg.tipo !== 'sala' || !msg.partida || msg.partida.fase === 'fim') return;
    const antes = tela.estado.partida;
    if (!antes || antes.rodada !== msg.partida.rodada || tela.caiu) return;
    const i = antes.falas.length - 1;
    if (i < 0 || antes.fase === 'abertura') return;
    assert.deepEqual(antes.falas[i], msg.partida.falas[i], 'a tela divergiu do servidor');
    assert.equal(new Set(msg.partida.outros).size, msg.partida.outros.length);
  }

  const quantosHumanos = s.inteiro(1, 6);
  for (let i = 0; i < quantosHumanos; i++) {
    const nome = `Apelido${i}x`;
    const { id, ficha } = sala.entrar({ nome });
    telas.set(id, { id, ficha, nome, estado: ESTADO_INICIAL, alvo: s.escolher(FRASES), caiu: false });
  }
  const [anfitriao] = telas.keys();
  const config = configSorteada(s);
  sala.tratar(anfitriao, { tipo: 'config', config });
  await relogio.avancar(0);
  const valendo = telas.get(anfitriao).estado.sala.config;
  const total = s.inteiro(Math.max(minimoHumanos(valendo), quantosHumanos), 10);
  for (let i = quantosHumanos; i < total; i++) {
    sala.tratar(anfitriao, { tipo: 'adicionar-simulado' });
  }
  sala.tratar(anfitriao, { tipo: 'iniciar' });

  const mandar = (id, msg) => {
    try {
      sala.tratar(id, msg);
    } catch (erro) {
      assert.ok(erro instanceof Recusa, erro.stack);
    }
  };

  /** Um gesto de uma pessoa qualquer, conforme a hora do jogo. */
  function agir(tela) {
    if (tela.caiu) {
      if (s.chance(0.25)) {
        sala.entrar({ ficha: tela.ficha, nome: tela.nome });
        tela.caiu = false;
        tela.estado = ESTADO_INICIAL;
      }
      return;
    }
    if (s.chance(0.004)) {
      sala.desconectar(tela.id);
      tela.caiu = true;
      return;
    }
    if (s.chance(0.01)) mandar(tela.id, s.escolher(LIXO));
    const { partida, rascunho } = tela.estado;
    if (!partida) return;
    if (partida.fase === 'escrita' || partida.fase === 'stream') {
      if (partida.papel !== 'escreve' || rascunho.cortada || rascunho.encerrada) return;
      let { texto } = rascunho;
      if (texto === '') tela.alvo = s.escolher(FRASES);
      if (s.chance(0.05)) texto = texto.slice(0, s.inteiro(0, texto.length));
      else if (s.chance(0.04)) texto += `@${partida.outros[0]} `;
      else texto += tela.alvo.slice(texto.length, texto.length + s.inteiro(1, 9));
      if (s.chance(0.08)) {
        const [palavra] = sugerir(texto);
        if (palavra) return mandar(tela.id, { tipo: 'sugestao', texto, palavra });
      }
      const fim = texto.length >= tela.alvo.length && s.chance(0.3);
      tela.estado = { ...tela.estado, rascunho: { ...rascunho, texto } };
      mandar(tela.id, { tipo: fim ? 'terminar' : 'rascunho', texto });
    } else if (partida.fase === 'votacao' && partida.podeVotar && s.chance(0.2)) {
      const opcoes = [...partida.outros, 'nenhuma'];
      mandar(tela.id, { tipo: 'votar', em: s.escolher(opcoes) });
    } else if (partida.fase === 'revelacao' && s.chance(0.3)) {
      mandar(tela.id, { tipo: 'continuar' });
    }
  }

  const inicio = relogio.agora();
  while (sala.jogando) {
    for (const tela of telas.values()) if (s.chance(0.7)) agir(tela);
    await relogio.avancar(s.inteiro(200, 900));
    assert.ok(relogio.agora() - inicio < 30 * 60_000, 'a partida não acaba');
  }
  await relogio.avancar(0);

  const comFim = [...telas.values()].filter((t) => !t.caiu);
  for (const { fim } of comFim) {
    assert.ok(fim, 'alguém conectado não recebeu o placar');
    for (const linha of fim.placar) assert.ok(linha.pontos >= 0 && linha.pontos <= 6 * 3);
    for (const r of fim.rodadas) {
      for (const m of r.falas.flat()) {
        assert.ok(m.trechos.every((t) => t.mencao !== undefined || t.texto !== ''));
        assert.equal(m.silencio, m.trechos.length === 0);
      }
    }
  }
  assert.equal(gravados.length, valendo.registrar ? 1 : 0);

  for (const tela of telas.values()) sala.desconectar(tela.id);
  await relogio.avancar(200_000);
  assert.equal(relogio.pendentes, 0, 'ficou temporizador para trás');
  return comFim[0]?.fim;
}

test(`${PARTIDAS} partidas com gente imprevisível, sem vazar e sem travar`, async () => {
  const motivos = {};
  let blefes = 0;
  let cortes = 0;
  let mensagens = 0;
  for (let semente = 1; semente <= PARTIDAS; semente++) {
    let fim;
    try {
      fim = await jogar(semente);
    } catch (erro) {
      erro.message = `semente ${semente}: ${erro.message}`;
      throw erro;
    }
    if (!fim) continue;
    motivos[fim.motivo] = (motivos[fim.motivo] ?? 0) + 1;
    for (const m of fim.rodadas.flatMap((r) => r.falas.flat())) {
      mensagens += 1;
      if (m.cortada) cortes += 1;
      if (m.blefe) blefes += 1;
    }
  }
  assert.ok(cortes > 0 && blefes > 0 && mensagens > cortes);
  assert.ok(motivos.rodadas > 0);
  if (process.env.PARTIDAS) console.log({ motivos, mensagens, cortes, blefes });
});
