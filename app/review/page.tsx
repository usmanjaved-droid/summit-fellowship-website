import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getReviewer } from '@/lib/review/supabase';
import { REVIEW_HOME, REVIEW_LOGIN } from '@/lib/review/paths';
import { getSettings, assignedReviewers, listApplications, type ListItem } from '@/lib/review/data';
import { outcomeFor, type Outcome } from '@/lib/review/scoring';
import { ApplicationsTable } from './ApplicationsTable';
import styles from './review.module.css';

const OUTCOME_VIEWS: Record<string, Outcome> = { shortlist: 'Shortlist', discuss: 'Discuss', reject: 'Reject' };

function outcomeOf(it: ListItem): Outcome | null {
  return it.status === 'Submitted' && it.recommendation ? outcomeFor(it.recommendation) : null;
}

export default async function ReviewHomePage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  const reviewer = await getReviewer();
  if (!reviewer) redirect(REVIEW_LOGIN);

  const [items, settings, params] = await Promise.all([listApplications(), getSettings(), searchParams]);
  const reviewers = assignedReviewers(items);
  const rawView = Array.isArray(params.view) ? params.view[0] : params.view;
  const view = rawView ?? 'mine';

  const mine = items.filter((it) => it.reviewerId === reviewer.id);
  const mineSubmitted = mine.filter((it) => it.status === 'Submitted').length;

  const filters: { key: string; label: string; match: (it: ListItem) => boolean }[] = [
    { key: 'mine', label: 'Mine', match: (it) => it.reviewerId === reviewer.id },
    { key: 'all', label: 'All', match: () => true },
    ...reviewers.map((r) => ({ key: `reviewer:${r.id}`, label: r.name, match: (it: ListItem) => it.reviewerId === r.id })),
    ...Object.entries(OUTCOME_VIEWS).map(([key, outcome]) => ({
      key,
      label: outcome,
      match: (it: ListItem) => outcomeOf(it) === outcome,
    })),
  ];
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
            href={f.key === 'mine' ? REVIEW_HOME : `${REVIEW_HOME}?view=${encodeURIComponent(f.key)}`}
            className={styles.chip}
            aria-current={f.key === active.key ? 'true' : undefined}
          >
            {f.label} ({items.filter(f.match).length})
          </Link>
        ))}
      </nav>
      <ApplicationsTable items={shown} />
    </>
  );
}
