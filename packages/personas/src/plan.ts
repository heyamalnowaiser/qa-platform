import { isCheck, type Step, type TestCase } from '@qa/core';
import { WAYS_OF, WHOLE, type Moment, type Persona, type Way } from './model';

/** Every moment costs up to four runs of the test, so not every place of a long test is tried. */
export const MAX_MOMENTS = 8;
const MAX_DOUBLE = 4;
const MAX_HURRY = 3;

export interface PersonaPlan {
  moments: Moment[];
  left: number;
  cannot: Way[];
}

type Filled = Extract<Step, { kind: 'fill' }>;

/** The fields filled in just before a press: the form that press belongs to, as far as the test tells. */
export function formBefore(test: TestCase, stepId: string): Filled[] {
  const out: Filled[] = [];
  for (let i = test.steps.findIndex((step) => step.id === stepId) - 1; i >= 0; i--) {
    const step = test.steps[i];
    if (step?.kind !== 'fill') break;
    out.unshift(step);
  }
  return out;
}

/**
 * Where a personality does something else. Only places with a check after them: without one nothing
 * would show whether it went well. The presses nearest to the last check are taken first, because there
 * the work is sent, paid or booked.
 */
export function planMoments(test: TestCase, persona: Persona, can: (way: Way) => boolean): PersonaPlan {
  const lastCheck = test.steps.findLastIndex(isCheck);
  const judged = test.steps.slice(0, Math.max(0, lastCheck));
  const presses = judged.flatMap((step, index) => (step.kind === 'click' ? [{ step, index }] : []));
  const late = [...presses].reverse();
  const wanted: Moment[] = [];
  let left = 0;
  const take = (way: Way, ids: string[], most: number): void => {
    wanted.push(...ids.slice(0, most).map((stepId) => ({ way, stepId })));
    left += Math.max(0, ids.length - most);
  };
  if (persona === 'new') {
    // The page the test starts on is where a new user is brought to; every other page has to be found.
    if (judged.some((step, index) => step.kind === 'open' && !(index === 0 && step.path === test.startPath))) wanted.push({ way: 'links', stepId: WHOLE });
    // A form the test itself leaves empty is sent empty anyway.
    take('early', presses.filter(({ step }) => formBefore(test, step.id).some((field) => field.value !== '' || field.secret === 'ask')).map(({ step }) => step.id), MAX_MOMENTS - 1);
  }
  if (persona === 'impatient') {
    take('double', late.map(({ step }) => step.id), MAX_DOUBLE);
    // Only what is there can be done at once: another press or another page. Nobody types into a field in no time.
    take('hurry', late.filter(({ index }) => ['click', 'open'].includes(test.steps[index + 1]?.kind ?? '')).map(({ step }) => step.id), MAX_HURRY);
    const last = late[0];
    if (last) for (const way of ['reload', 'back'] as const) wanted.push({ way, stepId: last.step.id });
  }
  if (persona === 'keyboard' && judged.some((step) => step.kind === 'click' || step.kind === 'fill')) wanted.push({ way: 'keys', stepId: WHOLE });
  const possible = wanted.filter((one) => can(one.way));
  return { moments: possible.slice(0, MAX_MOMENTS), left: left + Math.max(0, possible.length - MAX_MOMENTS), cannot: WAYS_OF[persona].filter((way) => !can(way)) };
}
