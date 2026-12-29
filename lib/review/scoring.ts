export type DimensionKey = 'problem' | 'solution' | 'evidence' | 'scalability' | 'scalestrategy';
export type Recommendation = 'Strong Yes' | 'Yes' | 'Maybe' | 'No';
export type Outcome = 'Shortlist' | 'Discuss' | 'Reject';

export type Dimension = {
  key: DimensionKey;
  title: string;
  question: string;
  note?: string;
  guide: [string, string, string, string, string];
};

export type Scores = Partial<Record<DimensionKey, number | null>>;

export const DIMENSIONS: Dimension[] = [
  {
    key: 'problem',
    title: 'Problem & Mission Clarity',
    question: "Do they know exactly what they're solving and for whom?",
    guide: [
      "No clear problem statement. Cannot identify target population or what they're trying to change.",
      'Vague framing. Uses words like "empower" or "holistic" without specifying what changes for whom.',
      "Problem is real but loosely defined. Multiple problems bundled, or problem and solution don't obviously connect.",
      "Clear and credible. Minor gaps but you understand exactly what they're trying to change.",
      'Specific, data-backed, urgent. Precise population, precise need, explains why existing solutions fall short.',
    ],
  },
  {
    key: 'solution',
    title: 'Solution Quality',
    question: 'Is there a clear, plausible chain from what they do to the outcome they claim?',
    guide: [
      'No coherent solution. Activities and outcomes are disconnected.',
      'Activities listed without a model. No visible chain from activity to outcome.',
      'Solution described but mechanism fuzzy. You understand what they do but not why it produces the outcome.',
      'Clear mechanism and reasonable differentiation. Some gaps but model is coherent.',
      'Clear logic: activity → behavior change → outcome. Differentiated and explainable in two sentences.',
    ],
  },
  {
    key: 'evidence',
    title: 'Evidence',
    question: 'What do they know about whether their solution works — and are they honest about it?',
    note: 'Early-to-mid-stage: a 3 is good for honest early data. Not looking for RCTs. Cap at 2 if evidence is for a prior/different model.',
    guide: [
      'No evidence, or evidence is for a different intervention entirely.',
      'Outputs only — headcounts, sessions. No data on whether anything changed for participants.',
      'Some outcome data but thin or self-reported. Acknowledges gaps with a credible plan to improve.',
      'Clear outcome metrics, pre/post data, honest about limitations. Data is for this intervention.',
      'Outcome data over 12+ months. Effect sizes cited, systems described, limitations acknowledged.',
    ],
  },
  {
    key: 'scalability',
    title: 'Model Scalability',
    question: 'Could someone else run this — simple and cheap enough?',
    guide: [
      'Not replicable. Deeply founder-dependent.',
      'Very hard to replicate. Depends on founder relationships or complex chain.',
      'Could replicate but needs significant founder involvement or specialized infrastructure.',
      'Mostly replicable with modest adaptation. Simple core model.',
      'Government or NGO could run this without the founding team. Low cost per beneficiary.',
    ],
  },
  {
    key: 'scalestrategy',
    title: 'Scale Strategy',
    question: 'Realistic plan for who does and pays for this at scale?',
    guide: [
      'No strategy. Just "more of what we do now, bigger."',
      'Aspirational only. Vague "partnerships" with no mechanism.',
      "Doer and payer named but vaguely. No evidence they've tested these pathways.",
      'Plausible doer and payer. Realistic thinking, acknowledges barriers.',
      "Named doer and credible payer. Concrete steps, already started that journey.",
    ],
  },
];

function validScore(v: number | null | undefined): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5;
}

export function totalScore(s: Scores): number {
  return DIMENSIONS.reduce((sum, d) => {
    const v = s[d.key];
    return validScore(v) ? sum + v : sum;
  }, 0);
}

export function suggestedRecommendation(total: number): Recommendation | null {
  if (total <= 0) return null;
  if (total >= 21) return 'Strong Yes';
  if (total >= 15) return 'Yes';
  if (total >= 9) return 'Maybe';
  return 'No';
}

export function outcomeFor(r: Recommendation): Outcome {
  if (r === 'Strong Yes' || r === 'Yes') return 'Shortlist';
  if (r === 'Maybe') return 'Discuss';
  return 'Reject';
}

export function isSubmittable(s: Scores, r: Recommendation | null): boolean {
  return r !== null && DIMENSIONS.every((d) => validScore(s[d.key]));
}
