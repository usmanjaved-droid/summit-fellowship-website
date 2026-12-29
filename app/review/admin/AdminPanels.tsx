'use client';

import { useId, useState, useTransition } from 'react';
import { Button } from '@/app/components/fop';
import {
  addReviewer,
  makeAdmin,
  moveApplication,
  removeReviewer,
  resetPassword,
  runAssignment,
  setDeadline,
  setLocked,
  setReviewing,
} from './actions';
import styles from './admin.module.css';

/**
 * The interactive parts of /review/admin. Each control calls one server action and shows its
 * message; the action refreshes the page on success. Generated passwords live only in this
 * component's state: shown once, gone on reload.
 */

const UNAVAILABLE = 'Could not reach the server. Please try again in a moment.';

type Result = { ok: true } | { ok: false; error: string };

/** Runs a server action, turning a thrown error (network, server crash) into a message. */
function useAction() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState('');
  function run<R extends Result>(action: () => Promise<R>, onOk?: (r: R & { ok: true }) => void) {
    setError('');
    startTransition(async () => {
      let r: R | { ok: false; error: string };
      try {
        r = await action();
      } catch {
        r = { ok: false, error: UNAVAILABLE };
      }
      if (r.ok) onOk?.(r as R & { ok: true });
      else setError(r.error);
    });
  }
  return { pending, error, setError, run };
}

function Message({ error }: { error: string }) {
  return (
    <p role="alert" className={styles.error}>
      {error}
    </p>
  );
}

function PasswordNote({ who, password }: { who: string; password: string }) {
  return (
    <div role="status" className={styles.password}>
      <p className="t-body-sm">
        Password for {who}. Copy it now and send it to them; it will not be shown again.
      </p>
      <code className={styles.passwordValue}>{password}</code>
    </div>
  );
}

export function AddReviewerForm() {
  const ids = useId();
  const { pending, error, run } = useAction();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [created, setCreated] = useState<{ name: string; email: string; password: string } | null>(null);

  return (
    <form
      className={styles.addForm}
      onSubmit={(e) => {
        e.preventDefault();
        setCreated(null);
        run(
          () => addReviewer({ name, email }),
          (r) => {
            setCreated({ name: r.name, email: r.email, password: r.password });
            setName('');
            setEmail('');
          },
        );
      }}
    >
      <h3 className="t-heading-5">Add a reviewer</h3>
      <div className={styles.fields}>
        <div className="form-group">
          <label htmlFor={`${ids}-name`}>Name</label>
          <input id={`${ids}-name`} value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} autoComplete="off" />
        </div>
        <div className="form-group">
          <label htmlFor={`${ids}-email`}>Email</label>
          <input
            id={`${ids}-email`}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="off"
          />
        </div>
      </div>
      <Message error={error} />
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? 'Adding…' : 'Add reviewer'}
      </Button>
      {created && <PasswordNote who={`${created.name} (${created.email})`} password={created.password} />}
    </form>
  );
}

export function ResetPasswordButton({ reviewerId, name }: { reviewerId: string; name: string }) {
  const { pending, error, run } = useAction();
  const [password, setPassword] = useState('');
  return (
    <div className={styles.reset}>
      <button
        type="button"
        className={styles.linkButton}
        disabled={pending}
        onClick={() => {
          if (!window.confirm(`Give ${name} a new password? Their current password stops working.`)) return;
          setPassword('');
          run(
            () => resetPassword(reviewerId),
            (r) => setPassword(r.password),
          );
        }}
      >
        {pending ? 'Resetting…' : 'Reset password'}
      </button>
      <Message error={error} />
      {password && <PasswordNote who={name} password={password} />}
    </div>
  );
}

export const REMOVE_CONFIRM = 'Remove this reviewer and their login?';

export function RemoveReviewerButton({ reviewerId, name }: { reviewerId: string; name: string }) {
  const { pending, error, run } = useAction();
  return (
    <div className={styles.reset}>
      <button
        type="button"
        className={styles.linkButton}
        disabled={pending}
        aria-label={`Remove ${name}`}
        onClick={() => {
          if (!window.confirm(REMOVE_CONFIRM)) return;
          run(() => removeReviewer(reviewerId));
        }}
      >
        {pending ? 'Removing…' : 'Remove'}
      </button>
      <Message error={error} />
    </div>
  );
}

export const reviewingOffConfirm = (name: string) =>
  `Take ${name} off the reviewers list? Their applications that haven't been started go back to unassigned.`;

export function unassignedMessage(n: number): string {
  if (n === 0) return 'No applications went back to unassigned.';
  return n === 1 ? '1 application went back to unassigned.' : `${n} applications went back to unassigned.`;
}

/** The reviewing switch: on means Assign and Move use this person. */
export function ReviewingToggle({ reviewerId, name, on }: { reviewerId: string; name: string; on: boolean }) {
  const { pending, error, run } = useAction();
  const [done, setDone] = useState('');
  return (
    <div className={styles.reset}>
      <button
        type="button"
        className={styles.toggle}
        aria-pressed={on}
        aria-label={`Reviewing for ${name}: ${on ? 'on' : 'off'}`}
        disabled={pending}
        onClick={() => {
          if (on && !window.confirm(reviewingOffConfirm(name))) return;
          setDone('');
          run(
            () => setReviewing(reviewerId, !on),
            (r) => setDone(on ? unassignedMessage(r.unassigned) : `${name} is back on the reviewers list.`),
          );
        }}
      >
        <span className={styles.toggleTrack} aria-hidden="true">
          <span className={styles.toggleKnob} />
        </span>
        {pending ? 'Saving…' : on ? 'On' : 'Off'}
      </button>
      <Message error={error} />
      <p role="status" className={styles.notice}>
        {done}
      </p>
    </div>
  );
}

export const makeAdminConfirm = (name: string) => `Make ${name} an admin? Admins can't be removed from the portal or lose admin rights.`;

export function MakeAdminButton({ reviewerId, name }: { reviewerId: string; name: string }) {
  const { pending, error, run } = useAction();
  return (
    <div className={styles.reset}>
      <button
        type="button"
        className={styles.linkButton}
        disabled={pending}
        aria-label={`Make ${name} an admin`}
        onClick={() => {
          if (!window.confirm(makeAdminConfirm(name))) return;
          run(() => makeAdmin(reviewerId));
        }}
      >
        {pending ? 'Saving…' : 'Make admin'}
      </button>
      <Message error={error} />
    </div>
  );
}

export function AssignButton({ unassigned }: { unassigned: number }) {
  const { pending, error, run } = useAction();
  const [done, setDone] = useState('');
  return (
    <div>
      <Button
        type="button"
        size="sm"
        disabled={pending || unassigned === 0}
        onClick={() => {
          setDone('');
          run(runAssignment, (r) => setDone(`Assigned ${r.assigned} ${r.assigned === 1 ? 'application' : 'applications'}.`));
        }}
      >
        {pending ? 'Assigning…' : `Assign ${unassigned} ${unassigned === 1 ? 'application' : 'applications'}`}
      </Button>
      <Message error={error} />
      <p role="status" className={styles.notice}>
        {done}
      </p>
    </div>
  );
}

export function DeadlineForm({ deadline }: { deadline: string }) {
  const ids = useId();
  const { pending, error, run } = useAction();
  const [text, setText] = useState(deadline);
  const [done, setDone] = useState('');
  return (
    <form
      className={styles.inline}
      onSubmit={(e) => {
        e.preventDefault();
        setDone('');
        run(
          () => setDeadline(text),
          () => setDone(text.trim() ? 'Deadline saved.' : 'Deadline cleared.'),
        );
      }}
    >
      <div className="form-group">
        <label htmlFor={`${ids}-deadline`}>Review deadline (shown to reviewers)</label>
        <input
          id={`${ids}-deadline`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={100}
          placeholder="e.g. 15 January 2027"
        />
      </div>
      <Button type="submit" size="sm" variant="hollow" disabled={pending}>
        Save deadline
      </Button>
      <Message error={error} />
      <p role="status" className={styles.notice}>
        {done}
      </p>
    </form>
  );
}

export function LockToggle({ locked }: { locked: boolean }) {
  const { pending, error, run } = useAction();
  return (
    <div className={styles.lock}>
      <p className="t-body">
        Reviewing is <strong>{locked ? 'locked' : 'open'}</strong>.{' '}
        {locked ? 'Reviewers can read but not change their reviews.' : 'Reviewers can save and submit.'}
      </p>
      <Button
        type="button"
        size="sm"
        variant={locked ? 'primary' : 'hollow'}
        disabled={pending}
        onClick={() => run(() => setLocked(!locked))}
      >
        {locked ? 'Unlock reviewing' : 'Lock reviewing'}
      </Button>
      <Message error={error} />
    </div>
  );
}

export const MOVE_WARNING = 'This clears the current review on this application.';

export function MoveSelect({
  applicationId,
  org,
  currentReviewerId,
  reviewers,
}: {
  applicationId: string;
  org: string;
  currentReviewerId: string | null;
  reviewers: { id: string; name: string }[];
}) {
  const ids = useId();
  const { pending, error, run } = useAction();
  const [target, setTarget] = useState('');
  const options = reviewers.filter((r) => r.id !== currentReviewerId);
  if (options.length === 0) return null;
  return (
    <div className={`form-group ${styles.move}`}>
      <label htmlFor={`${ids}-move`} className="sr-only">
        Move {org} to
      </label>
      <select id={`${ids}-move`} value={target} onChange={(e) => setTarget(e.target.value)} disabled={pending}>
        <option value="">Move to…</option>
        {options.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </select>
      <button
        type="button"
        className={styles.linkButton}
        disabled={pending || !target}
        onClick={() => {
          if (currentReviewerId && !window.confirm(MOVE_WARNING)) return;
          run(
            () => moveApplication(applicationId, target),
            () => setTarget(''),
          );
        }}
      >
        {pending ? 'Moving…' : 'Move'}
      </button>
      <Message error={error} />
    </div>
  );
}
