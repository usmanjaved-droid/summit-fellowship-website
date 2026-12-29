import { DIMENSIONS, type DimensionKey, type Outcome, type Recommendation } from './scoring';

export type ResultRow = {
  org: string;
  sector: string;
  reviewer: string;
  status: 'Not started' | 'Draft' | 'Submitted';
  scores: Partial<Record<DimensionKey, number | null>>;
  /** Sum of the scores given; null when the review has no scores yet (an empty cell). */
  total: number | null;
  suggested: Recommendation | null;
  recommendation: Recommendation | null;
  outcome: Outcome | null;
  comments: string;
};

const HEADER = [
  'Organisation',
  'Sector',
  'Reviewer',
  'Status',
  'Problem',
  'Solution',
  'Evidence',
  'Model scalability',
  'Scale strategy',
  'Total',
  'Suggested',
  'Recommendation',
  'Outcome',
  'Comments',
];

type Cell = string | number | null | undefined;

const FORMULA_TRIGGER = /^[=+\-@\t\r]/;

function escapeCell(value: Cell): string {
  if (value === null || value === undefined) return '';
  const text =
    typeof value === 'string' && FORMULA_TRIGGER.test(value) ? `'${value}` : String(value);
  if (/[,"\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function rowCells(r: ResultRow): Cell[] {
  return [
    r.org,
    r.sector,
    r.reviewer,
    r.status,
    ...DIMENSIONS.map((d) => r.scores[d.key]),
    r.total,
    r.suggested,
    r.recommendation,
    r.outcome,
    r.comments,
  ];
}

export function resultsToCsv(rows: ResultRow[]): string {
  const lines = [HEADER, ...rows.map(rowCells)].map((cells) => cells.map(escapeCell).join(','));
  return '\uFEFF' + lines.join('\r\n');
}
