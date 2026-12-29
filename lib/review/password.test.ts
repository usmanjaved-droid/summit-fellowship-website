import { describe, expect, it } from 'vitest';
import { PASSWORD_ALPHABET, PASSWORD_LENGTH, generatePassword } from './password';

describe('generatePassword', () => {
  it('is 14 characters from the alphabet, with an upper-case letter, a lower-case letter and a digit', () => {
    for (let i = 0; i < 500; i++) {
      const p = generatePassword();
      expect(p).toHaveLength(PASSWORD_LENGTH);
      expect(PASSWORD_LENGTH).toBe(14);
      for (const ch of p) expect(PASSWORD_ALPHABET).toContain(ch);
      expect(p).toMatch(/[A-Z]/);
      expect(p).toMatch(/[a-z]/);
      expect(p).toMatch(/[0-9]/);
    }
  });

  it('leaves out look-alike characters', () => {
    for (const ch of ['0', 'O', 'o', '1', 'l', 'I']) expect(PASSWORD_ALPHABET).not.toContain(ch);
  });

  it('gives a different password each time', () => {
    const seen = new Set(Array.from({ length: 200 }, () => generatePassword()));
    expect(seen.size).toBe(200);
  });

  it('retries until it has an upper-case letter, a lower-case letter and a digit', () => {
    const upper = PASSWORD_ALPHABET.search(/[A-Z]/);
    const lower = PASSWORD_ALPHABET.search(/[a-z]/);
    const digit = PASSWORD_ALPHABET.search(/[0-9]/);
    // Draws 1-3 each miss one kind (no digit, no lower-case, no upper-case); draw 4 has all three.
    const draws = [
      [upper, lower],
      [upper, digit],
      [lower, digit],
      [upper, lower, digit],
    ];
    let call = 0;
    const fill = (buf: Uint32Array) => {
      const pick = draws[call++];
      for (let i = 0; i < buf.length; i++) buf[i] = pick[i % pick.length];
      return buf;
    };
    const p = generatePassword(fill);
    expect(call).toBe(4);
    expect(p).toMatch(/[A-Z]/);
    expect(p).toMatch(/[a-z]/);
    expect(p).toMatch(/[0-9]/);
  });

  it('skips a draw with a value that would bias the choice', () => {
    const upper = PASSWORD_ALPHABET.search(/[A-Z]/);
    const lower = PASSWORD_ALPHABET.search(/[a-z]/);
    const digit = PASSWORD_ALPHABET.search(/[0-9]/);
    let call = 0;
    const fill = (buf: Uint32Array) => {
      call++;
      const pick = [upper, lower, digit];
      for (let i = 0; i < buf.length; i++) buf[i] = call === 1 && i === 0 ? 0xffffffff : pick[i % 3];
      return buf;
    };
    expect(generatePassword(fill)).toHaveLength(PASSWORD_LENGTH);
    expect(call).toBe(2);
  });
});
