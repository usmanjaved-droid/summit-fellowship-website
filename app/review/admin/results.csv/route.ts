import { getReviewer } from '@/lib/review/supabase';
import { loadAdminData } from '@/lib/review/data';
import { resultsToCsv } from '@/lib/review/csv';

// Reads the admin's session on every request; never cached or prerendered.
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

/**
 * GET /review/admin/results.csv — the admin's results as a spreadsheet, one row per application
 * (drafts included with status "Draft"). Route handlers are not wrapped by the /review layout, so
 * the admin check is made here: 401 when signed out, 403 for anyone who is not the admin.
 */
export async function GET(): Promise<Response> {
  const reviewer = await getReviewer();
  if (!reviewer) return new Response('Sign in first.', { status: 401, headers: NO_STORE });
  if (!reviewer.isAdmin) return new Response('Admins only.', { status: 403, headers: NO_STORE });

  let csv: string;
  try {
    const { results } = await loadAdminData();
    csv = resultsToCsv(results);
  } catch {
    // loadAdminData has already logged the database error.
    return new Response('Could not load the results just now. Please try again in a moment.', { status: 503, headers: NO_STORE });
  }

  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="review-results-2027.csv"',
      ...NO_STORE,
    },
  });
}
