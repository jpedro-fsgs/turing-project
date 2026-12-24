import { PAPO_LIVRE, TEMAS } from './conteudo/temas.ts';
import { REPLICAS } from './conteudo/replicas.ts';
import { CRITERIOS, desconfiar, suspeita } from './desconfianca.ts';
import { humanizar } from './estilo.ts';
import { nomeDa } from './identidades.ts';
import { semAcento } from './texto.ts';
import type { Cerebro, Contexto, Criterio, FalaContada, Sorteio } from './tipos.ts';

export const ORIGEM_LOCAL = 'frases prontas';

/**
 * As frases já usadas na partida. Todos os agentes tiram do mesmo monte, para
 * dois jogadores não aparecerem com a mesma resposta.
 */
export function criarMonte(sorteio: Sorteio) {
  const usos = new Map<string, number>();
  const vezes = (f: string) => usos.get(f) ?? 0;
  return {
    /**
     * Uma frase inédita. Se as preferidas acabaram, serve uma das outras. Se todas
     * acabaram, volta a que saiu menos vezes: as repetidas ficam longe umas das outras.
     */
    tirar(preferidas: readonly string[], outras: readonly string[] = []) {
      const inedita = (frases: readonly string[]) => frases.some((f) => vezes(f) === 0);
      const frases = !inedita(preferidas) && inedita(outras) ? outras : preferidas;
      const menos = Math.min(...frases.map(vezes));
      const frase = sorteio.escolher(frases.filter((f) => vezes(f) === menos));
      usos.set(frase, menos + 1);
      return frase;
    },
  };
}

type Monte = ReturnType<typeof criarMonte>;

/**
 * Joga com frases prontas, sem modelo de linguagem. Faz dois papéis: os
 * jogadores simulados e a reserva da IA, quando o Claude não responde.
 */
export function criarCerebroLocal({
  sorteio,
  monte,
  imitacao,
  criterio,
}: {
  sorteio: Sorteio;
  monte: Monte;
  /** De 0 a 1, quanto gosta de soar como IA. */
  imitacao: number;
  /** Por que vota em alguém; sem ele, muda a cada voto. */
  criterio?: Criterio;
}): Cerebro {
  function abrir(ctx: Contexto) {
    const tema = TEMAS.find((t) => t.pergunta === ctx.pergunta) ?? PAPO_LIVRE;
    const { naturais, roboticas } = tema;
    return sorteio.chance(imitacao)
      ? monte.tirar(roboticas, naturais)
      : monte.tirar(naturais, roboticas);
  }

  function replicar(ctx: Contexto) {
    if (ctx.outros.length === 0 || sorteio.chance(0.12)) return monte.tirar(REPLICAS.soltas);
    const ultima = ctx.falas.at(-1) ?? [];
    const citaram = ultima.filter((f) => f.quem !== 'voce' && /@você/iu.test(f.texto));
    if (citaram.length > 0 && sorteio.chance(0.75)) {
      return comAlvo(monte.tirar(REPLICAS.defender), sorteio.escolher(citaram));
    }
    const falaram = ultima.filter((f) => f.quem !== 'voce' && f.texto !== '');
    const alvo =
      falaram.length > 0
        ? sorteio.escolher(falaram)
        : { quem: sorteio.escolher(ctx.outros).identidade, texto: '' };
    if (sorteio.chance(imitacao * 0.6)) return comAlvo(monte.tirar(REPLICAS.roboticas), alvo);
    if (ctx.anteriores.some((r) => r.ias.length > 0) && sorteio.chance(0.18)) {
      return comAlvo(monte.tirar(REPLICAS.lembrar), alvo);
    }
    if (trechoDe(alvo.texto) && sorteio.chance(0.35)) {
      return comAlvo(monte.tirar(REPLICAS.citar), alvo);
    }
    // Quem soou artificial leva acusação; quem soou normal, conversa.
    const tipo = sorteio.chance(suspeita(alvo.texto) + 0.15)
      ? REPLICAS.acusar
      : sorteio.chance(0.5)
        ? REPLICAS.perguntar
        : REPLICAS.comentar;
    return comAlvo(monte.tirar(tipo), alvo);
  }

  return {
    async escrever(ctx) {
      const frase = ctx.fala === 0 ? abrir(ctx) : replicar(ctx);
      return {
        mensagem: humanizar(frase, ctx.jeito, sorteio),
        incompleta: frase.length > 45 && sorteio.chance(0.15),
        origem: ORIGEM_LOCAL,
      };
    },

    async votar(ctx) {
      if (ctx.semIaPossivel && sorteio.chance(0.2)) return { voto: 'nenhuma' };
      const notas = desconfiar(ctx, criterio ?? sorteio.escolher(CRITERIOS));
      const [primeiro] = [...notas]
        // Gente também vota por palpite: o indício pesa pouco mais que o acaso.
        .map(([quem, nota]) => ({ quem, nota: nota + sorteio.entre(0, 0.4) }))
        .sort((a, b) => b.nota - a.nota);
      return { voto: primeiro?.quem ?? 'nenhuma' };
    },
  };
}

function comAlvo(frase: string, { quem, texto }: Pick<FalaContada, 'quem' | 'texto'>) {
  return frase.replace('{trecho}', trechoDe(texto) ?? '').replace('{alvo}', `@${nomeDa(quem)}`);
}

/**
 * Um pedaço curto do que alguém escreveu, em volta da palavra mais comprida, que
 * costuma ser a mais marcante.
 */
export function trechoDe(texto: string) {
  const achadas = texto.match(/@\p{L}+|\p{L}[\p{L}-]*/gu) ?? [];
  const palavras = achadas.filter((p) => !p.startsWith('@'));
  if (palavras.length < 4) return null;
  const maior = palavras.reduce((i, p, j) => (p.length > palavras[i].length ? j : i), 0);
  const inicio = Math.max(0, Math.min(maior - 1, palavras.length - 3));
  const juntas = palavras.slice(inicio, inicio + 3);
  // "no mercado e" ficaria pendurado: a citação não acaba numa palavrinha.
  while (juntas.length > 2 && (juntas.at(-1) as string).length < 4) juntas.pop();
  const trecho = juntas.join(' ').toLowerCase();
  // Só vale se as palavras estavam mesmo juntas, sem vírgula nem menção no meio.
  return trecho.length <= 34 && texto.toLowerCase().includes(trecho) ? trecho : null;
}

/**
 * Traduz o nome que um modelo devolveu ("@Raposa", "a raposa") para a chave da
 * lista, ou null se não for ninguém dali.
 */
export function acharIdentidade(nome: string, outros: Contexto['outros']) {
  const palavras: string[] = semAcento(nome).match(/\p{L}+/gu) ?? [];
  return outros.find((o) => palavras.includes(semAcento(o.nome)))?.identidade ?? null;
}
