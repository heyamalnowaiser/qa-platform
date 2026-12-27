import { sayStep, secretByName } from '@qa/authoring';
import type { Locale, Step, TestCase } from '@qa/core';
import { proveTest, runsAtMost, type Proof } from '@qa/proof';
import { proofLabel, proofState, proofWords, stamp } from '@qa/reports';
import { DomDriver } from '@qa/runner-web';
import { checksRunning } from './checks';
import { IframeHost } from './host';
import { t, type StringKey } from './i18n';
import { isRunning } from './lab';
import { localApi, LocalError } from './local';
import { personaRunning } from './personas';
import { trialRunning } from './trial';
import { currentProfile, currentProject, lexiconFor, workspace } from './session';
import { h } from './ui';
import type { SavedTest } from './workspace';

/**
 * "Prove it can fail" in the Library: one button per saved test, the answer in plain words, and
 * nothing else. The runs behind it are not runs of the test: they never reach its history, its last
 * result, the issues or the Home page.
 */

const state = { running: false, open: '', flash: '' };
/** Ends the wait for the job in hand at once. What it still does in its frame or browser is thrown away. */
let stopNow: (() => void) | null = null;

export const proofRunning = (): boolean => state.running;

const PILL = { proven: 'passed', weak: 'failed', 'not-proven': 'inconclusive', none: '', old: 'inconclusive' } as const;

/** The answer as a small mark, for a row of the table. */
export function proofPill(locale: Locale, saved: SavedTest): HTMLElement {
  const is = proofState(saved.test, saved.proof);
  return h('span', { class: `pill ${PILL[is]}`, 'data-proof': is }, proofLabel(locale, is));
}

export interface ProofBox {
  /** Goes above the table: the page under test while it runs, and the answer in words. */
  view: HTMLElement;
  /** The buttons and the mark of one test. */
  cell(saved: SavedTest): HTMLElement;
}

export function proofBox(locale: Locale, base: string, rerender: () => void): ProofBox {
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

  const status = h('p', { class: 'muted', role: 'status', 'aria-live': 'polite', 'data-testid': 'proof-status' }, state.flash);
  state.flash = '';
  const stage = h('div', { class: 'check-stage', hidden: true, 'data-testid': 'proof-stage' });
  const answer = h('div', {});
  const stop = button(tr('pfStop'), 'ghost', () => {
    if (project) void localApi.stop().catch(() => undefined);
    stopNow?.();
  }, { hidden: true, 'data-testid': 'proof-stop' });
  const view = h('div', { class: 'proof', 'data-testid': 'proof' }, status, h('div', { class: 'chips' }, stop), stage, answer);

  /* ---------- The answer ---------- */
  const card = (saved: SavedTest, proof: Proof): HTMLElement => {
    const words = proofWords(locale, saved.test, proof, say);
    const list = h('ul', { class: 'cards' });
    for (const fault of words.faults) {
      const notes = h('ul', { class: 'mini-steps' });
      for (const line of fault.silent) notes.append(h('li', { dir: 'auto' }, line));
      list.append(h('li', { class: 'card', 'data-testid': 'proof-fault' }, h('strong', { dir: 'auto' }, fault.what), h('p', { dir: 'auto' }, fault.result), fault.silent.length > 0 ? notes : null, fault.advice ? h('p', { 'data-testid': 'proof-advice' }, h('strong', {}, fault.advice)) : null));
    }
    return h(
      'section',
      { class: 'card proof-answer', 'aria-labelledby': 'proof-title', 'data-testid': 'proof-answer', 'data-proof': words.state },
      h('h2', { id: 'proof-title', tabindex: '-1', dir: 'auto' }, tr('pfAbout', { title: saved.title })),
      h('div', { class: 'scenario-tags' }, proofPill(locale, saved), h('span', { class: 'muted' }, `\u2066${stamp(proof.at)}\u2069`)),
      ...words.summary.map((line) => h('p', { dir: 'auto' }, line)),
      list,
      h('p', { class: 'muted' }, tr('pfLimits')),
      h('div', { class: 'chips' }, button(tr('pfClose'), 'ghost', () => {
        state.open = '';
        answer.replaceChildren();
        view.closest('section')?.querySelector<HTMLElement>(`tr[data-test="${CSS.escape(saved.id)}"] [data-testid="proof-why"]`)?.focus();
      })),
    );
  };
  const show = (saved: SavedTest, focus: boolean): void => {
    if (!saved.proof) return;
    state.open = saved.id;
    answer.replaceChildren(card(saved, saved.proof));
    if (focus) answer.querySelector<HTMLElement>('h2')?.focus();
  };

  /* ---------- The work ---------- */
  const inFrame = async (test: TestCase, stopped: () => boolean): Promise<Proof | null> => {
    const frame = h('iframe', { title: tr('pfFrame'), style: 'width:1280px' });
    stage.replaceChildren(frame);
    stage.hidden = false;
    // The user went to another page: the frame is gone, and what comes back says nothing.
    return proveTest(test, new DomDriver(new IframeHost(frame, base)), { stopped: () => stopped() || !frame.isConnected, onEvent: (event) => {
      if (event.type === 'first') status.textContent = tr('pfFirst');
      if (event.type === 'fault') status.textContent = tr('pfFault', { n: event.n, of: event.of });
    } });
  };
  const inBrowser = async (projectId: string, test: TestCase, secrets: Record<string, string>): Promise<Proof | null> => {
    let proof: Proof | null = null;
    let problem = '';
    await localApi.prove(projectId, test, secrets, (event) => {
      if (event.type === 'first') status.textContent = tr('pfFirst');
      else if (event.type === 'fault') status.textContent = tr('pfFault', { n: event.n, of: event.of });
      else if (event.type === 'done') proof = event.proof;
      else if (event.type === 'error') problem = event.message;
    });
    if (problem) throw new LocalError(problem);
    return proof;
  };

  const lock = (): void => {
    const page = view.closest('section');
    for (const control of page?.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>('button, input, select') ?? []) if (control !== stop) control.disabled = true;
    stop.hidden = false;
  };

  const start = async (saved: SavedTest, secrets: Record<string, string>): Promise<void> => {
    if (state.running) return;
    if (isRunning() || checksRunning() || personaRunning() || trialRunning()) {
      status.textContent = tr('localBusy');
      return;
    }
    state.running = true;
    state.open = '';
    let stopped = false;
    const early = new Promise<null>((resolve) => {
      stopNow = () => {
        stopped = true;
        resolve(null);
      };
    });
    answer.replaceChildren();
    lock();
    stop.focus();
    view.scrollIntoView({ block: 'start' });
    const ready: TestCase = { ...saved.test, steps: saved.test.steps.map((step) => (step.kind === 'fill' && step.secret === 'ask' ? { ...step, value: secrets[step.id] ?? '' } : step)) };
    try {
      const work = project ? inBrowser(project.info.id, saved.test, secrets) : inFrame(ready, () => stopped);
      const proof = await Promise.race([work, early]);
      work.catch(() => undefined);
      if (proof) {
        workspace.recordProof(saved.id, proof);
        state.open = saved.id;
        state.flash = tr('pfDone', { answer: proofLabel(locale, proof.outcome) });
      } else state.flash = tr('pfStopped');
    } catch (error) {
      const code = error instanceof LocalError ? error.code : '';
      state.flash = code === 'busy' ? tr('localBusy') : tr('localProblem', { message: error instanceof Error ? error.message : String(error) });
    } finally {
      state.running = false;
      stopNow = null;
      if (window.location.hash === '#/library') {
        rerender();
        document.querySelector<HTMLElement>('#proof-title')?.focus();
      }
    }
  };

  /** Asks what has to be asked before anything runs: a value that is never kept, and a yes on a site that may be changed. */
  const ask = (saved: SavedTest): void => {
    const wanted = saved.test.steps.filter((step) => step.kind === 'fill' && step.secret === 'ask');
    const changes = project?.info.writes === 'allow';
    if (wanted.length === 0 && !changes) return void start(saved, {});
    const inputs: Array<{ id: string; box: HTMLInputElement }> = [];
    const fields = h('div', { class: 'builder-add' });
    wanted.forEach((step, index) => {
      if (step.kind !== 'fill') return;
      const id = `proof-secret-${index}`;
      const box = h('input', { type: 'password', id, autocomplete: 'off', 'data-testid': 'proof-secret' });
      inputs.push({ id: step.id, box });
      fields.append(h('div', { class: 'builder-field' }, h('label', { for: id, dir: 'auto' }, step.target.name), box));
    });
    const go = button(tr('pfGo'), 'primary', () => {
      const empty = inputs.find((one) => one.box.value === '');
      if (empty) return empty.box.focus();
      void start(saved, Object.fromEntries(inputs.map((one) => [one.id, one.box.value])));
    }, { 'data-testid': 'proof-go' });
    for (const { box } of inputs) box.addEventListener('keydown', (event) => event.key === 'Enter' && go.click());
    const title = h('h2', { id: 'proof-title', tabindex: '-1', dir: 'auto' }, tr('pfAbout', { title: saved.title }));
    answer.replaceChildren(h('section', { class: 'card', 'aria-labelledby': 'proof-title', 'data-testid': 'proof-ask' }, title, changes ? h('p', {}, tr('pfChanges', { n: runsAtMost(saved.test) })) : null, wanted.length > 0 ? h('p', { class: 'muted' }, tr('pfSecret')) : null, fields, h('div', { class: 'chips' }, go, button(tr('cancel'), 'ghost', () => answer.replaceChildren()))));
    (inputs[0]?.box ?? title).focus();
  };

  const opened = workspace.test(state.open);
  if (opened) show(opened, false);
  if (state.running) status.textContent = tr('pfStill');

  return {
    view,
    cell: (saved) => {
      const canRun = saved.type === 'automation' && saved.test.steps.length > 0;
      const why = saved.proof ? button(tr('pfWhy'), 'ghost', () => show(saved, true), { 'data-testid': 'proof-why', 'aria-label': `${tr('pfWhy')} ${saved.title}` }) : null;
      const go = canRun ? button(tr('pfRun'), 'secondary', () => ask(saved), { 'data-testid': 'proof-run', disabled: state.running, 'aria-label': `${tr('pfRun')}: ${saved.title}` }) : null;
      return h('div', { class: 'proof-cell' }, canRun ? proofPill(locale, saved) : null, h('div', { class: 'chips' }, why, go));
    },
  };
}
