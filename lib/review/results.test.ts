import { describe, expect, it } from 'vitest';
import type { ReviewRow } from './data';
import { buildResults, filterResults, parseResultFilters, reviewerProgress, type AdminResult } from './results';

const review = (applicationId: string, reviewerId: string, extra: Partial<ReviewRow> = {}): ReviewRow => ({
  applicationId,
  reviewerId,
  scores: { problem: 5, solution: 5, evidence: 4, scalability: 4, scalestrategy: 4 },
  recommendation: 'Strong Yes',
  comments: 'Strong team',
  status: 'submitted',
  updatedAt: '2026-12-29T10:00:00Z',
  submittedAt: '2026-12-29T10:00:00Z',
  ...extra,
});

const apps = [
  { id: 'app1', org: 'Org One', sector: 'Health' },
  { id: 'app2', org: 'Org Two', sector: 'Education' },
  { id: 'app3', org: 'Org Three', sector: '' },
  { id: 'app4', org: 'Org Four', sector: 'Climate' },
];
const reviewers = [
  { id: 'ra', name: 'Reviewer A' },
  { id: 'rb', name: 'Reviewer B' },
];
const assignments = [
  { applicationId: 'app1', reviewerId: 'ra' },
  { applicationId: 'app2', reviewerId: 'rb' },
  { applicationId: 'app3', reviewerId: 'ra' },
];
const reviews = [
  review('app1', 'ra'),
  review('app2', 'rb', { status: 'draft', scores: { problem: 2, solution: 3 }, recommendation: 'Maybe', submittedAt: null }),
];

const rows = buildResults({ apps, reviewers, assignments, reviews });
const byId = (id: string) => rows.find((r) => r.id === id)!;

describe('buildResults', () => {
  it('makes one row per application, in application order', () => {
    expect(rows.map((r) => r.id)).toEqual(['app1', 'app2', 'app3', 'app4']);
  });

  it('fills a submitted review completely', () => {
    expect(byId('app1')).toEqual({
      id: 'app1',
      reviewerId: 'ra',
      org: 'Org One',
      sector: 'Health',
      reviewer: 'Reviewer A',
      status: 'Submitted',
      scores: { problem: 5, solution: 5, evidence: 4, scalability: 4, scalestrategy: 4 },
      total: 22,
      suggested: 'Strong Yes',
      recommendation: 'Strong Yes',
      outcome: 'Shortlist',
      comments: 'Strong team',
    });
  });

  it('shows a draft as Draft with its scores, no suggestion until all five are scored, and no outcome', () => {
    const r = byId('app2');
    expect(r.status).toBe('Draft');
    expect(r.total).toBe(5);
    expect(r.scores.problem).toBe(2);
    expect(r.suggested).toBeNull();
    expect(r.recommendation).toBe('Maybe');
    expect(r.outcome).toBeNull();
  });

  it('marks assigned-but-unstarted and unassigned applications', () => {
    expect(byId('app3')).toMatchObject({ reviewer: 'Reviewer A', status: 'Not started', total: null, outcome: null, comments: '' });
    expect(byId('app4')).toMatchObject({ reviewerId: null, reviewer: '', status: 'Not started' });
  });
});

describe('parseResultFilters', () => {
  it('keeps known values and drops the rest', () => {
    expect(parseResultFilters({ outcome: 'shortlist', reviewer: 'ra', status: 'draft', sort: 'total' })).toEqual({
      outcome: 'shortlist',
      reviewer: 'ra',
      status: 'draft',
      sort: 'total',
    });
    expect(parseResultFilters({ outcome: 'constructor', status: 'nope', sort: 'x', reviewer: ['rb', 'ra'] })).toEqual({
      outcome: undefined,
      reviewer: 'rb',
      status: undefined,
      sort: undefined,
    });
  });
});

describe('filterResults', () => {
  const ids = (rs: AdminResult[]) => rs.map((r) => r.id);
  it('filters by outcome, reviewer and status', () => {
    expect(ids(filterResults(rows, { outcome: 'shortlist' }))).toEqual(['app1']);
    expect(ids(filterResults(rows, { reviewer: 'ra' }))).toEqual(['app1', 'app3']);
    expect(ids(filterResults(rows, { reviewer: 'unassigned' }))).toEqual(['app4']);
    expect(ids(filterResults(rows, { status: 'not-started' }))).toEqual(['app3', 'app4']);
    expect(ids(filterResults(rows, { reviewer: 'ra', status: 'submitted' }))).toEqual(['app1']);
  });
  it('sorts by total, highest first, without changing the input', () => {
    expect(ids(filterResults(rows, { sort: 'total' }))).toEqual(['app1', 'app2', 'app3', 'app4']);
    const swapped = [rows[2], rows[1], rows[0]];
    expect(ids(filterResults(swapped, { sort: 'total' }))).toEqual(['app1', 'app2', 'app3']);
    expect(ids(swapped)).toEqual(['app3', 'app2', 'app1']);
  });
  it('puts applications without a total after every scored one', () => {
    const zero = { ...rows[1], id: 'zero', total: 0 };
    expect(ids(filterResults([rows[3], zero, rows[2], rows[1]], { sort: 'total' }))).toEqual(['app2', 'zero', 'app4', 'app3']);
  });
});

describe('filterResults sort by total (submitted, then drafts, then not started)', () => {
  const ids = (rs: AdminResult[]) => rs.map((r) => r.id);
  it('puts every submitted review first, even when a draft has a higher total', () => {
    const lowSubmitted = { ...rows[0], id: 'low-sub', total: 9 };
    const highDraft = { ...rows[1], id: 'high-draft', total: 24 };
    const midDraft = { ...rows[1], id: 'mid-draft', total: 12 };
    const highSubmitted = { ...rows[0], id: 'high-sub', total: 23 };
    const input = [rows[3], highDraft, lowSubmitted, rows[2], midDraft, highSubmitted];
    expect(ids(filterResults(input, { sort: 'total' }))).toEqual(['high-sub', 'low-sub', 'high-draft', 'mid-draft', 'app4', 'app3']);
  });
});

describe('reviewerProgress', () => {
  it('counts submitted of assigned per reviewer', () => {
    expect(reviewerProgress(rows, reviewers)).toEqual([
      { id: 'ra', name: 'Reviewer A', assigned: 2, submitted: 1 },
      { id: 'rb', name: 'Reviewer B', assigned: 1, submitted: 0 },
    ]);
  });
});
