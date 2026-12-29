import { describe, expect, it } from 'vitest';
import { PASSWORD_ALPHABET, PASSWORD_LENGTH, generatePassword } from './password';

describe('generatePassword', () => {
  it('is 14 characters from the alphabet, with at least one letter and one digit', () => {
    for (let i = 0; i < 500; i++) {
      const p = generatePassword();
      expect(p).toHaveLength(PASSWORD_LENGTH);
      expect(PASSWORD_LENGTH).toBe(14);
      for (const ch of p) expect(PASSWORD_ALPHABET).toContain(ch);
      expect(p).toMatch(/[A-Za-z]/);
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

  it('retries until it has both a letter and a digit', () => {
    // A byte source that first yields only letters (index 0) then a digit-producing mix.
    let call = 0;
    const digitIndex = PASSWORD_ALPHABET.search(/[0-9]/);
    const fill = (buf: Uint32Array) => {
      call++;
      for (let i = 0; i < buf.length; i++) buf[i] = call === 1 ? 0 : i === 0 ? digitIndex : 0;
      return buf;
    };
    const p = generatePassword(fill);
    expect(call).toBe(2);
    expect(p).toMatch(/[0-9]/);
    expect(p).toMatch(/[A-Za-z]/);
  });
});
