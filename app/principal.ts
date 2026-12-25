import { limparCodigo } from '../jogo/texto.ts';
import { instalado } from './aparelho.ts';
import { montar } from './app.tsx';
import { abrirCanal } from './canais.ts';
import { guardarNoAparelho } from './guardado.ts';
import { Instalacao } from './instalacao.ts';
import { Loja } from './loja.ts';
import { criarGuarda, criarMemoria } from './memoria.ts';

/** Depois disto, voltar sozinho a uma sala surpreenderia mais do que ajudaria. */
const VOLTA_VALE = 30 * 60_000;

const memoria = criarMemoria(() => localStorage);
// O celular fecha o aplicativo quando quer, e a memória da aba iria junto.
const daAba = criarMemoria(() => (instalado() ? localStorage : sessionStorage));
const ausente = Date.now() - Number(memoria.ler('visto'));
if (instalado() && ausente > VOLTA_VALE) daAba.gravar('lugar', null);
const marcarPresenca = () => memoria.gravar('visto', String(Date.now()));
marcarPresenca();
const guarda = criarGuarda(daAba, memoria, (codigo) => {
  // O endereço passa a ser o convite: copiar da barra ou recarregar funcionam.
  history.replaceState(null, '', codigo ? `?sala=${codigo}` : location.pathname);
});
const convite = limparCodigo(new URLSearchParams(location.search).get('sala'));
const loja = new Loja({ abrirCanal, guarda });

// Só volta sozinho ao lugar guardado se o endereço não chama para outra sala.
if (convite === '' || convite === guarda.ler()?.codigo) loja.retomar();
addEventListener('online', () => loja.tentarAgora());
document.addEventListener('visibilitychange', () => {
  marcarPresenca();
  if (document.visibilityState === 'visible') loja.tentarAgora();
});
// O iOS só aplica :active com um ouvinte de toque na página.
document.addEventListener('touchstart', () => {}, { passive: true });

montar(document.querySelector('#app') as Element, {
  loja,
  memoria,
  convite,
  tema: document.documentElement.dataset.theme === 'claro' ? 'claro' : 'escuro',
  instalacao: new Instalacao({ aoInstalar: () => void guardarNoAparelho({ comTreino: true }) }),
});

// Só depois de tudo o que a tela precisa ter chegado.
addEventListener('load', () => void guardarNoAparelho({ comTreino: instalado() }));
