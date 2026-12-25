import { deToque, instalado } from './aparelho.ts';

/** Como pôr o jogo na tela inicial deste aparelho. */
export class Instalacao {
  /** A pergunta do navegador, que ele só empresta quando acha que cabe. */
  #pedido: PedidoDeInstalar | null = null;
  #feita = instalado();
  readonly #ouvintes = new Set<() => void>();

  constructor({ aoInstalar }: { aoInstalar: () => void }) {
    addEventListener('beforeinstallprompt', (pedido) => {
      // No computador, o navegador já oferece na barra de endereço.
      if (!deToque()) return;
      pedido.preventDefault();
      this.#mudar(pedido);
    });
    addEventListener('appinstalled', () => {
      this.#feita = true;
      this.#mudar(null);
      aoInstalar();
    });
  }

  /** perguntar: o navegador cuida do resto. explicar: só a pessoa consegue, pelo menu dele. */
  get jeito(): 'perguntar' | 'explicar' | null {
    if (this.#feita) return null;
    if (this.#pedido) return 'perguntar';
    return navigator.standalone === false && deToque() ? 'explicar' : null;
  }

  /** Cada pergunta serve uma vez. Se a pessoa não quiser, o navegador decide se há outra. */
  perguntar() {
    const pedido = this.#pedido;
    this.#mudar(null);
    return pedido?.prompt();
  }

  assinar(ouvinte: () => void): () => void {
    this.#ouvintes.add(ouvinte);
    return () => void this.#ouvintes.delete(ouvinte);
  }

  #mudar(pedido: PedidoDeInstalar | null) {
    this.#pedido = pedido;
    for (const ouvinte of Array.from(this.#ouvintes)) ouvinte();
  }
}
