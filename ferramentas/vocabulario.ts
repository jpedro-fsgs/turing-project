import o200k from 'js-tiktoken/ranks/o200k_base';

let pronto: Buffer | null = null;

/**
 * O vocabulário o200k_base no formato que o jogo lê. O pacote js-tiktoken o traz em
 * linhas de texto, "! <primeiro posto> <token em base64> <token em base64> ...", que
 * são o dobro do tamanho e obrigariam cada celular a refazer esta conta.
 */
export function montarVocabulario() {
  pronto ??= converter();
  return pronto;
}

function converter() {
  const tokens: Buffer[] = [];
  for (const linha of o200k.bpe_ranks.split('\n')) {
    const [, primeiro, ...codigos] = linha.split(' ');
    const posto = Number.parseInt(primeiro, 10);
    for (const [i, codigo] of codigos.entries()) tokens[posto + i] = Buffer.from(codigo, 'base64');
  }
  const total = Buffer.alloc(4);
  total.writeUInt32LE(tokens.length);
  return Buffer.concat([total, Uint8Array.from(tokens, (t) => t.length), ...tokens]);
}
