import Link from 'next/link';
import { Download } from 'lucide-react';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getReviewer } from '@/lib/review/supabase';
import { REVIEW_HOME, REVIEW_LOGIN } from '@/lib/review/paths';
import { getSettings, loadAdminData } from '@/lib/review/data';
import { MAX_REVIEWERS } from '@/lib/review/admin';
import { DIMENSIONS } from '@/lib/review/scoring';
import { OUTCOME_VIEWS } from '@/lib/review/views';
import { STATUS_FILTERS, UNASSIGNED, filterResults, parseResultFilters, reviewerProgress } from '@/lib/review/results';
import {
  AddReviewerForm,
  AssignButton,
  DeadlineForm,
  LockToggle,
  MakeAdminButton,
  MoveSelect,
  RemoveReviewerButton,
  ResetPasswordButton,
  ReviewingToggle,
} from './AdminPanels';
import { PortalBand, ProgressBar, RecLabel, ScoreBar, StatTiles, StatusBadge } from '../_ui/bits';
import shared from '../review.module.css';
import styles from './admin.module.css';

export const metadata: Metadata = {
  title: 'Admin — Application review — Friends of Pakistan Fellowship',
  robots: { index: false, follow: false },
};

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}

/** Short column headings for the five scores, in DIMENSIONS order. */
const SCORE_HEADINGS: Record<string, string> = {
  problem: 'Problem',
  solution: 'Solution',
  evidence: 'Evidence',
  scalability: 'Model',
  scalestrategy: 'Strategy',
};

export default async function AdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const reviewer = await getReviewer();
  if (!reviewer) redirect(REVIEW_LOGIN);
  if (!reviewer.isAdmin) redirect(REVIEW_HOME);

  const [{ reviewers, results }, settings, params] = await Promise.all([loadAdminData(), getSettings(), searchParams]);
  const filters = parseResultFilters(params);
  const shown = filterResults(results, filters);

  // Everyone on the portal, admins included. Only people with reviewing on get applications from
  // Assign and appear in Move (owner decisions 2026-12-30).
  const team = reviewers;
  const reviewing = reviewers.filter((r) => r.reviews);
  const nonAdmins = reviewers.filter((r) => !r.isAdmin);
  const progress = reviewerProgress(results, team);
  const unassigned = results.filter((r) => r.reviewerId === null).length;
  const submitted = results.filter((r) => r.status === 'Submitted').length;
  const drafts = results.filter((r) => r.status === 'Draft').length;

  return (
    <>
      <PortalBand eyebrow={<>Reviewers&rsquo; portal · 2027 cohort</>} title="Admin">
        <p className={`t-body-light ${styles.lead}`}>
          {results.length} applications · {submitted} reviews submitted · {unassigned} unassigned
        </p>
        {results.length > 0 && (
          <ProgressBar
            tone="dark"
            value={submitted}
            max={results.length}
            label={
              <>
                <strong>{submitted}</strong> of {results.length} reviews submitted
              </>
            }
          />
        )}
      </PortalBand>

      <StatTiles
        label="Round summary"
        tiles={[
          { label: 'Applications', value: results.length },
          { label: 'Submitted', value: submitted, tone: 'accent' },
          { label: 'Drafts', value: drafts, tone: 'muted' },
          { label: 'Unassigned', value: unassigned },
        ]}
      />

      <section aria-labelledby="reviewers" className={styles.panel}>
        <div className={styles.panelHead}>
          <h2 id="reviewers" className="t-heading-4">
            Reviewers
          </h2>
          <span className={styles.panelNote}>
            {nonAdmins.length} of {MAX_REVIEWERS} reviewer places used
          </span>
        </div>
        {team.length === 0 ? (
          <p className="t-body">No reviewers yet.</p>
        ) : (
          <div className={shared.tableWrap} tabIndex={0} role="region" aria-label="Reviewers table, scrolls sideways on small screens">
            <table className={`${shared.table} ${styles.narrowTable}`}>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Email</th>
                  <th scope="col">Submitted / assigned</th>
                  <th scope="col">Reviewing</th>
                  <th scope="col">Login</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {team.map((r) => {
                  const p = progress.find((x) => x.id === r.id)!;
                  // Rule: an admin's password can be reset only by that admin; reviewers' by any admin.
                  const canReset = !r.isAdmin || r.id === reviewer.id;
                  return (
                    <tr key={r.id} className={r.reviews ? undefined : styles.offRow}>
                      <td>
                        <span className={styles.person}>
                          <span className={styles.initials} aria-hidden="true">
                            {initialsOf(r.name)}
                          </span>
                          <span>
                            <span className={styles.personName}>{r.name}</span>
                            <span className={styles.role} data-admin={r.isAdmin ? 'true' : undefined}>
                              {r.isAdmin ? 'Admin' : 'Reviewer'}
                            </span>
                            {!r.reviews && <span className={styles.offNote}>Not reviewing</span>}
                          </span>
                        </span>
                      </td>
                      <td className={shared.soft}>{r.email}</td>
                      <td>
                        <ProgressBar value={p.submitted} max={p.assigned} label={`${p.submitted} / ${p.assigned}`} />
                      </td>
                      <td>
                        <ReviewingToggle reviewerId={r.id} name={r.name} on={r.reviews} />
                      </td>
                      <td>
                        {canReset && r.hasLogin ? (
                          <ResetPasswordButton reviewerId={r.id} name={r.name} />
                        ) : canReset ? (
                          <span className={shared.soft}>No login</span>
                        ) : (
                          <span className={shared.soft}>—</span>
                        )}
                      </td>
                      <td>
                        {r.isAdmin ? (
                          <span className={shared.soft}>—</span>
                        ) : (
                          <div className={styles.actions}>
                            <MakeAdminButton reviewerId={r.id} name={r.name} />
                            <RemoveReviewerButton reviewerId={r.id} name={r.name} />
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {nonAdmins.length < MAX_REVIEWERS ? (
          <AddReviewerForm />
        ) : (
          <p className={`t-body-sm ${styles.muted}`}>Six reviewers is the most the round allows.</p>
        )}
      </section>

      <div className={styles.panelPair}>
        <section aria-labelledby="assignment" className={styles.panel}>
          <div className={styles.panelHead}>
            <h2 id="assignment" className="t-heading-4">
              Assignment
            </h2>
          </div>
          <p className="t-body">
            {unassigned === 0
              ? 'Every application has a reviewer.'
              : `${unassigned} ${unassigned === 1 ? 'application has' : 'applications have'} no reviewer yet. Assigning shares them out at random, evenly, among the ${reviewing.length} ${reviewing.length === 1 ? 'person' : 'people'} with reviewing on, topping up those with fewer first. Applications that already have a reviewer stay where they are.`}
          </p>
          <AssignButton unassigned={unassigned} />
        </section>

        <section aria-labelledby="settings" className={styles.panel}>
          <div className={styles.panelHead}>
            <h2 id="settings" className="t-heading-4">
              Settings
            </h2>
          </div>
          <DeadlineForm deadline={settings.deadline} />
          <LockToggle locked={settings.locked} />
        </section>
      </div>

      <section aria-labelledby="results" className={styles.panel}>
        <div className={styles.panelHead}>
          <h2 id="results" className="t-heading-4">
            Results
          </h2>
          <a href="/review/admin/results.csv" download className={styles.download}>
            <Download aria-hidden="true" size={16} />
            Download spreadsheet (CSV)
          </a>
        </div>

        <form method="get" className={styles.filters} aria-label="Filter results">
          <div className="form-group">
            <label htmlFor="f-outcome">Outcome</label>
            <select id="f-outcome" name="outcome" defaultValue={filters.outcome ?? ''}>
              <option value="">All</option>
              {Object.entries(OUTCOME_VIEWS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="f-reviewer">Reviewer</label>
            <select id="f-reviewer" name="reviewer" defaultValue={filters.reviewer ?? ''}>
              <option value="">All</option>
              {team.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
              <option value={UNASSIGNED}>Unassigned</option>
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="f-status">Status</label>
            <select id="f-status" name="status" defaultValue={filters.status ?? ''}>
              <option value="">All</option>
              {Object.entries(STATUS_FILTERS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="f-sort">Order</label>
            <select id="f-sort" name="sort" defaultValue={filters.sort ?? ''}>
              <option value="">As received</option>
              <option value="total">Total, highest first (submitted, then drafts)</option>
            </select>
          </div>
          <div className={styles.filterActions}>
            <button type="submit" className={styles.applyButton}>
              Show
            </button>
            <Link href="/review/admin#results" className={styles.clear}>
              Clear
            </Link>
          </div>
        </form>

        <p className={`t-body-sm ${styles.muted}`}>
          Showing {shown.length} of {results.length}. Drafts are shown for your information; only submitted reviews count
          towards an outcome.
        </p>

        {shown.length === 0 ? (
          <p className="t-body">No applications match these filters.</p>
        ) : (
          <div className={shared.tableWrap} tabIndex={0} role="region" aria-label="Results table, scrolls sideways">
            <table className={`${shared.table} ${styles.resultsTable}`}>
              <thead>
                <tr>
                  <th scope="col">Organisation</th>
                  <th scope="col">Sector</th>
                  <th scope="col">Reviewer</th>
                  <th scope="col">Status</th>
                  {DIMENSIONS.map((d) => (
                    <th key={d.key} scope="col" title={d.title}>
                      {SCORE_HEADINGS[d.key]}
                    </th>
                  ))}
                  <th scope="col">Total</th>
                  <th scope="col">Suggested</th>
                  <th scope="col">Recommendation</th>
                  <th scope="col">Outcome</th>
                  <th scope="col">Comments</th>
                  <th scope="col">Move</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} data-status={r.status}>
                    <td>
                      <Link href={`/review/${r.id}?view=all`} className={shared.rowLink}>
                        {r.org}
                      </Link>
                    </td>
                    <td className={shared.soft}>{r.sector || '—'}</td>
                    <td className={r.reviewer ? undefined : shared.soft}>{r.reviewer || 'Unassigned'}</td>
                    <td>
                      <StatusBadge status={r.status} />
                    </td>
                    {DIMENSIONS.map((d) => (
                      <td key={d.key} className={styles.num}>
                        {r.scores[d.key] ?? '—'}
                      </td>
                    ))}
                    <td>
                      <ScoreBar total={r.total ?? null} />
                    </td>
                    <td>
                      <RecLabel value={r.suggested} />
                    </td>
                    <td>
                      <RecLabel value={r.recommendation} />
                    </td>
                    <td>
                      <RecLabel value={r.outcome} />
                    </td>
                    <td className={styles.comments}>{r.comments.trim() || '—'}</td>
                    <td>
                      <MoveSelect applicationId={r.id} org={r.org} currentReviewerId={r.reviewerId} reviewers={reviewing} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
