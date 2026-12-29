'use server';

import { getReviewer, createReviewClient } from '@/lib/review/supabase';
import {
  ALREADY_SUBMITTED,
  INCOMPLETE,
  LOCKED,
  NOT_ASSIGNED,
  SIGNED_OUT,
  UNAVAILABLE,
  parseReviewInput,
  statusChangeError,
} from '@/lib/review/input';
import { isSubmittable, type DimensionKey, type Recommendation } from '@/lib/review/scoring';
import { revalidatePath } from 'next/cache';

export type SaveReviewInput = {
  applicationId: string;
  scores: Partial<Record<DimensionKey, number | null>>;
  recommendation: Recommendation | null;
  comments: string;
  submit: boolean;
};

export type SaveReviewResult = { ok: true } | { ok: false; error: string };

type DbError = { code?: string; message: string };

function failed(what: string, error: DbError): SaveReviewResult {
  console.error(`[review] saveReview: ${what} failed`, error.code, error.message);
  return { ok: false, error: UNAVAILABLE };
}

/**
 * Saves the signed-in reviewer's draft, or submits it. Checks sign-in, input, assignment and the
 * lock here so the reviewer gets a clear message; the database's row-level security and column
 * grants enforce the same rules (a forged call that slipped past these checks is refused there).
 * Never upserts: the first save inserts the row, later saves update only the score columns.
 */
export async function saveReview(input: SaveReviewInput): Promise<SaveReviewResult> {
  const reviewer = await getReviewer();
  if (!reviewer) return { ok: false, error: SIGNED_OUT };

  const parsed = parseReviewInput(input);
  if (!parsed.ok) return parsed;
  const { applicationId, scores, recommendation, comments, submit } = parsed.value;
  if (submit && !isSubmittable(scores, recommendation)) return { ok: false, error: INCOMPLETE };

  const supabase = await createReviewClient();

  const [assignment, settings, existing] = await Promise.all([
    supabase.from('review_assignments').select('reviewer_id').eq('application_id', applicationId).maybeSingle(),
    supabase.from('review_settings').select('locked').eq('id', 1).maybeSingle(),
    supabase.from('review_scores').select('reviewer_id, status').eq('application_id', applicationId).maybeSingle(),
  ]);
  if (assignment.error) return failed('assignment lookup', assignment.error);
  if (settings.error) return failed('settings lookup', settings.error);
  if (existing.error) return failed('review lookup', existing.error);

  if (assignment.data?.reviewer_id !== reviewer.id) return { ok: false, error: NOT_ASSIGNED };
  // A missing settings row counts as locked, as in the database's write rule.
  if (settings.data?.locked !== false) return { ok: false, error: LOCKED };

  // A submitted review stays submitted: a draft save (e.g. from a stale second tab) is refused.
  const statusError = statusChangeError((existing.data?.status as 'draft' | 'submitted' | undefined) ?? null, submit);
  if (statusError) return { ok: false, error: statusError };

  const fields = { ...scores, recommendation, comments, status: submit ? 'submitted' : 'draft' };

  if (!existing.data) {
    const { error } = await supabase.from('review_scores').insert({ application_id: applicationId, reviewer_id: reviewer.id, ...fields });
    if (!error) return saved();
    // Unique violation: another tab saved first, so the row now exists; update it instead.
    if (error.code !== '23505') return refused('insert', error, supabase);
  }

  let update = supabase.from('review_scores').update(fields).eq('application_id', applicationId);
  // A draft save only ever updates a draft, so a submit that lands in between (another tab, or the
  // insert race above) is never undone.
  if (!submit) update = update.eq('status', 'draft');
  const { data, error } = await update.select('application_id');
  if (error) return refused('update', error, supabase);
  if (!data || data.length === 0) {
    if (!submit) {
      const { data: now } = await supabase.from('review_scores').select('status').eq('application_id', applicationId).maybeSingle();
      if (now?.status === 'submitted') return { ok: false, error: ALREADY_SUBMITTED };
    }
    // Row-level security filters the update silently: no row back means the write was not allowed.
    return refused('update', { code: 'no-rows', message: 'update matched no row' }, supabase);
  }
  return saved();
}

/** A saved review changes what the list and other pages show, so their cached copies are dropped. */
function saved(): SaveReviewResult {
  revalidatePath('/review', 'layout');
  return { ok: true };
}

/**
 * Maps a refused write to the message the reviewer should see. Permission failures come from the
 * row-level security rules (not assigned, or locked since the checks above ran); the lock is read
 * again to tell the two apart. Never reported as success.
 */
async function refused(
  what: string,
  error: DbError,
  supabase: Awaited<ReturnType<typeof createReviewClient>>,
): Promise<SaveReviewResult> {
  if (error.code === '23514') return { ok: false, error: INCOMPLETE };
  if (error.code !== '42501' && error.code !== 'no-rows') return failed(what, error);
  console.error(`[review] saveReview: ${what} refused by access rules`, error.code, error.message);
  const { data } = await supabase.from('review_settings').select('locked').eq('id', 1).maybeSingle();
  return { ok: false, error: data?.locked === false ? NOT_ASSIGNED : LOCKED };
}
