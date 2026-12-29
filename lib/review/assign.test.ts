import { describe, expect, it } from 'vitest';
import { assignEvenly } from './assign';

// Small deterministic PRNG (mulberry32) so seeded runs are repeatable.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ids(prefix: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);
}

describe('assignEvenly', () => {
  it('spreads 122 applications across 6 reviewers as 20 or 21 each', () => {
    const apps = ids('app', 122);
    const reviewers = ids('rev', 6);
    const result = assignEvenly(apps, reviewers, {}, mulberry32(1));

    const counts: Record<string, number> = {};
    for (const reviewer of Object.values(result)) {
      counts[reviewer] = (counts[reviewer] ?? 0) + 1;
    }

    expect(Object.keys(result)).toHaveLength(122);
    for (const reviewer of reviewers) {
      expect([20, 21]).toContain(counts[reviewer]);
    }
  });

  it('gives the next application to the reviewer with the lowest running count', () => {
    const result = assignEvenly(['app1'], ['a', 'b', 'c'], { a: 21, b: 20, c: 21 }, mulberry32(7));
    expect(result).toEqual({ app1: 'b' });
  });

  it('throws "No reviewers" when there are no reviewers', () => {
    expect(() => assignEvenly(['app1'], [], {})).toThrow('No reviewers');
  });

  it('gives the same result for the same seeded rng', () => {
    const apps = ids('app', 40);
    const reviewers = ids('rev', 6);
    const first = assignEvenly(apps, reviewers, {}, mulberry32(42));
    const second = assignEvenly(apps, reviewers, {}, mulberry32(42));
    expect(second).toEqual(first);
  });

  it('assigns each application exactly once', () => {
    const apps = ids('app', 50);
    const result = assignEvenly(apps, ids('rev', 4), {}, mulberry32(3));
    expect(Object.keys(result).sort()).toEqual([...apps].sort());
  });
});
