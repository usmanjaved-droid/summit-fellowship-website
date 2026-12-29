import { describe, expect, it } from 'vitest';
import { COMMENTS_MAX, INVALID_INPUT, COMMENTS_TOO_LONG, parseReviewInput } from './input';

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
