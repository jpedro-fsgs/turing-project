/** Aberto pela tela inicial, como aplicativo, e não dentro do navegador. */
export const instalado = () =>
  matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

/** Usado com o dedo: celular ou tablet. */
export const deToque = () => matchMedia('(pointer: coarse)').matches;
