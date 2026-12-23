import { generatePlaywright } from '@qa/codegen';
import { pagePath, runTest, type Locale, type RunResult, type StepRecord, type StepStatus, type TestCase } from '@qa/core';
import { buildTestCase, parse, type ParseResult } from '@qa/language';
import { DomDriver } from '@qa/runner-web';
import { IframeHost } from './host';
import { causeLabel, describeStep, noteText, reasonText, resultLabel, t, unsupportedText } from './i18n';
import { shopProfile } from './profiles/shop';
import { SAMPLES } from './samples';
import { h } from './ui';

type Tab = 'steps' | 'code' | 'evidence';

type Message =
  | { role: 'user'; text: string }
  | { role: 'understood'; test: TestCase }
  | { role: 'not-understood'; parsed: ParseResult }
  | { role: 'verdict'; test: TestCase; run: RunResult };

interface Current {
  test: TestCase;
  run: RunResult | null;
  liveAttempt: number;
  liveRecords: StepRecord[];
  activeIndex: number | null;
}

/** Lab state outlives a language switch; the DOM is rebuilt around it. */
const state = {
  messages: [] as Message[],
  current: null as Current | null,
  tab: 'steps' as Tab,
  selected: null as { attempt: number; stepId: string } | null,
  draft: '',
  running: false,
};

export const isRunning = (): boolean => state.running;

const TABS: Tab[] = ['steps', 'code', 'evidence'];
const STATUS_KEY = { ok: 'statusOk', 'check-failed': 'statusCheckFailed', 'not-found': 'statusNotFound', error: 'statusError' } as const satisfies Record<StepStatus, string>;

export interface LabOptions {
  locale: Locale;
  base: string;
  /** Called when a run starts or ends so the shell can lock language switching. */
  onBusy: (busy: boolean) => void;
}

export function createLab(options: LabOptions): HTMLElement {
  const { locale, base } = options;
  const tr = (key: Parameters<typeof t>[1], params?: Record<string, string | number>): string => t(locale, key, params);

  /* ---------- App under test ---------- */
  const frame = h('iframe', { title: tr('appFrameTitle'), src: base + pagePath(shopProfile, shopProfile.startPageId, locale), 'data-testid': 'app-frame' });
  const overlay = h('div', { class: 'target-ring', hidden: true, 'aria-hidden': 'true' });
  const addressBar = h('span', { class: 'address', dir: 'ltr' }, '');
  const liveStatus = h('span', { class: 'live-status', role: 'status', 'aria-live': 'polite', 'data-testid': 'live-status' }, tr('liveStatusIdle'));
  const host = new IframeHost(frame, base);

  const showAddress = (): void => {
    try {
      const loc = frame.contentWindow?.location;
      addressBar.textContent = loc ? `${loc.pathname.replace(base, '/')}${loc.search}${loc.hash}` : '';
    } catch {
      addressBar.textContent = '';
    }
  };
  frame.addEventListener('load', showAddress);

  const point = (element: HTMLElement | null): void => {
    showAddress();
    if (!element) {
      overlay.hidden = true;
      return;
    }
    const rect = element.getBoundingClientRect();
    overlay.style.top = `${rect.top - 3}px`;
    overlay.style.left = `${rect.left - 3}px`;
    overlay.style.width = `${rect.width + 6}px`;
    overlay.style.height = `${rect.height + 6}px`;
    overlay.hidden = false;
  };

  /* ---------- Conversation ---------- */
  const log = h('div', { class: 'chat-log', role: 'log', 'aria-live': 'polite', 'aria-label': tr('chatTitle'), tabindex: '0', 'data-testid': 'chat-log' });
  const input = h('textarea', { id: 'test-input', rows: '3', dir: 'auto', placeholder: tr('inputPlaceholder'), 'data-testid': 'test-input' });
  input.value = state.draft;
  input.addEventListener('input', () => {
    state.draft = input.value;
  });
  const runButton = h('button', { type: 'submit', class: 'primary', 'data-testid': 'run-button' }, tr('run'));

  const bubble = (who: 'user' | 'assistant', ...children: Array<Node | string | null>): HTMLElement =>
    h('article', { class: `bubble ${who}` }, h('h3', { class: 'who' }, who === 'user' ? tr('you') : tr('assistant')), ...children);

  const sampleChips = (): HTMLElement => {
    const chips = h('div', { class: 'chips' });
    for (const sample of SAMPLES.filter((s) => s.locale === locale)) {
      const chip = h('button', { type: 'button', class: 'chip', 'data-sample': sample.id }, sample.label);
      chip.addEventListener('click', () => {
        if (state.running) return;
        void run(sample.text);
      });
      chips.append(chip);
    }
    return chips;
  };

  const stepList = (test: TestCase): HTMLElement => {
    const list = h('ol', { class: 'mini-steps' });
    for (const step of test.steps) list.append(h('li', { dir: 'auto' }, describeStep(locale, step, step.kind === 'fill' && /pass|كلمة/i.test(step.target.name))));
    return list;
  };

  const verdictCard = (message: Extract<Message, { role: 'verdict' }>): HTMLElement => {
    const { run, test } = message;
    const verdict = run.verdict;
    const card = h('div', { class: `verdict ${verdict.result}`, 'data-testid': 'verdict', 'data-result': verdict.result, 'data-cause': verdict.cause ?? '' });
    card.append(
      h('div', { class: 'verdict-head' }, h('span', { class: 'label' }, tr('verdict')), h('strong', { class: `stamp ${verdict.result}` }, resultLabel(locale, verdict.result))),
      h('p', {}, reasonText(locale, verdict.reason)),
    );
    if (verdict.cause) card.append(h('p', { class: 'cause' }, h('span', { class: 'label' }, `${tr('cause')}: `), h('strong', {}, causeLabel(locale, verdict.cause))));
    if (verdict.failedStepId) {
      const record = run.attempts.find((a) => a.number === verdict.citedAttempt)?.steps.find((r) => r.stepId === verdict.failedStepId);
      if (record) card.append(h('p', { class: 'observed', dir: 'auto' }, noteText(locale, record.note)));
    }
    if (verdict.expectations.length > 0) {
      const list = h('ul', { class: 'expectations' });
      for (const expectation of verdict.expectations) {
        const step = test.steps.find((s) => s.id === expectation.stepId);
        const outcomeKey = expectation.outcome === 'met' ? 'expMet' : expectation.outcome === 'not-met' ? 'expNotMet' : 'expNotEvaluated';
        const item = h('li', {}, h('span', { class: `pill ${expectation.outcome === 'met' ? 'passed' : expectation.outcome === 'not-met' ? 'failed' : 'inconclusive'}` }, tr(outcomeKey)), ' ', h('span', { dir: 'auto' }, step ? describeStep(locale, step) : expectation.text), ' ');
        if (expectation.evidenceStepIds.length === 0) item.append(h('span', { class: 'muted' }, `(${tr('noEvidence')})`));
        for (const stepId of expectation.evidenceStepIds) {
          const number = test.steps.findIndex((s) => s.id === stepId) + 1;
          const cite = h('button', { type: 'button', class: 'cite' }, tr('citeSteps', { list: number }));
          cite.addEventListener('click', () => selectEvidence(expectation.attempt, stepId));
          item.append(cite, ' ');
        }
        list.append(item);
      }
      card.append(h('h4', {}, tr('expectations')), list);
    }
    card.append(h('p', { class: 'muted' }, verdict.attempts > 1 ? tr('attemptsTwo') : tr('attemptsOne')));
    if (verdict.result === 'passed' && state.current?.run === run) {
      const toCode = h('button', { type: 'button', class: 'secondary', 'data-testid': 'see-code' }, tr('seeCode'));
      toCode.addEventListener('click', () => setTab('code', true));
      card.append(toCode);
    }
    return card;
  };

  const renderChat = (): void => {
    const nodes: HTMLElement[] = [bubble('assistant', h('p', {}, tr('intro')), h('p', { class: 'muted' }, tr('introHow')), h('p', { class: 'label' }, tr('examples')), sampleChips())];
    for (const message of state.messages) {
      if (message.role === 'user') nodes.push(bubble('user', h('p', { dir: 'auto' }, message.text)));
      else if (message.role === 'understood') nodes.push(bubble('assistant', h('p', {}, tr('understood', { n: message.test.steps.length })), stepList(message.test), h('p', { class: 'muted' }, tr('offline'))));
      else if (message.role === 'verdict') nodes.push(bubble('assistant', verdictCard(message)));
      else {
        const box = bubble('assistant', h('p', { 'data-testid': 'not-understood' }, h('strong', {}, tr('notUnderstoodTitle'))));
        for (const clause of message.parsed.clauses) {
          if (clause.ok) continue;
          box.append(h('p', { dir: 'auto' }, h('span', { class: 'label' }, `${tr('notUnderstoodClause')} `), h('q', {}, clause.source)), h('p', {}, unsupportedText(locale, clause.reason, clause.detail)));
          if (clause.suggestions.length > 0) {
            const chips = h('div', { class: 'chips' });
            for (const suggestion of clause.suggestions) {
              const chip = h('button', { type: 'button', class: 'chip', dir: 'auto', title: tr('useThis') }, suggestion);
              chip.addEventListener('click', () => {
                input.value = suggestion;
                state.draft = suggestion;
                input.focus();
              });
              chips.append(chip);
            }
            box.append(h('p', { class: 'label' }, tr('closest')), chips);
          }
        }
        box.append(h('p', { class: 'muted' }, tr('offline')));
        nodes.push(box);
      }
    }
    log.replaceChildren(...nodes);
    log.scrollTop = log.scrollHeight;
  };

  /* ---------- Tabs ---------- */
  const tabButtons = new Map<Tab, HTMLButtonElement>();
  const panel = h('div', { class: 'tab-panel', role: 'tabpanel', id: 'tab-panel', tabindex: '0' });
  const tabList = h('div', { class: 'tabs', role: 'tablist', 'aria-label': tr('tabsLabel') });
  const TAB_LABEL = { steps: 'tabSteps', code: 'tabCode', evidence: 'tabEvidence' } as const;
  for (const tab of TABS) {
    const button = h('button', { type: 'button', role: 'tab', id: `tab-${tab}`, 'aria-controls': 'tab-panel', 'data-testid': `tab-${tab}` }, tr(TAB_LABEL[tab]));
    button.addEventListener('click', () => setTab(tab, false));
    button.addEventListener('keydown', (event) => {
      const dir = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (dir === 0) return;
      event.preventDefault();
      const step = locale === 'ar' ? -dir : dir;
      const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length] ?? 'steps';
      setTab(next, true);
    });
    tabButtons.set(tab, button);
    tabList.append(button);
  }

  function setTab(tab: Tab, focus: boolean): void {
    state.tab = tab;
    renderTabs();
    if (focus) tabButtons.get(tab)?.focus();
  }

  function selectEvidence(attempt: number, stepId: string): void {
    state.selected = { attempt, stepId };
    setTab('evidence', true);
  }

  const stepsPanel = (): HTMLElement => {
    const current = state.current;
    if (!current) return h('p', { class: 'state' }, tr('stepsEmpty'));
    const attemptNumber = current.run ? current.run.verdict.citedAttempt : current.liveAttempt;
    const records = current.run ? (current.run.attempts.find((a) => a.number === attemptNumber)?.steps ?? []) : current.liveRecords;
    const list = h('ol', { class: 'timeline', 'data-testid': 'timeline' });
    for (const [index, step] of current.test.steps.entries()) {
      const record = records.find((r) => r.stepId === step.id);
      const running = !current.run && current.activeIndex === index && !record;
      const statusClass = record ? record.status : running ? 'running' : current.run ? 'skipped' : 'pending';
      const statusText = record ? tr(STATUS_KEY[record.status]) : running ? tr('statusRunning') : current.run ? tr('statusSkipped') : tr('statusPending');
      const item = h(
        'li',
        { class: `step ${statusClass}`, 'data-status': statusClass },
        h('div', { class: 'step-main' }, h('span', { class: 'step-title', dir: 'auto' }, describeStep(locale, step, record?.note.code === 'filled-secret')), h('span', { class: `pill ${statusClass}` }, statusText)),
      );
      if (record) {
        item.append(h('p', { class: 'step-note', dir: 'auto' }, noteText(locale, record.note), ' · ', tr('ms', { n: record.durationMs })));
        const view = h('button', { type: 'button', class: 'cite' }, tr('viewEvidence'));
        view.addEventListener('click', () => selectEvidence(attemptNumber, step.id));
        item.append(view);
      }
      list.append(item);
    }
    return h('div', {}, h('p', { class: 'muted' }, tr('liveAttempt', { n: attemptNumber })), list);
  };

  const codePanel = (): HTMLElement => {
    const current = state.current;
    if (!current?.run) return h('p', { class: 'state' }, tr('codeEmpty'));
    if (current.run.verdict.result !== 'passed') return h('p', { class: 'state', 'data-testid': 'code-unavailable' }, tr('codeNotPassed'));
    const generated = generatePlaywright(current.test, current.run);
    const copy = h('button', { type: 'button', class: 'secondary' }, tr('copy'));
    copy.addEventListener('click', () => {
      void navigator.clipboard?.writeText(generated.code).then(() => {
        copy.textContent = tr('copied');
        window.setTimeout(() => (copy.textContent = tr('copy')), 1500);
      });
    });
    const download = h('button', { type: 'button', class: 'secondary' }, tr('download'));
    download.addEventListener('click', () => {
      const url = URL.createObjectURL(new Blob([generated.code], { type: 'text/plain' }));
      const link = h('a', { href: url, download: generated.fileName });
      link.click();
      URL.revokeObjectURL(url);
    });
    return h(
      'div',
      {},
      h('div', { class: 'code-head' }, h('strong', {}, tr('codeTitle')), h('span', { class: 'address', dir: 'ltr' }, generated.fileName), copy, download),
      h('pre', { class: 'code', dir: 'ltr', tabindex: '0', 'data-testid': 'generated-code', 'data-file': generated.fileName }, h('code', {}, generated.code)),
    );
  };

  const evidencePanel = (): HTMLElement => {
    const current = state.current;
    const selected = state.selected;
    const attempt = current?.run?.attempts.find((a) => a.number === selected?.attempt);
    const record = attempt?.steps.find((r) => r.stepId === selected?.stepId);
    const step = current?.test.steps.find((s) => s.id === selected?.stepId);
    if (!current || !record || !step || !attempt) return h('p', { class: 'state' }, tr('evidenceEmpty'));
    const box = h('div', { class: 'evidence', 'data-testid': 'evidence' });
    box.append(
      h('h3', {}, tr('evidenceFor', { n: record.index + 1 })),
      h('p', { dir: 'auto' }, h('span', { class: `pill ${record.status}` }, tr(STATUS_KEY[record.status])), ' ', noteText(locale, record.note)),
      h(
        'dl',
        { class: 'meta' },
        h('div', {}, h('dt', {}, tr('evAttempt')), h('dd', {}, String(attempt.number))),
        h('div', {}, h('dt', {}, tr('evUrl')), h('dd', { dir: 'ltr' }, record.evidence.url.replace(base, '/'))),
        h('div', {}, h('dt', {}, tr('evTime')), h('dd', { dir: 'ltr' }, new Date(record.evidence.takenAt).toISOString())),
        h('div', {}, h('dt', {}, tr('evDuration')), h('dd', {}, tr('ms', { n: record.durationMs }))),
        record.locator ? h('div', {}, h('dt', {}, tr('evFound')), h('dd', { dir: 'ltr' }, JSON.stringify(record.locator))) : null,
      ),
    );
    if (record.evidence.html) {
      // sandbox="" = no scripts, no same-origin access: the snapshot is inert data.
      const shot = h('iframe', { class: 'snapshot', sandbox: '', title: tr('evSnapshot'), 'data-testid': 'snapshot' });
      shot.srcdoc = record.evidence.html;
      box.append(h('h4', {}, tr('evSnapshot')), shot);
    } else {
      box.append(h('p', { class: 'muted' }, tr('evSnapshotNone')));
    }
    box.append(h('details', {}, h('summary', {}, tr('evText')), h('p', { class: 'recorded-text', dir: 'auto' }, record.evidence.visibleText)), h('p', { class: 'muted' }, tr('evNote')));
    return box;
  };

  function renderTabs(): void {
    for (const [tab, button] of tabButtons) {
      const active = tab === state.tab;
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    }
    panel.setAttribute('aria-labelledby', `tab-${state.tab}`);
    panel.replaceChildren(state.tab === 'steps' ? stepsPanel() : state.tab === 'code' ? codePanel() : evidencePanel());
  }

  /* ---------- Running ---------- */
  const setBusy = (busy: boolean): void => {
    state.running = busy;
    runButton.disabled = busy;
    runButton.textContent = busy ? tr('running') : tr('run');
    options.onBusy(busy);
  };

  async function run(text: string): Promise<void> {
    const source = text.trim();
    if (!source || state.running) return;
    state.messages.push({ role: 'user', text: source });
    const parsed = parse(source, shopProfile);
    const test = buildTestCase(source, parsed, shopProfile);
    if (!test) {
      state.messages.push({ role: 'not-understood', parsed });
      renderChat();
      return;
    }
    input.value = '';
    state.draft = '';
    state.messages.push({ role: 'understood', test });
    const current: Current = { test, run: null, liveAttempt: 1, liveRecords: [], activeIndex: null };
    state.current = current;
    state.selected = null;
    state.tab = 'steps';
    setBusy(true);
    renderChat();
    renderTabs();
    const driver = new DomDriver(host, { onTarget: point });
    try {
      const result = await runTest(test, driver, {
        stepDelayMs: 280,
        onEvent: (event) => {
          if (event.type === 'attempt-start') {
            current.liveAttempt = event.attempt;
            current.liveRecords = [];
            current.activeIndex = null;
          } else if (event.type === 'step-start') {
            current.activeIndex = event.index;
            liveStatus.textContent = `${tr('liveAttempt', { n: event.attempt })} · ${tr('stepN', { n: event.index + 1 })}: ${describeStep(locale, event.step)}`;
          } else if (event.type === 'step-end') {
            current.liveRecords.push(event.record);
          }
          if (state.tab === 'steps') renderTabs();
        },
      });
      current.run = result;
      state.messages.push({ role: 'verdict', test, run: result });
      const cited = result.attempts.find((a) => a.number === result.verdict.citedAttempt);
      const focusStep = result.verdict.failedStepId ?? cited?.steps.at(-1)?.stepId;
      if (focusStep) state.selected = { attempt: result.verdict.citedAttempt, stepId: focusStep };
      liveStatus.textContent = `${tr('verdict')}: ${resultLabel(locale, result.verdict.result)}`;
    } finally {
      overlay.hidden = true;
      setBusy(false);
      renderChat();
      renderTabs();
    }
  }

  const form = h(
    'form',
    { class: 'composer' },
    h('label', { for: 'test-input' }, tr('inputLabel')),
    input,
    h('div', { class: 'composer-row' }, h('span', { class: 'muted' }, tr('inputHint')), runButton),
  );
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void run(input.value);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void run(input.value);
    }
  });

  renderChat();
  renderTabs();

  return h(
    'section',
    { class: 'lab', id: 'lab', 'aria-label': tr('navLab') },
    h('p', { class: 'honest', 'data-testid': 'honest-note' }, tr('honest')),
    h(
      'div',
      { class: 'lab-grid' },
      h('div', { class: 'pane chat' }, h('h2', {}, tr('chatTitle')), log, form),
      h(
        'div',
        { class: 'pane stage' },
        h('div', { class: 'stage-head' }, h('h2', {}, tr('appTitle')), liveStatus),
        h('div', { class: 'browser' }, h('div', { class: 'browser-bar' }, h('span', { class: 'dots', 'aria-hidden': 'true' }), addressBar), h('div', { class: 'frame-wrap' }, frame, overlay)),
        tabList,
        panel,
      ),
    ),
  );
}
