import 'server-only';
import { webcrypto } from 'node:crypto';
import { createAdminClient, createReviewClient, getReviewer } from './supabase';
import { assignEvenly } from './assign';
import { generatePassword } from './password';
import { isUuid, parseDeadline, parseNewReviewer, INVALID_INPUT } from './input';

/**
 * The admin's actions in the reviewers' portal. app/review/admin/actions.ts wraps each one as a
 * server action. Every function checks first that the caller is signed in as the admin, and works
 * with the admin's own session, so the database's row-level security applies as well. The secret
 * key (createAdminClient) is used only to create, delete or set the password of a login account.
 * Passwords are returned once for the admin to pass on; they are never logged or stored here.
 */

export const ADMINS_ONLY = 'Admins only.';
export const SECRET_MISSING = 'Adding reviewers needs the SUPABASE_SECRET_KEY setting.';
export const DUPLICATE_EMAIL = 'There is already a reviewer with this email.';
export const ACCOUNT_EXISTS = 'This email already has a login account. Use a different email, or ask the developer to link it.';
export const TOO_MANY = 'There are already six reviewers.';
export const NO_LOGIN = 'This reviewer has no login account.';
export const NO_REVIEWERS = 'Nobody is on the reviewers list. Add a reviewer or turn reviewing on for someone first.';
export const NOTHING_TO_ASSIGN = 'Every application is already assigned.';
export const ASSIGNED_MEANWHILE = 'Some applications were assigned in the meantime. Reload the page and try again.';
export const SAME_REVIEWER = 'This application is already with that reviewer.';
export const UNKNOWN_TARGET = 'That reviewer or application no longer exists. Reload the page.';
export const ADMIN_UNAVAILABLE = 'Could not save just now. Please try again in a moment.';
export const HAS_APPLICATIONS = 'This reviewer already has applications. Move them to someone else first.';
export const CANNOT_REMOVE_ADMIN = 'An admin cannot be removed here.';
export const CANNOT_REMOVE_SELF = 'You cannot remove yourself.';
export const CANNOT_RESET_ADMIN = 'Only an admin can reset their own password.';
export const ALREADY_ADMIN = 'This person is already an admin.';

/** The refusal when reviewing is turned off for someone who has reviews in progress. */
export function reviewsStartedMessage(name: string, count: number): string {
  return count === 1
    ? `${name} has 1 application with a review started. Move it to someone else first.`
    : `${name} has ${count} applications with a review started. Move them to someone else first.`;
}

export const MAX_REVIEWERS = 6;

export type ActionResult<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string };

type DbError = { code?: string; message: string; hint?: string };

function failed(what: string, error: DbError): { ok: false; error: string } {
  console.error(`[review] admin ${what} failed`, error.code, error.message);
  return { ok: false, error: ADMIN_UNAVAILABLE };
}

async function isAdmin(): Promise<boolean> {
  const reviewer = await getReviewer();
  return reviewer?.isAdmin === true;
}

/** The secret-key client, or null when SUPABASE_SECRET_KEY is not configured. */
function adminClient(): ReturnType<typeof createAdminClient> | null {
  if (!process.env.SUPABASE_SECRET_KEY) {
    console.error('[review] admin: SUPABASE_SECRET_KEY is not set; cannot create or reset reviewer logins');
    return null;
  }
  return createAdminClient();
}

/** Creates the reviewer's login (email confirmed, generated password) and their reviewer row. */
export async function addReviewer(input: unknown): Promise<ActionResult<{ password: string; name: string; email: string }>> {
  if (!(await isAdmin())) return { ok: false, error: ADMINS_ONLY };
  const parsed = parseNewReviewer(input);
  if (!parsed.ok) return parsed;
  const { name, email } = parsed.value;

  const supabase = await createReviewClient();
  const existing = await supabase.from('review_reviewers').select('email, is_admin');
  if (existing.error) return failed('reviewer list', existing.error);
  const rows = (existing.data ?? []) as { email: string; is_admin: boolean }[];
  if (rows.some((r) => r.email.toLowerCase() === email)) return { ok: false, error: DUPLICATE_EMAIL };
  if (rows.filter((r) => !r.is_admin).length >= MAX_REVIEWERS) return { ok: false, error: TOO_MANY };

  const admin = adminClient();
  if (!admin) return { ok: false, error: SECRET_MISSING };

  const password = generatePassword();
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data.user) {
    if (created.error?.code === 'email_exists') return { ok: false, error: ACCOUNT_EXISTS };
    return failed('create login', { code: created.error?.code, message: created.error?.message ?? 'no user returned' });
  }
  const userId = created.data.user.id;

  const inserted = await supabase.from('review_reviewers').insert({ name, email, user_id: userId, is_admin: false });
  if (inserted.error) {
    // No orphan logins: remove the account just created, then report the failure.
    const removed = await admin.auth.admin.deleteUser(userId);
    if (removed.error) console.error('[review] admin: could not remove orphan login', userId, removed.error.message);
    if (inserted.error.code === '23505') return { ok: false, error: DUPLICATE_EMAIL };
    return failed('add reviewer', inserted.error);
  }
  return { ok: true, password, name, email };
}

/**
 * Gives someone a new generated password. Any admin may reset a reviewer's password; an admin's
 * password may be reset only by that admin themselves.
 */
export async function resetPassword(reviewerId: unknown): Promise<ActionResult<{ password: string }>> {
  const me = await getReviewer();
  if (me?.isAdmin !== true) return { ok: false, error: ADMINS_ONLY };
  if (!isUuid(reviewerId)) return { ok: false, error: INVALID_INPUT };

  const supabase = await createReviewClient();
  const { data, error } = await supabase.from('review_reviewers').select('id, user_id, is_admin').eq('id', reviewerId).maybeSingle();
  if (error) return failed('reviewer lookup', error);
  if (!data) return { ok: false, error: UNKNOWN_TARGET };
  if (data.is_admin && data.id !== me.id) return { ok: false, error: CANNOT_RESET_ADMIN };
  if (!data.user_id) return { ok: false, error: NO_LOGIN };

  const admin = adminClient();
  if (!admin) return { ok: false, error: SECRET_MISSING };

  const password = generatePassword();
  const updated = await admin.auth.admin.updateUserById(data.user_id, { password });
  if (updated.error) return failed('reset password', { code: updated.error.code, message: updated.error.message });
  return { ok: true, password };
}

/** The count in review_set_reviewing's refusal: from HINT, else the number the message starts with. */
function startedCount(error: DbError): number | null {
  const raw = error.hint ?? error.message.match(/^(\d+)/)?.[1];
  const n = raw === undefined ? NaN : Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Turns someone's reviewing on or off (admins included). Turning it off sends their applications
 * that have no review yet back to unassigned, and is refused while any of theirs has a review
 * started (draft or submitted). The database function does it in one transaction.
 */
export async function setReviewing(reviewerId: unknown, on: unknown): Promise<ActionResult<{ unassigned: number }>> {
  if (!(await isAdmin())) return { ok: false, error: ADMINS_ONLY };
  if (!isUuid(reviewerId) || typeof on !== 'boolean') return { ok: false, error: INVALID_INPUT };

  const supabase = await createReviewClient();
  const person = await supabase.from('review_reviewers').select('id, name').eq('id', reviewerId).maybeSingle();
  if (person.error) return failed('reviewer lookup', person.error);
  if (!person.data) return { ok: false, error: UNKNOWN_TARGET };

  const { data, error } = await supabase.rpc('review_set_reviewing', { p_reviewer_id: reviewerId, p_on: on });
  if (error) {
    if (error.code === 'P0001') {
      const count = startedCount(error);
      if (count !== null) return { ok: false, error: reviewsStartedMessage(person.data.name as string, count) };
    }
    if (error.code === 'P0002') return { ok: false, error: UNKNOWN_TARGET };
    if (error.code === '42501') return { ok: false, error: ADMINS_ONLY };
    return failed('set reviewing', error);
  }
  return { ok: true, unassigned: typeof data === 'number' ? data : 0 };
}

/**
 * Makes a reviewer an admin. Permanent: the database refuses any API attempt to take admin rights
 * away or remove an admin (20261230010000_review_roles.sql).
 */
export async function makeAdmin(reviewerId: unknown): Promise<ActionResult> {
  if (!(await isAdmin())) return { ok: false, error: ADMINS_ONLY };
  if (!isUuid(reviewerId)) return { ok: false, error: INVALID_INPUT };

  const supabase = await createReviewClient();
  const { data, error } = await supabase.from('review_reviewers').select('id, is_admin').eq('id', reviewerId).maybeSingle();
  if (error) return failed('reviewer lookup', error);
  if (!data) return { ok: false, error: UNKNOWN_TARGET };
  if (data.is_admin) return { ok: false, error: ALREADY_ADMIN };

  const updated = await supabase.from('review_reviewers').update({ is_admin: true }).eq('id', reviewerId).select('id');
  if (updated.error) return failed('make admin', updated.error);
  // Row-level security filters a refused update silently: no row back means nothing was saved.
  if (!updated.data || updated.data.length === 0) return failed('make admin', { code: 'no-rows', message: 'update matched no row' });
  return { ok: true };
}

/**
 * Removes a reviewer (not an admin, not the caller) and their login, to correct a mistyped entry
 * before they have any work. Refused while they have an assignment or a review: those must be moved
 * to someone else first. The reviewer row goes first, with the admin's session: the foreign keys
 * from review_assignments and review_scores refuse the delete if work arrived after the check, so
 * nothing is lost. Then the login is deleted with the secret key.
 */
export async function removeReviewer(reviewerId: unknown): Promise<ActionResult> {
  const me = await getReviewer();
  if (me?.isAdmin !== true) return { ok: false, error: ADMINS_ONLY };
  if (!isUuid(reviewerId)) return { ok: false, error: INVALID_INPUT };

  const supabase = await createReviewClient();
  const { data, error } = await supabase.from('review_reviewers').select('id, user_id, is_admin').eq('id', reviewerId).maybeSingle();
  if (error) return failed('reviewer lookup', error);
  if (!data) return { ok: false, error: UNKNOWN_TARGET };
  if (data.is_admin) return { ok: false, error: CANNOT_REMOVE_ADMIN };
  if (data.id === me.id) return { ok: false, error: CANNOT_REMOVE_SELF };

  const [assigned, scored] = await Promise.all([
    supabase.from('review_assignments').select('application_id').eq('reviewer_id', reviewerId).limit(1),
    supabase.from('review_scores').select('application_id').eq('reviewer_id', reviewerId).limit(1),
  ]);
  if (assigned.error) return failed('reviewer assignments', assigned.error);
  if (scored.error) return failed('reviewer reviews', scored.error);
  if ((assigned.data ?? []).length > 0 || (scored.data ?? []).length > 0) return { ok: false, error: HAS_APPLICATIONS };

  const userId = data.user_id as string | null;
  // Check the key before deleting anything, so a missing key never leaves a login without its row.
  const admin = userId ? adminClient() : null;
  if (userId && !admin) return { ok: false, error: SECRET_MISSING };

  const removed = await supabase.from('review_reviewers').delete().eq('id', reviewerId).select('id');
  if (removed.error) {
    if (removed.error.code === '23503') return { ok: false, error: HAS_APPLICATIONS };
    return failed('remove reviewer', removed.error);
  }
  // Row-level security filters a refused delete silently: no row back means nothing was removed.
  if (!removed.data || removed.data.length === 0) return failed('remove reviewer', { code: 'no-rows', message: 'delete matched no row' });

  if (userId && admin) {
    const gone = await admin.auth.admin.deleteUser(userId);
    // The row is already gone, so this login can see nothing; the email cannot be re-added until the
    // developer deletes it in the Supabase dashboard (Authentication > Users).
    if (gone.error) return failed('delete login', { code: gone.error.code, message: gone.error.message });
  }
  return { ok: true };
}

/** Uniform random number in [0, 1) from the secure random source, for a fair draw. */
function secureRandom(): number {
  return webcrypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
}

/**
 * Spreads every unassigned application evenly and at random across everyone with reviewing on
 * (admins included), topping up those with fewer first. Re-runnable: assigned applications are
 * never touched.
 */
export async function runAssignment(rng: () => number = secureRandom): Promise<ActionResult<{ assigned: number }>> {
  if (!(await isAdmin())) return { ok: false, error: ADMINS_ONLY };

  const supabase = await createReviewClient();
  const [apps, assignments, reviewers] = await Promise.all([
    supabase.from('review_applications').select('id'),
    supabase.from('review_assignments').select('application_id, reviewer_id'),
    supabase.from('review_reviewers').select('id, reviews'),
  ]);
  if (apps.error) return failed('applications', apps.error);
  if (assignments.error) return failed('assignments', assignments.error);
  if (reviewers.error) return failed('reviewers', reviewers.error);

  // Everyone with reviewing on gets a share, admins included (owner decisions 2026-12-30).
  const reviewerIds = ((reviewers.data ?? []) as { id: string; reviews: boolean }[]).filter((r) => r.reviews).map((r) => r.id);
  if (reviewerIds.length === 0) return { ok: false, error: NO_REVIEWERS };

  const current = (assignments.data ?? []) as { application_id: string; reviewer_id: string }[];
  const taken = new Set(current.map((a) => a.application_id));
  const unassigned = ((apps.data ?? []) as { id: string }[]).map((a) => a.id).filter((id) => !taken.has(id));
  if (unassigned.length === 0) return { ok: false, error: NOTHING_TO_ASSIGN };

  const counts: Record<string, number> = {};
  for (const a of current) if (reviewerIds.includes(a.reviewer_id)) counts[a.reviewer_id] = (counts[a.reviewer_id] ?? 0) + 1;

  const plan = assignEvenly(unassigned, reviewerIds, counts, rng);
  const rows = Object.entries(plan).map(([application_id, reviewer_id]) => ({ application_id, reviewer_id }));
  // One request: either every new assignment is stored or none is.
  const { error } = await supabase.from('review_assignments').insert(rows);
  if (error) {
    if (error.code === '23505') return { ok: false, error: ASSIGNED_MEANWHILE };
    return failed('assign', error);
  }
  return { ok: true, assigned: rows.length };
}

/** Moves an application to another reviewer, clearing its review (one database transaction). */
export async function moveApplication(applicationId: unknown, reviewerId: unknown): Promise<ActionResult> {
  if (!(await isAdmin())) return { ok: false, error: ADMINS_ONLY };
  if (!isUuid(applicationId) || !isUuid(reviewerId)) return { ok: false, error: INVALID_INPUT };

  const supabase = await createReviewClient();
  const { data, error } = await supabase.rpc('review_move_application', {
    p_application_id: applicationId,
    p_reviewer_id: reviewerId,
  });
  if (error) {
    if (error.code === 'P0002') return { ok: false, error: UNKNOWN_TARGET };
    if (error.code === '42501') return { ok: false, error: ADMINS_ONLY };
    return failed('move', error);
  }
  if (data === false) return { ok: false, error: SAME_REVIEWER };
  return { ok: true };
}

async function updateSettings(what: string, fields: { locked: boolean } | { deadline: string }): Promise<ActionResult> {
  const supabase = await createReviewClient();
  const { data, error } = await supabase.from('review_settings').update(fields).eq('id', 1).select('id');
  if (error) return failed(what, error);
  // Row-level security filters a refused update silently: no row back means nothing was saved.
  if (!data || data.length === 0) return failed(what, { code: 'no-rows', message: 'settings update matched no row' });
  return { ok: true };
}

/** Locks (true) or unlocks (false) reviewing for everyone. */
export async function setLocked(locked: unknown): Promise<ActionResult> {
  if (!(await isAdmin())) return { ok: false, error: ADMINS_ONLY };
  if (typeof locked !== 'boolean') return { ok: false, error: INVALID_INPUT };
  return updateSettings('lock', { locked });
}

/** Sets the deadline text shown to reviewers; empty clears it. */
export async function setDeadline(text: unknown): Promise<ActionResult> {
  if (!(await isAdmin())) return { ok: false, error: ADMINS_ONLY };
  const parsed = parseDeadline(text);
  if (!parsed.ok) return parsed;
  return updateSettings('deadline', { deadline: parsed.value });
}
