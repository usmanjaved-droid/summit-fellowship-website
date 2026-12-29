import { describe, expect, it } from 'vitest';
import {
  DIMENSIONS,
  isSubmittable,
  outcomeFor,
  suggestedRecommendation,
  totalScore,
} from './scoring';

const full = { problem: 3, solution: 3, evidence: 3, scalability: 3, scalestrategy: 3 };

describe('DIMENSIONS', () => {
  it('lists the five keys in order', () => {
    expect(DIMENSIONS.map((d) => d.key)).toEqual([
      'problem',
      'solution',
      'evidence',
      'scalability',
      'scalestrategy',
    ]);
  });
  it('has five guide lines each and a note only on evidence', () => {
    for (const d of DIMENSIONS) expect(d.guide).toHaveLength(5);
    expect(DIMENSIONS.filter((d) => d.note).map((d) => d.key)).toEqual(['evidence']);
  });
});

describe('totalScore', () => {
  it('sums given scores', () => {
    expect(totalScore({ problem: 5, solution: 4 })).toBe(9);
  });
  it('ignores null and out-of-range values', () => {
    expect(totalScore({ problem: null, solution: 6, evidence: 0, scalability: 2 })).toBe(2);
  });
});

describe('suggestedRecommendation', () => {
  it('maps bands', () => {
    expect(suggestedRecommendation(25)).toBe('Strong Yes');
    expect(suggestedRecommendation(21)).toBe('Strong Yes');
    expect(suggestedRecommendation(20)).toBe('Yes');
    expect(suggestedRecommendation(15)).toBe('Yes');
    expect(suggestedRecommendation(14)).toBe('Maybe');
    expect(suggestedRecommendation(9)).toBe('Maybe');
    expect(suggestedRecommendation(8)).toBe('No');
    expect(suggestedRecommendation(0)).toBeNull();
  });
});

describe('outcomeFor', () => {
  it('maps recommendations to outcomes', () => {
    expect(outcomeFor('Strong Yes')).toBe('Shortlist');
    expect(outcomeFor('Yes')).toBe('Shortlist');
    expect(outcomeFor('Maybe')).toBe('Discuss');
    expect(outcomeFor('No')).toBe('Reject');
  });
});

describe('isSubmittable', () => {
  it('needs all five scores and a recommendation', () => {
    expect(isSubmittable({ ...full, scalestrategy: null }, 'Yes')).toBe(false);
    expect(isSubmittable({ problem: 3, solution: 3, evidence: 3, scalability: 3 }, 'Yes')).toBe(false);
    expect(isSubmittable(full, null)).toBe(false);
    expect(isSubmittable(full, 'Yes')).toBe(true);
  });
  it('treats 0 and 6 as missing', () => {
    expect(isSubmittable({ ...full, problem: 0 }, 'Yes')).toBe(false);
    expect(isSubmittable({ ...full, problem: 6 }, 'Yes')).toBe(false);
  });
});
