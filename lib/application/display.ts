import type { Answer, Question } from './types';

export function displayAnswer(q: Question, a: Answer | undefined): string {
  if (a === undefined) return '—';
  if (typeof a === 'string') return a.trim() || '—';
  if (Array.isArray(a)) {
    if (q.kind !== 'table') return '—';
    const rows = a.map((row) => q.columns.map((c) => {
      const cell = row[c.id];
      const v = typeof cell === 'string' ? cell : cell?.untracked ? "don't track" : cell?.value;
      return `${c.label}: ${v || '—'}`;
    }).join('; '));
    return rows.join('\n') || '—';
  }
  if ('untracked' in a) return a.untracked ? "We don't track this" : a.value || '—';
  if ('choices' in a && Array.isArray(a.choices)) return [a.choices.join(', '), a.specify].filter(Boolean).join(' — ') || '—';
  if ('choice' in a) return [a.choice, a.specify].filter(Boolean).join(' — ') || '—';
  if (q.kind === 'sentence') {
    return q.parts
      .map((p) => (typeof p === 'string' ? p : `[${(a as Record<string, string>)[p.id] || '…'}]`))
      .join(' ')
      .replace(/\s+([.,])/g, '$1');
  }
  return '—';
}
