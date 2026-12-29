import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { REVIEW_PATH_HEADER } from '@/lib/review/paths';

/**
 * Runs only for the reviewers' portal (/review). It refreshes the Supabase Auth session cookies
 * before the page renders (server components cannot write cookies), and passes the request path on
 * to app/review/layout.tsx so the layout can leave the login page unguarded.
 * Access itself is decided by the layout and by the database's row-level security, not here.
 */
export async function proxy(request: NextRequest) {
  const forwardHeaders = () => {
    const headers = new Headers(request.headers);
    // Always overwritten here, so a client cannot supply its own value.
    headers.set(REVIEW_PATH_HEADER, request.nextUrl.pathname);
    return headers;
  };
  let response = NextResponse.next({ request: { headers: forwardHeaders() } });

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request: { headers: forwardHeaders() } });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [h, v] of Object.entries(headers ?? {})) response.headers.set(h, v);
      },
    },
  });

  // Validates the session and refreshes an expired access token; do not remove.
  await supabase.auth.getClaims();

  return response;
}

export const config = {
  matcher: '/review/:path*',
};
