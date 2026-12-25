import { BlockList, isIPv4, isIPv6 } from 'node:net';
import type { IncomingHttpHeaders } from 'node:http';

/** De um pedido HTTP, o que diz de onde ele vem. */
export interface Pedido {
  headers: IncomingHttpHeaders;
  socket: { remoteAddress?: string };
}

/** Endereços que não vêm da internet: um proxy na mesma máquina ou na rede do contêiner. */
const INTERNOS = new BlockList();
for (const [rede, bits] of [
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
] as const) {
  INTERNOS.addSubnet(rede, bits, 'ipv4');
}
INTERNOS.addAddress('::1', 'ipv6');
INTERNOS.addSubnet('fc00::', 7, 'ipv6');
INTERNOS.addSubnet('fe80::', 10, 'ipv6');

const interno = (ip: string) => INTERNOS.check(ip, isIPv4(ip) ? 'ipv4' : 'ipv6');

/** Tira a porta, os colchetes e a capa IPv6 de um IPv4. */
function limpar(bruto: string) {
  let ip = bruto
    .trim()
    .replace(/^\[(.*)\](:\d+)?$/, '$1')
    .replace(/%.*$/, '');
  if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(ip)) ip = ip.slice(0, ip.lastIndexOf(':'));
  ip = ip.replace(/^::ffff:(?=\d+\.)/i, '');
  return isIPv4(ip) || isIPv6(ip) ? ip : null;
}

/**
 * Em IPv6 cada casa recebe uma faixa inteira e troca de endereço à vontade: vale
 * a faixa, que são os quatro primeiros grupos.
 */
function agrupar(ip: string) {
  if (isIPv4(ip)) return ip;
  const [comeco, resto] = ip.toLowerCase().split('::');
  const grupos = comeco ? comeco.split(':') : [];
  if (resto !== undefined) {
    const fim = resto ? resto.split(':') : [];
    while (grupos.length + fim.length < 8) grupos.push('0');
    grupos.push(...fim);
  }
  return `${grupos
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

/**
 * De onde vem um pedido, para limitar quem abusa. Devolve null quando não dá para
 * saber: sem limite é melhor que pôr todo mundo no mesmo balaio.
 *
 * O cabeçalho X-Forwarded-For só vale vindo de um endereço interno. Da internet,
 * qualquer um escreve nele o que quiser.
 * @param proxies quantos proxies de confiança há na frente
 */
export function enderecoDe(req: Pedido, proxies: number) {
  const direto = limpar(req.socket.remoteAddress ?? '');
  if (!direto) return null;
  const repassados = String(req.headers['x-forwarded-for'] ?? '')
    .split(',')
    .map(limpar)
    .filter((ip) => ip !== null);
  if (interno(direto) && proxies > 0 && repassados.length > 0) {
    // Cada proxy anota no fim quem falou com ele. Os internos são só passagem.
    let i = Math.max(0, repassados.length - proxies);
    while (i > 0 && interno(repassados[i])) i -= 1;
    return agrupar(repassados[i]);
  }
  // Interno e sem anotação: um túnel, ou o Docker mostrando a própria ponte no lugar
  // de cada visitante. Quem está do outro lado não dá para saber.
  return interno(direto) ? null : agrupar(direto);
}

/**
 * Diz se a página que abre a conexão é a do jogo. Sem isto, um site qualquer
 * jogaria pelo navegador de quem o visita. Quem não é navegador não manda Origin,
 * e não tem como ser enganado assim.
 */
export function origemAceita(req: Pedido, enderecoPublico: string | null) {
  const { origin, host } = req.headers;
  if (!origin) return true;
  let deOnde;
  try {
    deOnde = new URL(origin).host;
  } catch {
    return false;
  }
  // O navegador não deixa uma página escrever nenhum destes dois cabeçalhos.
  const repassado = String(req.headers['x-forwarded-host'] ?? '')
    .split(',')[0]
    .trim();
  const aceitos = [host, repassado, enderecoPublico && new URL(enderecoPublico).host];
  return aceitos.includes(deOnde);
}

/** O endereço completo por onde a página foi pedida, para os links que saem dela. */
export function enderecoDaPagina(req: Pedido, enderecoPublico: string | null) {
  if (enderecoPublico) return enderecoPublico;
  const primeiro = (valor: string | string[] | undefined) =>
    String(valor ?? '')
      .split(',')[0]
      .trim();
  const host = primeiro(req.headers['x-forwarded-host']) || (req.headers.host ?? '');
  // Isto vai para dentro do HTML: só passa o que tem cara de endereço.
  if (!/^[\w.-]+(:\d+)?$|^\[[\da-f:]+\](:\d+)?$/i.test(host)) return '';
  const https = primeiro(req.headers['x-forwarded-proto']) === 'https';
  return `${https ? 'https' : 'http'}://${host}`;
}
