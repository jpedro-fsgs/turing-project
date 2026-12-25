/** O treino sem servidor. A sala roda na página, e a IA joga com frases prontas. */
import { relogioReal } from '../jogo/relogio.ts';
import { sorteioSeguro } from '../jogo/sorteio.ts';
import { criarTokenizador } from '../jogo/tokenizador.ts';
import { criarCanalLocal } from './local.ts';
import { buscarVocabulario } from './vocabulario.ts';

export async function prepararTreino() {
  return criarCanalLocal({
    relogio: relogioReal,
    sorteio: sorteioSeguro(),
    tokenizador: criarTokenizador(new Uint8Array(await buscarVocabulario())),
    ia: { modelo: null },
    criarIA: (reserva) => reserva,
  });
}
