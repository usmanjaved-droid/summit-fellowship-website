import { redirect } from 'next/navigation';
import { Button } from '@/app/components/fop';
import { getReviewer } from '@/lib/review/supabase';
import { REVIEW_HOME } from '@/lib/review/paths';
import { signIn } from './actions';
import styles from './login.module.css';

const ERRORS: Record<string, string> = {
  invalid: 'Email or password is incorrect.',
  'no-access': 'This account does not have access to the review. Please contact the Fellowship team.',
  unavailable: "The review portal can't reach its database right now. Please try again in a few minutes.",
};

const STEPS = [
  'Read each application in full, exactly as it was submitted.',
  'Score five areas against the Mulago rubric, with the scoring guide beside you.',
  'Recommend shortlist, discuss or reject, and leave notes for the conversation.',
];

export default async function ReviewLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  if (await getReviewer()) redirect(REVIEW_HOME);

  const { error } = await searchParams;
  const message = typeof error === 'string' ? ERRORS[error] : undefined;

  return (
    <div className={styles.card}>
      <section data-theme="dark" className={styles.welcome} aria-labelledby="review-welcome">
        <p className={`t-eyebrow ${styles.eyebrow}`}>Reviewers&rsquo; portal · 2027 cohort</p>
        <h1 id="review-welcome" className={`t-heading-2 ${styles.title}`}>
          Application review
        </h1>
        <p className={`t-body-light ${styles.lead}`}>
          Thank you for helping choose the next Friends of Pakistan Fellows.
        </p>
        <ol className={styles.steps}>
          {STEPS.map((s, i) => (
            <li key={s}>
              <span className={styles.stepNumber} aria-hidden="true">
                {String(i + 1).padStart(2, '0')}
              </span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className={styles.formPanel} aria-labelledby="review-sign-in">
        <h2 id="review-sign-in" className={`t-heading-3 ${styles.formTitle}`}>
          Sign in
        </h2>
        <p className={`t-body ${styles.formIntro}`}>Use the email and password the Fellowship team sent you.</p>
        {message && (
          <p role="alert" className={`t-body-sm ${styles.error}`}>
            {message}
          </p>
        )}
        <form action={signIn}>
          <div className="form-group">
            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" autoComplete="username" required />
          </div>
          <div className="form-group">
            <label htmlFor="password">Password</label>
            <input id="password" name="password" type="password" autoComplete="current-password" required />
          </div>
          <Button type="submit" block icon>
            Sign in
          </Button>
        </form>
        <p className={`t-body-sm ${styles.help}`}>
          Forgotten your password? Ask the Fellowship team to reset it for you.
        </p>
      </section>
    </div>
  );
}
