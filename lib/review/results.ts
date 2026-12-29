import type { ResultRow } from './csv';
import type { ReviewRow, ReviewStatus } from './data';
import { DIMENSIONS, outcomeFor, suggestedRecommendation, totalScore } from './scoring';
import { OUTCOME_VIEWS } from './views';

/**
 * The admin's results table: one row per application with its reviewer and review (drafts
 * included, marked "Draft"), plus the filters and sort the admin page reads from the address bar.
 * Pure functions; app/review/admin loads the data and renders it.
 */

export type AdminResult = ResultRow & { id: string; reviewerId: string | null };

export type ResultInputs = {
  apps: { id: string; org: string; sector: string }[];
  reviewers: { id: string; name: string }[];
  assignments: { applicationId: string; reviewerId: string }[];
  reviews: ReviewRow[];
};

export function buildResults({ apps, reviewers, assignments, reviews }: ResultInputs): AdminResult[] {
  const nameById = new Map(reviewers.map((r) => [r.id, r.name]));
  const reviewerByApp = new Map(assignments.map((a) => [a.applicationId, a.reviewerId]));
  const reviewByApp = new Map(reviews.map((r) => [r.applicationId, r]));

  return apps.map((app) => {
    const reviewerId = reviewerByApp.get(app.id) ?? null;
    const review = reviewByApp.get(app.id);
    const status: ReviewStatus = !review ? 'Not started' : review.status === 'submitted' ? 'Submitted' : 'Draft';
    const scores = review?.scores ?? {};
    const anyScored = DIMENSIONS.some((d) => scores[d.key] != null);
    const total = anyScored ? totalScore(scores) : null;
    // A suggestion from a partial total would understate the band, so it waits for all five scores.
    const allScored = DIMENSIONS.every((d) => scores[d.key] != null);
    const recommendation = review?.recommendation ?? null;
    return {
      id: app.id,
      reviewerId,
      org: app.org,
      sector: app.sector,
      reviewer: reviewerId ? (nameById.get(reviewerId) ?? '') : '',
      status,
      scores,
      total,
      suggested: allScored ? suggestedRecommendation(totalScore(scores)) : null,
      recommendation,
      // Only a submitted review puts an application in an outcome group.
      outcome: status === 'Submitted' && recommendation ? outcomeFor(recommendation) : null,
      comments: review?.comments ?? '',
    };
  });
}

export const STATUS_FILTERS: Record<string, ReviewStatus> = {
  'not-started': 'Not started',
  draft: 'Draft',
  submitted: 'Submitted',
};

export const UNASSIGNED = 'unassigned';

export type ResultFilters = {
  /** A key of OUTCOME_VIEWS: shortlist, discuss or reject. */
  outcome?: string;
  /** A reviewer id, or "unassigned". */
  reviewer?: string;
  /** A key of STATUS_FILTERS. */
  status?: string;
  /**
   * "total": submitted reviews first, highest total first; then drafts, highest total first; then
   * applications not started. Otherwise the order applications came in.
   */
  sort?: 'total';
};

type Params = Record<string, string | string[] | undefined>;

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export function parseResultFilters(params: Params): ResultFilters {
  const outcome = first(params.outcome);
  const status = first(params.status);
  const reviewer = first(params.reviewer);
  return {
    outcome: outcome && Object.hasOwn(OUTCOME_VIEWS, outcome) ? outcome : undefined,
    reviewer: reviewer || undefined,
    status: status && Object.hasOwn(STATUS_FILTERS, status) ? status : undefined,
    sort: first(params.sort) === 'total' ? 'total' : undefined,
  };
}

export function filterResults(rows: AdminResult[], f: ResultFilters): AdminResult[] {
  const outcome = f.outcome ? OUTCOME_VIEWS[f.outcome] : undefined;
  const status = f.status ? STATUS_FILTERS[f.status] : undefined;
  const shown = rows.filter(
    (r) =>
      (!outcome || r.outcome === outcome) &&
      (!status || r.status === status) &&
      (!f.reviewer || (f.reviewer === UNASSIGNED ? r.reviewerId === null : r.reviewerId === f.reviewer)),
  );
  return f.sort === 'total' ? shown.sort(byTotal) : shown;
}

const STATUS_RANK: Record<ReviewStatus, number> = { Submitted: 0, Draft: 1, 'Not started': 2 };

/**
 * Submitted reviews, then drafts, then not started; within each, highest total first (no total
 * last). Array.prototype.sort is stable, so ties keep the application order.
 */
function byTotal(a: AdminResult, b: AdminResult): number {
  return STATUS_RANK[a.status] - STATUS_RANK[b.status] || (b.total ?? -1) - (a.total ?? -1);
}

export type Progress = { id: string; name: string; assigned: number; submitted: number };

export function reviewerProgress(rows: AdminResult[], reviewers: { id: string; name: string }[]): Progress[] {
  return reviewers.map((r) => {
    const mine = rows.filter((row) => row.reviewerId === r.id);
    return { id: r.id, name: r.name, assigned: mine.length, submitted: mine.filter((row) => row.status === 'Submitted').length };
  });
}
