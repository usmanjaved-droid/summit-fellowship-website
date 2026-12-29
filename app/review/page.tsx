import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getReviewer } from '@/lib/review/supabase';
import { REVIEW_LOGIN } from '@/lib/review/paths';
import { getSettings, assignedReviewers, listApplications, type ListItem } from '@/lib/review/data';
import { DEFAULT_VIEW, OUTCOME_VIEWS, listHref, reviewerView, viewMatcher } from '@/lib/review/views';
import { ApplicationsTable } from './ApplicationsTable';
import styles from './review.module.css';

export default async function ReviewHomePage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  const reviewer = await getReviewer();
  if (!reviewer) redirect(REVIEW_LOGIN);

  const [items, settings, params] = await Promise.all([listApplications(), getSettings(), searchParams]);
  const reviewers = assignedReviewers(items);
  const rawView = Array.isArray(params.view) ? params.view[0] : params.view;
  const view = rawView ?? DEFAULT_VIEW;

  const mine = items.filter((it) => it.reviewerId === reviewer.id);
  const mineSubmitted = mine.filter((it) => it.status === 'Submitted').length;

  const filters: { key: string; label: string; match: (it: ListItem) => boolean }[] = [
    { key: 'mine', label: 'Mine' },
    { key: 'all', label: 'All' },
    ...reviewers.map((r) => ({ key: reviewerView(r.id), label: r.name })),
    ...Object.entries(OUTCOME_VIEWS).map(([key, outcome]) => ({ key, label: outcome })),
  ].map((f) => ({ ...f, match: viewMatcher(f.key, reviewer.id)! }));
  const active = filters.find((f) => f.key === view) ?? filters[0];
  const shown = items.filter(active.match);

  return (
    <>
      <h1 className="t-heading-2">Applications</h1>
      <p className={`t-body ${styles.progress}`}>
        You have submitted {mineSubmitted} of {mine.length}.
      </p>
      {settings.deadline && <p className={`t-body-sm ${styles.intro}`}>Deadline: {settings.deadline}</p>}
      <nav aria-label="Filter applications" className={styles.chips}>
        {filters.map((f) => (
          <Link
            key={f.key}
            href={listHref(f.key)}
            className={styles.chip}
            aria-current={f.key === active.key ? 'true' : undefined}
          >
            {f.label} ({items.filter(f.match).length})
          </Link>
        ))}
      </nav>
      <ApplicationsTable items={shown} view={active.key} />
    </>
  );
}
