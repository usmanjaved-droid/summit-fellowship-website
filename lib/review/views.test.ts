import { describe, expect, it } from 'vitest';
import type { ListItem } from './data';
import { applicationHref, listHref, neighbours, viewMatcher } from './views';

const ME = 'me';
const item = (id: string, reviewerId: string | null, extra: Partial<ListItem> = {}): ListItem => ({
  id,
  org: id,
  sector: '',
  reviewerId,
  reviewerName: reviewerId,
  status: 'Not started',
  total: null,
  recommendation: null,
  ...extra,
});

const items: ListItem[] = [
  item('a1', ME),
  item('b1', 'other', { status: 'Submitted', total: 22, recommendation: 'Strong Yes' }),
  item('a2', ME, { status: 'Submitted', total: 10, recommendation: 'Maybe' }),
  item('b2', 'other', { status: 'Draft' }),
  item('a3', ME),
];

describe('viewMatcher', () => {
  const ids = (view: string) => {
    const m = viewMatcher(view, ME);
    return m ? items.filter(m).map((i) => i.id) : null;
  };
  it('matches mine, all, a reviewer and an outcome', () => {
    expect(ids('mine')).toEqual(['a1', 'a2', 'a3']);
    expect(ids('all')).toEqual(['a1', 'b1', 'a2', 'b2', 'a3']);
    expect(ids('reviewer:other')).toEqual(['b1', 'b2']);
    expect(ids('shortlist')).toEqual(['b1']);
    expect(ids('discuss')).toEqual(['a2']);
    expect(ids('reject')).toEqual([]);
  });
  it('returns null for an unknown view', () => {
    expect(ids('nonsense')).toBeNull();
  });
  it('returns null for names inherited from Object.prototype', () => {
    expect(ids('constructor')).toBeNull();
    expect(ids('toString')).toBeNull();
    expect(ids('__proto__')).toBeNull();
  });
});

describe('neighbours', () => {
  it('walks the filtered list in order and keeps the view', () => {
    expect(neighbours(items, 'a2', 'mine', ME)).toEqual({ view: 'mine', prev: 'a1', next: 'a3' });
    expect(neighbours(items, 'a1', 'mine', ME)).toEqual({ view: 'mine', prev: null, next: 'a2' });
    expect(neighbours(items, 'a3', 'mine', ME)).toEqual({ view: 'mine', prev: 'a2', next: null });
  });
  it('defaults to mine for a missing or unknown view', () => {
    expect(neighbours(items, 'a2', undefined, ME)).toEqual({ view: 'mine', prev: 'a1', next: 'a3' });
    expect(neighbours(items, 'a2', 'nonsense', ME)).toEqual({ view: 'mine', prev: 'a1', next: 'a3' });
  });
  it('falls back to all when the application is not in the view', () => {
    expect(neighbours(items, 'b1', 'mine', ME)).toEqual({ view: 'all', prev: 'a1', next: 'a2' });
    expect(neighbours(items, 'b2', 'discuss', ME)).toEqual({ view: 'all', prev: 'a2', next: 'a3' });
  });
  it('has no neighbours for an id missing from every list', () => {
    expect(neighbours(items, 'zz', 'mine', ME)).toEqual({ view: 'all', prev: null, next: null });
  });
});

describe('links', () => {
  it('carries the view to the application and back to the list', () => {
    expect(applicationHref('a1', 'mine')).toBe('/review/a1?view=mine');
    expect(applicationHref('a1', 'reviewer:x y')).toBe('/review/a1?view=reviewer%3Ax%20y');
    expect(listHref('mine')).toBe('/review');
    expect(listHref('shortlist')).toBe('/review?view=shortlist');
  });
});
