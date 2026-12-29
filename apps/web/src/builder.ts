import { pagePath, surveyShows, type AppMap, type AppProfile, type Locale } from '@qa/core';
import type { DraftStep, Lexicon } from '@qa/language';
import { t, type StringKey } from './i18n';
import { DUMMY_SECRET } from '@qa/authoring';
import { h } from './ui';

/**
 * Builds a test without typing. Every choice is a real thing the map holds: a page that
 * exists, a button or field that was seen, a text the app showed. Nothing is read from a
 * sentence here, so nothing can be misunderstood. The result is the same shared test model
 * a sentence produces, and it runs, saves and exports the same way.
 */

export type BuilderKind = 'open' | 'click' | 'fill' | 'see' | 'nosee' | 'look';

export interface BuilderContext {
  locale: Locale;
  profile: AppProfile;
  map: AppMap | undefined;
  lexicon: Lexicon | undefined;
  /**
   * True for a real website. A secret field there takes either a made-up value, said so and kept with
   * the test, or the user's own value, which is asked for again at every run and never kept.
   */
  realSite: boolean;
  say: (step: DraftStep) => string;
  /** `secrets`: the never-kept values of this run, by the step's place in the list (0 first). */
  onRun: (steps: DraftStep[], secrets: Map<number, string>) => void;
  /** Something is running already, and the user has been told so. */
  refused: () => boolean;
}

export interface Builder {
  element: HTMLElement;
  /** Starts from these steps and, optionally, offers one more thing ready to add. */
  load(steps: DraftStep[], offer?: { kind: BuilderKind; name: string }): void;
}

const KIND_LABEL: Record<BuilderKind, StringKey> = { open: 'bOpen', click: 'bClick', fill: 'bFill', see: 'bSee', nosee: 'bNoSee', look: 'bLook' };
const KINDS: BuilderKind[] = ['open', 'click', 'fill', 'see', 'nosee', 'look'];
const SAMPLES: Record<Locale, string[]> = { en: ['test', 'test@example.com', '12345', 'Riyadh'], ar: ['تجربة', 'test@example.com', '12345', 'الرياض'] };
const MAX_OPTIONS = 120;

/** Values typed for "ask every run" steps. Held here in memory only, beside the step, never inside it. */
const typedSecrets = new WeakMap<DraftStep, string>();

/** What the user is building, per app, so a language switch or a visit to another page does not lose it. */
const drafts = new Map<string, DraftStep[]>();

const unique = (items: string[]): string[] => [...new Set(items.filter((item) => item.trim().length > 0))];
const shorten = (text: string): string => (text.length > 70 ? `${text.slice(0, 67)}...` : text);

export function createBuilder(context: BuilderContext): Builder {
  const { locale, profile, map, lexicon } = context;
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const slot = `${profile.id}:${locale}`;
  let steps: DraftStep[] = drafts.get(slot) ?? [];
  let kind: BuilderKind = 'click';
  let wanted: string | null = null;

  /** The page the test is on after the steps so far, as far as the map knows. */
  const pageNow = (): string => {
    let page = profile.startPageId;
    for (const step of steps) {
      if (step.kind === 'open') page = step.pageId;
      else if (step.kind === 'click') page = lexicon?.leads?.[step.target.name] ?? page;
    }
    return page;
  };
  const here = (pick: (state: AppMap['states'][number]) => string[]): string[] => unique((map?.states ?? []).filter((state) => state.pageId === pageNow()).flatMap(pick));
  const isSecretField = (name: string): boolean => lexicon?.fields.find((field) => field.name === name)?.secret ?? false;

  /**
   * What the screen showed just before the last press or typing, as far as the map knows. A text
   * that was already there proves nothing about the press, so a check for it is marked weak.
   * After opening a page, or with no step yet, nothing is weak: the page is freshly loaded.
   */
  const screenBefore = (upTo: readonly DraftStep[] = steps): AppMap['states'] => {
    let page = profile.startPageId;
    let before: string | null = null;
    for (const step of upTo) {
      if (step.kind === 'open') {
        page = step.pageId;
        before = null;
      } else if (step.kind === 'click') {
        before = page;
        page = lexicon?.leads?.[step.target.name] ?? page;
      } else if (step.kind === 'fill') before = page;
    }
    return before === null ? [] : (map?.states ?? []).filter((state) => state.pageId === before);
  };
  const weak = (text: string, upTo: readonly DraftStep[] = steps): boolean => screenBefore(upTo).some((state) => surveyShows(state.survey, text));

  /** Real choices for one kind of step: what is on the current page first, the rest of the site after. */
  const choices = (): { near: string[]; far: string[] } => {
    if (kind === 'click') {
      const near = here((state) => [...state.survey.buttons, ...state.survey.links]);
      return { near, far: unique(lexicon?.buttons ?? []).filter((name) => !near.includes(name)) };
    }
    if (kind === 'fill') {
      const near = here((state) => state.survey.fields.map((field) => field.name));
      return { near, far: unique((lexicon?.fields ?? []).map((field) => field.name)).filter((name) => !near.includes(name)) };
    }
    if (kind === 'see' || kind === 'nosee') {
      const all = here((state) => [...state.survey.headings, ...state.survey.messages, ...state.survey.texts, ...state.survey.values.map((pair) => pair.value)]);
      // For "is visible", the texts that were not there before the last press come first: those are the checks that prove something.
      const near = kind === 'see' ? [...all.filter((text) => !weak(text)), ...all.filter((text) => weak(text))] : all;
      return { near, far: unique(lexicon?.texts ?? []).filter((name) => !near.includes(name)) };
    }
    return { near: [], far: [] };
  };

  const list = h('ol', { class: 'mini-steps builder-steps', 'data-testid': 'builder-steps' });
  const kindPick = h('select', { id: 'builder-kind', 'data-testid': 'builder-kind' });
  for (const value of KINDS) kindPick.append(h('option', { value }, tr(KIND_LABEL[value])));
  const targetPick = h('select', { id: 'builder-target', 'data-testid': 'builder-target', dir: 'auto' });
  const targetLabel = h('label', { for: 'builder-target' }, tr('bWhich'));
  const valuePick = h('select', { id: 'builder-value', 'data-testid': 'builder-value', dir: 'auto' });
  const valueOwn = h('input', { type: 'text', id: 'builder-own', dir: 'auto', 'data-testid': 'builder-own', placeholder: tr('bOwnValue'), autocomplete: 'off' });
  const valueOwnLabel = h('label', { for: 'builder-own', class: 'muted' }, tr('bOwnValueLabel'));
  const secretNote = h('p', { class: 'muted', 'data-testid': 'builder-secret-note', hidden: true }, tr('bSecretNote'));
  const valueBox = h('div', { class: 'builder-field' }, h('label', { for: 'builder-value' }, tr('bValue')), valuePick, valueOwnLabel, valueOwn, secretNote);
  const targetBox = h('div', { class: 'builder-field' }, targetLabel, targetPick);
  // A check may expect a text that exploring never saw: a message that only appears after a press.
  const textOwn = h('input', { type: 'text', id: 'builder-text', dir: 'auto', 'data-testid': 'builder-text', placeholder: tr('bOwnText'), autocomplete: 'off' });
  const textBox = h('div', { class: 'builder-field' }, h('label', { for: 'builder-text' }, tr('bOwnTextLabel')), textOwn, h('span', { class: 'muted' }, tr('bOwnTextHint')));
  const empty = h('p', { class: 'muted', 'data-testid': 'builder-none' }, '');
  const add = h('button', { type: 'button', class: 'secondary', 'data-testid': 'builder-add' }, tr('bAdd'));
  const run = h('button', { type: 'button', class: 'primary', 'data-testid': 'builder-run' }, tr('bRun'));
  const clear = h('button', { type: 'button', class: 'ghost', 'data-testid': 'builder-clear' }, tr('bClear'));

  const fillOptions = (): void => {
    targetPick.replaceChildren();
    if (kind === 'open') {
      for (const page of profile.pages) targetPick.append(h('option', { value: page.id }, shorten(page.names[locale][0] ?? page.id)));
    } else if (kind !== 'look') {
      const { near, far } = choices();
      const group = (label: string, names: string[], where: 'near' | 'far'): void => {
        if (names.length === 0) return;
        const box = h('optgroup', { label, 'data-group': where });
        for (const name of names.slice(0, MAX_OPTIONS)) {
          const already = kind === 'see' && weak(name);
          box.append(h('option', { value: name, ...(already ? { 'data-weak': 'true' } : {}) }, already ? `${shorten(name)} ${tr('bWeakOption')}` : shorten(name)));
        }
        targetPick.append(box);
      };
      group(tr('bOnThisPage'), near, 'near');
      group(tr('bElsewhere'), far, 'far');
    }
    if (wanted !== null && [...targetPick.options].some((option) => option.value === wanted)) targetPick.value = wanted;
    wanted = null;
    const check = kind === 'see' || kind === 'nosee';
    const listEmpty = kind !== 'look' && targetPick.options.length === 0;
    // A check can always be typed, so it is never a dead end when exploring saw no text.
    const none = listEmpty && !check;
    targetBox.hidden = kind === 'look' || listEmpty;
    textBox.hidden = !check;
    empty.hidden = !none;
    empty.textContent = none ? tr(map ? 'bNothingOfKind' : 'bExploreFirst') : '';
    add.disabled = none;
    valueBox.hidden = kind !== 'fill' || none;
    if (kind === 'fill') fillValues();
  };

  const fillValues = (): void => {
    const field = targetPick.value;
    valuePick.replaceChildren();
    const secret = context.realSite && isSecretField(field);
    // What is typed into a secret field is shown as dots, here and everywhere after.
    valueOwn.type = secret ? 'password' : 'text';
    valueOwn.placeholder = tr(secret ? 'bOwnSecret' : 'bOwnValue');
    valueOwnLabel.textContent = tr(secret ? 'bOwnSecretLabel' : 'bOwnValueLabel');
    secretNote.hidden = !secret;
    if (secret) {
      valuePick.append(h('option', { value: DUMMY_SECRET }, tr('bDummyValue', { value: DUMMY_SECRET })));
      return;
    }
    // The app profile's own demo values for this field come first; general samples after.
    const own = (profile.inputs ?? []).filter((input) => input.field[locale] === field || input.field.en === field || input.field.ar === field).flatMap((input) => input.values);
    for (const value of unique([...own, ...SAMPLES[locale]])) valuePick.append(h('option', { value }, value));
    valuePick.append(h('option', { value: '' }, tr('bEmptyValue')));
  };

  const draftOf = (): DraftStep | null => {
    const name = targetPick.value;
    switch (kind) {
      case 'open': {
        if (!profile.pages.some((page) => page.id === name)) return null;
        const step: DraftStep = { kind: 'open', source: '', pageId: name, path: pagePath(profile, name, locale) };
        return { ...step, source: context.say(step) };
      }
      case 'click': {
        const step: DraftStep = { kind: 'click', source: '', target: { name } };
        return name ? { ...step, source: context.say(step) } : null;
      }
      case 'fill': {
        if (!name) return null;
        if (context.realSite && isSecretField(name)) {
          // The user's own value is never put into the step: it waits beside it for the run, and is asked for again later.
          const own = valueOwn.value;
          const step: DraftStep = own !== '' ? { kind: 'fill', source: '', target: { name }, value: '', secret: 'ask' } : { kind: 'fill', source: '', target: { name }, value: DUMMY_SECRET, secret: 'dummy' };
          const made = { ...step, source: context.say(step) };
          if (own !== '') typedSecrets.set(made, own);
          return made;
        }
        const step: DraftStep = { kind: 'fill', source: '', target: { name }, value: valueOwn.value !== '' ? valueOwn.value : valuePick.value };
        return { ...step, source: context.say(step) };
      }
      case 'see':
      case 'nosee': {
        // A typed expected text wins over the list: it is what the user states, not what exploring happened to see.
        const text = textOwn.value.trim() || name;
        const step: DraftStep = kind === 'see' ? { kind: 'expectVisible', source: '', text } : { kind: 'expectHidden', source: '', text };
        return text ? { ...step, source: context.say(step) } : null;
      }
      case 'look': {
        const step: DraftStep = { kind: 'observe', source: '' };
        return { ...step, source: context.say(step) };
      }
    }
  };

  const render = (): void => {
    drafts.set(slot, steps);
    // Where the test stands after the steps so far, for anyone reading the page (and for the browser tests).
    element.dataset.page = pageNow();
    list.replaceChildren();
    steps.forEach((step, index) => {
      const remove = h('button', { type: 'button', class: 'ghost', 'aria-label': tr('bRemoveN', { n: index + 1 }), 'data-testid': 'builder-remove' }, tr('bRemove'));
      remove.addEventListener('click', () => {
        steps = steps.filter((_step, at) => at !== index);
        render();
      });
      const item = h('li', { dir: 'auto' }, h('span', {}, context.say(step)), ' ');
      if (step.kind === 'fill' && step.secret) item.append(h('span', { class: 'tag', 'data-testid': 'builder-secret', 'data-secret': step.secret }, tr(step.secret === 'ask' ? 'bSecretAsk' : 'bSecretDummy')), ' ');
      if (step.kind === 'expectVisible' && weak(step.text, steps.slice(0, index))) item.append(h('span', { class: 'tag weak', 'data-testid': 'builder-weak' }, tr('bWeakTag')), ' ');
      item.append(remove);
      list.append(item);
    });
    if (steps.length === 0) list.append(h('li', { class: 'muted builder-start' }, tr('bNoSteps')));
    run.disabled = steps.length === 0;
    clear.hidden = steps.length === 0;
    kindPick.value = kind;
    fillOptions();
  };

  kindPick.addEventListener('change', () => {
    kind = kindPick.value as BuilderKind;
    fillOptions();
  });
  targetPick.addEventListener('change', () => {
    if (kind === 'fill') fillValues();
  });
  add.addEventListener('click', () => {
    const step = draftOf();
    if (!step) return;
    steps = [...steps, step];
    valueOwn.value = '';
    textOwn.value = '';
    render();
  });
  clear.addEventListener('click', () => {
    steps = [];
    render();
  });
  run.addEventListener('click', () => {
    if (steps.length === 0 || context.refused()) return;
    // The steps stay in the builder after a run, so one more can be added and the test run again.
    const secrets = new Map<number, string>();
    steps.forEach((step, index) => {
      const typed = typedSecrets.get(step);
      if (typed !== undefined) secrets.set(index, typed);
    });
    context.onRun(steps, secrets);
  });
  // Enter in a box adds the step; it must not send the form the builder sits in.
  for (const box of [textOwn, valueOwn]) {
    box.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      add.click();
    });
  }

  const element = h(
    'section',
    { class: 'builder', 'aria-label': tr('bTitle'), 'data-testid': 'builder' },
    h('p', { class: 'muted' }, tr('bIntro')),
    h('p', { class: 'label' }, tr('bSteps')),
    list,
    h('div', { class: 'builder-add', role: 'group', 'aria-label': tr('bAddGroup') }, h('div', { class: 'builder-field' }, h('label', { for: 'builder-kind' }, tr('bWhat')), kindPick), targetBox, textBox, valueBox, empty, add),
    h('div', { class: 'chips' }, run, clear),
  );
  render();
  return {
    element,
    load(next, offer) {
      steps = next;
      if (offer) {
        kind = offer.kind;
        wanted = offer.name;
      }
      render();
    },
  };
}
