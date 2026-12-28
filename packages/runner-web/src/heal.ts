import { actionsIn, FORM_ACTIONS, sameControl, sameField, speaksOf, words } from './meaning';
import type { Driver, DriverKind, Evidence, PageSurvey, Step, StepObservation } from '@qa/core';

/**
 * Healing repairs only how an element is found. It never touches a check:
 * if the app stops showing an expected text, that is a failure, not a repair.
 * A repair is a proposal; the user sees the old and new name and decides.
 *
 * The replacement must be the same control by meaning (see ./meaning). If the wanted one is gone, or
 * more than one could be meant, nothing is pressed: the step stays "not found" and the closest names
 * are given as candidates. Being the only button of a form is never a reason on its own.
 */

export interface Heal {
  stepId: string;
  kind: 'click' | 'fill';
  from: string;
  to: string;
  /** Why this element was chosen. */
  reason: 'same-meaning' | 'submit-of-field';
  /** 0 to 1. */
  confidence: number;
}

/** A step whose control was not found and not replaced: what else is on the screen, the closest names first. */
export interface HealStop {
  stepId: string;
  kind: 'click' | 'fill';
  name: string;
  candidates: string[];
}

/** Shared words over all words. Only used to put the candidates in order, never to choose one. */
export function similarity(a: string, b: string): number {
  const wa = new Set(words(a));
  const wb = new Set(words(b));
  if (wa.size === 0 || wb.size === 0) return 0;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared++;
  return shared / (wa.size + wb.size - shared);
}

export interface Choice {
  name: string;
  reason: Heal['reason'];
  confidence: number;
}

const sameText = (a: string, b: string): boolean => words(a).join(' ') === words(b).join(' ');

/** What the screen is for: does it back the wanted action for a button that only says "Continue"? */
function screenBacks(wanted: string, survey: PageSurvey, filled: PageSurvey['fields'][number]): boolean {
  const asked = actionsIn(wanted);
  const headings = survey.headings.map(actionsIn);
  if (asked.has('login')) return survey.fields.some((field) => field.secret && field.submit === filled.submit) && !headings.some((found) => ['register', 'reset', 'edit', 'create'].some((other) => found.has(other)));
  if (asked.has('search')) return speaksOf(filled.name, 'search');
  return asked.size > 0 && headings.some((found) => [...asked].every((action) => found.has(action)));
}

/**
 * The control that stands for a wanted button or link now, or null when none is clearly the same.
 * `filled` is the name of the field that was typed into just before, when there was one.
 */
export function chooseControl(wanted: string, survey: PageSurvey, filled: string | null): Choice | null {
  const names = [...survey.buttons, ...survey.links];
  // Two controls with one name cannot be told apart, so neither can be chosen.
  const twice = new Set(survey.issues.filter((issue) => issue.code === 'duplicate-control').map((issue) => issue.detail));
  const single = (name: string): boolean => !twice.has(name) && names.filter((other) => sameText(other, name)).length === 1;
  const related = [...new Set(names)].map((name) => ({ name, relation: sameControl(wanted, name) }));
  const same = related.filter((item) => item.relation === 'same');
  const near = related.filter((item) => item.relation === 'near');
  if (filled !== null && [...actionsIn(wanted)].some((action) => FORM_ACTIONS.has(action))) {
    // Something was just typed into a form: only that form's own button can send it.
    const field = survey.fields.find((item) => sameText(item.name, filled));
    const submit = field?.submit;
    const relation = submit === undefined ? 'different' : sameControl(wanted, submit);
    if (!field || submit === undefined || !single(submit) || relation === 'different' || same.some((item) => item.name !== submit)) return null;
    if (relation === 'generic' && !screenBacks(wanted, survey, field)) return null;
    return { name: submit, reason: relation === 'same' ? 'same-meaning' : 'submit-of-field', confidence: relation === 'same' ? 0.9 : relation === 'near' ? 0.7 : 0.6 };
  }
  const [only] = same;
  if (!only && near.length === 0) {
    // Nothing typed yet ("press Log in with empty fields"): a button that only says "Enter" counts when the screen's own
    // heading names the wanted action and the form asks for what that action needs. Being the only button is not enough.
    const asked = actionsIn(wanted);
    const named = asked.size > 0 && survey.headings.some((heading) => [...asked].every((action) => actionsIn(heading).has(action)));
    const forms = named ? survey.fields.filter((field) => field.submit !== undefined && (!asked.has('login') || field.secret) && sameControl(wanted, field.submit) === 'generic' && single(field.submit) && screenBacks(wanted, survey, field)) : [];
    const submits = [...new Set(forms.map((field) => field.submit ?? ''))];
    return submits.length === 1 && submits[0] ? { name: submits[0], reason: 'submit-of-field', confidence: 0.6 } : null;
  }
  if (!only || same.length > 1 || near.length > 0 || !single(only.name)) return null;
  return { name: only.name, reason: 'same-meaning', confidence: 0.8 };
}

/** The same for a field. */
export function chooseField(wanted: string, survey: PageSurvey): Choice | null {
  const hits = survey.fields.filter((field) => sameField(wanted, field.name));
  const [only] = hits;
  return only && hits.length === 1 ? { name: only.name, reason: 'same-meaning', confidence: 0.8 } : null;
}

const MAX_CANDIDATES = 5;
function candidatesFor(wanted: string, names: readonly string[]): string[] {
  const close = (name: string): number => (sameControl(wanted, name) === 'different' ? 0 : 1) + similarity(wanted, name);
  return [...new Set(names)].map((name, at) => ({ name, at, score: close(name) })).sort((a, b) => b.score - a.score || a.at - b.at).slice(0, MAX_CANDIDATES).map((item) => item.name);
}

/** Only a control that is not on the screen can have been renamed. One that is there but disabled or covered is left alone. */
const GONE = new Set(['clickable-not-found', 'field-not-found']);

/** Wraps a driver. When an action's element is gone, it looks for its replacement and reports the repair. */
export class HealingDriver implements Driver {
  readonly kind: DriverKind;
  readonly heals: Heal[] = [];
  /** Steps that were left alone, with what was on the screen instead. */
  readonly stops: HealStop[] = [];
  private lastFilled: string | null = null;

  constructor(private readonly inner: Driver) {
    this.kind = inner.kind;
  }

  async reset(startPath: string): Promise<void> {
    this.heals.length = 0;
    this.stops.length = 0;
    this.lastFilled = null;
    await this.inner.reset(startPath);
  }

  sentData(): boolean {
    return this.inner.sentData?.() ?? false;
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
      if (step.kind === 'fill') this.lastFilled = labelOf(first) ?? step.target.name;
      else if (step.kind === 'click' || step.kind === 'open') this.lastFilled = null;
      return first;
    }
    if (first.status !== 'not-found' || !GONE.has(first.note.code) || (step.kind !== 'click' && step.kind !== 'fill') || !this.inner.survey) return first;
    const survey = await this.inner.survey();
    const choice = step.kind === 'click' ? chooseControl(step.target.name, survey, this.lastFilled) : chooseField(step.target.name, survey);
    const stop = (): StepObservation => {
      const names = step.kind === 'click' ? [...survey.buttons, ...survey.links] : survey.fields.map((field) => field.name);
      this.stops.push({ stepId: step.id, kind: step.kind, name: step.target.name, candidates: candidatesFor(step.target.name, names) });
      return first;
    };
    if (!choice) return stop();
    const retried = await this.inner.perform({ ...step, target: { name: choice.name } });
    if (retried.status !== 'ok') return stop();
    this.lastFilled = step.kind === 'fill' ? choice.name : null;
    this.heals.push({ stepId: step.id, kind: step.kind, from: step.target.name, to: choice.name, reason: choice.reason, confidence: choice.confidence });
    return { ...retried, note: { code: 'healed', params: { from: step.target.name, to: choice.name } } };
  }
}

/** The label a field was found by: the name the survey of the screen gives it. */
function labelOf(observation: StepObservation): string | null {
  const { locator } = observation;
  return locator?.strategy === 'role' ? locator.name : locator?.strategy === 'label' ? locator.label : locator?.strategy === 'placeholder' ? locator.text : null;
}
