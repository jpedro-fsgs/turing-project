import { criarDestinatario, criarRemetente } from '../jogo/correio.ts';
import { Recusa, Sala } from '../jogo/sala.ts';
import type { Avisos, Canal } from './loja.ts';
import type { MensagemServidor } from '../jogo/tipos.ts';

/**
 * Um canal que não sai da página: a sala inteira roda aqui, para treinar sem
 * servidor nenhum. Só entende o pedido de treino, porque não há outra pessoa
 * para entrar.
 */
export function criarCanalLocal(
  casa: Omit<ConstructorParameters<typeof Sala>[0], 'codigo' | 'enviar' | 'registro'>,
): (avisos: Avisos) => Canal {
  return ({ aoAbrir, aoReceber }) => {
    let aberto = true;
    let id = '';
    /** Como numa rede, a resposta nunca chega antes de o pedido acabar. */
    const depois = (tarefa: () => void) => queueMicrotask(() => aberto && tarefa());
    const escrever = criarRemetente();
    const ler = criarDestinatario();
    const entregar = (msg: MensagemServidor) => {
      const texto = escrever(msg);
      if (texto !== null) depois(() => aoReceber(ler(texto)));
    };

    const sala = new Sala({
      ...casa,
      codigo: 'TREINO',
      registro: null,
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
