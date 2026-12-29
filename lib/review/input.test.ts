import { describe, expect, it } from 'vitest';
import {
  COMMENTS_MAX,
  COMMENTS_TOO_LONG,
  DEADLINE_MAX,
  DEADLINE_TOO_LONG,
  EMAIL_INVALID,
  INVALID_INPUT,
  NAME_MAX,
  NAME_REQUIRED,
  NAME_TOO_LONG,
  parseDeadline,
  parseNewReviewer,
  parseReviewInput,
  statusChangeError,
  ALREADY_SUBMITTED,
} from './input';

const ID = '3f1c2b4a-1d2e-4f5a-9b8c-7d6e5f4a3b2c';
const base = { applicationId: ID, scores: {}, recommendation: null, comments: '', submit: false };

describe('parseReviewInput', () => {
  it('accepts an empty draft and fills every score with null', () => {
    const r = parseReviewInput(base);
    expect(r).toEqual({
      ok: true,
      value: {
        applicationId: ID,
        scores: { problem: null, solution: null, evidence: null, scalability: null, scalestrategy: null },
        recommendation: null,
        comments: '',
        submit: false,
      },
    });
  });

  it('keeps integer scores 1-5, a valid recommendation and the comments', () => {
    const r = parseReviewInput({ ...base, scores: { problem: 1, evidence: 5 }, recommendation: 'Maybe', comments: 'Probe costs', submit: true });
    expect(r.ok && r.value.scores).toEqual({ problem: 1, solution: null, evidence: 5, scalability: null, scalestrategy: null });
    expect(r.ok && r.value.recommendation).toBe('Maybe');
    expect(r.ok && r.value.comments).toBe('Probe costs');
    expect(r.ok && r.value.submit).toBe(true);
  });

  it.each([0, 6, 2.5, '3', NaN, true])('rejects the score %p', (bad) => {
    expect(parseReviewInput({ ...base, scores: { problem: bad } })).toEqual({ ok: false, error: INVALID_INPUT });
  });

  it('rejects unknown score keys', () => {
    expect(parseReviewInput({ ...base, scores: { reviewer_id: 3 } })).toEqual({ ok: false, error: INVALID_INPUT });
  });

  it('rejects an unknown recommendation', () => {
    expect(parseReviewInput({ ...base, recommendation: 'Definitely' })).toEqual({ ok: false, error: INVALID_INPUT });
  });

  it('rejects an application id that is not a uuid', () => {
    expect(parseReviewInput({ ...base, applicationId: "1' or 1=1" })).toEqual({ ok: false, error: INVALID_INPUT });
  });

  it('rejects non-object input and wrong field types', () => {
    expect(parseReviewInput(null)).toEqual({ ok: false, error: INVALID_INPUT });
    expect(parseReviewInput({ ...base, comments: 5 })).toEqual({ ok: false, error: INVALID_INPUT });
    expect(parseReviewInput({ ...base, submit: 'yes' })).toEqual({ ok: false, error: INVALID_INPUT });
    expect(parseReviewInput({ ...base, scores: [1, 2] })).toEqual({ ok: false, error: INVALID_INPUT });
  });

  it('allows comments up to the limit and refuses longer ones', () => {
    expect(parseReviewInput({ ...base, comments: 'x'.repeat(COMMENTS_MAX) }).ok).toBe(true);
    expect(parseReviewInput({ ...base, comments: 'x'.repeat(COMMENTS_MAX + 1) })).toEqual({ ok: false, error: COMMENTS_TOO_LONG });
  });
});

describe('parseNewReviewer', () => {
  it('trims the name and lowercases and trims the email', () => {
    expect(parseNewReviewer({ name: '  Sara Khan ', email: ' Sara.Khan@Example.ORG ' })).toEqual({
      ok: true,
      value: { name: 'Sara Khan', email: 'sara.khan@example.org' },
    });
  });
  it('refuses a missing name or a bad email', () => {
    expect(parseNewReviewer({ name: '   ', email: 'a@b.co' })).toEqual({ ok: false, error: NAME_REQUIRED });
    expect(parseNewReviewer({ name: 'x'.repeat(NAME_MAX + 1), email: 'a@b.co' })).toEqual({ ok: false, error: NAME_TOO_LONG });
    for (const email of ['', 'no-at-sign', 'a@b', 'a b@c.co', 'a@@b.co', `${'x'.repeat(250)}@b.co`]) {
      expect(parseNewReviewer({ name: 'Sara', email })).toEqual({ ok: false, error: EMAIL_INVALID });
    }
  });
  it('refuses anything that is not a plain object of strings', () => {
    expect(parseNewReviewer(null)).toEqual({ ok: false, error: INVALID_INPUT });
    expect(parseNewReviewer({ name: 1, email: 'a@b.co' })).toEqual({ ok: false, error: INVALID_INPUT });
  });
});

describe('parseDeadline', () => {
  it('trims the text and allows it empty', () => {
    expect(parseDeadline('  15 January 2027 ')).toEqual({ ok: true, value: '15 January 2027' });
    expect(parseDeadline('')).toEqual({ ok: true, value: '' });
  });
  it('refuses non-strings and long text', () => {
    expect(parseDeadline(5)).toEqual({ ok: false, error: INVALID_INPUT });
    expect(parseDeadline('x'.repeat(DEADLINE_MAX + 1))).toEqual({ ok: false, error: DEADLINE_TOO_LONG });
  });
});

describe('statusChangeError', () => {
  it('allows draft saves and submits on a draft or a new review, and updates to a submitted one', () => {
    expect(statusChangeError(null, false)).toBeNull();
    expect(statusChangeError(null, true)).toBeNull();
    expect(statusChangeError('draft', false)).toBeNull();
    expect(statusChangeError('draft', true)).toBeNull();
    expect(statusChangeError('submitted', true)).toBeNull();
  });
  it('refuses to take a submitted review back to draft', () => {
    expect(statusChangeError('submitted', false)).toBe(ALREADY_SUBMITTED);
    expect(ALREADY_SUBMITTED).toBe('This review has already been submitted. Use Update submission to change it.');
  });
});
