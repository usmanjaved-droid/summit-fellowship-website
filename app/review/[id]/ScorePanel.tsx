'use client';

import { useId, useState, useTransition } from 'react';
import { DIMENSIONS, isSubmittable, suggestedRecommendation, totalScore, type Recommendation, type Scores } from '@/lib/review/scoring';
import { COMMENTS_MAX, INCOMPLETE, RECOMMENDATIONS, UNAVAILABLE } from '@/lib/review/input';
import { Button } from '@/app/components/fop';
import { saveReview } from './actions';
import styles from './application.module.css';

export type PanelReview = {
  scores: Scores;
  recommendation: Recommendation | null;
  comments: string;
  status: 'draft' | 'submitted';
};

type Props = {
  applicationId: string;
  /** The signed-in reviewer is assigned to this application and the round is unlocked. */
  editable: boolean;
  locked: boolean;
  /** The review the reviewer may see: their own (draft or submitted), or someone else's submitted one. */
  review: PanelReview | null;
};

const LEVELS = [1, 2, 3, 4, 5] as const;
const EMPTY: PanelReview = { scores: {}, recommendation: null, comments: '', status: 'draft' };

export function ScorePanel({ applicationId, editable, locked, review }: Props) {
  const [saved, setSaved] = useState<PanelReview>(review ?? EMPTY);
  const [scores, setScores] = useState<Scores>(saved.scores);
  const [recommendation, setRecommendation] = useState<Recommendation | null>(saved.recommendation);
  const [comments, setComments] = useState(saved.comments);
  const [editing, setEditing] = useState(editable && saved.status !== 'submitted');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, startTransition] = useTransition();
  const ids = useId();

  const total = totalScore(scores);
  const scored = DIMENSIONS.filter((d) => scores[d.key] != null).length;
  const suggested = scored === DIMENSIONS.length ? suggestedRecommendation(total) : null;

  function save(submit: boolean) {
    setError('');
    setNotice('');
    if (submit && !isSubmittable(scores, recommendation)) {
      setError(INCOMPLETE);
      return;
    }
    startTransition(async () => {
      let result;
      try {
        result = await saveReview({ applicationId, scores, recommendation, comments, submit });
      } catch {
        // Network failure or a server error: keep everything the reviewer typed.
        result = { ok: false as const, error: UNAVAILABLE };
      }
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const status = submit ? 'submitted' : 'draft';
      const wasSubmitted = saved.status === 'submitted';
      setSaved({ scores, recommendation, comments, status });
      if (submit) {
        setEditing(false);
        setNotice(wasSubmitted ? 'Submission updated.' : 'Review submitted.');
      } else {
        setNotice('Draft saved.');
      }
    });
  }

  function cancelEdit() {
    setScores(saved.scores);
    setRecommendation(saved.recommendation);
    setComments(saved.comments);
    setError('');
    setNotice('');
    setEditing(false);
  }

  const messages = (
    <>
      <p role="alert" className={styles.error}>
        {error}
      </p>
      <p role="status" className={styles.notice}>
        {notice}
      </p>
    </>
  );

  // Read-only: someone else's application, the reviewer's own submitted review, or a locked round.
  if (!editing) {
    const r = editable ? saved : review;
    return (
      <div className={styles.score}>
        <div className={styles.scoreHead}>
          <h2 className="t-heading-4">Review</h2>
          {r && <span className={`t-badge ${styles.status}`}>{r.status === 'submitted' ? 'Submitted' : 'Draft'}</span>}
        </div>
        {locked && <p className={`t-body-sm ${styles.lockedNote}`}>Reviewing is locked.</p>}
        {messages}
        {!r ? (
          <p className="t-body">Not yet submitted</p>
        ) : (
          <>
            <dl className={styles.readScores}>
              {DIMENSIONS.map((d) => (
                <div key={d.key}>
                  <dt>{d.title}</dt>
                  <dd>{r.scores[d.key] ?? '—'}</dd>
                </div>
              ))}
              <div className={styles.readTotal}>
                <dt>Total</dt>
                <dd>{totalScore(r.scores)} / 25</dd>
              </div>
              <div>
                <dt>Recommendation</dt>
                <dd>{r.recommendation ?? '—'}</dd>
              </div>
            </dl>
            <h3 className="t-heading-5">Comments</h3>
            <p className={styles.readComments}>{r.comments.trim() || '—'}</p>
          </>
        )}
        {editable && (
          <Button type="button" variant="hollow" size="sm" onClick={() => { setNotice(''); setEditing(true); }}>
            Edit
          </Button>
        )}
      </div>
    );
  }

  const reopened = saved.status === 'submitted';

  return (
    <form
      className={styles.score}
      onSubmit={(e) => {
        e.preventDefault();
        save(true);
      }}
    >
      <div className={styles.scoreHead}>
        <h2 className="t-heading-4">Your review</h2>
        <span className={`t-badge ${styles.status}`}>{reopened ? 'Submitted' : 'Draft'}</span>
      </div>

      {DIMENSIONS.map((d, i) => {
        const value = scores[d.key] ?? null;
        return (
          <fieldset key={d.key} className={styles.dimension}>
            <legend className={styles.dimTitle}>
              {i + 1}. {d.title}
            </legend>
            <p className={`t-body-sm ${styles.dimQuestion}`}>{d.question}</p>
            {d.note && <p className={`t-body-sm ${styles.dimNote}`}>{d.note}</p>}
            <div className={styles.levels}>
              {LEVELS.map((n) => (
                <button
                  key={n}
                  type="button"
                  className={styles.level}
                  aria-pressed={value === n}
                  aria-label={`${n} of 5`}
                  onClick={() => setScores((s) => ({ ...s, [d.key]: s[d.key] === n ? null : n }))}
                >
                  {n}
                </button>
              ))}
            </div>
            <details className={styles.guide}>
              <summary>Scoring guide</summary>
              <ol>
                {d.guide.map((text, level) => (
                  <li key={level} className={value === level + 1 ? styles.guideOn : undefined}>
                    <strong>{level + 1}</strong> {text}
                  </li>
                ))}
              </ol>
            </details>
          </fieldset>
        );
      })}

      <div className={styles.total} aria-live="polite">
        <p>
          <span className={styles.totalNum}>{total} / 25</span>
        </p>
        <p className="t-body-sm">
          Suggested: {suggested ?? (scored === 0 ? '—' : `score all five areas (${scored} of 5 so far)`)}
        </p>
      </div>

      <div className="form-group">
        <label htmlFor={`${ids}-rec`}>Recommendation</label>
        <select
          id={`${ids}-rec`}
          value={recommendation ?? ''}
          onChange={(e) => setRecommendation((e.target.value || null) as Recommendation | null)}
        >
          <option value="">Choose…</option>
          {RECOMMENDATIONS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </div>

      <div className="form-group">
        <label htmlFor={`${ids}-comments`}>Comments — questions to probe, concerns, anything else</label>
        <textarea
          id={`${ids}-comments`}
          rows={7}
          maxLength={COMMENTS_MAX}
          value={comments}
          onChange={(e) => setComments(e.target.value)}
        />
      </div>

      {messages}

      <div className={styles.actions}>
        {/* A reopened submitted review stays submitted: it can only be updated, not turned back into a draft. */}
        {!reopened && (
          <Button type="button" variant="hollow" size="sm" disabled={pending} onClick={() => save(false)}>
            Save draft
          </Button>
        )}
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? 'Saving…' : reopened ? 'Update submission' : 'Submit'}
        </Button>
        {reopened && (
          <Button type="button" variant="cancel" size="sm" disabled={pending} onClick={cancelEdit}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
