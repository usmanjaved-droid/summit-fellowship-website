import Link from 'next/link';
import { Check, ClipboardCheck, UserRound, X } from 'lucide-react';
import { notFound, redirect } from 'next/navigation';
import { getReviewer } from '@/lib/review/supabase';
import { REVIEW_LOGIN } from '@/lib/review/paths';
import { getApplication, getReview, getSettings, listApplications } from '@/lib/review/data';
import { isUuid } from '@/lib/review/input';
import { applicationHref, listHref, neighbours } from '@/lib/review/views';
import { displayAnswer } from '@/lib/application/display';
import { SECTIONS } from '@/lib/application/questions';
import { SCREENER_QUESTIONS } from '@/lib/application/screener';
import { ScorePanel } from './ScorePanel';
import styles from './application.module.css';

/** Contact details reviewers never see (the database view drops them too). */
const HIDDEN_QUESTIONS = new Set(['B3', 'B4']);

/** Short names for the section jump bar; any section not listed uses its full title. */
const SHORT_TITLES: Record<string, string> = {
  A: 'Organisation',
  B: 'Applicant',
  C: 'Today',
  D: 'Problem',
  E: 'Intervention',
  F: 'Evidence',
  G: 'Scale',
  H: 'Found us',
};

const ALL_QUESTIONS = SECTIONS.flatMap((s) => s.questions);
const question = (id: string) => ALL_QUESTIONS.find((q) => q.id === id)!;

function screenerLabel(v: string | undefined): string {
  if (v === 'yes') return 'Yes';
  if (v === 'no') return 'No';
  return '—';
}

export default async function ApplicationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);

  // Everything is fetched at once rather than one after another (each trip to the database counts).
  // The reviewer check still decides first: the data queries run under row-level security, so a
  // signed-out caller gets nothing from them, and any error they raise is only surfaced once the
  // caller is known to be a reviewer.
  const valid = isUuid(id);
  const [reviewerResult, appResult, reviewResult, settingsResult, itemsResult] = await Promise.allSettled([
    getReviewer(),
    valid ? getApplication(id) : Promise.resolve(null),
    valid ? getReview(id) : Promise.resolve(null),
    getSettings(),
    listApplications(),
  ]);
  const reviewer = reviewerResult.status === 'fulfilled' ? reviewerResult.value : null;
  if (!reviewer) redirect(REVIEW_LOGIN);
  if (!valid) notFound();
  const settled = <T,>(r: PromiseSettledResult<T>): T => {
    if (r.status === 'rejected') throw r.reason;
    return r.value;
  };
  const app = settled(appResult);
  const review = settled(reviewResult);
  const settings = settled(settingsResult);
  const items = settled(itemsResult);
  if (!app) notFound();

  const rawView = Array.isArray(query.view) ? query.view[0] : query.view;
  const nav = neighbours(items, id, rawView, reviewer.id);

  const mine = app.reviewerId === reviewer.id;
  // A review row is the viewer's own only if they wrote it; a row by someone else is never shown as
  // theirs (and never editable here). Others' drafts stay private: the admin can read them, but this
  // page shows only submitted reviews (drafts appear in the admin's results table).
  const own = mine && review?.reviewerId === reviewer.id ? review : null;
  const foreign = review && review.reviewerId !== reviewer.id ? review : null;
  const shown = own ?? (review?.status === 'submitted' ? review : null);

  const role = typeof app.answers.B2 === 'string' ? app.answers.B2.trim() : '';
  const sector = app.answers.A8 ? displayAnswer(question('A8'), app.answers.A8) : '';

  const assignedText = mine ? 'Assigned to you' : app.reviewerName ? `Assigned to ${app.reviewerName}` : 'Unassigned';
  const screenerNo = SCREENER_QUESTIONS.filter((q) => app.screener[q.id] === 'no').length;

  return (
    <>
      <nav aria-label="Applications" className={`t-body-sm ${styles.nav}`}>
        <Link prefetch href={listHref(nav.view)} className={styles.navBack}>
          ← All applications
        </Link>
        <span className={styles.navStep}>
          {nav.prev ? (
            <Link prefetch href={applicationHref(nav.prev, nav.view)} className={styles.navBtn} rel="prev">
              ← Previous
            </Link>
          ) : (
            <span className={`${styles.navBtn} ${styles.navOff}`}>← Previous</span>
          )}
          {nav.next ? (
            <Link prefetch href={applicationHref(nav.next, nav.view)} className={styles.navBtn} rel="next">
              Next →
            </Link>
          ) : (
            <span className={`${styles.navBtn} ${styles.navOff}`}>Next →</span>
          )}
        </span>
      </nav>

      <header className={styles.header}>
        <div className={styles.headerTop}>
          <p className={`t-eyebrow ${styles.eyebrow}`}>Application</p>
          {sector && sector !== '—' && <span className={styles.sector} aria-hidden="true">
              {sector}
            </span>}
        </div>
        <h1 className={`t-heading-2 ${styles.title}`}>{app.org}</h1>
        <p className={`t-body ${styles.applicant}`}>
          <UserRound aria-hidden="true" size={18} />
          <span>
            <strong>{app.applicantName}</strong>
            {role && <>, {role}</>}
          </span>
        </p>
        <dl className={`t-body-sm ${styles.meta}`}>
          {sector && sector !== '—' && (
            <div className="sr-only">
              <dt>Sector</dt>
              <dd>{sector}</dd>
            </div>
          )}
          <div className={styles.assigned} data-mine={mine ? 'true' : undefined}>
            <dt className="sr-only">Reviewer</dt>
            <dd>
              <ClipboardCheck aria-hidden="true" size={16} />
              {assignedText}
            </dd>
          </div>
        </dl>
      </header>

      <div className={styles.layout}>
        <article className={styles.application}>
          <nav aria-label="Sections of the application" className={styles.jump}>
            <a href="#screener" className={styles.jumpLink}>
              Eligibility
            </a>
            {SECTIONS.map((section) => (
              <a key={section.id} href={`#section-${section.id}`} className={styles.jumpLink} title={section.title}>
                <span className={styles.jumpLetter}>{section.id}</span>
                <span className={styles.jumpTitle}>{SHORT_TITLES[section.id] ?? section.title}</span>
              </a>
            ))}
          </nav>

          <section aria-labelledby="screener" className={`${styles.section} ${styles.screenerCard}`}>
            <div className={styles.sectionHead}>
              <h2 id="screener" className="t-heading-4">
                Eligibility
              </h2>
              <span className={styles.sectionNote}>
                {screenerNo === 0 ? 'All yes' : `${screenerNo} answered no`}
              </span>
            </div>
            <ul className={styles.screener}>
              {SCREENER_QUESTIONS.map((q) => (
                <li key={q.id}>
                  <span className={styles.yesNo} data-answer={app.screener[q.id] ?? ''}>
                    {app.screener[q.id] === 'yes' ? (
                      <Check aria-hidden="true" size={14} strokeWidth={3} />
                    ) : app.screener[q.id] === 'no' ? (
                      <X aria-hidden="true" size={14} strokeWidth={3} />
                    ) : null}
                    {screenerLabel(app.screener[q.id])}
                  </span>
                  <span>{q.label}</span>
                </li>
              ))}
            </ul>
          </section>

          {SECTIONS.map((section) => (
            <section key={section.id} aria-labelledby={`section-${section.id}`} className={styles.section}>
              <div className={styles.sectionHead}>
                <h2 id={`section-${section.id}`} className="t-heading-4">
                  <span className={styles.sectionLetter} aria-hidden="true">
                    {section.id}
                  </span>
                  <span className="sr-only">{section.id}. </span>
                  {section.title}
                </h2>
              </div>
              {section.intro && <p className={styles.intro}>{section.intro}</p>}
              <dl className={styles.answers}>
                {section.questions
                  .filter((q) => !HIDDEN_QUESTIONS.has(q.id))
                  .map((q) => (
                    <div key={q.id} className={styles.answer}>
                      <dt className={styles.label}>
                        <span className={styles.qid}>{q.id}</span> {q.label}
                        {q.help && <span className={styles.help}>{q.help}</span>}
                        {q.kind === 'text' && q.maxWords && (
                          <span className={styles.limit}>Limit: {q.maxWords} words</span>
                        )}
                        {q.kind === 'radio' && (
                          <details className={styles.options}>
                            <summary>Options the applicant chose from</summary>
                            <ol>
                              {q.options.map((o) => (
                                <li key={o}>{o}</li>
                              ))}
                            </ol>
                          </details>
                        )}
                      </dt>
                      <dd className={styles.value}>{displayAnswer(q, app.answers[q.id])}</dd>
                    </div>
                  ))}
              </dl>
            </section>
          ))}
        </article>

        <aside aria-label="Scoring" className={styles.panel}>
          <ScorePanel
            key={id}
            applicationId={id}
            editable={mine && !foreign && !settings.locked}
            locked={settings.locked}
            review={
              shown
                ? { scores: shown.scores, recommendation: shown.recommendation, comments: shown.comments, status: shown.status }
                : null
            }
          />
        </aside>
      </div>
    </>
  );
}
