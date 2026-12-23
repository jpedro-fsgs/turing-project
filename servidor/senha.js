// @ts-check
import { createHash, timingSafeEqual } from 'node:crypto';

/** @param {string} texto */
const resumir = (texto) => createHash('sha256').update(texto).digest();

/**
 * Compara sem que a demora diga quantas letras estavam certas.
 * @param {unknown} dada
 * @param {string} certa
 */
export function mesmaSenha(dada, certa) {
  return typeof dada === 'string' && timingSafeEqual(resumir(dada), resumir(certa));
}
