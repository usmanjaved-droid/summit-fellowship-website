import { Fragment } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getReviewer } from '@/lib/review/supabase';
import { REVIEW_LOGIN } from '@/lib/review/paths';
import { getSettings, assignedReviewers, listApplications, type ListItem } from '@/lib/review/data';
import { DEFAULT_VIEW, OUTCOME_VIEWS, listHref, reviewerView, viewMatcher } from '@/lib/review/views';
import { ApplicationsTable } from './ApplicationsTable';
import { PortalBand, ProgressBar, StatTiles } from './_ui/bits';
import styles from './review.module.css';

export default async function ReviewHomePage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  // Fetched at once (see app/review/[id]/page.tsx); the reviewer check still decides first.
  const [reviewerResult, itemsResult, settingsResult, params] = await Promise.all([
    getReviewer().then((v) => ({ ok: true as const, v }), (e: unknown) => ({ ok: false as const, e })),
    listApplications().then((v) => ({ ok: true as const, v }), (e: unknown) => ({ ok: false as const, e })),
    getSettings().then((v) => ({ ok: true as const, v }), (e: unknown) => ({ ok: false as const, e })),
    searchParams,
  ]);
  const reviewer = reviewerResult.ok ? reviewerResult.v : null;
  if (!reviewer) redirect(REVIEW_LOGIN);
  if (!itemsResult.ok) throw itemsResult.e;
  if (!settingsResult.ok) throw settingsResult.e;
  const items = itemsResult.v;
  const settings = settingsResult.v;
  const reviewers = assignedReviewers(items);
  const rawView = Array.isArray(params.view) ? params.view[0] : params.view;
  const view = rawView ?? DEFAULT_VIEW;

  const mine = items.filter((it) => it.reviewerId === reviewer.id);
  const mineSubmitted = mine.filter((it) => it.status === 'Submitted').length;
  const mineDrafts = mine.filter((it) => it.status === 'Draft').length;
  const mineNotStarted = mine.filter((it) => it.status === 'Not started').length;
  const firstName = reviewer.name.trim().split(/\s+/)[0] || reviewer.name;

  const filters: { key: string; label: string; group: string; match: (it: ListItem) => boolean }[] = [
    { key: 'mine', label: 'Mine', group: 'scope' },
    { key: 'all', label: 'All', group: 'scope' },
    ...reviewers.map((r) => ({ key: reviewerView(r.id), label: r.name, group: 'reviewer' })),
    ...Object.entries(OUTCOME_VIEWS).map(([key, outcome]) => ({ key, label: outcome, group: 'outcome' })),
  ].map((f) => ({ ...f, match: viewMatcher(f.key, reviewer.id)! }));
  const active = filters.find((f) => f.key === view) ?? filters[0];
  const shown = items.filter(active.match);

  return (
    <>
      <PortalBand
        eyebrow={<>Reviewers&rsquo; portal · 2027 cohort</>}
        title={<>Welcome, {firstName}</>}
        aside={
          settings.deadline ? (
            <>
              Deadline
              <strong>{settings.deadline}</strong>
            </>
          ) : undefined
        }
      >
        {mine.length === 0 ? (
          <p className={`t-body-light ${styles.bandNote}`}>No applications assigned to you yet.</p>
        ) : (
          <ProgressBar
            tone="dark"
            value={mineSubmitted}
            max={mine.length}
            label={
              <>
                <strong>{mineSubmitted}</strong> of {mine.length} submitted
              </>
            }
          />
        )}
      </PortalBand>

      <StatTiles
        label="Your reviews"
        tiles={[
          { label: 'Assigned to you', value: mine.length },
          { label: 'Submitted', value: mineSubmitted, tone: 'accent' },
          { label: 'Drafts', value: mineDrafts, tone: 'muted' },
          { label: 'Not started', value: mineNotStarted },
        ]}
      />

      <h2 className={`t-heading-3 ${styles.listTitle}`}>Applications</h2>
      <nav aria-label="Filter applications" className={styles.tabs}>
        {filters.map((f, i) => (
          <Fragment key={f.key}>
            {i > 0 && filters[i - 1].group !== f.group && <span className={styles.tabDivider} aria-hidden="true" />}
            <Link href={listHref(f.key)} className={styles.tab} aria-current={f.key === active.key ? 'true' : undefined}>
              {f.label} <span className={styles.tabCount}>
                <span className="sr-only">(</span>
                {items.filter(f.match).length}
                <span className="sr-only">)</span>
              </span>
            </Link>
          </Fragment>
        ))}
      </nav>
      <ApplicationsTable items={shown} view={active.key} />
    </>
  );
}
