import { criarDestinatario } from '../jogo/correio.ts';
import type { Avisos, Canal } from './loja.ts';

const INTERVALO = 20_000;
/** Quanto esperar por uma resposta antes de dar a conexão por perdida. */
const LIMITE = 8_000;
/** Abrir leva mais: são várias idas e voltas até o servidor. */
const LIMITE_PARA_ABRIR = 12_000;

/**
 * O canal de verdade: um WebSocket com o servidor que entregou a página. Manda
 * um ping de vez em quando, porque uma rede que some não fecha a conexão.
 */
export function abrirWebSocket({ aoAbrir, aoReceber, aoFechar }: Avisos): Canal {
  const url = new URL('ws', document.baseURI);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  // O nome do script muda a cada versão. Um aplicativo passa dias aberto, e o servidor
  // precisa saber se a página ainda fala a língua dele.
  const script = document.querySelector<HTMLScriptElement>('script[type="module"]');
  url.search = String(new URLSearchParams({ pagina: script?.src.split('/').pop() ?? '' }));
  const ws = new WebSocket(url);
  const ler = criarDestinatario();
  let acabou = false;
  let prazo: ReturnType<typeof setTimeout> | undefined;
  const cobrar = (limite: number) => {
    prazo ??= setTimeout(() => {
      ws.close();
      acabar(1006);
    }, limite);
  };
  const respondeu = () => {
    clearTimeout(prazo);
    prazo = undefined;
  };

  // Numa rede que não leva a lugar nenhum, o navegador esperaria minutos.
  cobrar(LIMITE_PARA_ABRIR);
  const batimento = setInterval(() => {
    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send('{"tipo":"ping"}');
    cobrar(LIMITE);
  }, INTERVALO);

  function acabar(codigo: number) {
    if (acabou) return;
    acabou = true;
    clearInterval(batimento);
    clearTimeout(prazo);
    aoFechar(codigo);
  }

  ws.addEventListener('open', () => {
    respondeu();
    aoAbrir();
  });
  ws.addEventListener('message', (e) => {
    respondeu();
    const msg = ler(String(e.data));
    if (!acabou && msg.tipo !== 'pong') aoReceber(msg);
  });
  ws.addEventListener('close', (e) => acabar(e.code));

  return {
    enviar(msg) {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    },
    fechar() {
      acabou = true;
      clearInterval(batimento);
      clearTimeout(prazo);
      ws.close();
    },
  };
}
