import Link from 'next/link';
import type { ListItem } from '@/lib/review/data';
import styles from './review.module.css';

export function ApplicationsTable({ items }: { items: ListItem[] }) {
  if (items.length === 0) {
    return <p className={`t-body ${styles.empty}`}>No applications match this filter.</p>;
  }
  return (
    <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Applications table, scrolls sideways on small screens">
      <table className={styles.table}>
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
            <tr key={it.id}>
              <td>
                <Link href={`/review/${it.id}`} className={styles.rowLink}>
                  {it.org}
                </Link>
              </td>
              <td>{it.sector || '—'}</td>
              <td>{it.reviewerName ?? 'Unassigned'}</td>
              <td>{it.status}</td>
              <td>{it.total === null ? '—' : `${it.total}/25`}</td>
              <td>{it.recommendation ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
