'use server';

import { redirect } from 'next/navigation';
import { createReviewClient } from '@/lib/review/supabase';
import { REVIEW_HOME, REVIEW_LOGIN } from '@/lib/review/paths';

/** Signs a reviewer in with email and password, then sends them to the portal. */
export async function signIn(formData: FormData): Promise<void> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const password = String(formData.get('password') ?? '');
  if (!email || !password) redirect(`${REVIEW_LOGIN}?error=invalid`);

  const supabase = await createReviewClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) redirect(`${REVIEW_LOGIN}?error=invalid`);

  // A valid account that is not listed as a reviewer gets no access: sign it straight out again.
  const { data: reviewer } = await supabase
    .from('review_reviewers')
    .select('id')
    .eq('user_id', data.user.id)
    .maybeSingle();
  if (!reviewer) {
    await supabase.auth.signOut();
    redirect(`${REVIEW_LOGIN}?error=no-access`);
  }

  redirect(REVIEW_HOME);
}

/** Ends the session and returns to the login page. */
export async function signOut(): Promise<void> {
  const supabase = await createReviewClient();
  await supabase.auth.signOut();
  redirect(REVIEW_LOGIN);
}
