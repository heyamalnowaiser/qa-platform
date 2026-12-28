import { diffLines, DUMMY_SECRET, exportable, failureIssue, issueOf, keptValues, linesHideValue, planLines, questionText, restoreSteps, sayStep, sealSecrets, secretByName, secretSteps, siteFindingIssue, stepsFromCode, stepsFromPlan, tellStep, veilText, withSteps, type About, type DiffLine, type Problem } from '@qa/authoring';
import { generatePlaywright, parsePlaywright } from '@qa/codegen';
import { pagePath, runTest, type AppProfile, type Locale, type RunResult, type Step, type StepRecord, type StepStatus, type TestCase } from '@qa/core';
import { DEFAULT_LIMITS, explore, type ExploreOptions } from '@qa/explorer';
import { buildTestCase, closestChoices, saysNot, stepSignature, testFromSteps, understand, type Choice, type ChoiceKind, type DraftStep, type Part, type QuestionOption, type Understanding } from '@qa/language';
import { lookFor } from '@qa/situations';
import { DomDriver, HealingDriver, type Heal, type HealStop } from '@qa/runner-web';
import { scenariosFor as scenariosForTopic, type Scenario, type ScenarioCategory } from '@qa/scenarios';
import { createBuilder, type BuilderKind } from './builder';
import { IframeHost } from './host';
import { causeLabel, noteText, reasonText, resultLabel, scenarioTypeReason, scenarioWhy, t, type StringKey } from './i18n';
import { isLocal, localApi, LocalError } from './local';
import { CLINIC_SAMPLES, SAMPLES } from './samples';
import { allProfiles, allProjects, closeProject, currentProfile, currentProject, demoVariant, lexiconFor, mapFor, onThisVariant, openProject, rememberExploration, rememberSite, scenariosFor, selectProfile, workspace } from './session';
import { downloadBug, copyBug } from './exports';
import { picturesView } from './pictures';
import { stepsMark } from '@qa/proof';
import { createBugReader, resetBugReader } from './from-bug';
import { healReview } from './heals';
import { sentenceLocale } from './sentence';
import { h } from './ui';
import { beginWork, endWork, refused } from './work';
import { bugAnswerLabel, bugAnswerWhy, BUG_TONE, engineMessage } from '@qa/reports';
import { codeWithoutSecrets, savedBugAnswer, standingOf, type BugAnswer, type Issue, type Severity } from './workspace';

type Tab = 'scenarios' | 'steps' | 'code' | 'evidence' | 'issues';
type Params = Record<string, string | number>;

/** One "this is what I understood" card and the answers the user gave on it. */
interface Card {
  u: Understanding;
  confirmed: boolean;
  /** true: use the proposed expected result. false: just show what happens. */
  assume?: boolean;
  /** Closed: it ran, was replaced by a clearer one, or the user said no. */
  done: boolean;
  declined?: boolean;
}

interface VerdictMessage {
  role: 'verdict';
  test: TestCase;
  run: RunResult;
  /** The user asked for a judgement in words like "clear". */
  vague: boolean;
  judged?: 'accepted' | 'rejected';
  issue?: Issue;
  /** For a test made from a bug report: what this run says about the bug. */
  bug?: BugAnswer;
}

interface HealMessage {
  role: 'heal';
  /** The same repairs in the list of the saved work. */
  records: string[];
  test: TestCase;
  heals: Heal[];
  /** Steps left alone because nothing on the screen was clearly the same control. */
  stops: HealStop[];
  run: RunResult | null;
  state: 'open' | 'accepted' | 'rejected';
}

type Message =
  | { role: 'user'; text: string }
  | { role: 'card'; card: Card }
  | { role: 'goal'; topic: string; scenarios: Scenario[]; total: number }
  | VerdictMessage
  | HealMessage
  | { role: 'info'; key: StringKey; params?: Params }
  | { role: 'explore-ask'; done: boolean }
  | { role: 'explore-done'; actions: number; states: number; truncated: boolean; findings: number; kept: boolean }
  | { role: 'bug-form'; done: boolean }
  | { role: 'site-done'; pages: string[]; buttonNames: string[]; fieldNames: string[]; buttons: number; links: number; fields: number; scenarios: number; findings: number; raw: number; stop: 'done' | 'limit' | 'stopped' | 'bot-check'; skipped: number; kept: boolean }
  | { role: 'problem'; text: string }
  /** A test that needs a value which is never saved: asked for before the run, every time. */
  | { role: 'secret-ask'; test: TestCase; vague: boolean; done: boolean };

interface Proposal {
  kind: 'steps' | 'code';
  diff: DiffLine[];
  next: TestCase;
}

interface Current {
  test: TestCase;
  run: RunResult | null;
  liveAttempt: number;
  liveRecords: StepRecord[];
  activeIndex: number | null;
  /** What is in the code box when the user has edited it. */
  codeDraft?: string;
  /** Edited code that could not be converted; kept as the user wrote it. */
  customCode?: string;
  planDraft?: string;
  proposal?: Proposal;
  problems?: { kind: 'steps' | 'code'; items: Problem[] };
}

/** Lab state outlives a language switch; the DOM is rebuilt around it. */
const state = {
  messages: [] as Message[],
  current: null as Current | null,
  tab: 'steps' as Tab,
  selected: null as { attempt: number; stepId: string } | null,
  draft: '',
  running: false,
  /** Ends the run in hand; set while one can be stopped. */
  stop: null as (() => void) | null,
  /** The user stopped a run: the rest of its list does not start either. */
  halted: false,
  /** A list of tests is being run, and more of them may follow the one in hand. */
  list: false,
  exploring: null as { actions: number; states: number; last: string; stop: boolean } | null,
  category: 'all' as ScenarioCategory | 'all',
  showRejected: false,
  playing: false,
  /** How the next test is made: written as a sentence, or picked from lists without typing. */
  mode: 'write' as 'write' | 'pick' | 'bug',
  /** Steps the user allowed on screen to send data to a real site, per test. Kept for this visit only: a new visit asks again. */
  approved: new Map<string, Set<string>>(),
  /** Values the user typed for "ask every run" steps, per test and step. In memory for this visit only; never saved, never shown. */
  secrets: new Map<string, Map<string, string>>(),
  /** Secret values seen in a sentence before its test exists. Memory only; used to keep them off the screen. */
  veiled: new Set<string>(),
  /** The last picture of a real site under test, and its address. */
  shot: null as { src: string; address: string } | null,
};

/** Forgets the conversation and the run in hand: called when another app or website is chosen. */
export function resetLab(): void {
  state.messages = [];
  state.current = null;
  state.selected = null;
  state.exploring = null;
  state.shot = null;
  state.tab = 'steps';
  state.secrets.clear();
  state.veiled.clear();
  resetBugReader();
}

/** Lets other pages (Library, Home) start work in the Lab. Set each time the Lab is built. */
export const labApi: { runTests: (tests: TestCase[]) => Promise<void>; submit: (text: string) => Promise<void>; showIssues: () => void } = {
  runTests: async () => undefined,
  submit: async () => undefined,
  showIssues: () => undefined,
};

const TABS: Tab[] = ['scenarios', 'steps', 'code', 'evidence', 'issues'];
/** How long exploring waits for a press to show a reaction. A test waits much longer (see CONFIRM_MS); exploring presses many things that rightly do nothing. */
const EXPLORE_CONFIRM_MS = 800;
const STATUS_KEY = { ok: 'statusOk', 'check-failed': 'statusCheckFailed', 'not-found': 'statusNotFound', error: 'statusError', unconfirmed: 'statusUnconfirmed', held: 'statusHeld', unsupported: 'statusUnsupported' } as const satisfies Record<StepStatus, string>;
const CATEGORY_KEY = { happy: 'catHappy', negative: 'catNegative', edge: 'catEdge', validation: 'catValidation', permission: 'catPermission', interruption: 'catInterruption' } as const satisfies Record<ScenarioCategory, StringKey>;
const TYPE_KEY = { manual: 'typeManual', automation: 'typeAutomation', 'first-manual': 'typeFirstManual' } as const;
const PRIORITY_KEY = { high: 'prioHigh', medium: 'prioMedium', low: 'prioLow' } as const;
const KIND_KEY = { button: 'kindButton', field: 'kindField', text: 'kindText', label: 'kindLabel', page: 'kindPage' } as const;
const ISSUE_KIND_KEY = { 'failed-check': 'isKindCheck', finding: 'isKindFinding', judgement: 'isKindJudgement', manual: 'isKindManual', 'page-check': 'isKindPage', report: 'isKindReport' } as const;

function shortHash(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

const progressOf = (p: { actions: number; states: number; last: string }): Params => ({ actions: p.actions, states: p.states, last: p.last });
const stepsKey = (steps: ReadonlyArray<DraftStep | Step>): string => steps.map((s) => stepSignature(s)).join('>');
/** How long a stopped browser of the local engine may take to say what it has; then nobody waits for it any more. */
const STOP_GRACE_MS = 1500;
/** Exploring still hands over the pages it has read. */
const EXPLORE_GRACE_MS = 5000;
/** Set when a website was just added: the Lab that is built next explores it straight away, this many pages. */
let pendingExplore = 0;

export interface LabOptions {
  locale: Locale;
  base: string;
  /** Called when a run starts or ends so the shell can lock language switching. */
  onBusy: (busy: boolean) => void;
}

export function createLab(options: LabOptions): HTMLElement {
  const { locale, base } = options;
  const tr = (key: StringKey, params?: Params): string => t(locale, key, params);
  let profile: AppProfile = currentProfile();
  /** Set when the app under test is a real website (local app only); the demo apps run inside this page instead. */
  const site = currentProject();
  const context = (written: Locale = locale): Parameters<typeof understand>[1] => {
    const lexicon = lexiconFor(profile, written);
    return { profile, locale: written, glossary: workspace.value.glossary, ...(lexicon ? { lexicon } : {}) };
  };
  /** The demo apps exist in both languages, and the words of a sentence are the words of one of them. A website has one language of its own. */
  const writtenIn = (text: string): Locale => (site ? locale : sentenceLocale(text, locale));
  /** In either language: a test may be written in the other one. */
  const isSecret = (field: string): boolean => (['en', 'ar'] as const).some((one) => secretByName(lexiconFor(profile, one))(field));
  /** Read at each use: the app under test can change while the Lab is open. */
  const about = (): About => ({ profile, isSecret });
  const say = (step: Step | DraftStep, forLocale: Locale = locale): string => sayStep(profile, forLocale, { id: '', ...step } as Step, step.kind === 'fill' && (step.secret !== undefined || isSecret(step.target.name)));
  const kept = (test: TestCase, run?: RunResult | null): string[] => keptValues(about(), test, run);
  const tell = (test: TestCase, step: Step, run?: RunResult | null): string => tellStep(about(), test, step, run);
  const codeOf = (test: TestCase, run?: RunResult | null, passing?: RunResult): ReturnType<typeof generatePlaywright> => generatePlaywright(exportable(test, kept(test, run)), passing);
  const report = (test: TestCase, run: RunResult | null, issue: Pick<Issue, 'fingerprint' | 'kind' | 'what' | 'evidence' | 'expected' | 'address'>, steps: Step[] = test.steps): Issue => workspace.reportIssue(issueOf(about(), test, run, issue, steps, workspace.test(test.id)));
  /** The steps of a test whose value is asked for at every run and has not been typed in this visit. */
  const missingSecrets = (test: TestCase): Step[] => test.steps.filter((step) => step.kind === 'fill' && step.secret === 'ask' && !state.secrets.get(test.id)?.has(step.id));

  /* ---------- App under test ---------- */
  const frame = h('iframe', { title: tr('appFrameTitle'), src: site ? 'about:blank' : base + pagePath(profile, profile.startPageId, locale), 'data-testid': 'app-frame', hidden: !!site });
  // A real website is driven in a separate browser by the local engine; what that browser shows arrives here as pictures.
  const shot = h('img', { class: 'site-shot', alt: tr('siteShotAlt'), 'data-testid': 'site-shot', hidden: true });
  const shotEmpty = h('p', { class: 'state', 'data-testid': 'site-shot-none', hidden: !site }, tr('siteShotNone'));
  const showShot = (src: string | undefined, address: string): void => {
    if (!site || !src) return;
    state.shot = { src, address };
    shot.src = src;
    shot.hidden = false;
    shotEmpty.hidden = true;
    addressBar.textContent = address;
  };
  const overlay = h('div', { class: 'target-ring', hidden: true, 'aria-hidden': 'true' });
  const addressBar = h('span', { class: 'address', dir: 'ltr' }, '');
  const liveStatus = h('span', { class: 'live-status', role: 'status', 'aria-live': 'polite', 'data-testid': 'live-status' }, tr('liveStatusIdle'));
  const host = new IframeHost(frame, base);

  const showAddress = (): void => {
    if (site) return;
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
  /** Beside the box, whichever way the test was made or started. */
  const stopButton = h('button', { type: 'button', class: 'secondary', hidden: true, 'data-testid': 'lab-stop' }, tr('labStop'));
  stopButton.addEventListener('click', () => state.stop?.());
  const runButton = h('button', { type: 'submit', class: 'primary', 'data-testid': 'run-button' }, tr('run'));

  const bubble = (who: 'user' | 'assistant', ...children: Array<Node | string | null>): HTMLElement =>
    h('article', { class: `bubble ${who}` }, h('h3', { class: 'who' }, who === 'user' ? tr('you') : tr('assistant')), ...children);

  const button = (label: string, cls: string, onClick: () => void, attrs: Record<string, string> = {}): HTMLButtonElement => {
    const node = h('button', { type: 'button', class: cls, ...attrs }, label);
    node.addEventListener('click', () => {
      if (refused()) return;
      onClick();
    });
    return node;
  };

  const sampleChips = (): HTMLElement => {
    const chips = h('div', { class: 'chips' });
    if (site) return chips;
    for (const sample of (profile.id === 'mawid' ? CLINIC_SAMPLES : SAMPLES).filter((s) => s.locale === locale)) chips.append(button(sample.label, 'chip', () => void submit(sample.text), { 'data-sample': sample.id }));
    return chips;
  };

  const flowName = (id: string): string => profile.macros.find((m) => m.id === id)?.phrases[locale][0]?.text.replace(/\s*\{n\}\s*/, ' ') ?? id;

  const partBlock = (part: Extract<Part, { status: 'ok' }>): HTMLElement => {
    const list = h('ol', { class: 'mini-steps' });
    for (const step of part.steps) list.append(h('li', { dir: 'auto' }, say(step)));
    const box = h('div', { class: 'part' }, h('p', { class: 'part-said', dir: 'auto' }, h('q', {}, part.source)), list);
    for (const match of part.matches.filter((m) => m.how !== 'exact')) {
      const inferredPage = match.how === 'inferred' && match.kind === 'page';
      box.append(h('p', { class: `match ${match.how}`, dir: 'auto' }, inferredPage ? tr('inferredOpen', { said: match.said, matched: match.matched }) : tr('understoodMatch', { said: match.said, kind: tr(KIND_KEY[match.kind]), matched: match.matched })));
    }
    const note = (text: string): void => {
      box.append(h('p', { class: 'match inferred', dir: 'auto', 'data-testid': 'part-note' }, text));
    };
    if (part.reach) note(tr('noteReach', { name: part.reach }));
    else if (part.guess && !part.skips) note(tr('noteGuess'));
    if (part.absorbed) note(tr('noteSame'));
    if (part.skips) note(tr('noteSkips', { flow: flowName(part.skips) }));
    if (part.times) note(tr('noteTimes', { n: String(part.times) }));
    if (part.intent === 'works' || part.expects === 'works') note(tr('noteExpectWorks'));
    else if (part.intent === 'refused' || part.expects === 'refused') note(tr('noteExpectRefused'));
    else if (part.intent === 'look') note(tr('noteLook'));
    return box;
  };

  const optionLabel = (option: QuestionOption): string => (option.glossary?.kind === 'ignore' ? `${tr('glKindIgnore')}: ${option.label}` : option.label);

  /** Never a dead end: the real things closest to the unclear words, each one a click away from a step. */
  const CHOICE_KINDS: Partial<Record<string, ChoiceKind[]>> = { 'which-button': ['button'], 'which-field': ['field'], 'which-text': ['text'], 'which-label': ['text'], 'which-page': ['page'] };
  const CHOICE_STEP: Record<ChoiceKind, BuilderKind> = { button: 'click', field: 'fill', page: 'open', text: 'see' };
  const closestBox = (card: Card, asked: Extract<Part, { status: 'question' }>): HTMLElement | null => {
    const written = card.u.locale;
    const lexicon = lexiconFor(profile, written);
    if (!lexicon) return null;
    // "The cart is not empty": only a text can be said to be absent, and picking one must not turn the sentence round.
    const absent = saysNot(asked.source);
    const kinds = absent ? (['text'] as ChoiceKind[]) : CHOICE_KINDS[asked.question.code];
    if (absent && !(CHOICE_KINDS[asked.question.code] ?? ['text']).includes('text')) return null;
    const found = closestChoices(asked.question.term || asked.source, { profile, lexicon, locale: written, ...(kinds ? { kinds } : {}) }).filter((choice) => written === locale || choice.kind !== 'field');
    if (found.length === 0) return null;
    const chips = h('div', { class: 'chips', 'data-testid': 'closest' });
    const pick = (choice: Choice) => (): void => {
      // The lists of the builder are in the language of the interface. A sentence in the other one is completed in its own words.
      if (written !== locale) {
        const step: DraftStep = choice.kind === 'button' ? { kind: 'click', source: '', target: { name: choice.name } } : choice.kind === 'page' ? { kind: 'open', source: '', pageId: choice.pageId ?? '', path: '' } : { kind: absent ? 'expectHidden' : 'expectVisible', source: '', text: choice.name };
        return answer(card, asked, { label: choice.name, rewritePart: say(step, written) });
      }
      card.done = true;
      // What was understood is kept as steps; the choice is offered as the next step, ready to add.
      const kept = card.u.parts.flatMap((part) => (part.status === 'ok' ? part.steps : []));
      state.mode = 'pick';
      renderComposer();
      builder.load(kept, { kind: absent ? 'nosee' : CHOICE_STEP[choice.kind], name: choice.pageId ?? choice.name });
      renderChat();
      builder.element.scrollIntoView({ block: 'nearest' });
    };
    for (const choice of found) chips.append(button(`${tr(KIND_KEY[choice.kind])} "${choice.name.length > 50 ? `${choice.name.slice(0, 47)}...` : choice.name}"`, 'chip', pick(choice), { dir: 'auto', 'data-choice': choice.kind }));
    return h('div', {}, h('p', { class: 'label' }, tr(found.some((choice) => choice.score > 0) ? 'closestTitle' : 'closestNone')), chips);
  };

  const cardView = (card: Card): HTMLElement => {
    const { u } = card;
    if (u.kind === 'empty') return bubble('assistant', h('p', { 'data-testid': 'not-understood' }, tr('emptyInput')));
    const box = bubble('assistant');
    box.setAttribute('data-testid', 'understanding');
    box.setAttribute('data-ready', String(u.ready));
    const ok = u.parts.filter((p): p is Extract<Part, { status: 'ok' }> => p.status === 'ok');
    const asked = u.parts.find((p): p is Extract<Part, { status: 'question' }> => p.status === 'question');
    if (u.locale !== locale && !site) box.append(h('p', { class: 'match inferred', 'data-testid': 'sentence-language' }, tr('sentenceIn')));
    if (ok.length > 0) box.append(h('p', {}, h('strong', {}, asked ? tr('keptParts') : tr('understoodTitle'))), ...ok.map(partBlock));
    if (u.skipped?.length) box.append(h('p', { class: 'match inferred', dir: 'auto', 'data-testid': 'skipped-note' }, tr('noteSkipped', { flows: u.skipped.map(flowName).join(locale === 'ar' ? '، ' : ', ') })));
    if (asked) {
      const q = asked.question;
      box.append(h('p', { 'data-testid': 'question' }, h('strong', {}, tr('askPart')), ' ', h('q', { dir: 'auto' }, asked.source)), h('p', { dir: 'auto' }, questionText(locale, q.code, q.term || asked.source, q.detail)));
      if (!card.done) {
        const chips = h('div', { class: 'chips' });
        for (const option of q.options) chips.append(button(optionLabel(option), 'chip', () => answer(card, asked, option), { dir: 'auto', 'data-option': option.label }));
        box.append(chips, closestBox(card, asked) ?? '', h('p', { class: 'muted' }, `${tr('askOr')} ${tr('nothingRun')}`));
      }
      box.append(h('p', { class: 'muted' }, tr('offline')));
      return box;
    }
    if (u.needsConfirm) {
      box.append(h('p', { 'data-testid': 'confirm-guess' }, tr('confirmGuess')));
      if (!card.done && !card.confirmed) {
        box.append(
          h(
            'div',
            { class: 'chips' },
            button(tr('confirmYes'), 'secondary', () => {
              card.confirmed = true;
              advance(card);
            }),
            button(tr('confirmNo'), 'ghost', () => {
              card.done = true;
              card.declined = true;
              renderChat();
            }),
          ),
        );
      }
      if (card.declined) box.append(h('p', { class: 'muted' }, tr('confirmNoHint')));
    }
    if (u.assumption && (!u.needsConfirm || card.confirmed)) {
      const list = h('ul', { class: 'mini-steps' });
      for (const step of u.assumption.steps) list.append(h('li', { dir: 'auto' }, say(step)));
      box.append(h('p', { 'data-testid': 'assumption' }, h('span', { class: 'tag' }, tr('assumeTag')), ' ', tr(u.assumption.stated ? 'assumeStated' : 'assumeTitle'), ' ', h('strong', {}, tr(u.assumption.kind === 'refused' ? 'assumeRefused' : 'assumeWorked'))), list);
      if (!card.done && card.assume === undefined) {
        const choose = (value: boolean) => (): void => {
          card.assume = value;
          advance(card);
        };
        box.append(h('div', { class: 'chips' }, button(tr('assumeConfirm'), 'secondary', choose(true), { 'data-testid': 'assume-confirm' }), button(tr('assumeSkip'), 'ghost', choose(false), { 'data-testid': 'assume-skip' })));
      }
    }
    box.append(h('p', { class: 'muted' }, tr('offline')));
    return box;
  };

  const scenarioLine = (scenario: Scenario): HTMLElement => {
    const row = h('li', { class: 'goal-item' }, h('span', { class: 'tag' }, tr(CATEGORY_KEY[scenario.category])), h('span', { dir: 'auto' }, scenario.sentence));
    if (scenario.runnable) row.append(button(tr('scRun'), 'secondary', () => runScenario(scenario), { 'data-scenario': scenario.id }));
    return row;
  };

  const observedOf = (run: RunResult): string[] => {
    const cited = run.attempts.find((a) => a.number === run.verdict.citedAttempt);
    return [...new Set((cited?.steps ?? []).flatMap((r) => r.observed ?? []))];
  };

  const verdictCard = (message: VerdictMessage): HTMLElement => {
    const { run, test } = message;
    const verdict = run.verdict;
    const card = h('div', { class: `verdict ${verdict.result}`, 'data-testid': 'verdict', 'data-result': verdict.result, 'data-cause': verdict.cause ?? '', 'data-reason': verdict.reason, ...(message.bug ? { 'data-bug': message.bug } : {}) });
    // A test made from a bug report answers another question first: is the bug there? A pass that never saw it carries no green stamp.
    const { bug } = message;
    card.append(
      h('div', { class: 'verdict-head' }, h('span', { class: 'label' }, tr('verdict')), h('strong', { class: `stamp ${bug ? BUG_TONE[bug] : verdict.result}` }, bug ? bugAnswerLabel(locale, bug) : resultLabel(locale, verdict.result))),
      ...(bug ? [h('p', { 'data-testid': 'bug-answer' }, bugAnswerWhy(locale, bug)), h('p', { class: 'muted' }, `${resultLabel(locale, verdict.result)}: ${reasonText(locale, verdict.reason)}`)] : [h('p', {}, reasonText(locale, verdict.reason))]),
      bug === 'reproduced' && !site ? h('p', {}, h('a', { href: `?app=${profile.id}&bugs=none#/library`, 'data-testid': 'bug-try-fixed' }, tr('bgTryFixed'))) : '',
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
        const item = h('li', {}, h('span', { class: `pill ${expectation.outcome === 'met' ? 'passed' : expectation.outcome === 'not-met' ? 'failed' : 'inconclusive'}` }, tr(outcomeKey)), ' ', h('span', { dir: 'auto' }, step ? tell(test, step, run) : expectation.text), ' ');
        // The check held, but its text was on the screen before the press: said next to it, never hidden behind the green pill.
        if (expectation.weak) item.append(h('span', { class: 'tag weak', 'data-testid': 'weak-check' }, tr('weakCheck')), ' ', h('span', { class: 'muted' }, tr('weakCheckWhy')), ' ');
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
    if (verdict.reason === 'needs-judgement') card.append(judgement(message));
    if (verdict.reason === 'needs-approval' && verdict.failedStepId && state.current?.run === run) {
      // Data that was sent late is held at a later step; the one to approve is the step that caused it.
      const stepId = run.attempts.find((a) => a.number === verdict.citedAttempt)?.steps.find((r) => r.stepId === verdict.failedStepId)?.note.params.step ?? verdict.failedStepId;
      const held = test.steps.find((s) => s.id === stepId);
      const allow = button(
        tr('approveRun'),
        'secondary',
        () => {
          state.approved.set(test.id, (state.approved.get(test.id) ?? new Set<string>()).add(stepId));
          void runTestCase(test, message.vague);
        },
        { 'data-testid': 'approve-step' },
      );
      card.append(h('div', { class: 'approve', 'data-testid': 'approval' }, h('p', {}, h('strong', {}, tr('approveTitle')), ' ', h('span', { dir: 'auto' }, held ? tell(test, held, run) : '')), h('p', { class: 'muted' }, tr('approveHint')), h('div', { class: 'chips' }, allow)));
    }
    card.append(h('p', { class: 'muted' }, verdict.attempts > 1 ? tr('attemptsTwo') : verdict.notRepeated ? tr('attemptsNotRepeated') : tr('attemptsOne')));
    if (message.issue) card.append(h('p', { class: 'muted', 'data-testid': 'issue-recorded' }, tr('issueRecorded', { n: message.issue.count })));
    const actions = h('div', { class: 'chips' });
    const latest = state.current?.run === run;
    if (verdict.result === 'passed' && latest) actions.append(button(tr('seeCode'), 'secondary', () => setTab('code', true), { 'data-testid': 'see-code' }));
    if (workspace.keeps(test)) actions.append(h('span', { class: 'pill passed', 'data-testid': 'saved' }, tr('saved')));
    // Saving here would put these steps in place of the ones the person edited.
    else if (workspace.test(test.id)) card.append(h('p', { class: 'muted', 'data-testid': 'other-steps' }, tr('labOtherSteps')));
    else if (test.steps.length > 0 && verdict.reason !== 'needs-judgement') {
      actions.append(
        button(
          tr('save'),
          'secondary',
          () => {
            workspace.saveTest(test);
            workspace.recordRun(test, run);
            renderChat();
          },
          { 'data-testid': 'save-test' },
        ),
      );
    }
    if (actions.childElementCount > 0) card.append(actions);
    return card;
  };

  /** A vague check, or "see what happens": the app's own words are shown and the user decides. */
  const judgement = (message: VerdictMessage): HTMLElement => {
    const { test, run } = message;
    const seen = observedOf(run);
    const box = h('div', { class: 'judge', 'data-testid': 'judgement' }, h('p', {}, h('strong', {}, tr('judgeTitle'))));
    if (seen.length === 0) box.append(h('p', { class: 'seen' }, tr('judgeNothing')));
    for (const text of seen) box.append(h('blockquote', { class: 'seen', dir: 'auto', 'data-testid': 'observed-text' }, text));
    if (message.vague) box.append(h('p', {}, tr('judgeVague')));
    if (message.judged) {
      if (message.judged === 'rejected') box.append(h('p', { class: 'muted' }, tr('judgeDone')));
      return box;
    }
    if (state.current?.run !== run) return box;
    const withCheck = (text: string): void => {
      const kept = test.steps.filter((s) => s.kind !== 'observe');
      const check: Step = { id: `s${kept.length + 1}`, kind: 'expectVisible', source: text, text };
      const steps = [...kept.map((s, i) => ({ ...s, id: `s${i + 1}` })), check] as Step[];
      message.judged = 'accepted';
      void runTestCase({ ...test, id: `${test.id}-${shortHash(text)}`, steps, source: `${test.source}\n${sayStep(profile, test.locale, check)}` }, false);
    };
    const reject = (text: string): void => {
      message.judged = 'rejected';
      message.issue = report(test, run, { fingerprint: `${test.appId}|${test.locale}|judgement|${stepsKey(test.steps)}|${text}`, kind: 'judgement', what: { code: 'judged-wrong', params: { text: text || tr('judgeNothing') } } });
      renderChat();
      renderTabs();
    };
    for (const text of seen) {
      box.append(h('div', { class: 'chips' }, button(`${tr('judgeAccept')}: "${text}"`, 'secondary', () => withCheck(text), { 'data-testid': 'judge-accept', dir: 'auto' }), button(tr('judgeReject'), 'ghost', () => reject(text), { 'data-testid': 'judge-reject' })));
    }
    if (seen.length === 0) box.append(h('div', { class: 'chips' }, button(tr('judgeReject'), 'ghost', () => reject(''), { 'data-testid': 'judge-reject' })));
    const expected = h('input', { type: 'text', id: `expected-${run.startedAt}`, dir: 'auto', 'data-testid': 'expected-text' });
    const form = h('form', { class: 'inline-form' }, h('label', { for: expected.id }, tr('judgeExpected')), expected, h('button', { type: 'submit', class: 'secondary', 'data-testid': 'expected-check' }, tr('judgeCheck')));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = expected.value.trim();
      if (text && !refused()) withCheck(text);
    });
    box.append(form);
    return box;
  };

  const healCard = (message: HealMessage): HTMLElement => {
    const box = bubble('assistant');
    box.setAttribute('data-testid', 'heal');
    if (message.heals.length === 0 || !message.run) {
      box.append(h('p', {}, tr('healNone')));
      const seen = message.stops.at(-1);
      if (seen && seen.candidates.length > 0) box.append(h('p', {}, tr('healCandidates', { name: seen.name })), h('ul', { class: 'mini-steps', 'data-testid': 'heal-candidates' }, ...seen.candidates.map((name) => h('li', { dir: 'auto' }, name))), h('p', { class: 'muted' }, tr('healCandidatesHow')));
      return box;
    }
    box.append(h('p', {}, h('strong', {}, tr('healTitle'))));
    const diff = h('div', { class: 'diff', dir: 'auto' });
    for (const heal of message.heals) {
      const step = message.test.steps.find((s) => s.id === heal.stepId);
      if (!step || (step.kind !== 'click' && step.kind !== 'fill')) continue;
      diff.append(h('p', { class: 'remove' }, `- ${tell(message.test, step, message.run)}`), h('p', { class: 'add' }, `+ ${tell(message.test, { ...step, target: { name: heal.to } }, message.run)}`), h('p', { class: 'muted' }, tr(heal.reason === 'same-meaning' ? 'healReasonName' : 'healReasonSubmit')));
    }
    box.append(diff, h('p', { 'data-testid': 'heal-checks' }, tr('healChecks')), h('p', {}, tr('healResult', { result: resultLabel(locale, message.run.verdict.result) })));
    if (message.state === 'open') {
      box.append(h('div', { class: 'chips' }, button(tr('healAccept'), 'secondary', () => acceptHeal(message), { 'data-testid': 'heal-accept' }), button(tr('healReject'), 'ghost', () => rejectHeal(message), { 'data-testid': 'heal-reject' })));
    } else box.append(h('p', { class: 'muted' }, tr(message.state === 'accepted' ? 'healAccepted' : 'healRejected')), ...message.records.map((id) => healReview(locale, id, renderChat)));
    return box;
  };

  const exploreAsk = (message: Extract<Message, { role: 'explore-ask' }>): HTMLElement => {
    const box = bubble('assistant', h('p', {}, tr('exploreAsk')));
    if (message.done) return box;
    const start = (limits: ExploreOptions, full: boolean) => (): void => {
      message.done = true;
      void runExplore(limits, full);
    };
    if (site) {
      const look = (pages: number) => (): void => {
        message.done = true;
        void exploreSite(pages);
      };
      return bubble('assistant', h('p', {}, tr('siteExploreAsk')), h('div', { class: 'chips' }, button(tr('siteExploreQuick'), 'secondary', look(8), { 'data-testid': 'explore-quick' }), button(tr('siteExploreWide'), 'chip', look(25), { 'data-testid': 'explore-wide' })));
    }
    const chips = h('div', { class: 'chips' }, button(tr('exploreQuick'), 'secondary', start({ maxActions: 30, depth: 1 }, false), { 'data-testid': 'explore-quick' }));
    for (const page of profile.pages) chips.append(button(tr('explorePage', { page: page.names[locale][0] ?? page.id }), 'chip', start({ focusPageId: page.id, maxActions: 40, depth: 1 }, false)));
    chips.append(button(tr('exploreFull'), 'chip', start({ ...DEFAULT_LIMITS }, true)));
    box.append(chips);
    return box;
  };

  const bugForm = (message: Extract<Message, { role: 'bug-form' }>): HTMLElement => {
    const box = bubble('assistant');
    const current = state.current;
    if (message.done || !current) return bubble('assistant', h('p', { class: 'muted' }, tr('judgeDone')));
    const what = h('textarea', { id: 'bug-text', rows: '2', dir: 'auto', 'data-testid': 'bug-text' });
    const form = h('form', { class: 'composer' }, h('label', { for: 'bug-text' }, tr('bugLabel')), what, h('div', { class: 'chips' }, h('button', { type: 'submit', class: 'secondary', 'data-testid': 'bug-send' }, tr('bugSend'))));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = what.value.trim();
      if (!text) return;
      message.done = true;
      report(current.test, current.run, { fingerprint: `${current.test.appId}|${current.test.locale}|report|${stepsKey(current.test.steps)}|${text}`, kind: 'judgement', what: { code: 'user-report', params: { text } } });
      renderChat();
      setTab('issues', false);
    });
    box.append(form);
    return box;
  };

  const renderChat = (): void => {
    const nodes: HTMLElement[] = [site ? bubble('assistant', h('p', {}, tr('introSite', { site: site.info.name })), h('p', { class: 'muted' }, tr(site.site ? 'introSiteHow' : 'introSiteExplore'))) : bubble('assistant', h('p', {}, tr('intro')), h('p', { class: 'muted' }, tr('introHow')), h('p', { class: 'label' }, tr('examples')), sampleChips())];
    for (const message of state.messages) {
      switch (message.role) {
        case 'user':
          nodes.push(bubble('user', h('p', { dir: 'auto' }, message.text)));
          break;
        case 'card':
          nodes.push(cardView(message.card));
          break;
        case 'goal': {
          const box = bubble('assistant');
          box.setAttribute('data-testid', 'goal');
          if (message.scenarios.length === 0) box.append(h('p', {}, tr('goalNone')));
          else {
            const list = h('ul', { class: 'goal-list' });
            for (const scenario of message.scenarios) list.append(scenarioLine(scenario));
            box.append(h('p', {}, tr('goalTitle', { topic: message.topic })), list, button(tr('goalMore', { n: message.total }), 'cite', () => setTab('scenarios', true)));
          }
          box.append(h('p', { class: 'muted' }, tr('offline')));
          nodes.push(box);
          break;
        }
        case 'verdict':
          nodes.push(bubble('assistant', verdictCard(message)));
          break;
        case 'heal':
          nodes.push(healCard(message));
          break;
        case 'info':
          nodes.push(bubble('assistant', h('p', {}, tr(message.key, message.params))));
          break;
        case 'explore-ask':
          nodes.push(exploreAsk(message));
          break;
        case 'explore-done': {
          const box = bubble('assistant', h('p', { 'data-testid': 'explore-done' }, tr('exploreDone', { actions: message.actions, states: message.states })));
          if (message.truncated) box.append(h('p', {}, tr('exploreStopped')));
          box.append(h('p', {}, message.findings > 0 ? tr('exploreFindings', { n: message.findings }) : tr('exploreNoFindings')), h('p', { class: 'muted' }, tr(message.kept ? 'exploreUse' : 'exploreKept')));
          if (message.findings > 0) box.append(button(tr('tabIssues'), 'secondary', () => setTab('issues', true)));
          nodes.push(box);
          break;
        }
        case 'bug-form':
          nodes.push(bugForm(message));
          break;
        case 'problem':
          nodes.push(bubble('assistant', h('p', { 'data-testid': 'problem', dir: 'auto' }, message.text)));
          break;
        case 'secret-ask': {
          const box = bubble('assistant');
          box.setAttribute('data-testid', 'secret-ask');
          const asked = message.test.steps.filter((step) => step.kind === 'fill' && step.secret === 'ask');
          const inputs: Array<{ id: string; box: HTMLInputElement }> = [];
          const fields = h('div', { class: 'builder-add' });
          asked.forEach((step, index) => {
            if (step.kind !== 'fill') return;
            const id = `secret-${message.test.id}-${index}`;
            const field = h('input', { type: 'password', id, autocomplete: 'off', 'data-testid': 'secret-input', disabled: message.done });
            inputs.push({ id: step.id, box: field });
            fields.append(h('div', { class: 'builder-field' }, h('label', { for: id, dir: 'auto' }, step.target.name), field));
          });
          const go = button(tr('secretRun'), 'primary', () => {
            if (inputs.some((entry) => entry.box.value === '')) return;
            state.secrets.set(message.test.id, new Map(inputs.map((entry) => [entry.id, entry.box.value])));
            message.done = true;
            void runTestCase(message.test, message.vague);
          }, { 'data-testid': 'secret-run' });
          go.disabled = message.done || state.running;
          for (const entry of inputs) {
            entry.box.addEventListener('keydown', (event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              go.click();
            });
          }
          box.append(h('p', {}, h('strong', {}, tr('secretAskTitle'))), h('p', { class: 'muted' }, tr('secretAskWhy')), fields, go);
          nodes.push(box);
          break;
        }
        case 'site-done': {
          const box = bubble('assistant');
          box.setAttribute('data-testid', 'site-done');
          if (message.stop === 'bot-check') box.append(h('p', { 'data-testid': 'site-bot-check' }, tr('siteBotCheck')));
          else if (message.pages.length === 0) box.append(h('p', { 'data-testid': 'site-nothing' }, tr('siteNothing')));
          if (message.pages.length > 0) {
            const pages = h('ul', { class: 'mini-steps' });
            for (const name of message.pages.slice(0, 10)) pages.append(h('li', { dir: 'auto' }, name));
            box.append(h('p', {}, tr('siteDone', { pages: message.pages.length, buttons: message.buttons, links: message.links, fields: message.fields })), h('p', { class: 'label' }, tr('sitePages')), pages);
            // The real buttons and fields, by name: the same ones the builder offers.
            const named = (title: string, names: string[], id: string): void => {
              if (names.length === 0) return;
              const list = h('ul', { class: 'mini-steps' });
              for (const name of names) list.append(h('li', { dir: 'auto' }, name));
              box.append(h('details', { 'data-testid': id }, h('summary', {}, title), list));
            };
            named(tr('siteButtons', { n: message.buttons }), message.buttonNames, 'site-buttons');
            named(tr('siteFields', { n: message.fields }), message.fieldNames, 'site-fields');
            if (message.stop === 'limit') box.append(h('p', { class: 'muted' }, tr('siteLimit')));
            if (message.skipped > 0) box.append(h('p', { class: 'muted' }, tr('siteSkipped', { n: message.skipped })));
            // One line per cause, and how many times those causes were seen in all: the bigger number is not the number of problems.
            box.append(h('p', { 'data-testid': 'site-findings' }, message.findings > 0 ? tr('siteFindings', { n: message.findings, raw: Math.max(message.raw, message.findings) }) : tr('exploreNoFindings')), h('p', { class: 'muted' }, tr('siteReadOnly')));
            box.append(
              h(
                'div',
                { class: 'chips' },
                button(tr('siteSeeScenarios', { n: message.scenarios }), 'secondary', () => setTab('scenarios', true), { 'data-testid': 'site-scenarios' }),
                button(
                  tr('modePick'),
                  'secondary',
                  () => {
                    state.mode = 'pick';
                    renderComposer();
                  },
                  { 'data-testid': 'site-build' },
                ),
              ),
            );
          }
          nodes.push(box);
          break;
        }
      }
    }
    if (state.exploring) {
      const stop = h('button', { type: 'button', class: 'ghost', 'data-testid': 'explore-stop' }, tr('exploreStop'));
      stop.addEventListener('click', () => {
        if (state.exploring) state.exploring.stop = true;
        state.stop?.();
      });
      nodes.push(bubble('assistant', h('p', { 'data-testid': 'explore-progress' }, tr('exploreRunning', progressOf(state.exploring))), stop));
    }
    log.replaceChildren(...nodes);
    veil(log);
    log.scrollTop = log.scrollHeight;
    renderQuick();
  };

  /* ---------- Tabs ---------- */
  const tabButtons = new Map<Tab, HTMLButtonElement>();
  const panel = h('div', { class: 'tab-panel', role: 'tabpanel', id: 'tab-panel', tabindex: '0' });
  const tabList = h('div', { class: 'tabs', role: 'tablist', 'aria-label': tr('tabsLabel') });
  const TAB_LABEL = { scenarios: 'tabScenarios', steps: 'tabSteps', code: 'tabCode', evidence: 'tabEvidence', issues: 'tabIssues' } as const;
  for (const tab of TABS) {
    const tabButton = h('button', { type: 'button', role: 'tab', id: `tab-${tab}`, 'aria-controls': 'tab-panel', 'data-testid': `tab-${tab}` }, tr(TAB_LABEL[tab]));
    tabButton.addEventListener('click', () => setTab(tab, false));
    tabButton.addEventListener('keydown', (event) => {
      const dir = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (dir === 0) return;
      event.preventDefault();
      const step = locale === 'ar' ? -dir : dir;
      const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length] ?? 'steps';
      setTab(next, true);
    });
    tabButtons.set(tab, tabButton);
    tabList.append(tabButton);
  }

  let playTimer = 0;
  const stopPlaying = (): void => {
    window.clearInterval(playTimer);
    state.playing = false;
  };

  function setTab(tab: Tab, focus: boolean): void {
    if (tab !== 'evidence') stopPlaying();
    state.tab = tab;
    renderTabs();
    if (focus) tabButtons.get(tab)?.focus();
  }

  function selectEvidence(attempt: number, stepId: string): void {
    state.selected = { attempt, stepId };
    setTab('evidence', true);
  }

  const diffView = (diff: DiffLine[]): HTMLElement => {
    const box = h('div', { class: 'diff', dir: 'auto', 'data-testid': 'diff' });
    for (const line of diff) box.append(h('p', { class: line.op }, `${line.op === 'add' ? '+' : line.op === 'remove' ? '-' : ' '} ${line.text}`));
    return box;
  };

  const proposalView = (current: Current, kind: 'steps' | 'code'): HTMLElement | null => {
    if (current.problems?.kind === kind) {
      const list = h('ul', { class: 'problems', 'data-testid': 'cannot-convert' });
      for (const problem of current.problems.items) list.append(h('li', { dir: 'ltr' }, problem.line > 0 ? `${tr('codeLine', { n: problem.line })}: ` : '', h('code', {}, problem.text)));
      return h('div', { class: 'proposal' }, h('p', {}, h('strong', {}, tr(kind === 'code' ? 'codeCannot' : 'stepsCannot'))), list);
    }
    const proposal = current.proposal;
    if (!proposal || proposal.kind !== kind) return null;
    const changed = proposal.diff.some((line) => line.op !== 'same');
    const box = h('div', { class: 'proposal', 'data-testid': 'proposal' }, h('p', {}, h('strong', {}, tr(changed ? (kind === 'code' ? 'proposalSteps' : 'proposalCode') : 'proposalNone'))));
    if (!changed) return box;
    box.append(
      diffView(proposal.diff),
      h(
        'div',
        { class: 'chips' },
        button(
          tr('proposalApply'),
          'secondary',
          () => {
            const next = proposal.next;
            if (workspace.keeps(current.test)) workspace.saveTest(next);
            void runTestCase(next, false);
          },
          { 'data-testid': 'proposal-apply' },
        ),
        button(tr('proposalDiscard'), 'ghost', () => {
          delete current.proposal;
          renderTabs();
        }),
      ),
    );
    return box;
  };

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
      const item = h('li', { class: `step ${statusClass}`, 'data-status': statusClass }, h('div', { class: 'step-main' }, h('span', { class: 'step-title', dir: 'auto' }, tell(current.test, step, current.run)), h('span', { class: `pill ${statusClass}` }, statusText)));
      if (record) {
        item.append(h('p', { class: 'step-note', dir: 'auto' }, noteText(locale, record.note), ' · ', tr('ms', { n: record.durationMs })));
        const view = h('button', { type: 'button', class: 'cite' }, tr('viewEvidence'));
        view.addEventListener('click', () => selectEvidence(attemptNumber, step.id));
        item.append(view);
      }
      list.append(item);
    }
    const box = h('div', {}, h('p', { class: 'muted' }, tr('liveAttempt', { n: attemptNumber })), list);
    if (!current.run || state.running) return box;
    // The plain-language side of the two-way sync: edit the steps, see the code change before it is applied.
    const lines = planLines(current.test, profile).join('\n');
    const area = h('textarea', { id: 'plan-edit', rows: String(Math.max(3, current.test.steps.length + 1)), dir: 'auto', 'data-testid': 'plan-edit' });
    area.value = current.planDraft ?? lines;
    area.addEventListener('input', () => {
      current.planDraft = area.value;
    });
    const check = button(
      tr('stepsCheck'),
      'secondary',
      () => {
        delete current.proposal;
        delete current.problems;
        const result = stepsFromPlan(area.value, current.test, profile, lexiconFor(profile, current.test.locale), workspace.value.glossary);
        if (result.problems.length > 0 || result.steps.length === 0) current.problems = { kind: 'steps', items: result.problems };
        else {
          const next = withSteps(current.test, result.steps, profile);
          current.proposal = { kind: 'steps', next, diff: diffLines(codeOf(current.test, current.run).code.split('\n'), codeOf(next, current.run).code.split('\n')).filter((l) => !l.text.startsWith('//')) };
        }
        renderTabs();
      },
      { 'data-testid': 'plan-check' },
    );
    const details = h('details', { class: 'editor' }, h('summary', { 'data-testid': 'plan-open' }, tr('stepsEdit')), h('label', { for: 'plan-edit', class: 'muted' }, tr('stepsEditHint')), area, h('div', { class: 'chips' }, check));
    if (current.planDraft !== undefined || current.proposal?.kind === 'steps' || current.problems?.kind === 'steps') details.open = true;
    box.append(details);
    const proposal = proposalView(current, 'steps');
    if (proposal) box.append(proposal);
    return box;
  };

  const codePanel = (): HTMLElement => {
    const current = state.current;
    if (!current?.run) return h('p', { class: 'state' }, tr('codeEmpty'));
    if (current.run.verdict.result !== 'passed') {
      const note = h('p', { class: 'state', 'data-testid': 'code-unavailable' }, tr('codeNotPassed'));
      // A failed check is still worth keeping as code: it fails the same way until the bug is fixed.
      // So is a check that could not be confirmed: the code stops the same way, as inconclusive.
      if (current.run.verdict.result !== 'failed' && !['check-unconfirmed', 'page-in-doubt'].includes(current.run.verdict.reason)) return note;
      const failing = codeOf(current.test, current.run);
      const area = h('textarea', { class: 'code-edit', readonly: '', rows: '14', dir: 'ltr', spellcheck: 'false', 'aria-label': tr('codeFailingShow'), 'data-testid': 'failing-code', 'data-file': failing.fileName });
      area.value = failing.code;
      return h('div', {}, note, h('details', { 'data-testid': 'failing-code-box' }, h('summary', {}, tr('codeFailingShow')), h('p', { class: 'muted' }, tr('codeFailingHint')), area));
    }
    const generated = codeOf(current.test, current.run, current.run);
    const shown = (): string => current.codeDraft ?? current.customCode ?? generated.code;
    const copy = h('button', { type: 'button', class: 'secondary' }, tr('copy'));
    copy.addEventListener('click', () => {
      void navigator.clipboard?.writeText(shown()).then(() => {
        copy.textContent = tr('copied');
        window.setTimeout(() => (copy.textContent = tr('copy')), 1500);
      });
    });
    const download = h('button', { type: 'button', class: 'secondary' }, tr('download'));
    download.addEventListener('click', () => {
      const url = URL.createObjectURL(new Blob([shown()], { type: 'text/plain' }));
      const link = h('a', { href: url, download: generated.fileName });
      link.click();
      URL.revokeObjectURL(url);
    });
    const area = h('textarea', { id: 'code-edit', class: 'code', dir: 'ltr', spellcheck: 'false', rows: String(Math.min(26, generated.code.split('\n').length + 1)), 'data-testid': 'generated-code', 'data-file': generated.fileName });
    area.value = shown();
    area.addEventListener('input', () => {
      current.codeDraft = area.value;
    });
    const check = button(
      tr('codeCheck'),
      'secondary',
      () => {
        delete current.proposal;
        delete current.problems;
        const parsed = parsePlaywright(area.value, exportable(current.test, kept(current.test, current.run)), generated.code);
        const result = stepsFromCode(restoreSteps(parsed, current.test), current.test, profile);
        if (parsed.unchanged) {
          delete current.codeDraft;
          delete current.customCode;
          current.proposal = { kind: 'code', next: current.test, diff: [] };
        } else if (result.problems.length > 0 || result.steps.length === 0) {
          // Never overwrite an edit that cannot be converted: keep it, and leave the steps alone.
          current.problems = { kind: 'code', items: result.problems };
          current.customCode = area.value;
          workspace.updateTest(current.test.id, (saved) => (saved.customCode = codeWithoutSecrets(area.value)));
        } else {
          const next = withSteps(current.test, result.steps, profile);
          current.proposal = { kind: 'code', next, diff: diffLines(planLines(current.test, profile), planLines(next, profile)) };
        }
        renderTabs();
      },
      { 'data-testid': 'code-check' },
    );
    const revert = button(tr('codeRevert'), 'ghost', () => {
      delete current.codeDraft;
      delete current.customCode;
      delete current.proposal;
      delete current.problems;
      workspace.updateTest(current.test.id, (saved) => delete saved.customCode);
      renderTabs();
    });
    const box = h('div', {}, h('div', { class: 'code-head' }, h('label', { for: 'code-edit' }, h('strong', {}, tr('codeLabel'))), h('span', { class: 'address', dir: 'ltr' }, generated.fileName), copy, download), h('p', { class: 'muted' }, tr(current.customCode ? 'codeCustom' : 'codeEditHint')), area, h('div', { class: 'chips' }, check, revert));
    if (site) box.append(h('p', { class: 'muted', 'data-testid': 'code-root' }, tr('codeSiteRoot'), ' ', h('span', { class: 'address', dir: 'ltr' }, site.info.origin)));
    const proposal = proposalView(current, 'code');
    if (proposal) box.append(proposal);
    return box;
  };

  const evidencePanel = (): HTMLElement => {
    const current = state.current;
    const selected = state.selected;
    const attempt = current?.run?.attempts.find((a) => a.number === selected?.attempt);
    const record = attempt?.steps.find((r) => r.stepId === selected?.stepId);
    const step = current?.test.steps.find((s) => s.id === selected?.stepId);
    if (!current || !record || !step || !attempt) return h('p', { class: 'state' }, tr('evidenceEmpty'));
    const box = h('div', { class: 'evidence', 'data-testid': 'evidence' });
    // Replay: walk through the recorded steps of this attempt, one snapshot at a time.
    const go = (delta: number): boolean => {
      const next = attempt.steps[record.index + delta];
      if (!next) return false;
      state.selected = { attempt: attempt.number, stepId: next.stepId };
      renderTabs();
      return true;
    };
    const prev = h('button', { type: 'button', class: 'ghost', 'data-testid': 'replay-prev' }, tr('replayPrev'));
    prev.disabled = record.index === 0;
    prev.addEventListener('click', () => go(-1));
    const next = h('button', { type: 'button', class: 'ghost', 'data-testid': 'replay-next' }, tr('replayNext'));
    next.disabled = record.index >= attempt.steps.length - 1;
    next.addEventListener('click', () => go(1));
    const play = h('button', { type: 'button', class: 'secondary', 'data-testid': 'replay-play' }, tr(state.playing ? 'replayPause' : 'replayPlay'));
    play.addEventListener('click', () => {
      if (state.playing) {
        stopPlaying();
        renderTabs();
        return;
      }
      const first = attempt.steps[0];
      if (record.index >= attempt.steps.length - 1 && first) state.selected = { attempt: attempt.number, stepId: first.stepId };
      state.playing = true;
      renderTabs();
      playTimer = window.setInterval(() => {
        const at = attempt.steps.findIndex((r) => r.stepId === state.selected?.stepId);
        const following = attempt.steps[at + 1];
        if (!following) stopPlaying();
        else state.selected = { attempt: attempt.number, stepId: following.stepId };
        renderTabs();
      }, 1200);
    });
    box.append(
      h('div', { class: 'replay', role: 'group', 'aria-label': tr('replay') }, h('strong', {}, tr('replay')), prev, play, next, h('span', { class: 'muted', 'data-testid': 'replay-position' }, tr('replayOf', { n: record.index + 1, total: attempt.steps.length }))),
      h('h3', { dir: 'auto' }, `${tr('evidenceFor', { n: record.index + 1 })}: ${tell(current.test, step, current.run)}`),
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
    if (record.evidence.screenshot?.startsWith('data:image/')) {
      box.append(h('h4', {}, tr('evPicture')), h('img', { class: 'evidence-shot', src: record.evidence.screenshot, alt: tr('evPictureAlt', { n: record.index + 1 }), 'data-testid': 'evidence-shot' }));
    } else if (record.evidence.html) {
      // sandbox="" = no scripts, no same-origin access: the snapshot is inert data.
      const shot = h('iframe', { class: 'snapshot', sandbox: '', title: tr('evSnapshot'), 'data-testid': 'snapshot' });
      shot.srcdoc = record.evidence.html;
      box.append(h('h4', {}, tr('evSnapshot')), shot);
    } else {
      const secret = record.evidence.pictureLeftOut === 'secret';
      box.append(h('p', { class: 'muted', ...(secret ? { 'data-testid': 'picture-left-out' } : {}) }, tr(secret ? 'evPictureSecret' : 'evSnapshotNone')));
    }
    box.append(h('details', {}, h('summary', {}, tr('evText')), h('p', { class: 'recorded-text', dir: 'auto' }, record.evidence.visibleText)), h('p', { class: 'muted' }, tr('evNote')));
    return box;
  };

  /* ---------- Scenarios ---------- */
  const scenarioSteps = new Map<string, string | null>();
  const scenarioKey = (scenario: Scenario): string | null => {
    if (!scenario.runnable) return null;
    let key = scenarioSteps.get(scenario.id);
    if (key === undefined && scenario.steps) {
      key = stepsKey(scenario.steps);
      scenarioSteps.set(scenario.id, key);
    }
    if (key === undefined) {
      const u = understand(scenario.sentence, context());
      key = u.kind === 'test' && u.ready ? stepsKey(u.parts.flatMap((p) => (p.status === 'ok' ? p.steps : []))) : null;
      scenarioSteps.set(scenario.id, key);
    }
    return key;
  };

  /** A suggestion that carries its exact steps runs as it is; any other goes through the sentence engine like typed words. */
  const runScenario = (scenario: Scenario): void => {
    const ready = scenario.steps ? testFromSteps(profile, locale, scenario.steps, scenario.sentence) : null;
    if (!ready) return void submit(scenario.sentence);
    state.messages.push({ role: 'user', text: scenario.sentence });
    void runTestCase(ready, false);
  };

  const acceptScenario = (scenario: Scenario): void => {
    const u = scenario.runnable && !scenario.steps ? understand(scenario.sentence, context()) : null;
    const built = scenario.steps ? testFromSteps(profile, locale, scenario.steps, scenario.sentence) : u ? buildTestCase(u, profile) : null;
    // A manual scenario has nothing to run; it is saved as a reminder with its instructions.
    const test: TestCase = built ?? { id: scenario.id, title: scenario.sentence, locale, appId: profile.id, startPath: pagePath(profile, profile.startPageId, locale), source: scenario.sentence, steps: [] };
    workspace.saveTest(test, scenario.type, scenario.id);
    workspace.decideScenario(scenario.id, 'accepted');
    renderTabs();
  };

  const scenariosPanel = (): HTMLElement => {
    const all = scenariosFor(profile, locale);
    if (all.length === 0) return h('p', { class: 'state' }, tr(site ? 'scEmptySite' : 'scEmpty'));
    const decisions = workspace.value.scenarios;
    const saved = new Set(workspace.value.tests.filter((s) => s.appId === profile.id && s.locale === locale).map((s) => stepsKey(s.test.steps)));
    const rejected = all.filter((s) => decisions[s.id] === 'rejected');
    const visible = all.filter((s) => (state.showRejected ? decisions[s.id] === 'rejected' : decisions[s.id] !== 'rejected')).filter((s) => state.category === 'all' || s.category === state.category);
    const filters = h('div', { class: 'chips', role: 'group', 'aria-label': tr('scFilter') });
    const filter = (value: ScenarioCategory | 'all', label: string): void => {
      const count = value === 'all' ? all.length - rejected.length : all.filter((s) => s.category === value && decisions[s.id] !== 'rejected').length;
      const chip = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(!state.showRejected && state.category === value) }, `${label} (${count})`);
      chip.addEventListener('click', () => {
        state.category = value;
        state.showRejected = false;
        renderTabs();
      });
      filters.append(chip);
    };
    filter('all', tr('scAll'));
    for (const category of Object.keys(CATEGORY_KEY) as ScenarioCategory[]) filter(category, tr(CATEGORY_KEY[category]));
    if (rejected.length > 0) {
      const chip = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(state.showRejected) }, tr('scRejected', { n: rejected.length }));
      chip.addEventListener('click', () => {
        state.showRejected = !state.showRejected;
        renderTabs();
      });
      filters.append(chip);
    }
    const list = h('ul', { class: 'scenarios', 'data-testid': 'scenarios' });
    for (const scenario of visible) {
      const key = scenarioKey(scenario);
      const covered = decisions[scenario.id] === 'accepted' || (key !== null && saved.has(key));
      const actions = h('div', { class: 'chips' });
      if (decisions[scenario.id] === 'rejected') actions.append(button(tr('scRestore'), 'ghost', () => (workspace.decideScenario(scenario.id, null), renderTabs())));
      else {
        if (scenario.runnable) actions.append(button(tr('scRun'), 'secondary', () => runScenario(scenario), { 'data-testid': 'scenario-run' }));
        if (decisions[scenario.id] === 'accepted') actions.append(h('span', { class: 'pill passed' }, tr('scAccepted')));
        else actions.append(button(tr('scAccept'), 'secondary', () => acceptScenario(scenario), { 'data-testid': 'scenario-accept' }));
        actions.append(
          button(
            tr('scEdit'),
            'ghost',
            () => {
              input.value = scenario.sentence;
              state.draft = scenario.sentence;
              input.focus();
            },
            { 'data-testid': 'scenario-edit' },
          ),
          button(tr('scReject'), 'ghost', () => (workspace.decideScenario(scenario.id, 'rejected'), renderTabs()), { 'data-testid': 'scenario-reject' }),
        );
      }
      list.append(
        h(
          'li',
          { class: 'scenario', 'data-scenario': scenario.id, 'data-category': scenario.category, 'data-type': scenario.type },
          h('div', { class: 'scenario-tags' }, h('span', { class: 'tag' }, tr(CATEGORY_KEY[scenario.category])), h('span', { class: 'tag' }, `${tr('prio')}: ${tr(PRIORITY_KEY[scenario.priority])}`), h('span', { class: `tag type-${scenario.type}` }, tr(TYPE_KEY[scenario.type])), h('span', { class: `pill ${covered ? 'passed' : 'inconclusive'}`, 'data-covered': String(covered) }, tr(covered ? 'scCovered' : 'scNotCovered'))),
          h('p', { class: 'scenario-text', dir: 'auto' }, scenario.sentence),
          h('p', { class: 'muted' }, h('strong', {}, `${tr('scWhy')} `), scenarioWhy(locale, scenario.why)),
          h('p', { class: 'muted' }, h('strong', {}, `${tr(TYPE_KEY[scenario.type])}: `), scenarioTypeReason(locale, scenario.typeReason)),
          actions,
        ),
      );
    }
    return h('div', {}, h('p', { class: 'muted' }, tr('scIntro', { n: all.length })), filters, list);
  };

  /* ---------- Issues ---------- */
  /** Runs an issue's steps again. Steps written without a secret value cannot run as they stand: the test itself is run, or the words wait in the box for the value. */
  const runIssue = (issue: Issue): void => {
    if (!linesHideValue(issue.steps)) return void submit(issue.steps.join('\n'), site ? locale : issue.locale);
    const known = state.messages.flatMap((message) => ('test' in message && message.test && issue.testIds.includes(message.test.id) ? [message.test] : [])).at(-1) ?? issue.testIds.map((id) => workspace.test(id)?.test).find((test) => test !== undefined);
    if (known) return void runTestCase(known, false);
    input.value = issue.steps.join('\n');
    state.draft = input.value;
    input.focus();
  };

  const issuesPanel = (): HTMLElement => {
    const issues = workspace.value.issues.filter((i) => i.appId === profile.id).sort((a, b) => (a.status === b.status ? b.lastSeen - a.lastSeen : a.status === 'open' ? -1 : 1));
    if (issues.length === 0) return h('p', { class: 'state', 'data-testid': 'issues-empty' }, tr('isEmpty'));
    const list = h('ul', { class: 'scenarios', 'data-testid': 'issues' });
    for (const issue of issues) {
      const steps = h('ol', { class: 'mini-steps' });
      for (const step of issue.steps) steps.append(h('li', { dir: 'auto' }, step));
      const actions = h('div', { class: 'chips' });
      if (issue.steps.length > 0 && (issue.locale === locale || !site) && issue.kind !== 'manual' && issue.kind !== 'page-check' && issue.kind !== 'report') actions.append(button(tr('isRerun'), 'secondary', () => runIssue(issue), { 'data-testid': 'issue-rerun' }));
      // The test that guards this issue, or the way to make one. A page check has no steps to repeat.
      const guards = workspace.value.tests.filter((one) => one.fromBug?.issueId === issue.id);
      if (guards.length === 0 && issue.steps.length > 0 && issue.kind !== 'page-check') {
        actions.append(button(tr('bgFromIssueButton'), 'secondary', () => {
          state.mode = 'bug';
          renderComposer();
          bugReader.load(issue);
          bugReader.element.scrollIntoView({ block: 'nearest' });
          bugReader.element.querySelector<HTMLElement>('[data-testid="bug-lines"] [data-state="ask"], [data-testid="bug-make"]')?.focus();
        }, { 'data-testid': 'issue-to-test' }));
      }
      for (const guard of guards) actions.append(button(tr('bgGuardRun'), 'secondary', () => void runTestCase(guard.test, false), { 'data-testid': 'issue-guard-run' }));
      const copied = h('span', { class: 'muted', role: 'status' });
      actions.append(button(tr('bugCopy'), 'secondary', () => void copyBug(locale, issue).then((ok) => (copied.textContent = tr(ok ? 'bugCopied' : 'bugCopyFailed'))), { 'data-testid': 'bug-copy' }), button(tr('bugDownload'), 'ghost', () => downloadBug(locale, issue), { 'data-testid': 'bug-download' }));
      const severity = h('select', { 'aria-label': tr('severity'), 'data-testid': 'issue-severity' });
      for (const [value, label] of [['', 'severityNone'], ['high', 'prioHigh'], ['medium', 'prioMedium'], ['low', 'prioLow']] as const) severity.append(h('option', { value, selected: (issue.severity ?? '') === value }, `${tr('severity')}: ${tr(label)}`));
      severity.addEventListener('change', () => workspace.updateIssue(issue.id, { severity: severity.value === '' ? undefined : (severity.value as Severity) }));
      actions.append(severity);
      actions.append(button(tr(issue.status === 'open' ? 'isClose' : 'isReopen'), 'ghost', () => workspace.setIssueStatus(issue.id, issue.status === 'open' ? 'closed' : 'open')));
      list.append(
        h(
          'li',
          { class: `scenario issue ${issue.status}`, 'data-issue': issue.kind, 'data-ref': `issue:${issue.id}` },
          h('div', { class: 'scenario-tags' }, h('span', { class: 'tag' }, tr(ISSUE_KIND_KEY[issue.kind])), h('span', { class: `pill ${issue.status === 'open' ? 'failed' : 'passed'}` }, tr(issue.status === 'open' ? 'isOpen' : 'isClosed')), h('span', { class: 'muted' }, tr('isSeen', { n: issue.count }))),
          h('p', { class: 'scenario-text', dir: 'auto' }, noteText(locale, issue.what)),
          ...(issue.kind === 'manual' ? [h('p', { class: 'muted', 'data-testid': 'issue-by-hand' }, tr('mByPerson'))] : []),
          ...guards.map((guard) => {
            const changed = standingOf(guard) === 'changed';
            const answer = changed ? null : savedBugAnswer(guard);
            return h('p', { 'data-testid': 'issue-guard', 'data-bug': answer ?? '' }, h('span', { class: 'tag' }, tr('bgGuard')), ' ', h('span', { dir: 'auto' }, guard.title), ' ', h('span', { class: `pill ${answer ? BUG_TONE[answer] : ''}` }, answer ? bugAnswerLabel(locale, answer) : tr(changed ? 'libChanged' : 'libNever')));
          }),
          h('details', {}, h('summary', {}, tr('isSteps')), steps, ...(issue.expected ? [h('p', { class: 'muted', dir: 'auto' }, `${tr('mExpected')}: ${issue.expected}`)] : [])),
          ...(issue.evidence && issue.evidence.length > 0 ? [h('details', { 'data-testid': 'issue-evidence' }, h('summary', {}, tr(issue.kind === 'manual' ? 'isNoted' : 'isEvidence')), h('ul', { class: 'mini-steps' }, ...issue.evidence.map((line) => h('li', { dir: 'auto' }, line))))] : []),
          ...(issue.pictureIds && issue.pictureIds.length > 0 ? [picturesView(locale, issue.pictureIds)] : []),
          actions,
          copied,
          ...(issue.basis ? [h('p', { class: 'muted', 'data-basis': issue.basis }, tr(issue.basis === 'general' ? 'isBasisGeneral' : issue.basis === 'profile' ? 'isBasisProfile' : 'isBasisGood'))] : []),
        ),
      );
    }
    return h('div', {}, list);
  };

  function renderTabs(): void {
    for (const [tab, tabButton] of tabButtons) {
      const active = tab === state.tab;
      tabButton.setAttribute('aria-selected', String(active));
      tabButton.tabIndex = active ? 0 : -1;
    }
    const openIssues = workspace.value.issues.filter((i) => i.appId === profile.id && i.status === 'open').length;
    const issuesTab = tabButtons.get('issues');
    if (issuesTab) issuesTab.textContent = openIssues > 0 ? `${tr('tabIssues')} (${openIssues})` : tr('tabIssues');
    panel.setAttribute('aria-labelledby', `tab-${state.tab}`);
    const view = state.tab === 'scenarios' ? scenariosPanel() : state.tab === 'steps' ? stepsPanel() : state.tab === 'code' ? codePanel() : state.tab === 'evidence' ? evidencePanel() : issuesPanel();
    panel.replaceChildren(view);
    veil(panel);
  }

  /* ---------- Running ---------- */
  const setBusy = (busy: boolean): void => {
    state.running = busy;
    if (busy) beginWork('lab');
    else endWork('lab');
    const onStop = document.activeElement === stopButton;
    // Exploring has its own Stop, beside what it says about itself.
    stopButton.hidden = !(busy || (state.list && !state.halted)) || state.exploring !== null;
    runButton.disabled = busy;
    runButton.textContent = busy ? tr('running') : tr('run');
    options.onBusy(busy);
    renderQuick();
    // The button that had the focus is gone.
    if (onStop && stopButton.hidden) (state.mode === 'write' ? runButton : state.mode === 'pick' ? modePick : modeBug).focus();
  };

  /**
   * Does the work until it is done or the user stops it. After a stop nobody waits for it for long, and what it
   * still brings is thrown away; only exploring may hand over what it has (`part`).
   */
  async function untilStopped<T>(work: (stopped: () => boolean) => Promise<T>, graceMs: number, part = false): Promise<T> {
    let stopped = false;
    const over = new Promise<never>((_resolve, reject) => {
      state.stop = () => {
        if (stopped) return;
        stopped = true;
        state.halted = true;
        if (site) void localApi.stop().catch(() => undefined);
        window.setTimeout(() => reject(new LocalError('stopped')), graceMs);
      };
    });
    over.catch(() => undefined);
    try {
      const going = work(() => stopped);
      going.catch(() => undefined);
      const found = await Promise.race([going, over]).catch((error: unknown) => {
        // A browser that is closed under a run complains. That is the stop, not a problem of its own.
        throw stopped ? new LocalError('stopped') : error;
      });
      if (stopped && !part) throw new LocalError('stopped');
      return found;
    } finally {
      state.stop = null;
    }
  }

  /** What the screen showed at the failed check, as short lines: enough to recognise it, not the whole page. */

  const reportFailure = (test: TestCase, run: RunResult): Issue | undefined => {
    const issue = failureIssue(about(), test, run, workspace.test(test.id));
    if (!issue) return undefined;
    // Only a run of the saved test itself can be the bug that test was made from.
    return !workspace.keeps(test) ? workspace.reportIssue(issue) : workspace.reportFailureOf(test.id, workspace.test(test.id)?.lastRun?.sawBug, issue);
  };

  /** Said from the test itself: the event of a step never repeats what is typed. */
  const sayAt = (test: TestCase, index: number): string => {
    const step = test.steps[index];
    return step ? tell(test, step) : '';
  };

  /** A real website: the local engine runs the same test model in a real browser and sends back every step as it happens. */
  async function executeOnSite(projectId: string, test: TestCase, live: boolean, healing: boolean, stopped: () => boolean): Promise<{ run: RunResult; heals: Heal[]; stops: HealStop[] }> {
    const current = state.current;
    let result: { run: RunResult; heals: Heal[]; stops: HealStop[] } | null = null;
    let problem = '';
    await localApi.run(projectId, test, [...(state.approved.get(test.id) ?? [])], healing, Object.fromEntries(state.secrets.get(test.id) ?? []), (event) => {
      if (stopped()) return;
      if (event.type === 'done') result = { run: event.run, heals: event.heals, stops: event.stops ?? [] };
      else if (event.type === 'error') problem = event.message;
      else if (event.type === 'stopped') problem = 'stopped';
      else if (live && current) {
        if (event.type === 'attempt-start') {
          current.liveAttempt = event.attempt;
          current.liveRecords = [];
          current.activeIndex = null;
        } else if (event.type === 'step-start') {
          current.activeIndex = event.index;
          liveStatus.textContent = `${tr('liveAttempt', { n: event.attempt })} · ${tr('stepN', { n: event.index + 1 })}: ${sayAt(test, event.index)}`;
        } else {
          current.liveRecords.push(event.record);
          showShot(event.record.evidence.screenshot, event.record.evidence.url);
        }
        if (state.tab === 'steps') renderTabs();
      }
    });
    if (!result) throw new LocalError(problem || 'no-result');
    return result;
  }

  const execute = (test: TestCase, live: boolean, healing: boolean): Promise<{ run: RunResult; heals: Heal[]; stops: HealStop[] }> => untilStopped((stopped) => executeNow(test, live, healing, stopped), site ? STOP_GRACE_MS : 0);

  async function executeNow(test: TestCase, live: boolean, healing: boolean, stopped: () => boolean): Promise<{ run: RunResult; heals: Heal[]; stops: HealStop[] }> {
    if (site) return executeOnSite(site.info.id, test, live, healing, stopped);
    // A value that was left out of an export file is typed again for the run; it goes into this copy only.
    const held = state.secrets.get(test.id);
    const filled: TestCase = held ? { ...test, steps: test.steps.map((step) => (step.kind === 'fill' && step.secret === 'ask' ? { ...step, value: held.get(step.id) ?? '' } : step)) } : test;
    const ready: TestCase = workspace.test(test.id)?.fromBug ? { ...filled, startPath: onThisVariant(filled.startPath), steps: filled.steps.map((step) => (step.kind === 'open' ? { ...step, path: onThisVariant(step.path) } : step)) } : filled;
    // Its own way into the frame, closed by a stop: a step that was waiting then never presses anything in the next run.
    const own = new IframeHost(frame, base);
    const closing = state.stop;
    state.stop = () => {
      own.close();
      closing?.();
    };
    const dom = lookFor(new DomDriver(own, live ? { onTarget: point } : {}), workspace.value.situations.filter((one) => one.appId === test.appId));
    const driver = healing ? new HealingDriver(dom) : dom;
    const current = state.current;
    const run = await runTest(ready, driver, {
      stepDelayMs: live ? 160 : 0,
      stopped,
      onEvent: (event) => {
        if (stopped() || !live || !current) return;
        if (event.type === 'attempt-start') {
          current.liveAttempt = event.attempt;
          current.liveRecords = [];
          current.activeIndex = null;
        } else if (event.type === 'step-start') {
          current.activeIndex = event.index;
          liveStatus.textContent = `${tr('liveAttempt', { n: event.attempt })} · ${tr('stepN', { n: event.index + 1 })}: ${sayAt(test, event.index)}`;
        } else if (event.type === 'step-end') {
          current.liveRecords.push(event.record);
        }
        if (state.tab === 'steps') renderTabs();
      },
    });
    return { run, heals: driver instanceof HealingDriver ? [...driver.heals] : [], stops: driver instanceof HealingDriver ? [...driver.stops] : [] };
  }

  const showRun = (test: TestCase, run: RunResult, vague: boolean): VerdictMessage => {
    const current = state.current;
    if (current) {
      current.test = test;
      current.run = run;
    }
    const message: VerdictMessage = { role: 'verdict', test, run, vague };
    const kept = workspace.recordRun(test, run);
    const bug = kept ? savedBugAnswer(workspace.test(test.id) ?? { test }) : null;
    if (bug) message.bug = bug;
    const issue = reportFailure(test, run);
    if (issue) message.issue = issue;
    state.messages.push(message);
    const cited = run.attempts.find((a) => a.number === run.verdict.citedAttempt);
    const focusStep = run.verdict.failedStepId ?? cited?.steps.at(-1)?.stepId;
    state.selected = focusStep ? { attempt: run.verdict.citedAttempt, stepId: focusStep } : null;
    liveStatus.textContent = `${tr('verdict')}: ${bug ? bugAnswerLabel(locale, bug) : resultLabel(locale, run.verdict.result)}`;
    return message;
  };

  /** Every value typed for a secret field in this visit. Whatever is drawn on the page has them dotted out first. */
  const outOfSight = (): Set<string> => new Set([...state.veiled, ...[...state.secrets.values()].flatMap((held) => [...held.values()])]);
  function veil(root: HTMLElement): void {
    const values = outOfSight();
    if (values.size === 0) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.nodeValue ?? '';
      const clean = veilText(text, values);
      if (clean !== text) node.nodeValue = clean;
    }
    for (const box of root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('textarea, input[type="text"]')) {
      const clean = veilText(box.value, values);
      if (clean !== box.value) box.value = clean;
    }
  }

  /**
   * On a real website, a value typed for a secret field leaves the test before anything is shown or kept,
   * however the test was made. It waits in memory for the run, and the words in the chat are dotted out.
   */
  const seal = (test: TestCase, secretField: (name: string) => boolean = isSecret): TestCase => {
    if (!site) return test;
    const sealed = sealSecrets(test, secretField);
    if (sealed.values.size === 0) return sealed.test;
    const held = state.secrets.get(test.id) ?? new Map<string, string>();
    for (const [stepId, value] of sealed.values) held.set(stepId, value);
    state.secrets.set(test.id, held);
    return sealed.test;
  };

  async function runTestCase(given: TestCase, vague: boolean): Promise<void> {
    if (refused()) return;
    let test = seal(given);
    // A value that is never saved has to be typed again before the run: a replay after a new visit lands here.
    if (missingSecrets(test).length > 0) {
      state.messages.push({ role: 'secret-ask', test, vague, done: false });
      renderChat();
      return;
    }
    stopPlaying();
    input.value = '';
    state.draft = '';
    state.current = { test, run: null, liveAttempt: 1, liveRecords: [], activeIndex: null };
    state.selected = null;
    state.tab = 'steps';
    setBusy(true);
    renderChat();
    renderTabs();
    try {
      const { run } = await execute(test, true, false);
      // A secret field that exploring never saw is known once the real browser has typed into it: sealed now, before the test is shown or kept.
      const found = secretSteps(run);
      const ran = test;
      test = seal(ran, (name) => ran.steps.some((step) => step.kind === 'fill' && step.target.name === name && found.has(step.id)));
      showRun(test, run, vague);
      // An element that is gone may only have been renamed. Look for its replacement, but change nothing yet.
      if (run.verdict.reason === 'element-not-found') {
        const repair = await execute(test, false, true).catch((error: unknown) => {
          // The run itself is over and told. Only the look for a replacement was stopped.
          if (error instanceof LocalError && error.code === 'stopped') return null;
          throw error;
        });
        if (repair) state.messages.push({ role: 'heal', records: repair.heals.length > 0 ? workspace.recordHeals(test, repair.heals) : [], test, heals: repair.heals, stops: repair.stops, run: repair.heals.length > 0 ? repair.run : null, state: 'open' });
      }
    } catch (error) {
      // The run did not happen (the local engine was busy, the browser could not start, it was stopped): said plainly, never shown as a verdict.
      state.current = null;
      liveStatus.textContent = tr('liveStatusIdle');
      state.messages.push({ role: 'problem', text: problemText(error) });
    } finally {
      overlay.hidden = true;
      setBusy(false);
      renderChat();
      renderTabs();
    }
  }

  const problemText = (error: unknown): string => {
    const code = error instanceof LocalError ? error.code : '';
    if (code === 'busy') return tr('localBusy');
    if (code === 'stopped') return tr('localStopped');
    if (code === 'bad-address' || code === 'own-address') return tr('siteBadAddress');
    if (code === 'long-address') return tr('siteLongAddress');
    return tr('localProblem', { message: engineMessage(locale, error instanceof Error ? error.message : String(error)) });
  };

  /* ---------- A real website (local app): exploring by reading only ---------- */
  async function exploreSite(maxPages: number): Promise<void> {
    if (!site || refused()) return;
    state.exploring = { actions: 0, states: 0, last: '', stop: false };
    setBusy(true);
    renderChat();
    try {
      let done: Extract<Parameters<Parameters<typeof localApi.explore>[2]>[0], { type: 'done' }> | null = null;
      let problem = '';
      await untilStopped((stopped) => localApi.explore(site.info.id, maxPages, (event) => {
        if (stopped() && event.type !== 'done') return;
        if (event.type === 'progress') {
          if (state.exploring) Object.assign(state.exploring, { actions: event.pages, states: event.pages, last: event.last });
          showShot(event.shot, site.info.origin + site.info.startPath);
          const line = log.querySelector('[data-testid="explore-progress"]');
          if (line && state.exploring) line.textContent = tr('siteExploring', { pages: event.pages, last: event.last });
        } else if (event.type === 'done') done = event;
        else problem = event.message;
      }), EXPLORE_GRACE_MS, true);
      if (!done) throw new LocalError(problem || (state.exploring?.stop ? 'stopped' : 'no-result'));
      const result: Extract<Parameters<Parameters<typeof localApi.explore>[2]>[0], { type: 'done' }> = done;
      const data = result.site;
      if (result.kept) {
        rememberSite(data);
        profile = currentProfile();
        scenarioSteps.clear();
        for (const finding of data.findings) workspace.reportIssue(siteFindingIssue(about(), locale, finding));
      }
      const surveys = data.map.states.map((entry) => entry.survey);
      const count = (pick: (survey: (typeof surveys)[number]) => string[]): number => new Set(surveys.flatMap(pick)).size;
      const skipped = Object.values(data.skipped).reduce((sum, n) => sum + n, 0);
      const some = (pick: (survey: (typeof surveys)[number]) => string[]): string[] => [...new Set(surveys.flatMap(pick))].slice(0, 15);
      state.messages.push({ role: 'site-done', pages: result.kept ? data.profile.pages.map((page) => page.names[locale][0] ?? page.id) : [], buttonNames: some((survey) => survey.buttons), fieldNames: some((survey) => survey.fields.map((field) => field.name)), buttons: count((survey) => survey.buttons), links: count((survey) => survey.links), fields: count((survey) => survey.fields.map((field) => field.name)), scenarios: result.kept ? scenariosFor(profile, locale).length : 0, findings: data.findings.length, raw: data.rawFindings ?? data.findings.length, stop: data.stop, skipped, kept: result.kept });
      if (result.kept) state.tab = 'scenarios';
    } catch (error) {
      state.messages.push({ role: 'problem', text: problemText(error) });
    } finally {
      state.exploring = null;
      setBusy(false);
      // The lists the builder picks from come from the map, so it is rebuilt around the new one.
      window.dispatchEvent(new Event('qa:remount'));
    }
  }

  function acceptHeal(message: HealMessage): void {
    if (!message.run) return;
    const steps = message.test.steps.map((step) => {
      const heal = message.heals.find((x) => x.stepId === step.id);
      return heal && (step.kind === 'click' || step.kind === 'fill') ? { ...step, target: { name: heal.to } } : step;
    });
    const healed: TestCase = { ...message.test, steps };
    message.state = 'accepted';
    workspace.decideHeals(message.records, 'accepted');
    if (workspace.keeps(message.test)) workspace.saveTest(healed);
    // Only a name changed. That the bug was seen with these steps stays true.
    if (workspace.keeps(healed)) workspace.updateTest(healed.id, (saved) => {
      if (saved.fromBug?.seen?.steps === stepsMark(message.test)) saved.fromBug.seen.steps = stepsMark(healed);
    });
    // The names are settled now. A run that did not pass with them is done again, so its result can be trusted.
    if (message.run.verdict.reason === 'repair-unproven') return void runTestCase(healed, false);
    state.current = { test: healed, run: null, liveAttempt: 1, liveRecords: [], activeIndex: null };
    showRun(healed, message.run, false);
    if (workspace.keeps(healed)) workspace.updateTest(healed.id, (saved) => {
      if (saved.lastRun) saved.lastRun.healed = message.heals.length;
    });
    renderChat();
    renderTabs();
  }

  function rejectHeal(message: HealMessage): void {
    message.state = 'rejected';
    workspace.decideHeals(message.records, 'rejected');
    renderChat();
  }

  function advance(card: Card): void {
    const { u } = card;
    if (card.done || u.kind !== 'test' || !u.ready) return renderChat();
    if (u.needsConfirm && !card.confirmed) return renderChat();
    if (u.assumption && card.assume === undefined) return renderChat();
    const test = buildTestCase(u, profile, { withAssumption: card.assume === true });
    if (!test) return renderChat();
    card.done = true;
    void runTestCase(test, u.parts.some((p) => p.status === 'ok' && p.observe === 'vague'));
  }

  const questions = (u: Understanding): number => u.parts.filter((p) => p.status === 'question').length;
  const rebuild = (u: Understanding, target: Part, text: string): string => u.parts.map((p) => (p === target ? text : p.source)).join(u.locale === 'ar' ? '، ' : ', ');

  function present(u: Understanding): void {
    if (u.kind === 'goal') {
      const all = scenariosFor(profile, u.locale).filter((s) => workspace.value.scenarios[s.id] !== 'rejected');
      const mine = scenariosForTopic(all, profile, u.locale, u.goal?.pageId).filter((s) => s.runnable);
      const topic = u.goal?.pageId ? (profile.pages.find((p) => p.id === u.goal?.pageId)?.names[locale][0] ?? u.goal.topic) : tr('goalWhole');
      state.messages.push({ role: 'goal', topic, scenarios: mine.slice(0, 6), total: mine.length });
      state.category = 'all';
      input.value = '';
      state.draft = '';
      renderChat();
      return;
    }
    // A sentence may spell out a value for a secret field of a real site. From here on it is never drawn, even while a question about another part is still open.
    if (site && u.kind === 'test') {
      for (const part of u.parts) {
        if (part.status !== 'ok') continue;
        for (const step of part.steps) if (step.kind === 'fill' && step.value !== '' && step.secret === undefined && isSecret(step.target.name) && step.value !== DUMMY_SECRET) state.veiled.add(step.value);
      }
    }
    const card: Card = { u, confirmed: false, done: u.kind === 'empty' };
    state.messages.push({ role: 'card', card });
    if (u.kind === 'test' && !u.ready) {
      // Keep what was understood; the box is cleared so the next thing typed is the answer.
      input.value = '';
      state.draft = '';
    }
    advance(card);
  }

  function answer(card: Card, part: Extract<Part, { status: 'question' }>, option: QuestionOption): void {
    card.done = true;
    if (option.glossary) workspace.addGlossary(option.glossary);
    const text = option.rewritePart ? rebuild(card.u, part, option.rewritePart) : card.u.source;
    state.messages.push({ role: 'user', text: optionLabel(option) });
    present(understand(text, context(card.u.locale)));
  }

  async function submit(text: string, written?: Locale): Promise<void> {
    const source = text.trim();
    if (!source || refused()) return;
    state.messages.push({ role: 'user', text: source });
    // If a question is waiting, the reply may be the answer to it rather than a new test.
    const waiting = state.messages.findLast((m): m is Extract<Message, { role: 'card' }> => m.role === 'card' && !m.card.done && m.card.u.kind === 'test' && !m.card.u.ready);
    const asked = waiting?.card.u.parts.find((p) => p.status === 'question');
    for (const message of state.messages) if (message.role === 'card' && !message.card.done) message.card.done = true;
    if (waiting && asked) {
      const merged = understand(rebuild(waiting.card.u, asked, source), context(waiting.card.u.locale));
      if (merged.kind === 'test' && questions(merged) < questions(waiting.card.u)) return present(merged);
    }
    present(understand(source, context(written ?? writtenIn(source))));
  }

  async function runTests(tests: TestCase[]): Promise<void> {
    if (refused()) return;
    state.halted = false;
    const runnable = tests.filter((test) => test.steps.length > 0);
    for (const [index, test] of runnable.entries()) {
      if (state.halted) break;
      state.list = index < runnable.length - 1;
      await runTestCase(test, false);
    }
    state.list = false;
    // The last one may have been waiting for a value and never started: the Stop of the list goes all the same.
    setBusy(false);
  }
  labApi.runTests = runTests;
  labApi.submit = submit;
  labApi.showIssues = () => setTab('issues', false);

  /* ---------- Explore ---------- */
  async function runExplore(limits: ExploreOptions, full: boolean): Promise<void> {
    if (refused()) return;
    state.exploring = { actions: 0, states: 0, last: '', stop: false };
    setBusy(true);
    renderChat();
    try {
      // Exploring presses many things that rightly do nothing; it waits a short while for a reaction, not the five seconds a test waits.
      const result = await explore(new DomDriver(host, { onTarget: point, confirmMs: EXPLORE_CONFIRM_MS }), profile, locale, {
        ...limits,
        quietMs: 220,
        pollMs: 60,
        shouldStop: () => state.exploring?.stop ?? true,
        onProgress: (progress) => {
          if (!state.exploring) return;
          Object.assign(state.exploring, progress);
          const line = log.querySelector('[data-testid="explore-progress"]');
          if (line) line.textContent = tr('exploreRunning', progressOf(state.exploring));
        },
      });
      // Only a complete map replaces the one in use; a partial look still reports what it found.
      const kept = full && !result.map.truncated;
      if (kept) {
        rememberExploration(profile.id, locale, result);
        scenarioSteps.clear();
      }
      for (const finding of result.findings) {
        workspace.reportIssue({ fingerprint: `${profile.id}|${locale}|finding|${finding.code}|${finding.detail}`, kind: 'finding', appId: profile.id, locale, what: { code: `finding-${finding.code}`, params: { detail: finding.detail } }, steps: finding.path.map((step) => say(step)), evidence: finding.evidence, basis: finding.basis, testIds: [] });
      }
      state.messages.push({ role: 'explore-done', actions: result.map.actions, states: result.map.states.length, truncated: result.map.truncated, findings: result.findings.length, kept });
    } finally {
      state.exploring = null;
      overlay.hidden = true;
      setBusy(false);
      renderChat();
      renderTabs();
    }
  }

  /* ---------- Quick actions ---------- */
  const quick = h('div', { class: 'chips quick', role: 'group', 'aria-label': tr('quick') });
  function renderQuick(): void {
    const exploreButton = button(tr('qaExplore'), 'chip', () => (state.messages.push({ role: 'explore-ask', done: false }), renderChat()), { 'data-testid': 'qa-explore' });
    const suggest = button(tr('qaSuggest'), 'chip', () => setTab('scenarios', true), { 'data-testid': 'qa-suggest' });
    const nodes = [exploreButton, suggest];
    // "Write the code" and "Report a bug" need a run to work on, so they appear only then.
    if (state.current?.run?.verdict.result === 'passed') nodes.push(button(tr('seeCode'), 'chip', () => setTab('code', true), { 'data-testid': 'qa-code' }));
    if (state.current?.run) nodes.push(button(tr('qaBug'), 'chip', () => (state.messages.push({ role: 'bug-form', done: false }), renderChat()), { 'data-testid': 'qa-bug' }));
    for (const node of nodes) node.disabled = state.running;
    quick.replaceChildren(...nodes);
  }

  /* ---------- Two ways to make a test: write a sentence, or pick without typing ---------- */
  const builder = createBuilder({
    locale,
    profile,
    map: mapFor(profile, locale),
    lexicon: lexiconFor(profile, locale),
    realSite: !!site,
    say: (step) => say(step),
    refused,
    onRun: (drafts, secrets) => {
      const sentence = drafts.map((step) => say(step)).join(locale === 'ar' ? '، ' : ', ');
      const test = testFromSteps(profile, locale, drafts, sentence);
      if (!test) return;
      // What was typed for a secret field stays in memory beside the test (step ids follow the order of the steps).
      if (secrets.size > 0) state.secrets.set(test.id, new Map([...secrets].map(([index, value]) => [test.steps[index]?.id ?? '', value])));
      state.messages.push({ role: 'user', text: sentence });
      void runTestCase(test, false);
    },
  });
  /** The reports a person pastes, and the issues that are kept already. */
  const bugReader = createBugReader({
    locale,
    profile,
    lexiconOf: (written) => lexiconFor(profile, written),
    glossary: () => workspace.value.glossary,
    isSecret: (field, written) => secretByName(lexiconFor(profile, written))(field),
    say: (step, written) => say(step, written),
    refused,
    onMade: (made, issue) => {
      workspace.saveBugTest(made.test, made.saw, issue);
      if (made.values.size > 0) state.secrets.set(made.test.id, made.values);
      state.messages.push({ role: 'info', key: 'bgMade', params: { title: made.test.title } });
      void runTestCase(made.test, false);
    },
  });
  const modeBug = h('button', { type: 'button', class: 'chip', 'data-testid': 'mode-bug' }, tr('modeBug'));
  const modeWrite = h('button', { type: 'button', class: 'chip', 'data-testid': 'mode-write' }, tr('modeWrite'));
  const modePick = h('button', { type: 'button', class: 'chip', 'data-testid': 'mode-pick' }, tr('modePick'));
  const modes = h('div', { class: 'chips modes', role: 'group', 'aria-label': tr('modeLabel') }, modeWrite, modePick, modeBug);
  const writeBox = h('div', { class: 'composer-write' }, h('label', { for: 'test-input' }, tr('inputLabel')), input, h('div', { class: 'composer-row' }, h('span', { class: 'muted' }, tr('inputHint')), runButton));
  function renderComposer(): void {
    modeWrite.setAttribute('aria-pressed', String(state.mode === 'write'));
    modePick.setAttribute('aria-pressed', String(state.mode === 'pick'));
    writeBox.hidden = state.mode !== 'write';
    modeBug.setAttribute('aria-pressed', String(state.mode === 'bug'));
    builder.element.hidden = state.mode !== 'pick';
    bugReader.element.hidden = state.mode !== 'bug';
  }
  modeWrite.addEventListener('click', () => {
    state.mode = 'write';
    renderComposer();
  });
  modePick.addEventListener('click', () => {
    state.mode = 'pick';
    renderComposer();
  });
  modeBug.addEventListener('click', () => {
    state.mode = 'bug';
    renderComposer();
  });
  renderComposer();
  const form = h('form', { class: 'composer' }, h('div', { class: 'chips' }, stopButton), quick, modes, writeBox, builder.element, bugReader.element);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (state.mode === 'write') void submit(input.value);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void submit(input.value);
    }
  });

  /* ---------- App picker ---------- */
  const stageHead = h('div', { class: 'stage-head' }, h('h2', {}, tr('appTitle')));
  const remount = (fresh: boolean): void => {
    // Between the demo apps the conversation stays, as before; a website is its own project and starts clean.
    if (fresh) resetLab();
    else {
      state.current = null;
      state.selected = null;
    }
    window.dispatchEvent(new Event('qa:app-changed'));
    window.dispatchEvent(new Event('qa:remount'));
  };
  if (allProfiles().length > 1 || isLocal) {
    const picker = h('select', { id: 'app-pick', 'aria-label': tr('appPick'), 'data-testid': 'app-pick' });
    const demos = isLocal ? h('optgroup', { label: tr('pickDemos') }) : picker;
    for (const app of allProfiles()) {
      const option = h('option', { value: app.id }, app.names[locale]);
      option.selected = !site && app.id === profile.id;
      demos.append(option);
    }
    if (isLocal) {
      picker.append(demos);
      if (allProjects().length > 0) {
        const sites = h('optgroup', { label: tr('pickSites') });
        for (const entry of allProjects()) {
          const option = h('option', { value: `site:${entry.id}` }, entry.name);
          option.selected = site?.info.id === entry.id;
          sites.append(option);
        }
        picker.append(sites);
      }
    }
    const before = picker.value;
    picker.addEventListener('change', () => {
      if (refused()) {
        picker.value = before;
        return;
      }
      // A demo app is chosen by its id, as before; a website carries the "site:" mark.
      const id = picker.value;
      if (id.startsWith('site:')) {
        void openProject(id.slice('site:'.length)).then(() => remount(true), (error: unknown) => {
          state.messages.push({ role: 'problem', text: problemText(error) });
          renderChat();
        });
        return;
      }
      const wasSite = !!site;
      if (wasSite) closeProject();
      selectProfile(id);
      remount(wasSite);
    });
    stageHead.append(picker);
  }
  stageHead.append(liveStatus);

  /* ---------- A new website (local app only) ---------- */
  let siteForm: HTMLElement | null = null;
  if (isLocal) {
    const address = h('input', { type: 'text', id: 'site-address', dir: 'ltr', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', placeholder: 'example.com', 'data-testid': 'site-address' });
    const go = h('button', { type: 'submit', class: 'primary', 'data-testid': 'site-explore' }, tr('siteGo'));
    siteForm = h('form', { class: 'site-form', 'data-testid': 'site-form' }, h('label', { for: 'site-address' }, tr('siteLabel')), h('div', { class: 'site-row' }, address, go), h('p', { class: 'muted' }, tr('siteHint')));
    siteForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const typed = address.value.trim();
      if (!typed || refused()) return;
      go.disabled = true;
      void localApi
        .createProject(typed)
        .then(async (created) => {
          await openProject(created.id);
          resetLab();
          // A website that was never explored is explored at once: nothing can be suggested or picked before it is read.
          pendingExplore = created.explored ? 0 : 8;
          window.dispatchEvent(new Event('qa:app-changed'));
          window.dispatchEvent(new Event('qa:remount'));
        })
        .catch((error: unknown) => {
          go.disabled = false;
          state.messages.push({ role: 'problem', text: problemText(error) });
          renderChat();
        });
    });
  }

  const unsubscribe = workspace.subscribe(() => {
    if (!panel.isConnected) return unsubscribe();
    if (!state.running && (state.tab === 'issues' || state.tab === 'scenarios')) renderTabs();
  });

  renderChat();
  renderTabs();
  if (site && state.shot) showShot(state.shot.src, state.shot.address);
  else if (site?.site?.shot) showShot(site.site.shot, site.info.origin + site.info.startPath);
  if (site && pendingExplore > 0) {
    const pages = pendingExplore;
    pendingExplore = 0;
    void exploreSite(pages);
  }

  return h(
    'section',
    { class: 'lab', id: 'lab', 'aria-label': tr('navLab') },
    h('h1', { class: 'visually-hidden' }, tr('navLab')),
    h('p', { class: 'honest', 'data-testid': 'honest-note' }, tr(isLocal ? (site ? 'honestSite' : 'honestLocal') : 'honest')),
    siteForm,
    ...(demoVariant ? [h('p', { class: 'honest', 'data-testid': 'variant-note', dir: 'auto' }, tr('variantNote', { variant: demoVariant }))] : []),
    h(
      'div',
      { class: 'lab-grid' },
      h('div', { class: 'pane chat' }, h('h2', {}, tr('chatTitle')), log, form),
      h('div', { class: 'pane stage' }, stageHead, h('div', { class: 'browser' }, h('div', { class: 'browser-bar' }, h('span', { class: 'dots', 'aria-hidden': 'true' }), addressBar), h('div', { class: 'frame-wrap' }, frame, shot, shotEmpty, overlay)), tabList, panel),
    ),
  );
}
