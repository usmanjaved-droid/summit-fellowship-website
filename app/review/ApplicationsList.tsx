'use client';

import { Fragment, useMemo, useState } from 'react';
import type { ListItem } from '@/lib/review/data';
import { listHref, viewMatcher } from '@/lib/review/views';
import { ApplicationsTable } from './ApplicationsTable';
import styles from './review.module.css';

export type ListFilter = { key: string; label: string; group: string };

/**
 * The applications list's tab bar and table. Switching tabs filters the list already in the
 * browser, so it is instant (no trip to the server); the address bar is updated so a reload, a
 * shared link and Previous / Next on the application page keep the same tab.
 */
export function ApplicationsList({
  items,
  filters,
  initialView,
  reviewerId,
}: {
  items: ListItem[];
  filters: ListFilter[];
  initialView: string;
  reviewerId: string;
}) {
  const [view, setView] = useState(initialView);
  const matchers = useMemo(
    () => new Map(filters.map((f) => [f.key, viewMatcher(f.key, reviewerId) ?? (() => false)])),
    [filters, reviewerId],
  );
  const active = filters.find((f) => f.key === view) ?? filters[0];
  const shown = items.filter(matchers.get(active.key)!);

  const choose = (e: React.MouseEvent<HTMLAnchorElement>, key: string) => {
    // Let modified clicks (new tab, etc.) behave like normal links.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    setView(key);
    window.history.replaceState(null, '', listHref(key));
  };

  return (
    <>
      <nav aria-label="Filter applications" className={styles.tabs}>
        {filters.map((f, i) => (
          <Fragment key={f.key}>
            {i > 0 && filters[i - 1].group !== f.group && <span className={styles.tabDivider} aria-hidden="true" />}
            <a
              href={listHref(f.key)}
              onClick={(e) => choose(e, f.key)}
              className={styles.tab}
              aria-current={f.key === active.key ? 'true' : undefined}
            >
              {f.label}{' '}
              <span className={styles.tabCount}>
                <span className="sr-only">(</span>
                {items.filter(matchers.get(f.key)!).length}
                <span className="sr-only">)</span>
              </span>
            </a>
          </Fragment>
        ))}
      </nav>
      <ApplicationsTable items={shown} view={active.key} />
    </>
  );
}
