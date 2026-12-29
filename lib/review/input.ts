import { DIMENSIONS, type DimensionKey, type Recommendation } from './scoring';

/**
 * Server-side check of what the scoring panel sends to saveReview. A server action can be called
 * with any payload, so nothing from the browser is trusted: unknown keys, out-of-range scores and
 * unknown recommendations are refused rather than cleaned up.
 */

export const COMMENTS_MAX = 5000;
export const INVALID_INPUT = "Something in the form isn't valid. Reload the page and try again.";
export const COMMENTS_TOO_LONG = `Comments can be at most ${COMMENTS_MAX.toLocaleString('en-US')} characters.`;

/** Messages saveReview returns (shared with the scoring panel, which shows them as they are). */
export const SIGNED_OUT = "You've been signed out. Sign in again; your comments are still in the box.";
export const NOT_ASSIGNED = 'This application is assigned to someone else.';
export const LOCKED = 'Reviewing is locked.';
export const INCOMPLETE = 'Score all five areas and choose a recommendation before submitting.';
export const UNAVAILABLE = 'Could not save just now. Please try again in a moment; your comments are still in the box.';

export const RECOMMENDATIONS: Recommendation[] = ['Strong Yes', 'Yes', 'Maybe', 'No'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID.test(v);
}

export type ReviewInput = {
  applicationId: string;
  /** Every dimension present: an integer 1-5, or null when not scored yet. */
  scores: Record<DimensionKey, number | null>;
  recommendation: Recommendation | null;
  comments: string;
  submit: boolean;
};

type Parsed = { ok: true; value: ReviewInput } | { ok: false; error: string };

const invalid: Parsed = { ok: false, error: INVALID_INPUT };

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function parseReviewInput(raw: unknown): Parsed {
  if (!isPlainObject(raw)) return invalid;
  const { applicationId, scores, recommendation, comments, submit } = raw;
  if (!isUuid(applicationId)) return invalid;
  if (typeof comments !== 'string' || typeof submit !== 'boolean') return invalid;
  if (recommendation !== null && !RECOMMENDATIONS.includes(recommendation as Recommendation)) return invalid;
  if (!isPlainObject(scores)) return invalid;

  const keys = DIMENSIONS.map((d) => d.key);
  if (Object.keys(scores).some((k) => !keys.includes(k as DimensionKey))) return invalid;
  const clean = {} as Record<DimensionKey, number | null>;
  for (const key of keys) {
    const v = scores[key];
    if (v === undefined || v === null) clean[key] = null;
    else if (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5) clean[key] = v;
    else return invalid;
  }

  if (comments.length > COMMENTS_MAX) return { ok: false, error: COMMENTS_TOO_LONG };

  return {
    ok: true,
    value: { applicationId, scores: clean, recommendation: recommendation as Recommendation | null, comments, submit },
  };
}

/* ---------- Admin inputs ---------- */

export const NAME_MAX = 100;
export const NAME_REQUIRED = "Enter the reviewer's name.";
export const NAME_TOO_LONG = `The name can be at most ${NAME_MAX} characters.`;
export const EMAIL_INVALID = 'Enter a valid email address.';
export const DEADLINE_MAX = 100;
export const DEADLINE_TOO_LONG = `The deadline can be at most ${DEADLINE_MAX} characters.`;

// One @, no spaces, a dot in the domain. Supabase Auth applies its own stricter check as well.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_MAX = 254;

/** Name and email for a new reviewer: name trimmed, email trimmed and lowercased (as stored). */
export function parseNewReviewer(raw: unknown): { ok: true; value: { name: string; email: string } } | { ok: false; error: string } {
  if (!isPlainObject(raw) || typeof raw.name !== 'string' || typeof raw.email !== 'string') {
    return { ok: false, error: INVALID_INPUT };
  }
  const name = raw.name.trim();
  const email = raw.email.trim().toLowerCase();
  if (!name) return { ok: false, error: NAME_REQUIRED };
  if (name.length > NAME_MAX) return { ok: false, error: NAME_TOO_LONG };
  if (email.length > EMAIL_MAX || !EMAIL.test(email)) return { ok: false, error: EMAIL_INVALID };
  return { ok: true, value: { name, email } };
}

/** The review deadline as free text shown to reviewers (e.g. "15 January 2027"); empty clears it. */
export function parseDeadline(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') return { ok: false, error: INVALID_INPUT };
  const value = raw.trim();
  if (value.length > DEADLINE_MAX) return { ok: false, error: DEADLINE_TOO_LONG };
  return { ok: true, value };
}

/* ---------- Status changes ---------- */

export const ALREADY_SUBMITTED = 'This review has already been submitted. Use Update submission to change it.';

/**
 * A submitted review stays submitted: it can be updated (submit again), never saved back to a draft.
 * Returns the message to show when the save is refused, or null when it may go ahead. `existing` is
 * the stored review's status, or null when there is no review yet.
 */
export function statusChangeError(existing: 'draft' | 'submitted' | null, submit: boolean): string | null {
  return existing === 'submitted' && !submit ? ALREADY_SUBMITTED : null;
}
