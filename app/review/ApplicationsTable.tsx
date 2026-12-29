'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ChevronRight, Inbox } from 'lucide-react';
import type { ListItem } from '@/lib/review/data';
import { applicationHref } from '@/lib/review/views';
import { RecLabel, ScoreBar, StatusBadge } from './_ui/bits';
import styles from './review.module.css';

/** `view` is the list filter in use; each row's link carries it so Previous / Next follow the same list. */
/**
 * The organisation link that stretches over the row. It preloads the application in full as soon
 * as the reviewer shows intent (hover, keyboard focus or touch), so the click usually opens it
 * instantly. Rows in the reviewer's own list ("Mine", about 20) preload as they come into view.
 */
function RowLink({ href, eager, children }: { href: string; eager: boolean; children: React.ReactNode }) {
  const [intent, setIntent] = useState(false);
  const warm = () => setIntent(true);
  return (
    <Link
      href={href}
      className={styles.rowLink}
      prefetch={eager || intent ? true : false}
      onMouseEnter={warm}
      onFocus={warm}
      onTouchStart={warm}
    >
      {children}
    </Link>
  );
}

export function ApplicationsTable({ items, view }: { items: ListItem[]; view: string }) {
  if (items.length === 0) {
    return (
      <div className={styles.empty}>
        <Inbox aria-hidden="true" size={28} strokeWidth={1.5} />
        <p className="t-body">No applications match this filter.</p>
        <p className="t-body-sm">Try another tab above, or check back once applications are assigned.</p>
      </div>
    );
  }
  return (
    <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Applications table, scrolls sideways on small screens">
      <table className={`${styles.table} ${styles.listTable}`}>
        <thead>
          <tr>
            <th scope="col">Organisation</th>
            <th scope="col">Sector</th>
            <th scope="col">Reviewer</th>
            <th scope="col">Status</th>
            <th scope="col">Total</th>
            <th scope="col">Recommendation</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => (
            <tr key={it.id} className={styles.clickRow}>
              <td>
                {/* The link stretches over the whole row (CSS), so the row is clickable; it stays the one real link. */}
                <RowLink href={applicationHref(it.id, view)} eager={view === 'mine'}>
                  {it.org}
                </RowLink>
              </td>
              <td className={styles.soft}>{it.sector || '—'}</td>
              <td className={it.reviewerName ? undefined : styles.soft}>{it.reviewerName ?? 'Unassigned'}</td>
              <td>
                <StatusBadge status={it.status} />
              </td>
              <td>
                <ScoreBar total={it.total} />
              </td>
              <td className={styles.recCell}>
                <RecLabel value={it.recommendation} />
                <ChevronRight aria-hidden="true" size={18} className={styles.rowChevron} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
