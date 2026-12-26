/** What the requirement critic says. It never says that a requirement is good, and it changes nothing. */
export type FindingKind = 'missing' | 'conflict' | 'untestable';
export const FINDING_KINDS: readonly FindingKind[] = ['missing', 'conflict', 'untestable'];

/** Rules have names that stay the same, so a finding can be spoken about. */
export const RULE_KIND = {
  'vague-quality': 'untestable',
  'vague-amount': 'untestable',
  'vague-time': 'untestable',
  'escape-clause': 'untestable',
  'open-list': 'untestable',
  'no-result': 'untestable',
  'limit-without-value': 'missing',
  undecided: 'missing',
  'points-elsewhere': 'missing',
  'failure-not-said': 'missing',
  'who-not-said': 'missing',
  'nothing-follows': 'missing',
  'different-values': 'conflict',
  'allowed-and-forbidden': 'conflict',
  'required-and-optional': 'conflict',
  'only-one-role': 'conflict',
  'opposite-results': 'conflict',
  'minimum-above-maximum': 'conflict',
} as const satisfies Record<string, FindingKind>;
export type RuleId = keyof typeof RULE_KIND;
export const RULES = Object.keys(RULE_KIND) as RuleId[];

export interface Quote {
  /** Id of the line. */
  line: string;
  /** Exactly as the person wrote it. */
  words: string;
}

export interface Finding {
  rule: RuleId;
  kind: FindingKind;
  /** The words it is about. A conflict quotes both sides. */
  quotes: Quote[];
  /** A better wording of the first quoted line. "___" stands for a value that only a person knows. */
  wording?: string;
}

export interface CriticLine {
  id: string;
  text: string;
}

export interface Critique {
  findings: Finding[];
  /** Lines that were read as requirements. */
  read: string[];
  /** Headings and lines without a sentence: they are not judged, and that is said. */
  skipped: string[];
}

/** The place in a proposed wording that a person has to fill in. */
export const BLANK = '___';
/** More than this is not one set of requirements. */
export const CRITIC_MAX_LINES = 500;
