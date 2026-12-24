// @ts-check
/** @typedef {import('./loja.js').Avisos} Avisos */
/** @typedef {import('./loja.js').Canal} Canal */

const INTERVALO = 20_000;
const LIMITE = 8_000;

/**
 * O canal de verdade: um WebSocket com o servidor que entregou a página. Manda
 * um ping de vez em quando, porque uma rede que some não fecha a conexão.
 *
 * @param {Avisos} avisos
 * @returns {Canal}
 */
export function abrirWebSocket({ aoAbrir, aoReceber, aoFechar }) {
  const url = new URL('ws', document.baseURI);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.search = '';
  const ws = new WebSocket(url);
  let acabou = false;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let prazo;

  const batimento = setInterval(() => {
    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send('{"tipo":"ping"}');
    prazo ??= setTimeout(() => {
      ws.close();
      acabar(1006);
    }, LIMITE);
  }, INTERVALO);

  /** @param {number} codigo */
  function acabar(codigo) {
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
    const msg = JSON.parse(e.data);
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
