import { criarDestinatario } from '../jogo/correio.ts';
import type { Avisos, Canal } from './loja.ts';

const INTERVALO = 20_000;
const LIMITE = 8_000;

/**
 * O canal de verdade: um WebSocket com o servidor que entregou a página. Manda
 * um ping de vez em quando, porque uma rede que some não fecha a conexão.
 */
export function abrirWebSocket({ aoAbrir, aoReceber, aoFechar }: Avisos): Canal {
  const url = new URL('ws', document.baseURI);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.search = '';
  const ws = new WebSocket(url);
  const ler = criarDestinatario();
  let acabou = false;
  let prazo: ReturnType<typeof setTimeout> | undefined;

  const batimento = setInterval(() => {
    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send('{"tipo":"ping"}');
    prazo ??= setTimeout(() => {
      ws.close();
      acabar(1006);
    }, LIMITE);
  }, INTERVALO);

  function acabar(codigo: number) {
    if (acabou) return;
    acabou = true;
    clearInterval(batimento);
    clearTimeout(prazo);
    aoFechar(codigo);
  }

  ws.addEventListener('open', () => aoAbrir());
  ws.addEventListener('message', (e) => {
    clearTimeout(prazo);
    prazo = undefined;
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
