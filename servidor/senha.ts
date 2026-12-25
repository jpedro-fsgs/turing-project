import { createHash, timingSafeEqual } from 'node:crypto';

const resumir = (texto: string) => createHash('sha256').update(texto).digest();

/** Compara sem que a demora diga quantas letras estavam certas. */
export function mesmaSenha(dada: unknown, certa: string) {
  return typeof dada === 'string' && timingSafeEqual(resumir(dada), resumir(certa));
}
