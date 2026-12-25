/** O que existe quando a página roda e o TypeScript não tem como saber. */

/**
 * Arquivos que o build guarda com outro nome. O que se importa é o endereço de cada um, a
 * partir do script que importou.
 */
declare module '*.svg' {
  const endereco: string;
  export default endereco;
}

/** Os tokens em que o jogo corta as mensagens, que `ferramentas/vocabulario.ts` monta. */
declare module 'vocabulario' {
  const endereco: string;
  export default endereco;
}

interface Navigator {
  /** Só no iPhone e no iPad: se a página abriu pela tela inicial. */
  readonly standalone?: boolean;
  /** Só no Chrome e parentes. */
  readonly connection?: { readonly saveData: boolean };
}

/** Só no Chrome e parentes: a página pode ser instalada, e escolhe quando perguntar. */
interface PedidoDeInstalar extends Event {
  prompt(): Promise<unknown>;
}
interface WindowEventMap {
  beforeinstallprompt: PedidoDeInstalar;
}
