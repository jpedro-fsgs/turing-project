/** O fundo de cada tema no Alvorada, para a barra do celular ficar da cor da página. */
export const FUNDOS = Object.freeze({ escuro: '#0E0E12', claro: '#F7F7F9' });

export function vestir(tema: keyof typeof FUNDOS) {
  document.documentElement.dataset.theme = tema;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', FUNDOS[tema]);
}
