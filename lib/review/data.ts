import 'server-only';
import { createReviewClient } from './supabase';
import { DIMENSIONS, totalScore, type Recommendation, type Scores } from './scoring';
import { buildResults, type AdminResult } from './results';
import type { Answers } from '@/lib/application/types';

/**
 * Read access for the reviewers' portal. Every function uses the signed-in reviewer's own session
 * (createReviewClient), so row-level security decides what comes back. Callers (pages and server
 * actions) must check getReviewer() themselves first. A database error is logged and thrown, never
 * turned into an empty list.
 */

export type ReviewStatus = 'Not started' | 'Draft' | 'Submitted';

export type ListItem = {
  id: string;
  org: string;
  sector: string;
  reviewerId: string | null;
  reviewerName: string | null;
  status: ReviewStatus;
  total: number | null;
  recommendation: Recommendation | null;
};

export type ApplicationView = {
  id: string;
  org: string;
  applicantName: string;
  submittedAt: string;
  screener: Record<string, string>;
  answers: Answers;
  reviewerId: string | null;
  reviewerName: string | null;
};

export type ReviewRow = {
  applicationId: string;
  reviewerId: string;
  scores: Scores;
  recommendation: Recommendation | null;
  comments: string;
  status: 'draft' | 'submitted';
  updatedAt: string;
  submittedAt: string | null;
};

export type ReviewerSummary = { id: string; name: string };

function fail(what: string, error: { code?: string; message: string }): never {
  console.error(`[review] ${what} failed`, error.code, error.message);
  throw new Error(`Could not load ${what}`);
}

type ScoreRecord = Record<string, unknown> & {
  application_id: string;
  reviewer_id: string;
  recommendation: Recommendation | null;
  comments: string;
  status: 'draft' | 'submitted';
  updated_at: string;
  submitted_at: string | null;
};

function toReviewRow(r: ScoreRecord): ReviewRow {
  const scores: Scores = {};
  for (const { key } of DIMENSIONS) scores[key] = (r[key] as number | null) ?? null;
  return {
    applicationId: r.application_id,
    reviewerId: r.reviewer_id,
    scores,
    recommendation: r.recommendation,
    comments: r.comments,
    status: r.status,
    updatedAt: r.updated_at,
    submittedAt: r.submitted_at,
  };
}

function sectorOf(answers: Answers): string {
  const a8 = answers.A8;
  return a8 && typeof a8 === 'object' && !Array.isArray(a8) && 'choice' in a8 && typeof a8.choice === 'string' ? a8.choice : '';
}

function orgOf(answers: Answers, orgName: string): string {
  const a2 = answers.A2;
  return typeof a2 === 'string' && a2.trim() ? a2.trim() : orgName;
}

/**
 * Columns for the application lists: only the two answers they show (A2 trading name, A8 sector),
 * read as JSON paths so the full answers never leave the database for a list.
 */
const LIST_COLUMNS = 'id, org_name, submitted_at, a2:answers->A2, a8:answers->A8';

type ListRow = { id: string; org_name: string; a2: unknown; a8: unknown };

/** The org and sector of a list row, with the same rules as for the full answers. */
function listOrgSector(row: ListRow): { org: string; sector: string } {
  const answers = { A2: row.a2, A8: row.a8 } as Answers;
  return { org: orgOf(answers, row.org_name), sector: sectorOf(answers) };
}

/**
 * Reviewers to offer as filter chips: only people who have at least one application assigned (so an
 * admin with no assignments gets no chip, but an admin who also reviews does). Derived from the list
 * already loaded, so no extra query.
 */
export function assignedReviewers(items: ListItem[]): ReviewerSummary[] {
  const byId = new Map<string, string>();
  for (const it of items) if (it.reviewerId && it.reviewerName) byId.set(it.reviewerId, it.reviewerName);
  return [...byId].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

export async function listApplications(): Promise<ListItem[]> {
  const supabase = await createReviewClient();
  const [apps, reviewers, assignments, scores] = await Promise.all([
    supabase.from('review_applications').select(LIST_COLUMNS).order('submitted_at', { ascending: true }),
    supabase.from('review_reviewers').select('id, name'),
    supabase.from('review_assignments').select('application_id, reviewer_id'),
    supabase.from('review_scores').select('*'),
  ]);
  if (apps.error) fail('applications', apps.error);
  if (reviewers.error) fail('reviewers', reviewers.error);
  if (assignments.error) fail('assignments', assignments.error);
  if (scores.error) fail('reviews', scores.error);

  const nameById = new Map((reviewers.data ?? []).map((r) => [r.id as string, r.name as string]));
  const reviewerByApp = new Map((assignments.data ?? []).map((a) => [a.application_id as string, a.reviewer_id as string]));
  const reviewByApp = new Map((scores.data ?? []).map((s) => [s.application_id as string, toReviewRow(s as ScoreRecord)]));

  return ((apps.data ?? []) as ListRow[]).map((row) => {
    const { org, sector } = listOrgSector(row);
    const reviewerId = reviewerByApp.get(row.id) ?? null;
    // Row-level security hides other reviewers' drafts, so another reviewer's draft-in-progress
    // has no score row here and reads "Not started". Only submitted reviews (and your own drafts,
    // or any draft if you are the admin) are visible.
    const review = reviewByApp.get(row.id);
    const status: ReviewStatus = !review ? 'Not started' : review.status === 'submitted' ? 'Submitted' : 'Draft';
    const submitted = review?.status === 'submitted' ? review : null;
    return {
      id: row.id,
      org,
      sector,
      reviewerId,
      reviewerName: reviewerId ? (nameById.get(reviewerId) ?? null) : null,
      status,
      total: submitted ? totalScore(submitted.scores) : null,
      recommendation: submitted ? submitted.recommendation : null,
    };
  });
}

export async function getApplication(id: string): Promise<ApplicationView | null> {
  const supabase = await createReviewClient();
  const { data, error } = await supabase
    .from('review_applications')
    .select('id, org_name, applicant_name, submitted_at, screener, answers')
    .eq('id', id)
    .maybeSingle();
  if (error) fail('application', error);
  if (!data) return null;
  const { data: assignment, error: aError } = await supabase
    .from('review_assignments')
    .select('reviewer_id, review_reviewers(name)')
    .eq('application_id', id)
    .maybeSingle();
  if (aError) fail('assignment', aError);
  const reviewerRel = assignment?.review_reviewers as { name: string } | { name: string }[] | null | undefined;
  const reviewerName = Array.isArray(reviewerRel) ? (reviewerRel[0]?.name ?? null) : (reviewerRel?.name ?? null);
  const answers = (data.answers ?? {}) as Answers;
  return {
    id: data.id,
    org: orgOf(answers, data.org_name),
    applicantName: data.applicant_name,
    submittedAt: data.submitted_at,
    screener: (data.screener ?? {}) as Record<string, string>,
    answers,
    reviewerId: assignment?.reviewer_id ?? null,
    reviewerName,
  };
}

/** The review row for an application, as far as the caller may see it (own draft, any submitted). */
export async function getReview(applicationId: string): Promise<ReviewRow | null> {
  const supabase = await createReviewClient();
  const { data, error } = await supabase.from('review_scores').select('*').eq('application_id', applicationId).maybeSingle();
  if (error) fail('review', error);
  return data ? toReviewRow(data as ScoreRecord) : null;
}

export async function getSettings(): Promise<{ locked: boolean; deadline: string }> {
  const supabase = await createReviewClient();
  const { data, error } = await supabase.from('review_settings').select('locked, deadline').eq('id', 1).maybeSingle();
  if (error) fail('settings', error);
  // A missing settings row counts as locked, as in the database's write rule (fails closed).
  return { locked: data?.locked ?? true, deadline: data?.deadline ?? '' };
}

/** One person on the admin page. `reviews` is the reviewing switch: on means Assign and Move use them. */
export type AdminReviewer = { id: string; name: string; email: string; isAdmin: boolean; hasLogin: boolean; reviews: boolean };

/**
 * Everything the admin page and the results download need: every reviewer, and one result row per
 * application. Row-level security lets the admin read drafts too; callers must check isAdmin first.
 */
export async function loadAdminData(): Promise<{ reviewers: AdminReviewer[]; results: AdminResult[] }> {
  const supabase = await createReviewClient();
  const [apps, reviewers, assignments, scores] = await Promise.all([
    supabase.from('review_applications').select(LIST_COLUMNS).order('submitted_at', { ascending: true }),
    supabase.from('review_reviewers').select('id, name, email, is_admin, user_id, reviews').order('created_at', { ascending: true }),
    supabase.from('review_assignments').select('application_id, reviewer_id'),
    supabase.from('review_scores').select('*'),
  ]);
  if (apps.error) fail('applications', apps.error);
  if (reviewers.error) fail('reviewers', reviewers.error);
  if (assignments.error) fail('assignments', assignments.error);
  if (scores.error) fail('reviews', scores.error);

  const people: AdminReviewer[] = (reviewers.data ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    isAdmin: r.is_admin,
    hasLogin: r.user_id !== null,
    reviews: r.reviews !== false,
  }));
  const results = buildResults({
    apps: ((apps.data ?? []) as ListRow[]).map((row) => ({ id: row.id, ...listOrgSector(row) })),
    reviewers: people,
    assignments: (assignments.data ?? []).map((a) => ({ applicationId: a.application_id, reviewerId: a.reviewer_id })),
    reviews: (scores.data ?? []).map((r) => toReviewRow(r as ScoreRecord)),
  });
  return { reviewers: people, results };
}
