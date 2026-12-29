import { webcrypto } from 'node:crypto';

/**
 * Passwords for reviewer accounts, created by the admin's "Add reviewer" and "Reset password"
 * actions and shown to the admin once. Letters and digits only, without characters that are easy to
 * misread when copied by hand (0/O/o, 1/l/I), and always with at least one upper-case letter, one
 * lower-case letter and one digit (Supabase password policies may require all three). Uses the
 * operating system's secure random source, never Math.random. Never log or store the result.
 */

export const PASSWORD_LENGTH = 14;
export const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

type Fill = (buf: Uint32Array) => Uint32Array;

const secureFill: Fill = (buf) => webcrypto.getRandomValues(buf);

// Values at or above this limit are skipped so every character is equally likely (no modulo bias).
const LIMIT = Math.floor(2 ** 32 / PASSWORD_ALPHABET.length) * PASSWORD_ALPHABET.length;

export function generatePassword(fill: Fill = secureFill): string {
  for (;;) {
    const values = fill(new Uint32Array(PASSWORD_LENGTH));
    if (values.some((v) => v >= LIMIT)) continue;
    const password = Array.from(values, (v) => PASSWORD_ALPHABET[v % PASSWORD_ALPHABET.length]).join('');
    // Redrawing the whole password (rather than patching one character) keeps every valid password
    // equally likely.
    if (/[A-Z]/.test(password) && /[a-z]/.test(password) && /[0-9]/.test(password)) return password;
  }
}
