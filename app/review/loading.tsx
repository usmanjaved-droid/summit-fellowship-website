import styles from './review.module.css';

/** Shown the instant a reviewer moves between portal pages, while the data loads. */
export default function ReviewLoading() {
  return (
    <div className={styles.loading} role="status" aria-live="polite">
      <span className={styles.loadingTitle} />
      <span className={styles.loadingLine} />
      <span className={styles.loadingLine} />
      <span className={styles.loadingLineShort} />
      <span className={styles.srOnly}>Loading…</span>
    </div>
  );
}
