// @ts-check
import { Recusa, Sala } from '../../jogo/sala.js';

/**
 * @typedef {import('./loja.js').Avisos} Avisos
 * @typedef {import('./loja.js').Canal} Canal
 */

/**
 * Um canal que não sai da página: a sala inteira roda aqui, para treinar sem
 * servidor nenhum. Só entende o pedido de treino, porque não há outra pessoa
 * para entrar.
 *
 * @param {Omit<ConstructorParameters<typeof Sala>[0], 'codigo' | 'enviar' | 'gravar'>} casa
 * @returns {(avisos: Avisos) => Canal}
 */
export function criarCanalLocal(casa) {
  return ({ aoAbrir, aoReceber }) => {
    let aberto = true;
    let id = '';
    /** Como numa rede, a resposta nunca chega antes de o pedido acabar. @param {() => void} tarefa */
    const depois = (tarefa) => queueMicrotask(() => aberto && tarefa());
    /** @param {import('../../jogo/tipos.js').MensagemServidor} msg */
    const entregar = (msg) => depois(() => aoReceber(structuredClone(msg)));

    const sala = new Sala({
      ...casa,
      codigo: 'TREINO',
      gravar: null,
      enviar: (_, msg) => entregar(msg),
    });
    depois(aoAbrir);
    return {
      enviar(msg) {
        try {
          if (msg.tipo === 'treinar') {
            const lugar = sala.entrar({ nome: msg.nome });
            id = lugar.id;
            entregar({ tipo: 'ficha', codigo: sala.codigo, ficha: lugar.ficha });
            sala.prepararTreino(id);
          } else {
            sala.tratar(id, msg);
          }
        } catch (erro) {
          if (!(erro instanceof Recusa)) throw erro;
          entregar({ tipo: 'erro', codigo: erro.codigo, mensagem: erro.message });
        }
      },
      fechar() {
        aberto = false;
        sala.fechar();
      },
    };
  };
}
