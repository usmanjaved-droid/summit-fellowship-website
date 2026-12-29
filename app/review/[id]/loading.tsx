import styles from '../review.module.css';

/** Shown the instant a reviewer opens an application, while its answers load. */
export default function ApplicationLoading() {
  return (
    <div className={styles.loading} role="status" aria-live="polite">
      <span className={styles.loadingTitle} />
      <span className={styles.loadingLine} />
      <span className={styles.loadingLine} />
      <span className={styles.loadingLineShort} />
      <span className={styles.srOnly}>Loading the application…</span>
    </div>
  );
}
