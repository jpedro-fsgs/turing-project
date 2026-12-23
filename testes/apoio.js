import o200k from 'js-tiktoken/ranks/o200k_base';
import { criarTokenizador } from '../publico/jogo/tokenizador.js';

/** Carregar o vocabulário leva quase um segundo, então os testes dividem um só. */
export const tokenizador = criarTokenizador(o200k);

/** Um cérebro que diz sempre o que mandarem. */
export function cerebroFixo({ mensagem = 'uma resposta qualquer', incompleta = false, voto } = {}) {
  return {
    contextos: [],
    async escrever(ctx) {
      this.contextos.push(ctx);
      return { mensagem, incompleta, origem: 'teste' };
    },
    async votar(ctx) {
      this.contextos.push(ctx);
      return { voto: voto ?? ctx.outros[0].identidade };
    },
  };
}

export const humano = (id, nome = `Pessoa ${id}`) => ({ id, nome, tipo: 'humano', presente: true });
export const simulado = (id, nome = `Bot ${id}`) => ({ id, nome, tipo: 'simulado', presente: true });

/** O relógio de verdade, só que dez vezes mais depressa. */
export const relogioRapido = {
  agora: () => performance.now() * 10,
  depois(ms, tarefa) {
    const id = setTimeout(tarefa, Math.max(0, ms) / 10);
    return () => clearTimeout(id);
  },
};
