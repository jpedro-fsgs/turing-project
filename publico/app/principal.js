// @ts-check
import { limparCodigo } from '../jogo/texto.js';
import { montar } from './app.js';
import { abrirWebSocket } from './conexao.js';
import { Loja } from './loja.js';
import { criarGuarda, criarMemoria } from './memoria.js';

const memoria = criarMemoria(() => localStorage);
const guarda = criarGuarda(criarMemoria(() => sessionStorage), memoria, (codigo) => {
  // O endereço passa a ser o convite: copiar da barra ou recarregar funcionam.
  history.replaceState(null, '', codigo ? `?sala=${codigo}` : location.pathname);
});
const convite = limparCodigo(new URLSearchParams(location.search).get('sala'));
const loja = new Loja({ abrirCanal: abrirWebSocket, guarda });

// Só volta sozinho ao lugar guardado se o endereço não chama para outra sala.
if (convite === '' || convite === guarda.ler()?.codigo) loja.retomar();
addEventListener('online', () => loja.tentarAgora());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') loja.tentarAgora();
});
// O iOS só aplica :active com um ouvinte de toque na página.
document.addEventListener('touchstart', () => {}, { passive: true });

montar(/** @type {Element} */ (document.querySelector('#app')), {
  loja,
  memoria,
  convite,
  tema: document.documentElement.dataset.theme === 'claro' ? 'claro' : 'escuro',
});
