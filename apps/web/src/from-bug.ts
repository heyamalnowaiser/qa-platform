import type { AppProfile, Locale } from '@qa/core';
import { ADDED, askText, issueText, LINE_ROLES, maskReport, missingText, noteOfLine, readReport, REPORT_MAX, reportIssue, roleLabel, testFromReport, type LineAnswer, type LineRole, type MadeTest, type NewIssue, type ReportAnswers, type ReportLine, type ReportReading } from '@qa/authoring';
import { detectLocale, type DraftStep, type GlossaryEntry, type Lexicon } from '@qa/language';
import { noteText, t, type StringKey } from './i18n';
import { h } from './ui';
import type { Issue } from './workspace';

/**
 * "From a bug report": a pasted report, or an issue that is already kept, becomes a regression test. Every
 * line of it is on the screen with what became of it, and nothing runs while one line still asks.
 */

export interface BugReaderContext {
  locale: Locale;
  profile: AppProfile;
  lexiconOf: (locale: Locale) => Lexicon | undefined;
  glossary: () => readonly GlossaryEntry[];
  isSecret: (field: string, locale: Locale) => boolean;
  say: (step: DraftStep, locale: Locale) => string;
  /** Something is running already, and the user has been told so. */
  refused: () => boolean;
  /** Keep the test, tie it to its issue, and run it. */
  onMade: (made: MadeTest, issue: NewIssue | { id: string }) => void;
}

export interface BugReader {
  element: HTMLElement;
  load(issue: Issue): void;
}

/** Outlives a language switch. The values are in memory only: a reload forgets them. */
const fresh = () => ({ text: '', values: [] as string[], answers: { lines: {} } as ReportAnswers & { lines: Record<string, LineAnswer> }, issueId: null as string | null, title: '', read: false });
let state = fresh();
export const resetBugReader = (): void => void (state = fresh());

export function createBugReader(context: BugReaderContext): BugReader {
  const { locale, profile } = context;
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);

  const reading = (): ReportReading => {
    const written = detectLocale(state.text);
    const lexicon = context.lexiconOf(written);
    return readReport(state.text, { profile, glossary: context.glossary(), isSecret: (field) => context.isSecret(field, written), locale: written, ...(lexicon ? { lexicon } : {}) }, state.answers, state.values);
  };

  const box = h('textarea', { id: 'bug-report', rows: '7', dir: 'auto', maxlength: String(REPORT_MAX), placeholder: tr('bgPlaceholder'), spellcheck: 'false', 'data-testid': 'bug-report' });
  const read = h('button', { type: 'button', class: 'primary', 'data-testid': 'bug-read' }, tr('bgRead'));
  const from = h('p', { class: 'muted', 'data-testid': 'bug-from', hidden: true });
  const view = h('div', { class: 'bug-lines' });
  const element = h('div', { class: 'builder', 'data-testid': 'bug-reader' }, h('label', { for: 'bug-report' }, tr('bgLabel')), h('p', { class: 'muted' }, tr('bgHint')), from, box, h('div', { class: 'composer-row' }, h('span', { class: 'muted' }, tr('bgData')), read), view);

  const button = (label: string, cls: string, onClick: () => void, attrs: Record<string, string> = {}): HTMLButtonElement => {
    const node = h('button', { type: 'button', class: cls, ...attrs }, label);
    node.addEventListener('click', () => {
      if (!context.refused()) onClick();
    });
    return node;
  };
  /** One line at a time changes; the focus stays on the same control, or goes to the line when that control is gone. */
  const answer = (id: string, change: LineAnswer): void => {
    const held = document.activeElement?.getAttribute('data-testid');
    state.answers.lines[id] = change;
    draw();
    const row = view.querySelector<HTMLElement>(`[data-line="${id}"]`);
    (row?.querySelector<HTMLElement>(held ? `[data-testid="${held}"]` : 'none') ?? row)?.focus();
  };

  const steps = (list: readonly DraftStep[], written: Locale): HTMLElement => h('ul', { class: 'mini-steps' }, ...list.map((step) => h('li', { dir: 'auto' }, context.say(step, written))));

  const lineView = (line: ReportLine, written: Locale): HTMLElement => {
    const mine = state.answers.lines[line.id] ?? {};
    const row = h('li', { class: `bug-line ${line.state}`, tabindex: '-1', 'data-line': line.id, 'data-state': line.state, 'data-role': line.role ?? '', 'data-ask': line.ask ?? '' });
    const label = line.state === 'ask' ? tr('bgAsks') : line.state === 'left-out' ? tr('bgLeftOut') : line.role ? roleLabel(locale, line.role) : '';
    row.append(h('p', { class: 'bug-said' }, h('span', { class: `pill ${line.state === 'ask' ? 'inconclusive' : line.state === 'used' ? 'passed' : ''}` }, label), ' ', h('q', { dir: 'auto' }, line.said)));
    if (line.steps.length > 0) row.append(steps(line.steps, written));
    const note = noteOfLine(locale, line);
    if (note) row.append(h('p', { class: 'muted' }, note));
    if (line.state === 'ask') {
      row.append(h('p', { 'data-testid': 'bug-ask', dir: 'auto' }, askText(locale, line)));
      const chips = h('div', { class: 'chips' });
      if (line.ask === 'confirm') chips.append(button(tr('bgRight'), 'secondary', () => answer(line.id, { ...mine, ok: true }), { 'data-testid': 'bug-ok' }));
      if (line.ask === 'which-result') chips.append(button(tr('bgShould'), 'secondary', () => answer(line.id, { ...mine, result: 'expected' }), { 'data-testid': 'bug-should' }), button(tr('bgIsBug'), 'secondary', () => answer(line.id, { ...mine, result: 'actual' }), { 'data-testid': 'bug-is-bug' }));
      if (line.proposal) row.append(h('p', {}, h('span', { class: 'tag' }, tr('assumeTag')), ' ', tr('bgProposal')), steps(line.proposal, written));
      if (line.proposal) chips.append(button(tr('bgTake'), 'secondary', () => answer(line.id, { ...mine, take: true }), { 'data-testid': 'bug-take' }));
      if (chips.childElementCount > 0) row.append(chips);
    }
    if (line.id === ADDED) {
      row.append(button(tr('bgRemove'), 'ghost', () => {
        delete state.answers.expected;
        delete state.answers.lines[ADDED];
        draw();
      }));
      return row;
    }
    // Any line can be told otherwise: what it is, or in other words.
    const role = h('select', { id: `bug-role-${line.id}`, 'data-testid': 'bug-role' });
    role.append(h('option', { value: '', selected: mine.role === undefined }, line.role ? `${tr('bgAsRead')}: ${roleLabel(locale, line.role)}` : tr('bgAsRead')));
    for (const one of LINE_ROLES) role.append(h('option', { value: one, selected: mine.role === one }, roleLabel(locale, one)));
    role.append(h('option', { value: 'leave-out', selected: mine.role === 'leave-out' }, tr('bgLeave')));
    role.addEventListener('change', () => {
      const next: LineAnswer = { ...mine, role: role.value as LineRole | 'leave-out' };
      if (role.value === '') delete next.role;
      answer(line.id, next);
    });
    const words = h('input', { type: 'text', id: `bug-words-${line.id}`, dir: 'auto', autocomplete: 'off', value: line.said, 'data-testid': 'bug-words' });
    const change = (): void => {
      if (words.value.trim() === '' || context.refused()) return;
      const next: LineAnswer = { ...mine, text: words.value.trim() };
      // Yes was said to the old words.
      for (const key of ['ok', 'result', 'take'] as const) delete next[key];
      answer(line.id, next);
    };
    words.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      change();
    });
    const edit = h('details', { 'data-testid': 'bug-edit' }, h('summary', {}, tr('bgChange')), h('div', { class: 'builder-field' }, h('label', { for: role.id }, tr('bgIs')), role), h('div', { class: 'builder-field' }, h('label', { for: words.id }, tr('bgWords')), words), button(tr('bgApply'), 'secondary', change, { 'data-testid': 'bug-apply' }));
    if (line.state === 'ask' && line.ask !== 'confirm' && line.ask !== 'which-result') edit.open = true;
    row.append(edit);
    return row;
  };

  const draw = (): void => {
    from.hidden = state.issueId === null;
    from.textContent = state.issueId === null ? '' : tr('bgFromIssue', { title: state.title });
    if (box.value !== state.text) box.value = state.text;
    if (!state.read) return view.replaceChildren();
    const now = reading();
    if (now.values.length > 0) {
      // From here on no password stands on the screen: the text shows marks, the values wait in memory.
      state.values = [...now.values];
      state.text = maskReport(state.text, state.values);
      box.value = state.text;
      if (state.answers.expected) state.answers.expected = maskReport(state.answers.expected, state.values);
      for (const one of Object.values(state.answers.lines)) if (one.text) one.text = maskReport(one.text, state.values);
    }
    // Headings and rules are part of the format; they are listed too, but folded, so nothing looks lost.
    const count = (is: ReportLine['state']): number => now.lines.filter((line) => line.state === is).length;
    const nodes: Array<HTMLElement | null> = [
      h('p', { role: 'status', 'data-testid': 'bug-count' }, h('strong', {}, tr('bgCount', { n: now.lines.length, used: count('used'), noted: count('noted'), asks: count('ask'), out: count('left-out') }))),
      now.values.length > 0 ? h('p', { class: 'muted', 'data-testid': 'bug-hidden' }, tr('bgHidden', { n: now.values.length })) : null,
      h('ol', { class: 'bug-list', 'data-testid': 'bug-lines' }, ...now.lines.map((line) => lineView(line, now.locale))),
    ];
    if (now.missing.includes('steps')) nodes.push(h('p', { 'data-testid': 'bug-no-steps' }, missingText(locale, 'steps')));
    if (now.missing.includes('expected')) {
      const wanted = h('input', { type: 'text', id: 'bug-expected', dir: 'auto', autocomplete: 'off', 'data-testid': 'bug-expected' });
      const add = (): void => {
        if (!wanted.value.trim() || context.refused()) return;
        state.answers.expected = wanted.value.trim();
        draw();
        view.querySelector<HTMLElement>(`[data-line="${ADDED}"]`)?.focus();
      };
      wanted.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        add();
      });
      nodes.push(h('div', { class: 'inline-form', 'data-testid': 'bug-no-expected' }, h('label', { for: 'bug-expected' }, missingText(locale, 'expected')), wanted, button(tr('bgAdd'), 'secondary', add, { 'data-testid': 'bug-add-expected' })));
      const proposal = now.proposal;
      if (proposal) nodes.push(h('p', {}, h('span', { class: 'tag' }, tr('assumeTag')), ' ', tr('bgProposal')), steps(proposal, now.locale), button(tr('bgTake'), 'secondary', () => {
        state.answers.expected = proposal.map((step) => context.say(step, now.locale)).join(now.locale === 'ar' ? '، ' : ', ');
        draw();
      }, { 'data-testid': 'bug-take-missing' }));
    }
    const go = button(tr('bgMake'), 'primary', () => {
      const last = reading();
      const made = testFromReport(last, profile);
      if (!made) return;
      const issue = state.issueId === null ? reportIssue(last, made, profile) : { id: state.issueId };
      resetBugReader();
      draw();
      context.onMade(made, issue);
    }, { 'data-testid': 'bug-make' });
    go.disabled = !now.ready;
    nodes.push(h('div', { class: 'composer-row' }, h('span', { class: 'muted' }, tr(now.ready ? 'bgReady' : 'bgNotReady')), go));
    view.replaceChildren(...nodes.filter((node): node is HTMLElement => node !== null));
  };

  box.addEventListener('input', () => {
    state.text = box.value;
    // Other text: the answers belonged to the lines of the old one.
    state.answers = { lines: {} };
    state.read = false;
    if (box.value.trim() === '') state = fresh();
    from.hidden = state.issueId === null;
    view.replaceChildren();
  });
  read.addEventListener('click', () => {
    if (context.refused() || box.value.trim() === '') return;
    state.text = box.value;
    state.read = true;
    draw();
    view.querySelector<HTMLElement>('[data-state="ask"]')?.scrollIntoView({ block: 'nearest' });
  });
  draw();

  return {
    element,
    load(issue) {
      state = { ...fresh(), text: issueText(issue, noteText(issue.locale, issue.what)), issueId: issue.id, title: noteText(locale, issue.what), read: true };
      draw();
    },
  };
}

