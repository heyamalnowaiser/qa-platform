import { sayStep, secretByName } from '@qa/authoring';
import type { Locale, Step, TestCase } from '@qa/core';
import { PERSONAS, stateOf, tryPersona, type Persona, type PersonaReport, type PersonaState } from '@qa/personas';
import { personaDoes, personaName, personasOf, personaState, personaWords, stamp } from '@qa/reports';
import { DomDriver } from '@qa/runner-web';
import { checksRunning } from './checks';
import { IframeHost } from './host';
import { t, type StringKey } from './i18n';
import { isRunning } from './lab';
import { localApi, LocalError } from './local';
import { proofRunning } from './prove';
import { currentProfile, currentProject, lexiconFor, workspace } from './session';
import { trialRunning } from './trial';
import { h } from './ui';
import type { SavedTest } from './workspace';

/**
 * Tester personalities in the Library: a saved test done again the way another kind of person would
 * do it. What they find is kept beside the test. Their runs are not runs of the test: they never
 * reach its history, its last result, its Trust Score, the issues or the Home page.
 */

const state: { running: Persona | null; open: string; flash: string } = { running: null, open: '', flash: '' };
let stopNow: (() => void) | null = null;

export const personaRunning = (): boolean => state.running !== null;

const PILL: Record<PersonaState, string> = { fine: 'passed', bug: 'failed', undecided: 'inconclusive', old: 'inconclusive' };
const OUTCOME = { fine: 'passed', bug: 'failed', undecided: 'inconclusive' } as const;

/** Name and answer of one personality, as a small mark. */
export const personaPill = (locale: Locale, saved: SavedTest, report: PersonaReport, named = true): HTMLElement => {
  const is = stateOf(report, saved.test);
  return h('span', { class: `pill ${PILL[is]}`, 'data-persona': report.persona, 'data-state': is }, `${named ? `${personaName(locale, report.persona)}: ` : ''}${personaState(locale, is)}`);
};

/** What one personality found, in full: on the Library page and in the report. */
export function personaFound(locale: Locale, saved: SavedTest, report: PersonaReport, say: (step: Step) => string): HTMLElement {
  const words = personaWords(locale, saved.test, report, say);
  return h(
    'div',
    { class: 'persona-found', 'data-testid': 'persona-found', 'data-persona': report.persona, 'data-state': words.state },
    ...words.summary.map((line) => h('p', { dir: 'auto' }, line)),
    h('ul', { class: 'mini-steps' }, ...words.moments.map((one) => h('li', { 'data-testid': 'persona-moment', 'data-outcome': one.outcome }, h('p', { dir: 'auto' }, h('strong', {}, one.did)), h('p', { dir: 'auto' }, h('span', { class: `pill ${OUTCOME[one.outcome]}` }, personaState(locale, one.outcome)), ' ', one.said), ...one.evidence.map((line) => h('p', { class: 'muted', dir: 'auto', 'data-testid': 'persona-evidence' }, line)))), ...words.advice.map((line) => h('li', { 'data-testid': 'persona-advice', dir: 'auto' }, line))),
  );
}

export interface PersonaBox {
  /** Goes above the table: the page under test while it runs, and the panel of one test. */
  view: HTMLElement;
  /** The button and the marks of one test. */
  cell(saved: SavedTest): HTMLElement;
}

export function personaBox(locale: Locale, base: string, rerender: () => void): PersonaBox {
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const profile = currentProfile();
  const project = currentProject();
  const secret = secretByName(lexiconFor(profile, locale));
  const say = (step: Step): string => sayStep(profile, locale, step, step.kind === 'fill' && (step.secret !== undefined || secret(step.target.name)));
  const button = (label: string, cls: string, onClick: () => void, attrs: Record<string, string | boolean | undefined> = {}): HTMLButtonElement => {
    const node = h('button', { type: 'button', class: cls, ...attrs }, label);
    node.addEventListener('click', onClick);
    return node;
  };

  const status = h('p', { class: 'muted', role: 'status', 'aria-live': 'polite', 'data-testid': 'persona-status' }, state.flash);
  state.flash = '';
  const stage = h('div', { class: 'check-stage', hidden: true, 'data-testid': 'persona-stage' });
  const panel = h('div', {});
  const stop = button(tr('pfStop'), 'ghost', () => {
    if (project) void localApi.stop().catch(() => undefined);
    stopNow?.();
  }, { hidden: true, 'data-testid': 'persona-stop' });
  const view = h('div', { class: 'proof', 'data-testid': 'personas' }, status, h('div', { class: 'chips' }, stop), stage, panel);

  /* ---------- The work ---------- */
  const moment = (n: number, of: number): void => {
    status.textContent = tr('psMoment', { n, of });
  };
  const inFrame = async (test: TestCase, persona: Persona, stopped: () => boolean): Promise<PersonaReport | null> => {
    const frame = h('iframe', { title: tr('psFrame'), style: 'width:1280px' });
    stage.replaceChildren(frame);
    stage.hidden = false;
    // The user went to another page: the frame is gone, and what comes back says nothing.
    return tryPersona(test, new DomDriver(new IframeHost(frame, base)), persona, { stopped: () => stopped() || !frame.isConnected, onEvent: (event) => {
      if (event.type === 'first') status.textContent = tr('psFirst');
      else moment(event.n, event.of);
    } });
  };
  const inBrowser = async (projectId: string, test: TestCase, persona: Persona, secrets: Record<string, string>): Promise<PersonaReport | null> => {
    let report: PersonaReport | null = null;
    let problem = '';
    await localApi.persona(projectId, test, persona, secrets, (event) => {
      if (event.type === 'first') status.textContent = tr('psFirst');
      else if (event.type === 'moment') moment(event.n, event.of);
      else if (event.type === 'done') report = event.report;
      else if (event.type === 'error') problem = event.message;
    });
    if (problem) throw new LocalError(problem);
    return report;
  };

  const start = async (saved: SavedTest, persona: Persona, secrets: Record<string, string>): Promise<void> => {
    if (state.running) return;
    if (isRunning() || checksRunning() || proofRunning() || trialRunning()) {
      status.textContent = tr('localBusy');
      return;
    }
    state.running = persona;
    let stopped = false;
    const early = new Promise<null>((resolve) => {
      stopNow = () => {
        stopped = true;
        resolve(null);
      };
    });
    const page = view.closest('section');
    for (const control of page?.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>('button, input, select') ?? []) if (control !== stop) control.disabled = true;
    panel.replaceChildren();
    stop.hidden = false;
    stop.focus();
    view.scrollIntoView({ block: 'start' });
    const ready: TestCase = { ...saved.test, steps: saved.test.steps.map((step) => (step.kind === 'fill' && step.secret === 'ask' ? { ...step, value: secrets[step.id] ?? '' } : step)) };
    try {
      const work = project ? inBrowser(project.info.id, saved.test, persona, secrets) : inFrame(ready, persona, () => stopped);
      const report = await Promise.race([work, early]);
      work.catch(() => undefined);
      if (report) {
        workspace.recordPersona(saved.id, report);
        state.flash = tr('psDone', { who: personaName(locale, persona), answer: personaState(locale, stateOf(report, saved.test)) });
      } else state.flash = tr('psStopped');
    } catch (error) {
      const code = error instanceof LocalError ? error.code : '';
      state.flash = code === 'busy' ? tr('localBusy') : tr('localProblem', { message: error instanceof Error ? error.message : String(error) });
    } finally {
      state.running = null;
      stopNow = null;
      if (window.location.hash === '#/library') {
        rerender();
        document.querySelector<HTMLElement>(`[data-testid="persona-card"][data-persona="${persona}"] h3`)?.focus();
      }
    }
  };

  /* ---------- The panel of one test: who can try it, and what each one found ---------- */
  const show = (saved: SavedTest, focus: boolean): void => {
    state.open = saved.id;
    const wanted = saved.test.steps.flatMap((step) => (step.kind === 'fill' && step.secret === 'ask' ? [step] : []));
    const inputs = wanted.map((step, index) => ({ id: step.id, name: step.target.name, field: `persona-secret-${index}`, box: h('input', { type: 'password', id: `persona-secret-${index}`, autocomplete: 'off', 'data-testid': 'persona-secret' }) }));
    const go = (persona: Persona): void => {
      const empty = inputs.find((one) => one.box.value === '');
      if (empty) return empty.box.focus();
      void start(saved, persona, Object.fromEntries(inputs.map((one) => [one.id, one.box.value])));
    };
    const kept = personasOf(saved);
    const who = PERSONAS.map((persona) => {
      const report = kept.find((one) => one.persona === persona);
      // The keyboard needs real key presses, and a page has no way to make those itself.
      const canHere = project !== null || persona !== 'keyboard';
      const name = personaName(locale, persona);
      return h(
        'li',
        { class: 'card', 'data-testid': 'persona-card', 'data-persona': persona },
        h('h3', { tabindex: '-1' }, name),
        h('p', {}, personaDoes(locale, persona)),
        persona === 'impatient' && !project ? h('p', { class: 'muted', 'data-testid': 'persona-local-only' }, tr('psBackLocal')) : null,
        canHere ? h('div', { class: 'chips' }, button(tr(report ? 'psAgain' : 'psStart'), report ? 'secondary' : 'primary', () => go(persona), { 'data-testid': 'persona-start', 'aria-label': `${tr(report ? 'psAgain' : 'psStart')}: ${name}` })) : h('p', { class: 'honest', 'data-testid': 'persona-local-only' }, tr('psKeysLocal')),
        report ? h('div', { class: 'scenario-tags' }, personaPill(locale, saved, report, false), h('span', { class: 'muted' }, `\u2066${stamp(report.at)}\u2069`)) : null,
        report ? personaFound(locale, saved, report, say) : null,
      );
    });
    panel.replaceChildren(
      h(
        'section',
        { class: 'card proof-answer', 'aria-labelledby': 'persona-title', 'data-testid': 'persona-panel' },
        h('h2', { id: 'persona-title', tabindex: '-1', dir: 'auto' }, tr('psAbout', { title: saved.title })),
        project ? h('p', {}, tr('psNothingSent')) : null,
        inputs.length > 0 ? h('p', { class: 'muted' }, tr('pfSecret')) : null,
        inputs.length > 0 ? h('div', { class: 'builder-add' }, ...inputs.map((one) => h('div', { class: 'builder-field' }, h('label', { for: one.field, dir: 'auto' }, one.name), one.box))) : null,
        h('ul', { class: 'cards' }, ...who),
        h('p', { class: 'muted' }, tr('psLimits')),
        h('div', { class: 'chips' }, button(tr('pfClose'), 'ghost', () => {
          state.open = '';
          panel.replaceChildren();
          view.closest('section')?.querySelector<HTMLElement>(`tr[data-test="${CSS.escape(saved.id)}"] [data-testid="persona-open"]`)?.focus();
        })),
      ),
    );
    if (focus) panel.querySelector<HTMLElement>('h2')?.focus();
  };

  const opened = workspace.test(state.open);
  if (opened && !state.running) show(opened, false);
  if (state.running) status.textContent = tr('psStill');

  return {
    view,
    cell: (saved) => {
      if (saved.type !== 'automation' || saved.test.steps.length === 0) return h('div', {});
      return h('div', { class: 'proof-cell' }, ...personasOf(saved).map((report) => personaPill(locale, saved, report)), button(tr('psOpen'), 'secondary', () => show(saved, true), { 'data-testid': 'persona-open', disabled: state.running !== null, 'aria-label': `${tr('psOpen')}: ${saved.title}` }));
    },
  };
}
