import endereco from 'vocabulario';
import type { Vocabulario } from '../jogo/tokenizador.ts';

let pedido: Promise<Vocabulario> | null = null;

/**
 * O vocabulário do servidor, para uma partida que roda dentro da página. É grande, e só
 * vem para quem treina. Se falhar, a próxima chamada tenta de novo.
 */
export function buscarVocabulario() {
  pedido ??= baixar().catch((erro: unknown) => {
    pedido = null;
    throw erro;
  });
  return pedido;
}

async function baixar() {
  const resposta = await fetch(new URL(endereco, import.meta.url));
  if (!resposta.ok) throw new Error(`O vocabulário não veio: ${resposta.status}`);
  return new Uint8Array(await resposta.arrayBuffer());
}
