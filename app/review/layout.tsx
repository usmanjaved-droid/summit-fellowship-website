import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getReviewer } from '@/lib/review/supabase';
import { REVIEW_LOGIN, REVIEW_PATH_HEADER } from '@/lib/review/paths';
import { signOut } from './login/actions';
import styles from './review.module.css';

// Every request reads the reviewer's session; nothing here is ever cached or prerendered.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Application review — Friends of Pakistan Fellowship',
  robots: { index: false, follow: false },
};

/**
 * Wraps every /review page. The login page is open; every other page needs a signed-in reviewer.
 * The database's row-level security enforces access as well, so this check is the first layer only.
 */
export default async function ReviewLayout({ children }: { children: ReactNode }) {
  const path = (await headers()).get(REVIEW_PATH_HEADER);
  if (path === REVIEW_LOGIN) {
    return <div className={`container ${styles.shell}`}>{children}</div>;
  }

  const reviewer = await getReviewer();
  if (!reviewer) redirect(REVIEW_LOGIN);

  return (
    <div className={`container ${styles.shell}`}>
      <div className={`t-body-sm ${styles.bar}`}>
        <span>
          Signed in as <strong>{reviewer.name}</strong>
        </span>
        <span aria-hidden="true">·</span>
        {reviewer.isAdmin && (
          <>
            <Link href="/review" className={styles.barLink}>
              Applications
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/review/admin" className={styles.barLink}>
              Admin
            </Link>
            <span aria-hidden="true">·</span>
          </>
        )}
        <form action={signOut}>
          <button type="submit" className={styles.signOut}>
            Sign out
          </button>
        </form>
      </div>
      {children}
    </div>
  );
}
