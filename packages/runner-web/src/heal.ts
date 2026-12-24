import type { Driver, DriverKind, Evidence, PageSurvey, Step, StepObservation } from '@qa/core';

/**
 * Healing repairs only how an element is found. It never touches a check:
 * if the app stops showing an expected text, that is a failure, not a repair.
 * A repair is a proposal; the user sees the old and new name and decides.
 */

export interface Heal {
  stepId: string;
  kind: 'click' | 'fill';
  from: string;
  to: string;
  /** Why this element was chosen. */
  reason: 'similar-name' | 'submit-of-field' | 'only-form-button';
  /** 0 to 1. */
  confidence: number;
}

const STRIP = /[\u064B-\u0652\u0640]/g;

function words(name: string): string[] {
  return name
    .toLowerCase()
    .replace(STRIP, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .split(/[^\p{L}\p{N}]+/u)
    .map((w) => (w.length > 3 && w.startsWith('ال') ? w.slice(2) : w))
    .filter((w) => w.length > 0);
}

/** Shared words over all words, plus a little credit when one name starts the other. */
export function similarity(a: string, b: string): number {
  const wa = new Set(words(a));
  const wb = new Set(words(b));
  if (wa.size === 0 || wb.size === 0) return 0;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared++;
  return shared / (wa.size + wb.size - shared);
}

const ACCEPT = 0.5;
const GAP = 0.15;

export function pickSimilar(wanted: string, candidates: string[]): { name: string; score: number } | null {
  const scored = candidates.map((name) => ({ name, score: similarity(wanted, name) })).sort((x, y) => y.score - x.score);
  const [best, second] = scored;
  if (!best || best.score < ACCEPT) return null;
  // Two equally good candidates means nobody knows which one is meant.
  if (second && best.score - second.score < GAP) return null;
  return best;
}

/** Wraps a driver. When an action's element is gone, it looks for its replacement and reports the repair. */
export class HealingDriver implements Driver {
  readonly kind: DriverKind;
  readonly heals: Heal[] = [];
  private lastFilled: string | null = null;

  constructor(private readonly inner: Driver) {
    this.kind = inner.kind;
  }

  async reset(startPath: string): Promise<void> {
    this.heals.length = 0;
    this.lastFilled = null;
    await this.inner.reset(startPath);
  }

  protect(values: readonly string[]): void {
    this.inner.protect?.(values);
  }

  showed(evidence: Evidence, value: string): boolean {
    // Not knowing counts as shown: a picture nobody can vouch for is left out.
    return this.inner.showed?.(evidence, value) ?? true;
  }

  capture(): Promise<Evidence> {
    return this.inner.capture();
  }

  async survey(): Promise<PageSurvey> {
    if (!this.inner.survey) throw new Error('This driver cannot survey a screen.');
    return this.inner.survey();
  }

  async perform(step: Step): Promise<StepObservation> {
    const first = await this.inner.perform(step);
    if (first.status === 'ok') {
      if (step.kind === 'fill') this.lastFilled = step.target.name;
      else if (step.kind === 'click' || step.kind === 'open') this.lastFilled = null;
      return first;
    }
    if (first.status !== 'not-found' || (step.kind !== 'click' && step.kind !== 'fill') || !this.inner.survey) return first;
    const survey = await this.inner.survey();
    let choice: { name: string; score: number; reason: Heal['reason'] } | null = null;
    if (step.kind === 'click') {
      const similar = pickSimilar(step.target.name, [...survey.buttons, ...survey.links]);
      if (similar) choice = { ...similar, reason: 'similar-name' };
      else {
        // The button right after a filled field is that field's own submit button, whatever it is called now.
        const submit = this.lastFilled ? survey.fields.find((f) => f.name === this.lastFilled)?.submit : undefined;
        if (submit) choice = { name: submit, score: 0.6, reason: 'submit-of-field' };
        else {
          // A screen with one form has one button that sends it. If the wanted button is gone, that is the only candidate.
          const submits = [...new Set(survey.fields.map((f) => f.submit).filter((name): name is string => !!name))];
          if (submits.length === 1 && submits[0]) choice = { name: submits[0], score: 0.5, reason: 'only-form-button' };
        }
      }
    } else {
      const similar = pickSimilar(
        step.target.name,
        survey.fields.map((f) => f.name),
      );
      if (similar) choice = { ...similar, reason: 'similar-name' };
    }
    if (!choice) return first;
    const retried = await this.inner.perform({ ...step, target: { name: choice.name } });
    if (retried.status !== 'ok') return first;
    this.lastFilled = step.kind === 'fill' ? choice.name : null;
    this.heals.push({ stepId: step.id, kind: step.kind, from: step.target.name, to: choice.name, reason: choice.reason, confidence: choice.score });
    return { ...retried, note: { code: 'healed', params: { from: step.target.name, to: choice.name } } };
  }
}
