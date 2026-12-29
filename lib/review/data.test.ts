import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

/**
 * A stand-in Supabase client: from(table).select(columns) records the columns asked for, and
 * awaiting the chain gives the rows configured for that table.
 */
const state = vi.hoisted(() => ({
  rows: {} as Record<string, unknown[]>,
  selects: {} as Record<string, string>,
}));

function chain(table: string) {
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'order', 'maybeSingle']) {
    q[m] = (...args: unknown[]) => {
      if (m === 'select') state.selects[table] = args[0] as string;
      return q;
    };
  }
  q.then = (resolve: (r: unknown) => unknown) => Promise.resolve({ data: state.rows[table] ?? [], error: null }).then(resolve);
  return q;
}

vi.mock('./supabase', () => ({
  createReviewClient: async () => ({ from: (table: string) => chain(table) }),
}));

import { listApplications, loadAdminData } from './data';

beforeEach(() => {
  state.selects = {};
  state.rows = {
    review_applications: [
      { id: 'app1', org_name: 'Form Org', submitted_at: '2026-11-10', a2: '  Trading Name  ', a8: { choice: 'Health' } },
      { id: 'app2', org_name: 'Fallback Org', submitted_at: '2026-11-11', a2: '   ', a8: 'not an object' },
      { id: 'app3', org_name: 'Bare Org', submitted_at: '2026-11-12', a2: null, a8: null },
    ],
    review_reviewers: [],
    review_assignments: [],
    review_scores: [],
  };
});

const columns = (s: string) => s.split(',').map((c) => c.trim());

describe('application lists load only the answers they show', () => {
  it('listApplications asks for A2 and A8, never the full answers', async () => {
    const items = await listApplications();
    const cols = columns(state.selects.review_applications);
    expect(cols).not.toContain('answers');
    expect(cols).toEqual(expect.arrayContaining(['a2:answers->A2', 'a8:answers->A8']));
    expect(items.map((i) => [i.org, i.sector])).toEqual([
      ['Trading Name', 'Health'],
      ['Fallback Org', ''],
      ['Bare Org', ''],
    ]);
  });

  it('loadAdminData does the same', async () => {
    const { results } = await loadAdminData();
    const cols = columns(state.selects.review_applications);
    expect(cols).not.toContain('answers');
    expect(cols).toEqual(expect.arrayContaining(['a2:answers->A2', 'a8:answers->A8']));
    expect(results.map((r) => [r.org, r.sector])).toEqual([
      ['Trading Name', 'Health'],
      ['Fallback Org', ''],
      ['Bare Org', ''],
    ]);
  });
});
