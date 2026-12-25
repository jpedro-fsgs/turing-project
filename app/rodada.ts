import { nomeDa } from '../jogo/identidades.ts';
import { inicioDaPalavra } from '../jogo/texto.ts';
import { contar, juntarNomes } from './texto.ts';
import type {
  Rascunho,
  Revelacao,
  RodadaAberta,
  RodadaPassada,
  VistaPartida,
} from '../jogo/tipos.ts';

/** Uma rodada em palavras: como ela vai, como acabou e como fica na lembrança. */

export function contarRodada({
  rodada,
  config,
  vidas,
}: Pick<VistaPartida, 'rodada' | 'config' | 'vidas'>) {
  if (config.modo === 'classico') return `Rodada ${rodada} de ${config.rodadas}`;
  const conta = `Rodada ${rodada}, no máximo ${config.rodadas}`;
  if (config.ias !== 1) return conta;
  return `${conta}. ${vidas ? 'A IA ainda tem uma vida extra' : 'A IA já gastou a vida extra'}`;
}

/** Em que pé está a mensagem de quem escreve, e com que tom dizer. */
export function contarEscrita(
  { fase, fala, config }: Pick<VistaPartida, 'fase' | 'fala' | 'config'>,
  r: Rascunho,
): ['neutra' | 'certa' | 'aviso' | 'perigo', string] {
  if (fase === 'abertura') return ['neutra', 'A escrita abre em instantes'];
  if (r.cortada) return ['perigo', 'O stream alcançou você e a mensagem saiu cortada'];
  if (fase === 'leitura') {
    return [
      'neutra',
      fala < config.falas ? 'A próxima fala abre em instantes' : 'A votação abre em instantes',
    ];
  }
  if (r.encerrada) {
    return r.publicado > 0
      ? ['certa', 'Sua mensagem saiu inteira']
      : ['neutra', 'Você ficou em silêncio nesta fala'];
  }
  if (r.pronta) {
    return [
      'certa',
      fase === 'stream'
        ? 'Terminada, o stream vai até o fim'
        : 'Terminada. Se mudar algo, termine de novo',
    ];
  }
  if (fase === 'escrita') return ['neutra', 'O stream começa em'];
  const palavras = folga(r);
  if (palavras > 1) return ['neutra', `${palavras} palavras à frente do stream`];
  return [
    'aviso',
    palavras === 1 ? 'O stream está a uma palavra de você' : 'O stream chegou: termine a mensagem',
  ];
}

/** Quantas palavras inteiras há entre o stream e a que está sendo escrita. */
function folga({ texto, publicado }: Rascunho) {
  return (
    texto.slice(publicado, Math.max(publicado, inicioDaPalavra(texto))).match(/\S+/g)?.length ?? 0
  );
}

/** O título da revelação. */
export function contarRevelacao({ config }: Pick<VistaPartida, 'config'>, r: Revelacao) {
  if (r.modo === 'eliminacao') {
    if (r.poupada) return `${nomeDa(r.poupada)} era a IA, e gastou a vida extra`;
    if (r.eliminado === 'voce') return 'A sala achou que a IA era você';
    const quem = r.eliminadoEraIa ? (config.ias === 2 ? 'uma das IAs' : 'a IA') : 'gente';
    if (r.eliminado) return `${nomeDa(r.eliminado)} saiu, e era ${quem}`;
    return r.empate ? 'Deu empate e ninguém saiu' : 'Ninguém votou e ninguém saiu';
  }
  const nomes = (r.ias ?? []).map(nomeDa);
  if (nomes.length === 0) return 'Só tinha gente nesta rodada';
  return nomes.length === 1 ? `${nomes[0]} era a IA` : `${nomes.join(' e ')} eram as IAs`;
}

/** De onde vieram os pontos da rodada, ou o que muda nela. */
export function explicarPontos({ pontos, acertou, ias, recebidos, poupada, eliminado }: Revelacao) {
  if (!pontos) {
    if (poupada) return 'Ela continua na mesa, com outro nome. Achem de novo para vencer';
    if (eliminado === 'voce') return 'Você sai da mesa, e continua lendo e votando';
    return 'Dizer agora quem acertou entregaria a IA';
  }
  const quantas = ias?.length ?? 0;
  const alguma = quantas > 1 ? 'uma IA' : 'a IA';
  let voto = 'não votou';
  if (acertou === true)
    voto = `${quantas ? `achou ${alguma}` : 'viu que só tinha gente'} (+${pontos.acerto})`;
  if (acertou === false) voto = quantas ? `não achou ${alguma}` : 'viu IA onde não tinha';
  const meus = recebidos.find((r) => r.autor === 'voce')?.votos;
  if (meus === undefined) return `Você ${voto}`;
  if (meus === 0) return `Você ${voto}, e ninguém achou que a IA era você`;
  const noLugar = quantas > 0 ? ` no lugar ${quantas > 1 ? 'delas' : 'dela'}` : '';
  return `Você ${voto} e levou ${contar(meus, 'voto', 'votos')}${noLugar} (+${pontos.votosRecebidos})`;
}

/** Quem era a IA e em quem a pessoa votou. */
export function contarPassada({ ias, todasReveladas, eliminado, voto }: RodadaPassada) {
  const partes = [];
  if (ias.length > 0) {
    partes.push(`${juntarNomes(ias.map(nomeDa))} ${ias.length > 1 ? 'eram as IAs' : 'era a IA'}.`);
  } else {
    partes.push(
      todasReveladas ? 'Só tinha gente na mesa.' : 'O jogo ainda não contou quem era a IA.',
    );
  }
  if (eliminado === 'voce') partes.push('A sala tirou você, achando que era ela.');
  else if (eliminado && !ias.includes(eliminado))
    partes.push(`${nomeDa(eliminado)} saiu, e era gente.`);
  if (voto === null) partes.push('Você não votou.');
  else
    partes.push(
      voto === 'nenhuma' ? 'Você disse que não tinha IA.' : `Você votou em ${nomeDa(voto)}.`,
    );
  return partes.join(' ');
}

/** O que a rodada teve de diferente, se teve. */
export function contarMesa(r: RodadaAberta) {
  const partes = [];
  if (r.ias.length === 0) partes.push('Só tinha gente na mesa.');
  if (r.banco.length > 0) {
    partes.push(`${juntarNomes(r.banco)} ${r.banco.length > 1 ? 'deram' : 'deu'} lugar à IA.`);
  }
  if (r.eliminado) partes.push(`${r.eliminado} saiu na votação.`);
  if (r.poupada) partes.push(`${r.poupada} foi achada, e gastou a vida extra.`);
  if (r.interrompida) partes.push('A partida foi encerrada aqui, antes da votação.');
  return partes.join(' ');
}

/** Em quem alguém votou, com o nome de verdade. */
export function contarVoto(r: RodadaAberta, v: RodadaAberta['votos'][number]) {
  if (v.em === null) return 'não votou';
  if (v.em === 'Nenhuma IA') return 'disse que não tinha IA';
  return `votou ${r.ias.includes(v.em) ? 'na' : 'em'} ${v.em}`;
}
