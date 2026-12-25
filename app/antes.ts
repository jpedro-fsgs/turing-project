// Roda antes de a página pintar, para o tema claro não piscar escuro.
import { vestir } from './tema.ts';

try {
  if (localStorage.getItem('turing.tema') === 'claro') vestir('claro');
} catch {
  // Sem acesso à memória do navegador, fica o tema padrão.
}
