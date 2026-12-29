'use server';

import { redirect } from 'next/navigation';
import { isAuthApiError, type AuthError } from '@supabase/supabase-js';
import { createReviewClient } from '@/lib/review/supabase';
import { REVIEW_HOME, REVIEW_LOGIN } from '@/lib/review/paths';

/** Signs a reviewer in with email and password, then sends them to the portal. */
export async function signIn(formData: FormData): Promise<void> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const password = String(formData.get('password') ?? '');
  if (!email || !password) redirect(`${REVIEW_LOGIN}?error=invalid`);

  let supabase: Awaited<ReturnType<typeof createReviewClient>>;
  try {
    supabase = await createReviewClient();
  } catch (e) {
    console.error('[review] signIn: Supabase client not configured', e instanceof Error ? e.message : e);
    redirect(`${REVIEW_LOGIN}?error=unavailable`);
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    // Never log the password; the error message and status are enough to diagnose.
    console.error('[review] signIn: sign-in failed', error.status, error.code, error.message);
    redirect(`${REVIEW_LOGIN}?error=${isCredentialsError(error) ? 'invalid' : 'unavailable'}`);
  }
  if (!data.user) redirect(`${REVIEW_LOGIN}?error=invalid`);

  const { data: reviewer, error: lookupError } = await supabase
    .from('review_reviewers')
    .select('id')
    .eq('user_id', data.user.id)
    .maybeSingle();
  if (lookupError) {
    // The database could not answer: no access, but do not tell the person they have none.
    console.error('[review] signIn: reviewer lookup failed', lookupError.code, lookupError.message);
    await supabase.auth.signOut();
    redirect(`${REVIEW_LOGIN}?error=unavailable`);
  }
  // A valid account that is not listed as a reviewer gets no access: sign it straight out again.
  if (!reviewer) {
    await supabase.auth.signOut();
    redirect(`${REVIEW_LOGIN}?error=no-access`);
  }

  redirect(REVIEW_HOME);
}

/**
 * True when Supabase Auth answered and refused the credentials (wrong password, unknown or
 * unconfirmed email). Network failures, rate limits and server errors (e.g. a paused project) are
 * not credentials errors: the reviewer is told the portal is unavailable instead.
 */
function isCredentialsError(error: AuthError): boolean {
  return isAuthApiError(error) && error.status >= 400 && error.status < 500 && error.status !== 429;
}

/** Ends the session and returns to the login page. */
export async function signOut(): Promise<void> {
  const supabase = await createReviewClient();
  await supabase.auth.signOut();
  redirect(REVIEW_LOGIN);
}
