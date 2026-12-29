import type { ReactNode } from 'react';
import type { ReviewStatus } from '@/lib/review/data';
import type { Recommendation } from '@/lib/review/scoring';
import styles from './ui.module.css';

/**
 * Small presentational pieces shared by the reviewers' portal pages (list, application, admin):
 * the green welcome band, summary tiles, progress and score bars, status badges and
 * recommendation labels. No data fetching or behaviour here.
 */

const MAX_TOTAL = 25;

function pct(value: number, max: number): number {
  if (max <= 0) return 0;
  return Math.max(0, Math.min(100, (value / max) * 100));
}

/** Deep-green header band with a yellow caption rule, like the sign-in page's welcome panel. */
export function PortalBand({
  eyebrow,
  title,
  children,
  aside,
}: {
  eyebrow: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <header data-theme="dark" className={styles.band}>
      <div className={styles.bandMain}>
        <p className={`t-eyebrow ${styles.bandEyebrow}`}>{eyebrow}</p>
        <h1 className={`t-heading-2 ${styles.bandTitle}`}>{title}</h1>
        {children}
      </div>
      {aside && <div className={styles.bandAside}>{aside}</div>}
    </header>
  );
}

/** A horizontal bar showing `value` of `max`; the text beside it is the accessible version. */
export function ProgressBar({ value, max, label, tone = 'light' }: { value: number; max: number; label: ReactNode; tone?: 'light' | 'dark' }) {
  return (
    <div className={`${styles.progress} ${tone === 'dark' ? styles.progressDark : ''}`}>
      <span className={styles.progressTrack} aria-hidden="true">
        <span className={styles.progressFill} style={{ width: `${pct(value, max)}%` }} />
      </span>
      <span className={styles.progressLabel}>{label}</span>
    </div>
  );
}

export function StatTiles({ tiles, label }: { tiles: { label: string; value: number; tone?: 'default' | 'accent' | 'muted' }[]; label: string }) {
  return (
    <ul className={styles.tiles} aria-label={label}>
      {tiles.map((t) => (
        <li key={t.label} className={styles.tile} data-tone={t.tone ?? 'default'}>
          <span className={styles.tileValue}>{t.value}</span>
          <span className={styles.tileLabel}>{t.label}</span>
        </li>
      ))}
    </ul>
  );
}

export function StatusBadge({ status }: { status: ReviewStatus | 'Draft' | 'Submitted' }) {
  const tone = status === 'Submitted' ? 'submitted' : status === 'Draft' ? 'draft' : 'none';
  return (
    <span className={styles.status} data-tone={tone}>
      {status}
    </span>
  );
}

/** Total out of 25 as a number with a small bar. Shows a dash when there is no total. */
export function ScoreBar({ total }: { total: number | null }) {
  if (total === null) return <span className={styles.dash}>—</span>;
  return (
    <span className={styles.score}>
      <span className={styles.scoreNum}>
        {total}
        <span className={styles.scoreMax}>/25</span>
      </span>
      <span className={styles.scoreTrack} aria-hidden="true">
        <span className={styles.scoreFill} style={{ width: `${pct(total, MAX_TOTAL)}%` }} />
      </span>
    </span>
  );
}

const REC_TONE: Record<Recommendation, string> = {
  'Strong Yes': 'strong',
  Yes: 'yes',
  Maybe: 'maybe',
  No: 'no',
};

/** A recommendation (or an outcome) as a coloured label. Unknown text is shown neutral. */
export function RecLabel({ value }: { value: string | null | undefined }) {
  if (!value) return <span className={styles.dash}>—</span>;
  const tone =
    REC_TONE[value as Recommendation] ??
    (value === 'Shortlist' ? 'yes' : value === 'Discuss' ? 'maybe' : value === 'Reject' ? 'no' : 'none');
  return (
    <span className={styles.rec} data-tone={tone}>
      {value}
    </span>
  );
}
