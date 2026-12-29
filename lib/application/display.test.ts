import { describe, expect, it } from 'vitest';
import { displayAnswer } from './display';
import { ALL_QUESTIONS } from './questions';
import type { Question } from './types';

const byId = (id: string): Question => {
  const q = ALL_QUESTIONS.find((x) => x.id === id);
  if (!q) throw new Error(`no question ${id}`);
  return q;
};

describe('displayAnswer', () => {
  it('shows a dash for a missing answer', () => {
    expect(displayAnswer(byId('A1'), undefined)).toBe('—');
  });

  it('shows a dash for a blank string answer', () => {
    expect(displayAnswer(byId('A1'), '  ')).toBe('—');
  });

  it("shows \"We don't track this\" for an untracked number", () => {
    expect(displayAnswer(byId('A10'), { value: '', untracked: true })).toBe("We don't track this");
  });

  it('joins a choice and its specify text with an em dash', () => {
    expect(displayAnswer(byId('A4'), { choice: 'Other', specify: 'X' })).toBe('Other — X');
  });

  it('shows a dash for an empty table answer', () => {
    const table = ALL_QUESTIONS.find((q) => q.kind === 'table');
    if (!table) throw new Error('no table question');
    expect(displayAnswer(table, [])).toBe('—');
  });

  it('fills a missing sentence blank with […]', () => {
    const out = displayAnswer(byId('C3'), { count: '500', category: 'teachers' });
    expect(out).toContain('[500]');
    expect(out).toContain('[teachers]');
    expect(out).toContain('[…]');
  });
});
