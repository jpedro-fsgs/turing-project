import { limparCodigo } from '../jogo/texto.ts';
import { montar } from './app.tsx';
import { abrirWebSocket } from './conexao.ts';
import { Loja } from './loja.ts';
import { criarGuarda, criarMemoria } from './memoria.ts';

const memoria = criarMemoria(() => localStorage);
const guarda = criarGuarda(
  criarMemoria(() => sessionStorage),
  memoria,
  (codigo) => {
    // O endereço passa a ser o convite: copiar da barra ou recarregar funcionam.
    history.replaceState(null, '', codigo ? `?sala=${codigo}` : location.pathname);
  },
);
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

montar(document.querySelector('#app') as Element, {
  loja,
  memoria,
  convite,
  tema: document.documentElement.dataset.theme === 'claro' ? 'claro' : 'escuro',
});
