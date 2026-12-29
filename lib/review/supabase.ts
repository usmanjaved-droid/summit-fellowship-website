import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { createClient, isAuthSessionMissingError, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Supabase clients for the reviewers' portal (/review). Server only: the keys come from server
 * environment variables (never NEXT_PUBLIC_), and every query runs with the reviewer's own session,
 * so the database's row-level security decides what each person may read or write.
 */

function projectConfig(): { url: string; key: string } {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be set');
  return { url, key };
}

/** Session-bound client for server components and server actions (publishable key + auth cookies). */
export async function createReviewClient(): Promise<SupabaseClient> {
  const { url, key } = projectConfig();
  const cookieStore = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Called from a server component, where cookies are read-only. proxy.ts refreshes the
          // session cookies on every /review request, so nothing is lost.
        }
      },
    },
  });
}

/**
 * Admin client with the secret key: bypasses row-level security. Only for admin actions (creating
 * reviewer accounts, resetting passwords), always after checking the caller is the admin.
 */
export function createAdminClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url) throw new Error('SUPABASE_URL must be set');
  if (!secret) {
    throw new Error('SUPABASE_SECRET_KEY is not set: admin actions (adding reviewers, resetting passwords) are unavailable');
  }
  return createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}

export type Reviewer = { id: string; name: string; isAdmin: boolean };

/**
 * The signed-in reviewer, or null when nobody is signed in or the account has no row in
 * review_reviewers. Cached per request, so the layout and the page share one lookup.
 */
export const getReviewer = cache(async (): Promise<Reviewer | null> => {
  const supabase = await createReviewClient();
  const { data: claims, error: claimsError } = await supabase.auth.getClaims();
  // No session is the normal signed-out state; anything else (network, paused project) is logged.
  if (claimsError && !isAuthSessionMissingError(claimsError)) {
    console.error('[review] getReviewer: session check failed', claimsError.message);
  }
  const userId = claims?.claims.sub;
  if (!userId) return null;
  const { data, error } = await supabase
    .from('review_reviewers')
    .select('id, name, is_admin')
    .eq('user_id', userId)
    .maybeSingle();
  // Fails closed (no access) on error, but leaves a trace in the server logs.
  if (error) console.error('[review] getReviewer: reviewer lookup failed', error.code, error.message);
  if (error || !data) return null;
  return { id: data.id, name: data.name, isAdmin: data.is_admin };
});
