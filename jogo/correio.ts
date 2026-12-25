import type { MensagemServidor } from './tipos.ts';

/**
 * Como as mensagens da sala viajam até a página de alguém. A vista completa passa
 * de 4 KB e vai a todos a cada voto, quando só um número mudou. Então as duas pontas
 * da conexão guardam a última vista: uma manda só os campos que mudaram, e a outra
 * junta com o que já tinha. Quem está dos dois lados só conhece mensagens inteiras.
 *
 * Uma conexão nova começa sem nada guardado, e a primeira vista dela vai completa.
 */

/** A ponta de quem manda. Devolve o texto que viaja, ou null se não há novidade. */
export function criarRemetente(): (msg: MensagemServidor) => string | null {
  /** Cada campo como foi da última vez, em JSON. */
  const sala = new Map<string, string>();
  const partida = new Map<string, string>();
  return (msg) => {
    if (msg.tipo !== 'sala') return JSON.stringify(msg);
    const acabou = msg.partida === null && partida.size > 0;
    if (acabou) partida.clear();
    const daSala = novidades(sala, msg.sala);
    const daPartida = msg.partida && novidades(partida, msg.partida);
    if (!daSala && !daPartida && !acabou) return null;
    return `{"tipo":"sala","agora":${msg.agora},"sala":{${daSala}},"partida":${
      daPartida === null ? 'null' : `{${daPartida}}`
    }}`;
  };
}

/** Os campos que mudaram, já em JSON. O guardado passa a ser o de agora. */
function novidades(guardado: Map<string, string>, vista: object) {
  const mudaram: string[] = [];
  for (const [campo, valor] of Object.entries(vista)) {
    const json = JSON.stringify(valor);
    if (guardado.get(campo) === json) continue;
    guardado.set(campo, json);
    mudaram.push(`"${campo}":${json}`);
  }
  return mudaram.join();
}

/**
 * A ponta de quem recebe. O campo que não mudou é o mesmo objeto da vista anterior,
 * e quem o mostra pode saber, só por isso, que não há nada a redesenhar.
 */
export function criarDestinatario(): (texto: string) => MensagemServidor {
  let antes: Extract<MensagemServidor, { tipo: 'sala' }> | null = null;
  return (texto) => {
    const msg = JSON.parse(texto) as MensagemServidor;
    if (msg.tipo !== 'sala') return msg;
    antes = {
      ...msg,
      sala: { ...antes?.sala, ...msg.sala },
      partida: msg.partida && { ...antes?.partida, ...msg.partida },
    };
    return antes;
  };
}
