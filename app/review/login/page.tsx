import { redirect } from 'next/navigation';
import { Button } from '@/app/components/fop';
import { getReviewer } from '@/lib/review/supabase';
import { REVIEW_HOME } from '@/lib/review/paths';
import { signIn } from './actions';
import styles from '../review.module.css';

const ERRORS: Record<string, string> = {
  invalid: 'Email or password is incorrect.',
  'no-access': 'This account does not have access to the review. Please contact the Fellowship team.',
  unavailable: "The review portal can't reach its database right now. Please try again in a few minutes.",
};

export default async function ReviewLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  if (await getReviewer()) redirect(REVIEW_HOME);

  const { error } = await searchParams;
  const message = typeof error === 'string' ? ERRORS[error] : undefined;

  return (
    <div className={styles.login}>
      <h1 className="t-heading-2">Application review</h1>
      <p className={`t-body ${styles.intro}`}>
        Sign in with the email and password the Fellowship team sent you.
      </p>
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
        <Button type="submit">Sign in</Button>
      </form>
    </div>
  );
}
