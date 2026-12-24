import { pagePath, type AppMap, type AppProfile, type Locale } from '@qa/core';
import type { DraftStep, Lexicon } from '@qa/language';
import { t, type StringKey } from './i18n';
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
  /** True for a real website: secret fields are never offered there. */
  realSite: boolean;
  say: (step: DraftStep) => string;
  onRun: (steps: DraftStep[]) => void;
  busy: () => boolean;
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

  /** Real choices for one kind of step: what is on the current page first, the rest of the site after. */
  const choices = (): { near: string[]; far: string[] } => {
    if (kind === 'click') {
      const near = here((state) => [...state.survey.buttons, ...state.survey.links]);
      return { near, far: unique(lexicon?.buttons ?? []).filter((name) => !near.includes(name)) };
    }
    if (kind === 'fill') {
      const allowed = (name: string): boolean => !context.realSite || !(lexicon?.fields.find((field) => field.name === name)?.secret ?? false);
      const near = here((state) => state.survey.fields.map((field) => field.name)).filter(allowed);
      return { near, far: unique((lexicon?.fields ?? []).map((field) => field.name)).filter((name) => allowed(name) && !near.includes(name)) };
    }
    if (kind === 'see' || kind === 'nosee') {
      const near = here((state) => [...state.survey.headings, ...state.survey.messages, ...state.survey.texts, ...state.survey.values.map((pair) => pair.value)]);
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
  const valueOwn = h('input', { type: 'text', id: 'builder-own', dir: 'auto', 'data-testid': 'builder-own', placeholder: tr('bOwnValue') });
  const valueBox = h('div', { class: 'builder-field' }, h('label', { for: 'builder-value' }, tr('bValue')), valuePick, h('label', { for: 'builder-own', class: 'muted' }, tr('bOwnValueLabel')), valueOwn);
  const targetBox = h('div', { class: 'builder-field' }, targetLabel, targetPick);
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
      const group = (label: string, names: string[]): void => {
        if (names.length === 0) return;
        const box = h('optgroup', { label });
        for (const name of names.slice(0, MAX_OPTIONS)) box.append(h('option', { value: name }, shorten(name)));
        targetPick.append(box);
      };
      group(tr('bOnThisPage'), near);
      group(tr('bElsewhere'), far);
    }
    if (wanted !== null && [...targetPick.options].some((option) => option.value === wanted)) targetPick.value = wanted;
    wanted = null;
    const none = kind !== 'look' && targetPick.options.length === 0;
    targetBox.hidden = kind === 'look' || none;
    empty.hidden = !none;
    empty.textContent = none ? tr(map ? 'bNothingOfKind' : 'bExploreFirst') : '';
    add.disabled = none;
    valueBox.hidden = kind !== 'fill' || none;
    if (kind === 'fill') fillValues();
  };

  const fillValues = (): void => {
    const field = targetPick.value;
    // The app profile's own demo values for this field come first; general samples after.
    const own = (profile.inputs ?? []).filter((input) => input.field[locale] === field || input.field.en === field || input.field.ar === field).flatMap((input) => input.values);
    valuePick.replaceChildren();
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
        const step: DraftStep = { kind: 'fill', source: '', target: { name }, value: valueOwn.value !== '' ? valueOwn.value : valuePick.value };
        return name ? { ...step, source: context.say(step) } : null;
      }
      case 'see':
      case 'nosee': {
        const step: DraftStep = kind === 'see' ? { kind: 'expectVisible', source: '', text: name } : { kind: 'expectHidden', source: '', text: name };
        return name ? { ...step, source: context.say(step) } : null;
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
      list.append(h('li', { dir: 'auto' }, h('span', {}, context.say(step)), ' ', remove));
    });
    if (steps.length === 0) list.append(h('li', { class: 'muted builder-start' }, tr('bNoSteps')));
    run.disabled = steps.length === 0 || context.busy();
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
    render();
  });
  clear.addEventListener('click', () => {
    steps = [];
    render();
  });
  run.addEventListener('click', () => {
    if (steps.length === 0 || context.busy()) return;
    // The steps stay in the builder after a run, so one more can be added and the test run again.
    context.onRun(steps);
  });

  const element = h(
    'section',
    { class: 'builder', 'aria-label': tr('bTitle'), 'data-testid': 'builder' },
    h('p', { class: 'muted' }, tr('bIntro')),
    h('p', { class: 'label' }, tr('bSteps')),
    list,
    h('div', { class: 'builder-add', role: 'group', 'aria-label': tr('bAddGroup') }, h('div', { class: 'builder-field' }, h('label', { for: 'builder-kind' }, tr('bWhat')), kindPick), targetBox, valueBox, empty, add),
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
