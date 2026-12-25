import type { Avisos, Canal } from './loja.ts';

/**
 * Um canal dentro da página, que demora um pouco a existir. Até lá, a loja vê uma
 * conexão que ainda não abriu.
 */
export function abrirQuandoDer(
  preparar: () => Promise<(avisos: Avisos) => Canal>,
  avisos: Avisos,
): Canal {
  let canal: Canal | null = null;
  let desistiu = false;
  preparar().then(
    (abrir) => {
      if (!desistiu) canal = abrir(avisos);
    },
    () => avisos.aoFechar(1006),
  );
  return {
    aqui: true,
    enviar: (msg) => canal?.enviar(msg),
    fechar() {
      desistiu = true;
      canal?.fechar();
    },
  };
}
