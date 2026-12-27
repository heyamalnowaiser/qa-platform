import type { Locale } from '@qa/core';
import { caseProblems, lastSessions, MANUAL_RESULTS, newId, picturesOf, sessionCounts, sessionResult, type CaseDraft, type CaseKind, type Feature, type ManualCase, type ManualResult, type ManualSession, type Requirement, type SavedTest, type SessionStep, type Severity } from '@qa/workspace';
import { stamp } from '@qa/reports';
import { coverPicker } from './cover';
import { criticBox } from './critic';
import { exportBox } from './exports';
import { noteText, resultLabel, t, type StringKey } from './i18n';
import { dropPictures, keepPicture, picturesView } from './pictures';
import { currentProfile, workspace } from './session';
import { sayStep } from '@qa/authoring';
import { h } from './ui';

/**
 * Testing by hand: writing cases and checklists, and going through one step by step.
 * What the user is in the middle of outlives a language switch; what they decided is saved at once.
 */
const state = {
  draft: null as CaseDraft | null,
  session: null as string | null,
  search: '',
  feature: 'all',
  result: 'all',
  flash: '',
  featuresOpen: false,
  app: '',
};

const RESULT_KEY = { passed: 'mPassed', failed: 'mFailed', blocked: 'mBlocked', skipped: 'mSkipped' } as const satisfies Record<ManualResult, StringKey>;
const PRIORITY_KEY = { high: 'prioHigh', medium: 'prioMedium', low: 'prioLow' } as const;
const NOTE_WAIT_MS = 400;

/** Writes what is still waiting in the note box. Set while a step is on the screen. */
let flush: () => void = () => undefined;
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => flush());

/** "REQ-1: The total is right" gives the number and the text. A time ("10:30 ...") or an address is not a number. */
export function requirementLine(line: string): Omit<Requirement, 'id'> | null {
  const text = line.replace(/^\s*(?:[-*\u2022]\s+)?/, '').trim();
  if (!text) return null;
  const match = /^((?=[^\s:]*\p{L})(?=[^\s:]*\d)[^\s:]{1,30})\s*[:\u061B]\s*(\S.*)$/u.exec(text);
  return match?.[1] && match[2] && !match[2].startsWith('//') ? { ref: match[1], text: match[2] } : { ref: '', text };
}

const pill = (locale: Locale, result: ManualResult | null): HTMLElement => h('span', { class: `pill ${result === 'skipped' || result === null ? '' : result}`, 'data-result': result ?? 'none' }, result === null ? t(locale, 'mOpen') : t(locale, result === 'skipped' ? 'mSkippedDone' : RESULT_KEY[result]));

export function manualPage(locale: Locale, rerender: () => void): HTMLElement {
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const profile = currentProfile();
  flush();
  flush = () => undefined;
  if (state.app !== profile.id) Object.assign(state, { app: profile.id, draft: null, session: null, search: '', feature: 'all', result: 'all' });
  const button = (label: string, cls: string, onClick: () => void, attrs: Record<string, string | boolean | undefined> = {}): HTMLButtonElement => {
    const node = h('button', { type: 'button', class: cls, ...attrs }, label);
    node.addEventListener('click', onClick);
    return node;
  };
  const show = (flash = ''): void => {
    state.flash = flash;
    rerender();
    document.getElementById('manual-title')?.focus();
  };
  /** A delete takes two presses on the same button, so one slip deletes nothing. */
  const sureButton = (label: string, name: string, onClick: () => void): HTMLButtonElement => {
    let asked = false;
    const node: HTMLButtonElement = button(label, 'ghost', () => {
      if (asked) return onClick();
      asked = true;
      node.textContent = tr('mDeleteSure');
    }, { 'aria-label': `${label}: ${name}`, 'data-testid': 'manual-delete' });
    node.addEventListener('click', () => node.setAttribute('aria-label', `${node.textContent ?? ''} ${name}`));
    node.addEventListener('blur', () => {
      asked = false;
      node.textContent = label;
      node.setAttribute('aria-label', `${label}: ${name}`);
    });
    return node;
  };

  const status = h('p', { class: 'muted', role: 'status', 'aria-live': 'polite', 'data-testid': 'manual-status' }, state.flash);
  state.flash = '';
  const page = h('section', { class: 'page wide', 'aria-labelledby': 'manual-title' }, h('h1', { id: 'manual-title', tabindex: '-1' }, tr('mTitle')), h('p', { class: 'lead' }, tr('mIntro')), h('p', { class: 'honest', 'data-testid': 'manual-honest' }, tr('mHonest')), status);

  /* ---------- Writing a case ---------- */
  const editor = (draft: CaseDraft): HTMLElement => {
    const list = draft.kind === 'checklist';
    const title = h('input', { type: 'text', id: 'case-title', dir: 'auto', value: draft.title, 'data-testid': 'case-title' });
    title.addEventListener('input', () => (draft.title = title.value));
    const before = h('textarea', { id: 'case-before', rows: '2', dir: 'auto', 'data-testid': 'case-before' });
    before.value = draft.before;
    before.addEventListener('input', () => (draft.before = before.value));
    const priority = h('select', { id: 'case-priority', 'data-testid': 'case-priority' });
    for (const value of ['high', 'medium', 'low'] as const) priority.append(h('option', { value, selected: draft.priority === value }, tr(PRIORITY_KEY[value])));
    priority.addEventListener('change', () => (draft.priority = priority.value as CaseDraft['priority']));
    const rows = h('ol', { class: 'case-steps', 'data-testid': 'case-steps' });
    const problem = h('p', { class: 'state error', role: 'alert', hidden: true, 'data-testid': 'case-problem' });
    const draw = (focus = -1): void => {
      rows.replaceChildren(
        ...draft.steps.map((step, i) => {
          const box = (key: 'action' | 'expected', label: string, testid: string): HTMLElement => {
            const area = h('textarea', { rows: '2', dir: 'auto', id: `case-${key}-${i}`, 'data-testid': testid });
            area.value = step[key];
            area.addEventListener('input', () => (step[key] = area.value));
            return h('div', { class: 'builder-field' }, h('label', { for: `case-${key}-${i}` }, label), area);
          };
          const move = (by: number) => (): void => {
            const [one] = draft.steps.splice(i, 1);
            if (one) draft.steps.splice(i + by, 0, one);
            draw(i + by);
          };
          const name = tr('mStepN', { n: i + 1 });
          return h(
            'li',
            {},
            box('action', tr(list ? 'mItem' : 'mAction'), 'case-action'),
            box('expected', tr(list ? 'mExpectedOpt' : 'mExpected'), 'case-expected'),
            h('div', { class: 'chips' }, i > 0 ? button(tr('mUp'), 'ghost', move(-1), { 'aria-label': `${tr('mUp')}: ${name}` }) : null, i < draft.steps.length - 1 ? button(tr('mDown'), 'ghost', move(1), { 'aria-label': `${tr('mDown')}: ${name}` }) : null, draft.steps.length > 1 ? button(tr('mRemove'), 'ghost', () => (draft.steps.splice(i, 1), draw(Math.max(0, i - 1))), { 'aria-label': `${tr('mRemove')}: ${name}` }) : null),
          );
        }),
      );
      if (focus >= 0) document.getElementById(`case-action-${focus}`)?.focus();
    };
    draw();
    const form = h(
      'form',
      { class: 'card', 'data-testid': 'case-editor' },
      h('h2', {}, tr(list ? 'mChecklist' : 'mCase')),
      h('div', { class: 'builder-field' }, h('label', { for: 'case-title' }, tr('mCaseTitle')), title),
      h('div', { class: 'builder-field' }, h('label', { for: 'case-priority' }, tr('prio')), priority),
      coverPicker(locale, draft, () => undefined),
      h('div', { class: 'builder-field' }, h('label', { for: 'case-before' }, tr('mBefore')), before),
      rows,
      h('div', {}, button(tr(list ? 'mAddItem' : 'mAddStep'), 'secondary', () => {
        draft.steps.push({ action: '', expected: '' });
        draw(draft.steps.length - 1);
      }, { 'data-testid': 'case-add-step' })),
      problem,
      h('div', { class: 'chips' }, h('button', { type: 'submit', class: 'primary', 'data-testid': 'case-save' }, tr('mSave')), button(tr('cancel'), 'ghost', () => {
        state.draft = null;
        show();
      })),
    );
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const [first] = caseProblems(draft);
      if (first) {
        problem.textContent = tr(first === 'no-title' ? 'mNoTitle' : first === 'no-steps' ? 'mNoSteps' : 'mTooLong');
        problem.hidden = false;
        return;
      }
      workspace.saveCase(draft);
      state.draft = null;
      show(tr('mSaved'));
    });
    return form;
  };
  const newDraft = (kind: CaseKind): CaseDraft => ({ appId: profile.id, locale, kind, title: '', priority: 'medium', before: '', steps: [{ action: '', expected: '' }], requirementIds: [], ...(state.feature !== 'all' && state.feature !== 'none' ? { featureId: state.feature } : {}) });
  const edit = (draft: CaseDraft): void => {
    state.draft = draft;
    show();
    document.getElementById('case-title')?.focus();
  };

  /* ---------- A session, step by step ---------- */
  const bugBox = (session: ManualSession, step: SessionStep, index: number): HTMLElement => {
    const slot = h('div', { 'data-testid': 'manual-bug' });
    const filed = (): void => slot.replaceChildren(h('p', { class: 'match', 'data-testid': 'manual-bug-filed' }, tr('mBugFiled')));
    if (step.issueId) return filed(), slot;
    const prefix = `${session.appId}|manual|${session.caseId}|${step.id}|`;
    const file = (text: string, fingerprint: string, severity: Severity | ''): void => {
      flush();
      const now = workspace.session(session.id)?.steps[index] ?? step;
      const issue = workspace.reportIssue({
        fingerprint,
        kind: 'manual',
        appId: session.appId,
        locale: session.locale,
        what: { code: 'user-report', params: { text } },
        steps: [...(session.before ? [session.before] : []), ...session.steps.slice(0, index + 1).map((s) => s.action)],
        ...(step.expected ? { expected: step.expected } : {}),
        ...(now.note ? { evidence: [now.note] } : {}),
        ...(now.pictureId ? { pictureIds: [now.pictureId] } : {}),
        ...(severity ? { severity } : {}),
        ...(session.featureId ? { featureId: session.featureId, requirementIds: [...session.requirementIds] } : {}),
        testIds: [],
      });
      workspace.recordStep(session.id, step.id, { issueId: issue.id });
      filed();
    };
    const form = (): HTMLElement => {
      const what = h('textarea', { id: 'manual-bug-text', rows: '2', dir: 'auto', 'data-testid': 'manual-bug-text' });
      what.value = (workspace.session(session.id)?.steps[index]?.note ?? '').slice(0, 1500);
      const severity = h('select', { id: 'manual-bug-severity', 'data-testid': 'manual-bug-severity' });
      for (const [value, key] of [['', 'severityNone'], ['high', 'prioHigh'], ['medium', 'prioMedium'], ['low', 'prioLow']] as const) severity.append(h('option', { value }, tr(key)));
      const box = h('form', { class: 'approve composer' }, h('label', { for: 'manual-bug-text' }, tr('mBugWhat')), what, h('label', { for: 'manual-bug-severity' }, tr('severity')), severity, h('div', {}, h('button', { type: 'submit', class: 'secondary', 'data-testid': 'manual-bug-save' }, tr('mBugSave'))));
      box.addEventListener('submit', (event) => {
        event.preventDefault();
        const text = what.value.trim().slice(0, 1500);
        if (!text) return what.focus();
        file(text, `${prefix}${text.toLowerCase().replace(/\s+/g, ' ')}`, severity.value as Severity | '');
      });
      return box;
    };
    const open = (): void => {
      flush();
      const known = workspace.value.issues.filter((i) => i.kind === 'manual' && i.status === 'open' && i.fingerprint.startsWith(prefix));
      if (known.length === 0) return slot.replaceChildren(form());
      slot.replaceChildren(
        h('div', { class: 'approve', 'data-testid': 'manual-bug-known' }, h('p', {}, tr('mBugKnown')), ...known.map((issue) => h('div', { class: 'chips' }, h('strong', { dir: 'auto' }, noteText(locale, issue.what)), button(tr('mBugSame'), 'secondary', () => file(issue.what.params.text ?? '', issue.fingerprint, issue.severity ?? ''), { 'data-testid': 'manual-bug-same' }))), button(tr('mBugOther'), 'ghost', () => slot.replaceChildren(form()))),
      );
    };
    slot.append(button(tr('mBug'), 'secondary', open, { 'data-testid': 'manual-bug-open' }));
    return slot;
  };

  const sessionView = (given: ManualSession): HTMLElement => {
    const box = h('div', { class: 'card manual-session', 'data-testid': 'manual-session' });
    const draw = (): void => {
      flush();
      const session = workspace.session(given.id) ?? given;
      const index = Math.min(session.at, session.steps.length - 1);
      const step = session.steps[index];
      if (!step) return;
      const go = (to: number): void => {
        flush();
        workspace.changeSession(session.id, (s) => (s.at = to));
        draw();
        box.querySelector<HTMLElement>('[data-testid="session-step"]')?.focus();
      };
      const note = h('textarea', { id: 'session-note', rows: '3', dir: 'auto', 'data-testid': 'session-note' });
      note.value = step.note;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const save = (): void => {
        clearTimeout(timer);
        if (note.value !== workspace.session(session.id)?.steps[index]?.note) workspace.recordStep(session.id, step.id, { note: note.value.slice(0, 4000) });
      };
      note.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(save, NOTE_WAIT_MS);
      });
      note.addEventListener('change', save);
      flush = save;

      const results = h('div', { class: 'chips', role: 'group', 'aria-label': tr('mResult') });
      for (const result of MANUAL_RESULTS) {
        results.append(button(tr(RESULT_KEY[result]), `chip result-${result}`, () => {
          flush();
          // Pressing the chosen one again takes it back.
          workspace.recordStep(session.id, step.id, { result: step.result === result ? null : result });
          draw();
          box.querySelector<HTMLElement>(`[data-testid="result-${result}"]`)?.focus();
        }, { 'aria-pressed': String(step.result === result), 'data-testid': `result-${result}` }));
      }

      const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', id: 'session-picture', class: 'visually-hidden', 'data-testid': 'session-picture' });
      const bad = h('p', { class: 'state error', role: 'alert', hidden: true, 'data-testid': 'picture-problem' }, tr('mPictureBad'));
      file.addEventListener('change', () => {
        const chosen = file.files?.[0];
        if (!chosen) return;
        void keepPicture(chosen).then((id) => {
          bad.hidden = id !== null;
          if (!id) return;
          const before = picturesOf(workspace.value);
          flush();
          workspace.recordStep(session.id, step.id, { pictureId: id });
          dropPictures(before);
          if (box.isConnected) draw();
        });
      });
      const picture = h('div', { class: 'cover' }, h('div', { class: 'chips' }, file, h('label', { for: 'session-picture', class: 'button secondary' }, tr(step.pictureId ? 'mPictureChange' : 'mPicture')), step.pictureId ? button(tr('mRemove'), 'ghost', () => {
        const before = picturesOf(workspace.value);
        flush();
        workspace.recordStep(session.id, step.id, { pictureId: '' });
        dropPictures(before);
        draw();
      }, { 'aria-label': `${tr('mRemove')}: ${tr('mPictureAlt')}`, 'data-testid': 'picture-remove' }) : null), h('p', { class: 'muted' }, tr('mPictureWarn')), bad, step.pictureId ? picturesView(locale, [step.pictureId]) : null);

      const finish = (): void => {
        flush();
        workspace.finishSession(session.id);
        state.session = null;
        show(tr('mFinished'));
      };
      const ask = h('div', { class: 'confirm', hidden: true, role: 'alertdialog', 'aria-label': tr('mFinish') });
      const tryFinish = (): void => {
        flush();
        const now = workspace.session(session.id) ?? session;
        const open = sessionCounts(now).open;
        const bare = now.steps.filter((s) => s.result === 'failed' && !s.issueId).length;
        if (open === 0 && bare === 0) return finish();
        const back = button(tr('cancel'), 'ghost', () => (ask.hidden = true));
        ask.replaceChildren(...(open > 0 ? [h('p', {}, tr('mFinishAsk', { n: open }))] : []), ...(bare > 0 ? [h('p', {}, tr('mFinishBugs', { n: bare }))] : []), h('div', { class: 'chips' }, button(tr('mFinishYes'), 'danger', finish, { 'data-testid': 'session-finish-yes' }), back));
        ask.hidden = false;
        back.focus();
      };

      const overview = h('ol', { class: 'session-overview' });
      session.steps.forEach((s, i) => overview.append(h('li', {}, button(s.action.length > 70 ? `${s.action.slice(0, 67)}...` : s.action, 'cite', () => go(i), { dir: 'auto', 'aria-current': i === index ? 'step' : undefined }), ' ', pill(locale, s.result))));

      box.replaceChildren(
        h('div', { class: 'scenario-tags' }, h('span', { class: 'tag type-manual', 'data-testid': 'manual-mark' }, tr('mByPerson')), h('span', { class: 'muted', 'data-testid': 'session-progress' }, tr('mProgress', { n: index + 1, total: session.steps.length }))),
        h('h2', { dir: 'auto' }, session.title),
        ...(session.before ? [h('p', { class: 'muted keep-lines', dir: 'auto' }, h('strong', {}, `${tr('mBefore').replace(/\s*\(.*\)/, '')}: `), session.before)] : []),
        h('div', { class: 'session-step', tabindex: '-1', 'data-testid': 'session-step' }, h('p', { class: 'scenario-text keep-lines', dir: 'auto', 'data-testid': 'session-action' }, step.action), step.expected ? h('p', { class: 'keep-lines', dir: 'auto' }, h('strong', {}, `${tr('mExpected')}: `), step.expected) : null),
        results,
        h('div', { class: 'composer' }, h('label', { for: 'session-note' }, tr('mNote')), note),
        picture,
        ...(step.result === 'failed' ? [bugBox(session, step, index)] : []),
        h('div', { class: 'chips' }, button(tr('mPrev'), 'secondary', () => go(index - 1), { disabled: index === 0, 'data-testid': 'session-prev' }), button(tr('mNext'), 'primary', () => go(index + 1), { disabled: index === session.steps.length - 1, 'data-testid': 'session-next' })),
        h('details', {}, h('summary', {}, tr('mCounts', sessionCounts(session))), overview),
        h('div', { class: 'chips' }, button(tr('mFinish'), 'secondary', tryFinish, { 'data-testid': 'session-finish' }), button(tr('mPause'), 'ghost', () => {
          flush();
          workspace.pauseSession(session.id);
          state.session = null;
          show(tr('mPausedSay'));
        }, { 'data-testid': 'session-pause' })),
        ask,
      );
    };
    draw();
    return box;
  };

  /* ---------- Features and requirements ---------- */
  const featureForm = (feature: Feature | null): HTMLElement => {
    const key = feature?.id ?? 'new';
    const name = h('input', { type: 'text', id: `feature-${key}`, dir: 'auto', value: feature?.name ?? '', maxlength: '200', 'data-testid': 'feature-name' });
    const rows = feature ? structuredClone(feature.requirements) : [];
    const list = h('div', { class: 'cover' });
    const draw = (): void =>
      list.replaceChildren(
        ...rows.map((row, i) => {
          const text = h('input', { type: 'text', dir: 'auto', value: row.ref ? `${row.ref}: ${row.text}` : row.text, 'aria-label': `${tr('mReqs')} ${i + 1}`, 'data-testid': 'requirement-text' });
          text.addEventListener('input', () => Object.assign(row, requirementLine(text.value) ?? { ref: '', text: '' }));
          return h('div', { class: 'site-row', 'data-ref': `requirement:${row.id}` }, text, button(tr('mRemove'), 'ghost', () => (rows.splice(i, 1), draw()), { 'aria-label': `${tr('mRemove')}: ${row.text}` }));
        }),
      );
    draw();
    const more = h('textarea', { id: `reqs-${key}`, rows: '3', dir: 'auto', 'data-testid': 'requirement-lines' });
    const form = h('form', { class: 'card', 'data-testid': feature ? 'feature' : 'feature-new' }, h('div', { class: 'builder-field' }, h('label', { for: `feature-${key}` }, tr('mFeatureName')), name), list, h('div', { class: 'builder-field' }, h('label', { for: `reqs-${key}` }, tr('mReqLines')), more), h('div', { class: 'chips' }, h('button', { type: 'submit', class: 'secondary', 'data-testid': 'feature-save' }, tr(feature ? 'mSaveFeature' : 'mAddFeature')), feature ? sureButton(tr('mDelete'), feature.name, () => {
      workspace.removeFeature(feature.id);
      if (state.feature === feature.id) state.feature = 'all';
      show();
    }) : null));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!name.value.trim()) return name.focus();
      const added = more.value.split(/\r?\n/).flatMap((line) => requirementLine(line) ?? []).map((r) => ({ id: newId('r'), ref: r.ref.slice(0, 60), text: r.text.slice(0, 4000) }));
      workspace.saveFeature({ ...(feature ? { id: feature.id } : {}), appId: profile.id, name: name.value, requirements: [...rows, ...added] });
      show(tr('mSaved'));
    });
    return form;
  };

  /* ---------- The list ---------- */
  const last = lastSessions(workspace.value.sessions);
  const features = workspace.value.features.filter((f) => f.appId === profile.id);
  const mine = workspace.value.cases.filter((c) => c.appId === profile.id);
  const sessions = workspace.value.sessions.filter((s) => s.appId === profile.id);
  const saidOf = (c: ManualCase): string => {
    const session = last.get(c.id);
    return session ? sessionResult(session) : 'never';
  };

  const caseRow = (c: ManualCase, beside: { up?: ManualCase; down?: ManualCase }): HTMLElement => {
    const session = last.get(c.id);
    const open = sessions.find((s) => s.caseId === c.id && s.status !== 'finished');
    const reqs = features.flatMap((f) => f.requirements.filter((r) => c.requirementIds.includes(r.id)));
    const result = session ? sessionResult(session) : null;
    return h(
      'li',
      { class: 'scenario', 'data-testid': 'manual-case', 'data-ref': `case:${c.id}` },
      h('div', { class: 'scenario-tags' }, h('span', { class: 'tag' }, tr(c.kind === 'checklist' ? 'mChecklist' : 'mCase')), h('span', { class: 'tag' }, `${tr('prio')}: ${tr(PRIORITY_KEY[c.priority])}`), result ? h('span', { class: `pill ${result}`, 'data-result': result }, resultLabel(locale, result)) : h('span', { class: 'pill' }, tr('mNever')), session ? h('span', { class: 'muted' }, `${tr('mByPerson')} · ${stamp(session.finishedAt)}`) : null),
      h('p', { class: 'scenario-text', dir: 'auto' }, c.title),
      h('p', { class: 'muted', dir: 'auto' }, [tr(c.kind === 'checklist' ? 'mItems' : 'mSteps', { n: c.steps.length }), ...reqs.map((r) => r.ref || r.text)].join(' · ')),
      h('div', { class: 'chips' }, button(tr(open ? 'mContinue' : 'mStart'), 'secondary', () => begin(c.id), { 'data-testid': 'manual-start', 'aria-label': `${tr(open ? 'mContinue' : 'mStart')}: ${c.title}` }), button(tr('mEdit'), 'ghost', () => edit({ ...structuredClone(c) }), { 'aria-label': `${tr('mEdit')}: ${c.title}`, 'data-testid': 'manual-edit' }), button(tr('mDuplicate'), 'ghost', () => {
        workspace.duplicateCase(c.id, (title) => tr('mCopyOf', { title }).slice(0, 300));
        show();
      }, { 'aria-label': `${tr('mDuplicate')}: ${c.title}`, 'data-testid': 'manual-duplicate' }), beside.up ? button(tr('mUp'), 'ghost', () => (workspace.moveCase(c.id, beside.up?.id ?? ''), show()), { 'aria-label': `${tr('mUp')}: ${c.title}` }) : null, beside.down ? button(tr('mDown'), 'ghost', () => (workspace.moveCase(c.id, beside.down?.id ?? ''), show()), { 'aria-label': `${tr('mDown')}: ${c.title}`, 'data-testid': 'manual-down' }) : null, sureButton(tr('mDelete'), c.title, () => (workspace.removeCase(c.id), show()))),
    );
  };
  const begin = (caseId: string): void => {
    const session = workspace.startSession(caseId);
    if (!session) return;
    state.session = session.id;
    show();
  };

  const caseList = (): HTMLElement => {
    const wanted = state.search.trim().toLowerCase();
    const seen = mine.filter((c) => (state.feature === 'all' || (state.feature === 'none' ? !c.featureId : c.featureId === state.feature)) && (state.result === 'all' || saidOf(c) === state.result) && (!wanted || [c.title, c.before, ...c.steps.flatMap((s) => [s.action, s.expected])].some((text) => text.toLowerCase().includes(wanted))));
    if (seen.length === 0) return h('p', { class: 'state', 'data-testid': 'manual-empty' }, tr(mine.length === 0 ? 'mEmpty' : 'mNoMatch'));
    const box = h('div', { class: 'cards' });
    for (const [id, name] of [...features.map((f) => [f.id, f.name] as const), [undefined, tr('mNoFeature')] as const]) {
      const group = seen.filter((c) => (id === undefined ? !features.some((f) => f.id === c.featureId) : c.featureId === id));
      if (group.length === 0) continue;
      const list = h('ul', { class: 'scenarios' });
      group.forEach((c, i) => {
        const [up, down] = [group[i - 1], group[i + 1]];
        list.append(caseRow(c, { ...(up ? { up } : {}), ...(down ? { down } : {}) }));
      });
      box.append(h('div', {}, ...(features.length > 0 ? [h('h2', { class: 'group', dir: 'auto' }, `${name} (${group.length})`)] : []), list));
    }
    return box;
  };

  const pastSession = (s: ManualSession): HTMLElement => {
    const result = sessionResult(s);
    return h(
      'details',
      { class: 'scenario', 'data-testid': 'manual-past' },
      h('summary', { dir: 'auto' }, `${s.title} · ${stamp(s.finishedAt)} `, h('span', { class: `pill ${result}` }, resultLabel(locale, result))),
      h('p', {}, h('span', { class: 'tag type-manual' }, tr('mByPerson')), ' ', tr('mCounts', sessionCounts(s))),
      h('ol', { class: 'mini-steps wrap-long' }, ...s.steps.map((step) => h('li', { dir: 'auto' }, step.action, ' ', pill(locale, step.result), step.note ? h('p', { class: 'muted keep-lines', dir: 'auto' }, step.note) : null, step.pictureId ? picturesView(locale, [step.pictureId]) : null))),
      h('p', { class: 'muted' }, tr('mSessionGone')),
      h('div', {}, sureButton(tr('mDelete'), s.title, () => {
        const before = picturesOf(workspace.value);
        workspace.removeSession(s.id);
        dropPictures(before);
        show();
      })),
    );
  };

  const suggested = (saved: SavedTest): HTMLElement =>
    h('li', { class: 'goal-item' }, h('span', { dir: 'auto' }, saved.title), button(tr('mMake'), 'secondary', () => {
      const steps = saved.test.steps.map((step) => ({ action: sayStep(profile, saved.locale, step, step.kind === 'fill' && step.secret !== undefined), expected: '' }));
      edit({ ...newDraft('case'), locale: saved.locale, title: saved.title, steps: steps.length > 0 ? steps : [{ action: saved.test.source || saved.title, expected: '' }], fromTestId: saved.id, ...(saved.featureId ? { featureId: saved.featureId, requirementIds: [...(saved.requirementIds ?? [])] } : {}) });
    }, { 'data-testid': 'manual-make' }));

  const session = state.session ? workspace.session(state.session) : undefined;
  if (session && session.status !== 'finished') {
    page.append(sessionView(session));
    return page;
  }
  state.session = null;
  if (state.draft) {
    page.append(editor(state.draft));
    return page;
  }

  page.append(h('div', { class: 'chips' }, button(tr('mNewCase'), 'primary', () => edit(newDraft('case')), { 'data-testid': 'manual-new-case' }), button(tr('mNewChecklist'), 'secondary', () => edit(newDraft('checklist')), { 'data-testid': 'manual-new-checklist' })));

  const unfinished = sessions.filter((s) => s.status !== 'finished');
  if (unfinished.length > 0) {
    page.append(h('h2', {}, tr('mOpenSessions')), h('ul', { class: 'goal-list', 'data-testid': 'manual-unfinished' }, ...unfinished.map((s) => h('li', { class: 'goal-item' }, h('span', { dir: 'auto' }, s.title), h('span', { class: 'muted' }, `${tr('mProgress', { n: s.at + 1, total: s.steps.length })} · ${stamp(s.updatedAt)}`), button(tr('mContinue'), 'secondary', () => {
      workspace.changeSession(s.id, (x) => (x.status = 'running'));
      state.session = s.id;
      show();
    }, { 'aria-label': `${tr('mContinue')}: ${s.title}`, 'data-testid': 'manual-continue' }), sureButton(tr('mDelete'), s.title, () => {
      const before = picturesOf(workspace.value);
      workspace.removeSession(s.id);
      dropPictures(before);
      show();
    })))));
  }

  const written = new Set(mine.map((c) => c.fromTestId));
  const waiting = workspace.value.tests.filter((s) => s.appId === profile.id && s.type !== 'automation' && !written.has(s.id));
  if (waiting.length > 0) page.append(h('details', { class: 'editor', open: mine.length === 0 }, h('summary', {}, tr('mSuggested', { n: waiting.length })), h('ul', { class: 'goal-list', 'data-testid': 'manual-suggested' }, ...waiting.map(suggested))));

  // A link to one case has to find it, whatever the list was narrowed to before.
  if (window.location.hash.includes('?at=case')) Object.assign(state, { search: '', feature: 'all', result: 'all' });
  const slot = h('div', {}, caseList());
  if (mine.length > 0) {
    const redraw = (): void => slot.replaceChildren(caseList());
    const search = h('input', { type: 'text', id: 'manual-search', dir: 'auto', value: state.search, 'data-testid': 'manual-search' });
    search.addEventListener('input', () => ((state.search = search.value), redraw()));
    const byFeature = h('select', { id: 'manual-feature', 'data-testid': 'manual-by-feature' });
    for (const [value, label] of [['all', tr('mAll')], ...features.map((f) => [f.id, f.name] as const), ['none', tr('mNoFeature')]] as const) byFeature.append(h('option', { value, selected: state.feature === value }, label));
    byFeature.addEventListener('change', () => ((state.feature = byFeature.value), redraw()));
    const byResult = h('select', { id: 'manual-result', 'data-testid': 'manual-by-result' });
    for (const [value, label] of [['all', tr('mAll')], ['never', tr('mNever')], ...(['passed', 'failed', 'blocked', 'inconclusive'] as const).map((r) => [r, resultLabel(locale, r)] as const)] as const) byResult.append(h('option', { value, selected: state.result === value }, label));
    byResult.addEventListener('change', () => ((state.result = byResult.value), redraw()));
    page.append(h('div', { class: 'builder-add' }, h('div', { class: 'builder-field' }, h('label', { for: 'manual-search' }, tr('mSearch')), search), h('div', { class: 'builder-field' }, h('label', { for: 'manual-feature' }, tr('mFeature')), byFeature), h('div', { class: 'builder-field' }, h('label', { for: 'manual-result' }, tr('mResult')), byResult)));
  }
  page.append(slot);

  // An accepted wording is saved at once; the forms below have to show it, without closing what is open.
  const formsOf = (): HTMLElement[] => [featureForm(null), ...workspace.value.features.filter((f) => f.appId === profile.id).map(featureForm)];
  const forms = h('div', { class: 'cards' }, ...formsOf());
  page.append(criticBox(locale, profile.id, () => forms.replaceChildren(...formsOf())));
  const featureBox = h('details', { class: 'editor', open: state.featuresOpen, 'data-testid': 'features' }, h('summary', {}, tr('mFeatures', { n: features.length })), h('p', { class: 'muted' }, tr('mFeaturesHelp')), forms);
  featureBox.addEventListener('toggle', () => (state.featuresOpen = featureBox.open));
  page.append(featureBox);

  const past = sessions.filter((s) => s.status === 'finished').sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0));
  if (past.length > 0) page.append(h('details', { class: 'editor', 'data-testid': 'manual-history' }, h('summary', {}, tr('mPast', { n: past.length })), h('div', { class: 'cards' }, ...past.slice(0, 50).map(pastSession))));
  page.append(exportBox(locale));
  return page;
}

/** Leaving the page: what was being typed is saved, and a session that was open waits as paused. */
export function leaveManual(): void {
  flush();
  flush = () => undefined;
}
