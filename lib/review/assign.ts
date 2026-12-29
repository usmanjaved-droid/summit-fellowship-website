/**
 * Spread applications evenly and randomly across reviewers.
 *
 * Applications are shuffled, then each one goes to the reviewer with the
 * lowest running count. Ties go to the reviewer that comes first in a
 * shuffled copy of `reviewerIds`.
 */

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function assignEvenly(
  unassigned: string[],
  reviewerIds: string[],
  currentCounts: Record<string, number>,
  rng: () => number = Math.random,
): Record<string, string> {
  if (reviewerIds.length === 0) {
    throw new Error('No reviewers');
  }

  const applications = shuffle(unassigned, rng);
  const reviewers = shuffle(reviewerIds, rng);
  const counts: Record<string, number> = { ...currentCounts };
  const result: Record<string, string> = {};

  for (const applicationId of applications) {
    let chosen = reviewers[0];
    for (const reviewer of reviewers) {
      if ((counts[reviewer] ?? 0) < (counts[chosen] ?? 0)) {
        chosen = reviewer;
      }
    }
    result[applicationId] = chosen;
    counts[chosen] = (counts[chosen] ?? 0) + 1;
  }

  return result;
}
