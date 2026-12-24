// Roda antes de a página pintar, para o tema claro não piscar escuro.
try {
  if (localStorage.getItem('turing.tema') === 'claro')
    document.documentElement.dataset.theme = 'claro';
} catch {
  // Sem acesso à memória do navegador, fica o tema padrão.
}
