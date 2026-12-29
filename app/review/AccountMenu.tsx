'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { signOut } from './login/actions';
import styles from './review.module.css';

/**
 * The reviewer's menu in the portal's top bar: their name opens a list of the portal's pages and
 * Sign out. Opens on hover (pointer devices), on click or tap, and from the keyboard (Enter/Space,
 * Escape closes). The pages themselves check access; this menu only links to them.
 */
export function AccountMenu({ name, isAdmin }: { name: string; isAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const canHover = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const close = () => setOpen(false);

  return (
    <div
      ref={ref}
      className={styles.account}
      onPointerEnter={() => canHover() && setOpen(true)}
      onPointerLeave={() => canHover() && setOpen(false)}
      onBlur={(e) => {
        if (!ref.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className={styles.accountTrigger}
        aria-expanded={open}
        aria-controls={menuId}
        // With a mouse the hover has already opened it, so a click keeps it open; on touch it toggles.
        onClick={() => (canHover() ? setOpen(true) : setOpen((o) => !o))}
      >
        <span className={styles.accountLabel}>Signed in as</span> <strong>{name}</strong>
        <span aria-hidden="true" className={styles.accountCaret}>
          ▾
        </span>
      </button>
      <div id={menuId} className={styles.accountMenu} hidden={!open}>
        <Link href="/review" className={styles.accountItem} onClick={close}>
          Applications
        </Link>
        {isAdmin && (
          <Link href="/review/admin" className={styles.accountItem} onClick={close}>
            Admin
          </Link>
        )}
        <form action={signOut}>
          <button type="submit" className={styles.accountItem}>
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
