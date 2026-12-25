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
