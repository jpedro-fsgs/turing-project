import caminho from 'vocabulario';
import type { Vocabulario } from '../jogo/tokenizador.ts';

/** O build diz onde ele está a partir do script, e a página não fica na pasta dele. */
const ENDERECO = new URL(caminho, import.meta.url);

let pedido: Promise<Vocabulario> | null = null;

/**
 * O vocabulário do servidor, para uma partida que roda dentro da página. É grande, e só
 * vem para quem treina assim. Se falhar, a próxima chamada tenta de novo.
 */
export function buscarVocabulario() {
  pedido ??= baixar().catch((erro: unknown) => {
    pedido = null;
    throw erro;
  });
  return pedido;
}

async function baixar() {
  const resposta = await fetch(ENDERECO);
  if (!resposta.ok) throw new Error(`O vocabulário não veio: ${resposta.status}`);
  return new Uint8Array(await resposta.arrayBuffer());
}

/** Já está guardado no aparelho, e não precisa de internet. */
export async function temVocabulario() {
  return 'caches' in window && (await caches.match(ENDERECO)) !== undefined;
}
