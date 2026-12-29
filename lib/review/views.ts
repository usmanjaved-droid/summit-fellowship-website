import type { ListItem } from './data';
import { outcomeFor, type Outcome } from './scoring';

/**
 * The applications list's filters ("views"), shared by the list page and the application page's
 * Previous / Next links so both walk the same order.
 */

export const DEFAULT_VIEW = 'mine';
export const OUTCOME_VIEWS: Record<string, Outcome> = { shortlist: 'Shortlist', discuss: 'Discuss', reject: 'Reject' };
const REVIEWER_PREFIX = 'reviewer:';

export function reviewerView(reviewerId: string): string {
  return `${REVIEWER_PREFIX}${reviewerId}`;
}

export function outcomeOf(it: ListItem): Outcome | null {
  return it.status === 'Submitted' && it.recommendation ? outcomeFor(it.recommendation) : null;
}

/** The filter for a view key, or null when the key is not a known view. */
export function viewMatcher(view: string, me: string): ((it: ListItem) => boolean) | null {
  if (view === 'mine') return (it) => it.reviewerId === me;
  if (view === 'all') return () => true;
  if (view.startsWith(REVIEWER_PREFIX)) {
    const id = view.slice(REVIEWER_PREFIX.length);
    return (it) => it.reviewerId === id;
  }
  // Own keys only: "constructor" and friends are inherited from Object.prototype, not views.
  if (Object.hasOwn(OUTCOME_VIEWS, view)) {
    const outcome = OUTCOME_VIEWS[view];
    return (it) => outcomeOf(it) === outcome;
  }
  return null;
}

/**
 * Previous and next application ids around `id`, in list order within the view the reviewer came
 * from (Mine when missing or unknown). If the application is not in that view (for example someone
 * else's application opened from "All"), the walk falls back to "all".
 */
export function neighbours(
  items: ListItem[],
  id: string,
  view: string | undefined,
  me: string,
): { view: string; prev: string | null; next: string | null } {
  let key = view && viewMatcher(view, me) ? view : DEFAULT_VIEW;
  let list = items.filter(viewMatcher(key, me)!);
  if (!list.some((it) => it.id === id)) {
    key = 'all';
    list = items;
  }
  const i = list.findIndex((it) => it.id === id);
  if (i < 0) return { view: key, prev: null, next: null };
  return { view: key, prev: list[i - 1]?.id ?? null, next: list[i + 1]?.id ?? null };
}

/** Link to an application, carrying the view it was opened from. */
export function applicationHref(id: string, view: string): string {
  return `/review/${id}?view=${encodeURIComponent(view)}`;
}

/** Link back to the list in the given view. */
export function listHref(view: string): string {
  return view === DEFAULT_VIEW ? '/review' : `/review?view=${encodeURIComponent(view)}`;
}
