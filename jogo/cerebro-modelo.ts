import { acharIdentidade } from './cerebro-local.ts';
import { humanizar } from './estilo.ts';
import {
  FORMATO_ELENCO,
  FORMATO_MENSAGEM,
  FORMATO_VOTO,
  arrumarMensagem,
  pedirElenco,
  pedirMensagem,
  pedirVoto,
} from './prompt.ts';
import { limparRascunho } from './texto.ts';
import type { Cerebro, Elenco, Identidade, Pedido, RespostaTexto, Sorteio } from './tipos.ts';
import type { Pergunta } from './prompt.ts';

/**
 * Faz uma pergunta ao modelo e devolve o objeto que ele respondeu, no formato
 * pedido, com o nome de quem respondeu.
 */
export type Perguntar = (
  pergunta: Pergunta,
  formato: Record<string, unknown>,
  pedido: Pedido,
) => Promise<{ dados: unknown; modelo: string }>;

/** O modelo respondeu, mas não com algo que sirva para jogar. */
export class RespostaInutil extends Error {}

/**
 * A IA do jogo, jogada por um modelo de linguagem. O servidor e a demonstração
 * chegam ao modelo por caminhos diferentes, e cada um traz o seu `perguntar`.
 * Falha com exceção: quem decide o que fazer sem resposta é `comReserva`.
 */
export function criarCerebroDeModelo({
  perguntar,
  sorteio,
}: {
  perguntar: Perguntar;
  sorteio: Sorteio;
}): Cerebro {
  return {
    async escrever(ctx, pedido) {
      const { dados, modelo } = await perguntar(pedirMensagem(ctx), FORMATO_MENSAGEM, pedido);
      const { plano, mensagem: bruta, deixar_incompleta } = comoObjeto(dados);
      const mensagem = arrumarMensagem(bruta, ctx);
      if (mensagem === '') throw new RespostaInutil('A mensagem veio vazia');
      return {
        mensagem: humanizar(mensagem, ctx.jeito, sorteio),
        incompleta: deixar_incompleta === true,
        origem: modelo,
        plano: limparRascunho(plano).trim(),
      };
    },

    async votar(ctx, pedido) {
      const { dados } = await perguntar(pedirVoto(ctx), FORMATO_VOTO, pedido);
      const { voto: bruto } = comoObjeto(dados);
      const voto = typeof bruto === 'string' ? bruto : '';
      if (ctx.semIaPossivel && /nenhuma/i.test(voto)) return { voto: 'nenhuma' };
      const identidade = acharIdentidade(voto, ctx.outros);
      if (!identidade) throw new RespostaInutil(`Voto em quem não está na sala: ${voto}`);
      return { voto: identidade };
    },
  };
}

/**
 * Todos os jogadores simulados numa chamada só: sai mais barato, e quem escreve
 * vê todos juntos e evita que dois digam a mesma coisa.
 */
export function criarElencoDeModelo({
  perguntar,
  sorteio,
}: {
  perguntar: Perguntar;
  sorteio: Sorteio;
}): Elenco {
  return {
    async escrever(ctx, pedido) {
      const { dados, modelo } = await perguntar(pedirElenco(ctx), FORMATO_ELENCO, pedido);
      const { mensagens } = comoObjeto(dados);
      if (!Array.isArray(mensagens))
        throw new RespostaInutil('O elenco não respondeu com uma lista');
      const respostas = new Map<Identidade, RespostaTexto>();
      for (const item of mensagens) {
        const { personagem, mensagem: bruta, deixar_incompleta } = comoObjeto(item);
        const quem = ctx.personagens.find((p) => p.numero === personagem);
        const mensagem = arrumarMensagem(bruta, ctx);
        if (!quem || mensagem === '' || respostas.has(quem.identidade)) continue;
        respostas.set(quem.identidade, {
          mensagem: humanizar(mensagem, quem.jeito, sorteio),
          incompleta: deixar_incompleta === true,
          origem: modelo,
        });
      }
      return respostas;
    },
  };
}

function comoObjeto(dados: unknown): Record<string, unknown> {
  if (dados === null || typeof dados !== 'object') {
    throw new RespostaInutil('A resposta não é um objeto JSON');
  }
  return dados as Record<string, unknown>;
}
