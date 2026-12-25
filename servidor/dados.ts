// Cuida das partidas gravadas: npm run dados -- apagar K7QF-3MXD
import { resolve } from 'node:path';
import { lerConfig } from './config.ts';
import { apagarPartida, juntarPartidas } from './registro.ts';

/** Na imagem Docker só há o que o build montou, e nada para o npm rodar. */
const chamada = import.meta.url.endsWith('.ts') ? 'npm run dados --' : 'node dist/dados.js';
const USO = `Uso:
  ${chamada} apagar NÚMERO   apaga uma partida, pelo número que aparece no fim dela
  ${chamada} juntar PASTA    copia todas para mensagens.jsonl e partidas.jsonl na pasta`;

const [comando, alvo] = process.argv.slice(2);
const { pastaDados } = lerConfig(process.env);

if (!pastaDados) {
  sair('PASTA_DADOS está como "nenhuma": este servidor não grava partidas.');
} else if (comando === 'apagar' && alvo) {
  const numero = alvo.trim().toUpperCase();
  if (await apagarPartida(pastaDados, numero)) console.log(`Partida ${numero} apagada.`);
  else sair(`Não há partida ${numero} em ${pastaDados}. Confira o número.`);
} else if (comando === 'juntar' && alvo) {
  const quantas = await juntarPartidas(pastaDados, resolve(alvo));
  console.log(`${quantas} partidas copiadas para ${resolve(alvo)}.`);
  console.log('Uma partida apagada depois disto continua na cópia: junte de novo.');
} else {
  sair(USO);
}

function sair(texto: string) {
  console.error(texto);
  process.exitCode = 1;
}
