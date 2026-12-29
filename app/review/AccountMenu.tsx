'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, LayoutList, LogOut, Settings } from 'lucide-react';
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
  const pathname = usePathname();
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  const onAdmin = pathname.startsWith('/review/admin');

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
        <span className={styles.avatar} aria-hidden="true">
          {initials}
        </span>
        <span className={styles.accountName}>
          <span className={styles.srOnly}>Signed in as </span>
          {name}
        </span>
        <ChevronDown aria-hidden="true" size={16} className={styles.accountCaret} />
      </button>
      <div id={menuId} className={styles.accountMenu} hidden={!open}>
        <div className={styles.menuHead}>
          <span className={styles.menuAvatar} aria-hidden="true">
            {initials}
          </span>
          <span>
            <span className={styles.menuName}>{name}</span>
            <span className={styles.menuRole}>{isAdmin ? 'Admin' : 'Reviewer'}</span>
          </span>
        </div>
        <nav aria-label="Review portal" className={styles.menuList}>
          <Link
            href="/review"
            className={styles.accountItem}
            aria-current={!onAdmin ? 'page' : undefined}
            onClick={close}
          >
            <LayoutList aria-hidden="true" size={18} />
            Applications
          </Link>
          {isAdmin && (
            <Link
              href="/review/admin"
              className={styles.accountItem}
              aria-current={onAdmin ? 'page' : undefined}
              onClick={close}
            >
              <Settings aria-hidden="true" size={18} />
              Admin
            </Link>
          )}
        </nav>
        <form action={signOut} className={styles.menuFoot}>
          <button type="submit" className={styles.accountItem}>
            <LogOut aria-hidden="true" size={18} />
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
