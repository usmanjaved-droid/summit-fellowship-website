import { describe, it, expect } from 'vitest';
import { resultsToCsv, type ResultRow } from './csv';

const BOM = '\uFEFF';
const HEADER =
  'Organisation,Sector,Reviewer,Status,Problem,Solution,Evidence,Model scalability,Scale strategy,Total,Suggested,Recommendation,Outcome,Comments';

function row(overrides: Partial<ResultRow> = {}): ResultRow {
  return {
    org: 'Acme Health',
    sector: 'Health',
    reviewer: 'Reviewer One',
    status: 'Submitted',
    scores: { problem: 4, solution: 3, evidence: 2, scalability: 4, scalestrategy: 3 },
    total: 16,
    suggested: 'Yes',
    recommendation: 'Yes',
    outcome: 'Shortlist',
    comments: 'Strong team',
    ...overrides,
  };
}

describe('resultsToCsv', () => {
  it('starts with a UTF-8 BOM followed by the header line', () => {
    const csv = resultsToCsv([]);
    expect(csv.startsWith(BOM)).toBe(true);
    expect(csv.slice(BOM.length)).toBe(HEADER);
  });

  it('uses CRLF between the header and rows and never bare LF', () => {
    const csv = resultsToCsv([row(), row({ org: 'Second Org' })]);
    const body = csv.slice(BOM.length);
    expect(body.split('\r\n')).toEqual([
      HEADER,
      'Acme Health,Health,Reviewer One,Submitted,4,3,2,4,3,16,Yes,Yes,Shortlist,Strong team',
      'Second Org,Health,Reviewer One,Submitted,4,3,2,4,3,16,Yes,Yes,Shortlist,Strong team',
    ]);
    expect(body.replace(/\r\n/g, '')).not.toMatch(/\n/);
  });

  it('does not end with a trailing CRLF', () => {
    const csv = resultsToCsv([row()]);
    expect(csv.endsWith('\r\n')).toBe(false);
  });

  it('quotes a field containing commas, quotes and line breaks, doubling inner quotes', () => {
    const csv = resultsToCsv([row({ comments: 'He said "hi", then\nleft' })]);
    expect(csv).toContain('"He said ""hi"", then\nleft"');
  });

  it('quotes an organisation name that contains a comma', () => {
    const csv = resultsToCsv([row({ org: 'Acme, Inc' })]);
    expect(csv.slice(BOM.length).split('\r\n')[1].startsWith('"Acme, Inc",')).toBe(true);
  });

  it('leaves plain fields bare', () => {
    const csv = resultsToCsv([row()]);
    expect(csv).not.toContain('"Acme Health"');
    expect(csv).not.toContain('"Yes"');
  });

  it('renders null or missing scores, totals and recommendations as empty cells', () => {
    const csv = resultsToCsv([
      row({
        scores: { problem: 5, solution: null, evidence: undefined },
        total: 5,
        suggested: null,
        recommendation: null,
        outcome: null,
        status: 'Not started',
        comments: '',
      }),
    ]);
    const cells = csv.slice(BOM.length).split('\r\n')[1].split(',');
    expect(cells).toEqual([
      'Acme Health',
      'Health',
      'Reviewer One',
      'Not started',
      '5',
      '',
      '',
      '',
      '',
      '5',
      '',
      '',
      '',
      '',
    ]);
  });

  it('writes score columns in DIMENSIONS order regardless of object key order', () => {
    const csv = resultsToCsv([
      row({ scores: { scalestrategy: 1, scalability: 2, evidence: 3, solution: 4, problem: 5 } }),
    ]);
    const cells = csv.slice(BOM.length).split('\r\n')[1].split(',');
    expect(cells.slice(4, 9)).toEqual(['5', '4', '3', '2', '1']);
  });
});
