import assert from 'node:assert/strict';
import test from 'node:test';
import { criarDestinatario, criarRemetente } from '../jogo/correio.ts';
import { FAIXA_ACERTO, OPCOES, minimoHumanos } from '../jogo/regras.ts';
import { RelogioFalso } from '../jogo/relogio.ts';
import { Recusa, Sala } from '../jogo/sala.ts';
import { sorteioComSemente } from '../jogo/sorteio.ts';
import { sugerir } from '../jogo/sugestoes.ts';
import { ESTADO_INICIAL, aplicar } from '../app/estado.ts';
import { existe, tokenizador } from './apoio.ts';
import type { Estado, PartidaNaTela } from '../app/estado.ts';
import type { Registro } from '../jogo/registro.ts';
import type {
  Config,
  Fim,
  MensagemCrua,
  MensagemServidor,
  MotivoFim,
  Sorteio,
} from '../jogo/tipos.ts';

/**
 * Partidas inteiras com gente imprevisível: digita, apaga, cai, volta, vota,
 * manda lixo, chega no meio, apaga mensagem dos outros, tira gente da sala. Cada
 * pessoa tem uma tela de verdade (o mesmo redutor do navegador), e em toda
 * mensagem que chega se procura vazamento.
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
const LIXO: MensagemCrua[] = [
  { tipo: 'votar', em: { toString: 'x' } },
  { tipo: 'rascunho', texto: 12 },
  { tipo: 'rascunho' },
  { tipo: 'terminar', texto: '\ud800 meio emoji' },
  { tipo: 'sugestao', texto: [], palavra: null },
  { tipo: 'config', config: { rodadas: 'NaN' } },
  { tipo: '__proto__' },
  { tipo: 'remover', jogador: 'ia-1' },
  { tipo: 'apagar', rodada: 1, quem: 'nenhuma', fala: -1 },
  { tipo: 'tirar', rodada: 1, quem: { toString: null } },
  { tipo: 'iniciar' },
  {},
];

/** Uma pessoa, a tela dela e o que ela pretende escrever. */
/** As duas pontas de uma conexão que acabou de abrir, e a última vista que chegou por ela. */
const conectar = (): {
  escrever: ReturnType<typeof criarRemetente>;
  ler: ReturnType<typeof criarDestinatario>;
  vista: MensagemServidor | null;
} => ({ escrever: criarRemetente(), ler: criarDestinatario(), vista: null });

interface Tela extends ReturnType<typeof conectar> {
  id: string;
  ficha: string;
  nome: string;
  estado: Estado;
  alvo: string;
  caiu: boolean;
  saiu: boolean;
  fim: Fim | null;
}

function configSorteada(s: Sorteio) {
  const sorteada = Object.entries(OPCOES).map(([chave, valores]) => [
    chave,
    s.escolher<unknown>(valores),
  ]);
  return { ...(Object.fromEntries(sorteada) as Partial<Config>), rodadas: 3 };
}

async function jogar(semente: number) {
  const s = sorteioComSemente(semente);
  const relogio = new RelogioFalso();
  const telas = new Map<string, Tela>();
  const gravados: Registro[] = [];
  let defeito: unknown;

  const sala = new Sala({
    codigo: 'TEST',
    relogio,
    sorteio: s,
    tokenizador,
    ia: { modelo: null },
    criarIA: (reserva) => reserva,
    registro: { gravar: (r) => gravados.push(r), dias: 180 },
    aoFalhar: (erro) => {
      defeito ??= erro;
    },
    enviar(id, msg) {
      const tela = telas.get(id);
      if (!tela) return;
      procurarVazamento(tela, msg);
      conferirTela(tela, msg);
      if (msg.tipo === 'fora') tela.saiu = true;
      const viagem = tela.escrever(msg);
      const chegou = viagem === null ? tela.vista : tela.ler(viagem);
      assert.deepEqual({ ...chegou, agora: 0 }, { ...msg, agora: 0 }, 'a mensagem mudou na viagem');
      if (viagem === null || !chegou) return;
      if (chegou.tipo === 'sala') tela.vista = chegou;
      tela.estado = aplicar(tela.estado, chegou, relogio.agora());
      if (msg.tipo === 'sala' && msg.partida?.fase === 'fim') tela.fim = msg.partida.fim;
    },
  });

  /** Nada do que chega durante a partida pode dizer quem é quem. */
  function procurarVazamento(tela: Tela, msg: MensagemServidor) {
    const jogando = msg.tipo !== 'sala' || msg.sala.jogando;
    if (!jogando) return;
    const texto = JSON.stringify(msg);
    for (const outra of telas.values()) {
      if (outra === tela) continue;
      assert.ok(!texto.includes(outra.nome), `apelido vazou em ${msg.tipo}`);
      assert.ok(!texto.includes(outra.id), `id vazou em ${msg.tipo}`);
    }
    assert.doesNotMatch(texto, /"ia-\d"|"blefe"|"origem"|"ficha"/, 'segredo vazou');
    if (msg.tipo !== 'sala' || !msg.partida) return;
    for (const f of msg.partida.falas.flat())
      assert.deepEqual(Object.keys(f), ['autor', 'trechos', 'estado']);
  }

  /** O que a tela montou com os tokens é o que o servidor mostra depois. */
  function conferirTela(tela: Tela, msg: MensagemServidor) {
    if (msg.tipo !== 'sala' || !msg.partida || msg.partida.fase === 'fim') return;
    const { partida: antes, falas } = tela.estado;
    if (!antes || antes.rodada !== msg.partida.rodada || tela.caiu) return;
    const i = falas.length - 1;
    if (i < 0 || antes.fase === 'abertura') return;
    const agora = msg.partida.falas[i];
    assert.equal(falas[i].length, agora.length);
    for (const [j, mensagem] of agora.entries()) {
      // Uma mensagem apagada muda no servidor, e a tela fica sabendo por aqui.
      if (mensagem.estado === 'removida') continue;
      assert.deepEqual(falas[i][j], mensagem, 'a tela divergiu do servidor');
    }
    assert.equal(new Set(msg.partida.outros).size, msg.partida.outros.length);
  }

  const quantosHumanos = s.inteiro(1, 6);
  function chegar() {
    const nome = `Apelido${telas.size}x`;
    const { id, ficha } = sala.entrar({ nome });
    telas.set(id, {
      ...conectar(),
      id,
      ficha,
      nome,
      estado: ESTADO_INICIAL,
      alvo: s.escolher(FRASES),
      caiu: false,
      saiu: false,
      fim: null,
    });
  }
  for (let i = 0; i < quantosHumanos; i++) chegar();
  const [anfitriao] = telas.keys();
  const config = configSorteada(s);
  sala.tratar(anfitriao, { tipo: 'config', config });
  await relogio.avancar(0);
  const valendo = existe(telas.get(anfitriao)?.estado.sala).config;
  const total = s.inteiro(Math.max(minimoHumanos(valendo), quantosHumanos), 10);
  for (let i = quantosHumanos; i < total; i++) {
    sala.tratar(anfitriao, { tipo: 'adicionar-simulado' });
  }
  sala.tratar(anfitriao, { tipo: 'iniciar' });

  const mandar = (id: string, msg: MensagemCrua) => {
    try {
      sala.tratar(id, msg);
    } catch (erro) {
      assert.ok(erro instanceof Recusa, String(erro));
    }
  };

  /** Quem comanda mexe com nomes que não sabe de quem são. */
  function comandar(id: string, partida: PartidaNaTela) {
    const nele = { rodada: partida.rodada, quem: s.escolher([...partida.outros, 'voce']) };
    if (s.chance(0.004)) mandar(id, { tipo: 'apagar', ...nele, fala: s.inteiro(1, 3) });
    if (s.chance(0.001)) mandar(id, { tipo: 'tirar', ...nele });
    if (s.chance(0.004)) mandar(id, { tipo: 'trancar', trancada: s.chance(0.5) });
    if (s.chance(0.0003)) mandar(id, { tipo: 'encerrar' });
  }

  /** Um gesto de uma pessoa qualquer, conforme a hora do jogo. */
  function agir(tela: Tela) {
    if (tela.saiu) return;
    if (tela.caiu) {
      if (s.chance(0.25)) {
        // Depois de muito tempo fora o lugar já se foi, e a sala pode não ter outro.
        if (!sala.reconhece({ ficha: tela.ficha })) {
          tela.saiu = true;
          return;
        }
        sala.entrar({ ficha: tela.ficha, nome: tela.nome });
        tela.caiu = false;
        tela.estado = ESTADO_INICIAL;
        Object.assign(tela, conectar());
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
    if (tela.estado.sala?.comando) comandar(tela.id, partida);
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
    for (const tela of Array.from(telas.values())) if (s.chance(0.7)) agir(tela);
    if (telas.size < 10 && s.chance(0.004)) {
      try {
        chegar();
      } catch (erro) {
        assert.ok(erro instanceof Recusa, String(erro));
      }
    }
    await relogio.avancar(s.inteiro(200, 900));
    assert.ifError(defeito);
    assert.ok(relogio.agora() - inicio < 60 * 60_000, 'a partida não acaba');
  }
  await relogio.avancar(0);

  const comFim = [...telas.values()].filter((t) => !t.caiu && !t.saiu);
  // Por rodada: achar a IA e receber votos até o mesmo teto.
  const teto = 2 * FAIXA_ACERTO[1] * 3;
  const fins = comFim.map((t) => existe(t.fim, 'alguém conectado não recebeu o placar'));
  for (const fim of fins) {
    for (const linha of fim.placar) assert.ok(linha.pontos >= 0 && linha.pontos <= teto);
    for (const r of fim.rodadas) {
      for (const m of r.falas.flat()) {
        assert.ok(m.trechos.every((t) => 'mencao' in t || t.texto !== ''));
        assert.equal(m.silencio, m.trechos.length === 0);
      }
    }
  }
  assert.ok(gravados.length <= 1);
  // Encerrada antes da primeira mensagem, não há o que gravar.
  const houveRodada = fins.some((fim) => fim.rodadas.length > 0);
  if (fins.length > 0) assert.equal(gravados.length === 1, valendo.registrar && houveRodada);

  for (const tela of telas.values()) sala.desconectar(tela.id);
  await relogio.avancar(200_000);
  assert.equal(relogio.pendentes, 0, 'ficou temporizador para trás');
  return fins;
}

test(`${PARTIDAS} partidas com gente imprevisível, sem vazar e sem travar`, async (t) => {
  const motivos: Partial<Record<MotivoFim, number>> = {};
  let blefes = 0;
  let cortes = 0;
  let mensagens = 0;
  let removidas = 0;
  let plateia = 0;
  for (let semente = 1; semente <= PARTIDAS; semente++) {
    const fins = await jogar(semente).catch((erro: unknown) => {
      throw new Error(`Na semente ${semente}: ${String(erro)}`, { cause: erro });
    });
    const fim = fins.at(0);
    if (!fim) continue;
    motivos[fim.motivo] = (motivos[fim.motivo] ?? 0) + 1;
    for (const m of fim.rodadas.flatMap((r) => r.falas.flat())) {
      mensagens += 1;
      if (m.cortada) cortes += 1;
      if (m.blefe) blefes += 1;
      if (m.removida) removidas += 1;
    }
    plateia += fins.filter(({ voce }) => voce === null).length;
  }
  assert.ok(cortes > 0 && blefes > 0 && mensagens > cortes);
  assert.ok(existe(motivos.rodadas) > 0 && removidas > 0 && plateia > 0);
  t.diagnostic(JSON.stringify({ motivos, mensagens, cortes, blefes, removidas, plateia }));
});
