import { sayStep, secretByName } from '@qa/authoring';
import type { Locale, Step, TestCase } from '@qa/core';
import { engineMessage, stamp } from '@qa/reports';
import { DomDriver } from '@qa/runner-web';
import { IframeHost } from './host';
import { t, type StringKey } from './i18n';
import { localApi, LocalError } from './local';
import { currentProfile, currentProject, lexiconFor, workspace } from './session';
import { h } from './ui';
import { beginWork, endWork, frameGone, onPage, refused } from './work';
import type { SavedTest } from './workspace';

/**
 * Something that is tried on one saved test in the Library, shows the page while it works, and leaves a
 * report beside the test: the failure simulation and the twin runs. None of it is a run of the test.
 */
export interface Trial<R extends { at: number }> {
  id: 'failures' | 'twins';
  text: { open: StringKey; about: StringKey; does: StringKey; first: StringKey; step: StringKey; still: StringKey; frame: StringKey; limits: StringKey; onSite: StringKey };
  /** Why it cannot be done on this test, instead of a button. */
  refuse?(saved: SavedTest): string | null;
  inFrame(test: TestCase, driver: DomDriver, hooks: { stopped: () => boolean; first: () => void; step: (n: number, of: number) => void }): Promise<R | null>;
  inBrowser(projectId: string, test: TestCase, secrets: Record<string, string>, hooks: { first: () => void; step: (n: number, of: number) => void; done: (report: R) => void; error: (message: string) => void }): Promise<void>;
  keep(saved: SavedTest, report: R): void;
  /** The report that still speaks for the test. */
  kept(saved: SavedTest): R | null;
  pill(saved: SavedTest, report: R): HTMLElement;
  found(saved: SavedTest, report: R, say: (step: Step) => string): HTMLElement;
}

export interface TrialBox {
  view: HTMLElement;
  cell(saved: SavedTest): HTMLElement;
}

const states = new Map<string, { running: boolean; open: string; flash: string }>();
const stateFor = (id: string): { running: boolean; open: string; flash: string } => {
  const state = states.get(id) ?? { running: false, open: '', flash: '' };
  states.set(id, state);
  return state;
};
let stopNow: (() => void) | null = null;

export function trialBox<R extends { at: number }>(trial: Trial<R>, locale: Locale, base: string, rerender: () => void): TrialBox {
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const state = stateFor(trial.id);
  const profile = currentProfile();
  const project = currentProject();
  const secret = secretByName(lexiconFor(profile, locale));
  const say = (step: Step): string => sayStep(profile, locale, step, step.kind === 'fill' && (step.secret !== undefined || secret(step.target.name)));
  const mark = (name: string): string => `${trial.id}-${name}`;
  const button = (label: string, cls: string, onClick: () => void, attrs: Record<string, string | boolean | undefined> = {}): HTMLButtonElement => {
    const node = h('button', { type: 'button', class: cls, ...attrs }, label);
    node.addEventListener('click', onClick);
    return node;
  };
  const status = h('p', { class: 'muted', role: 'status', 'aria-live': 'polite', 'data-testid': mark('status') }, state.flash);
  state.flash = '';
  const stage = h('div', { class: 'check-stage', hidden: true, 'data-testid': mark('stage') });
  const panel = h('div', {});
  const stop = button(tr('pfStop'), 'ghost', () => {
    if (project) void localApi.stop().catch(() => undefined);
    stopNow?.();
  }, { hidden: true, 'data-testid': mark('stop') });
  const view = h('div', { class: 'proof', 'data-testid': trial.id }, status, h('div', { class: 'chips' }, stop), stage, panel);
  const first = (): void => {
    status.textContent = tr(trial.text.first);
  };
  const step = (n: number, of: number): void => {
    status.textContent = tr(trial.text.step, { n, of });
  };

  const inFrame = (test: TestCase, stopped: () => boolean): Promise<R | null> => {
    const frame = h('iframe', { title: tr(trial.text.frame), style: 'width:1280px' });
    stage.replaceChildren(frame);
    stage.hidden = false;
    // The user went to another page: the frame is gone, and what comes back says nothing.
    const work = trial.inFrame(test, new DomDriver(new IframeHost(frame, base)), { stopped: () => stopped() || !frame.isConnected, first, step });
    work.catch(() => undefined);
    return Promise.race([work, frameGone(frame)]);
  };
  const inBrowser = async (projectId: string, test: TestCase, secrets: Record<string, string>): Promise<R | null> => {
    let report: R | null = null;
    let problem = '';
    await trial.inBrowser(projectId, test, secrets, { first, step, done: (one) => (report = one), error: (message) => (problem = message) });
    if (problem) throw new LocalError(problem);
    return report;
  };

  const start = async (saved: SavedTest, secrets: Record<string, string>): Promise<void> => {
    if (refused()) return;
    state.running = true;
    beginWork(trial.id);
    let stopped = false;
    const early = new Promise<null>((resolve) => {
      stopNow = () => {
        stopped = true;
        resolve(null);
      };
    });
    for (const control of view.closest('section')?.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>('button, input, select') ?? []) if (control !== stop) control.disabled = true;
    panel.replaceChildren();
    stop.hidden = false;
    stop.focus();
    view.scrollIntoView({ block: 'start' });
    const ready: TestCase = { ...saved.test, steps: saved.test.steps.map((one) => (one.kind === 'fill' && one.secret === 'ask' ? { ...one, value: secrets[one.id] ?? '' } : one)) };
    try {
      const work = project ? inBrowser(project.info.id, saved.test, secrets) : inFrame(ready, () => stopped);
      const report = await Promise.race([work, early]);
      work.catch(() => undefined);
      if (report) {
        trial.keep(saved, report);
        const now = workspace.test(saved.id);
        state.flash = now ? tr('tlDone', { answer: trial.pill(now, report).textContent ?? '' }) : '';
      } else state.flash = tr('psStopped');
    } catch (error) {
      const code = error instanceof LocalError ? error.code : '';
      state.flash = code === 'busy' ? tr('localBusy') : tr('localProblem', { message: engineMessage(locale, error instanceof Error ? error.message : String(error)) });
    } finally {
      state.running = false;
      endWork(trial.id);
      stopNow = null;
      if (onPage('library')) {
        rerender();
        document.querySelector<HTMLElement>(`[data-testid="${mark('panel')}"] h2`)?.focus();
      }
    }
  };

  const show = (saved: SavedTest, focus: boolean): void => {
    state.open = saved.id;
    const wanted = saved.test.steps.flatMap((one) => (one.kind === 'fill' && one.secret === 'ask' ? [one] : []));
    const inputs = wanted.map((one, index) => ({ id: one.id, name: one.target.name, field: mark(`secret-${index}`), box: h('input', { type: 'password', id: mark(`secret-${index}`), autocomplete: 'off', 'data-testid': mark('secret') }) }));
    const report = trial.kept(saved);
    const refused = trial.refuse?.(saved) ?? null;
    const go = (): void => {
      const empty = inputs.find((one) => one.box.value === '');
      if (empty) return empty.box.focus();
      void start(saved, Object.fromEntries(inputs.map((one) => [one.id, one.box.value])));
    };
    panel.replaceChildren(
      h(
        'section',
        { class: 'card proof-answer', 'aria-labelledby': mark('title'), 'data-testid': mark('panel') },
        h('h2', { id: mark('title'), tabindex: '-1', dir: 'auto' }, tr(trial.text.about, { title: saved.title })),
        h('p', {}, tr(trial.text.does)),
        project ? h('p', {}, tr(trial.text.onSite)) : null,
        inputs.length > 0 && !refused ? h('p', { class: 'muted' }, tr('pfSecret')) : null,
        inputs.length > 0 && !refused ? h('div', { class: 'builder-add' }, ...inputs.map((one) => h('div', { class: 'builder-field' }, h('label', { for: one.field, dir: 'auto' }, one.name), one.box))) : null,
        refused ? h('p', { class: 'honest', 'data-testid': mark('refused') }, refused) : h('div', { class: 'chips' }, button(tr(report ? 'psAgain' : 'psStart'), report ? 'secondary' : 'primary', go, { 'data-testid': mark('start') })),
        report ? h('div', { class: 'scenario-tags' }, trial.pill(saved, report), h('span', { class: 'muted' }, `\u2066${stamp(report.at)}\u2069`)) : null,
        report ? trial.found(saved, report, say) : null,
        h('p', { class: 'muted' }, tr(trial.text.limits)),
        h('div', { class: 'chips' }, button(tr('pfClose'), 'ghost', () => {
          state.open = '';
          panel.replaceChildren();
          view.closest('section')?.querySelector<HTMLElement>(`tr[data-test="${CSS.escape(saved.id)}"] [data-testid="${mark('open')}"]`)?.focus();
        })),
      ),
    );
    if (focus) panel.querySelector<HTMLElement>('h2')?.focus();
  };

  const opened = workspace.test(state.open);
  if (opened && !state.running) show(opened, false);
  if (state.running) {
    status.textContent = tr(trial.text.still);
    stop.hidden = false;
  }

  return {
    view,
    cell: (saved) => {
      if (saved.type !== 'automation' || saved.test.steps.length === 0) return h('div', {});
      const report = trial.kept(saved);
      return h('div', { class: 'proof-cell' }, report ? trial.pill(saved, report) : null, button(tr(trial.text.open), 'secondary', () => show(saved, true), { 'data-testid': mark('open'), disabled: state.running, 'aria-label': `${tr(trial.text.open)}: ${saved.title}` }));
    },
  };
}
