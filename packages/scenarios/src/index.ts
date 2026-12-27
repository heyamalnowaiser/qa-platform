import { amountOf, counterOf, familyOf, moneyRole, rateIn, typedVariants, withAmount, surveyShows, type AppMap, type AppProfile, type Locale, type MacroDef, type MapState } from '@qa/core';
import { stepSignature, understand, type DraftStep } from '@qa/language';

/**
 * Scenario suggestions, by rule. Every suggestion is built from two things
 * only: the app profile (its flows) and the map the explorer drew (what the
 * app really showed). Nothing here knows a specific app.
 */

export type ScenarioCategory = 'happy' | 'negative' | 'edge' | 'validation' | 'permission' | 'interruption';
export type ScenarioType = 'manual' | 'automation' | 'first-manual';
export type Priority = 'high' | 'medium' | 'low';

/** A machine-readable reason; the UI turns it into Arabic or English. */
export interface Reason {
  code: string;
  params: Record<string, string>;
}

export interface Scenario {
  id: string;
  /** The rule that produced it. */
  rule: string;
  category: ScenarioCategory;
  priority: Priority;
  type: ScenarioType;
  why: Reason;
  typeReason: Reason;
  /** A plain-language test the engine can run. For a manual scenario it is what the person should do. */
  sentence: string;
  /** The flow or page it belongs to. */
  feature: string;
  /** False when a person must do it by hand (nothing to run). */
  runnable: boolean;
  /** Ready steps, when the rule knows them exactly: they are run as they are, with no sentence to read back. */
  steps?: DraftStep[];
}

type PathStep = MapState['path'][number];

const WORDS = {
  en: {
    open: (page: string) => `open the ${page} page`,
    click: (name: string) => `click "${name}"`,
    fill: (value: string, field: string) => `type "${value}" in "${field}"`,
    visible: (text: string) => `check that "${text}" is visible`,
    hidden: (text: string) => `check that "${text}" is not visible`,
    value: (label: string, value: string) => `check that the ${label} is ${value}`,
    look: 'see what happens',
    wrong: (phrase: string, field: string) => `${phrase} but with a wrong ${field.toLowerCase()}`,
    empty: (phrase: string, field: string) => `${phrase} but leave the ${field.toLowerCase()} empty`,
    clear: 'check the message is clear',
    lookAt: (page: string) => `Open the ${page} page on a phone and on a desktop, in Arabic and in English, and look for cut text, wrong alignment and overlapping items`,
    and: 'and ',
    comma: ', ',
  },
  ar: {
    open: (page: string) => `افتح صفحة ${page}`,
    click: (name: string) => `اضغط "${name}"`,
    fill: (value: string, field: string) => `اكتب "${value}" في "${field}"`,
    visible: (text: string) => `تحقق أن "${text}" ظاهر`,
    hidden: (text: string) => `تحقق أن "${text}" غير ظاهر`,
    value: (label: string, value: string) => `تحقق أن ${label} ${value}`,
    look: 'شوف وش يصير',
    wrong: (phrase: string, field: string) => `${phrase} لكن ${field} غلط`,
    empty: (phrase: string, field: string) => `${phrase} لكن بدون ${field}`,
    clear: 'تأكد أن الرسالة واضحة',
    lookAt: (page: string) => `افتح صفحة ${page} من الجوال ومن الكمبيوتر، بالعربي وبالإنجليزي، ودوّر على نص مقطوع أو محاذاة غلط أو عناصر فوق بعض`,
    and: 'و',
    comma: '، ',
  },
} as const;

function join(locale: Locale, parts: string[]): string {
  const w = WORDS[locale];
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(w.comma)}${w.comma}${w.and}${parts[parts.length - 1] ?? ''}`;
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function hash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

interface Flow {
  def: MacroDef;
  /** The wording for each count; index 0 is the plain wording of an uncounted flow. */
  phrase: (count?: number) => string;
  counted: boolean;
  max: number;
  steps: (count?: number) => DraftStep[];
  fields: Array<{ name: string; secret: boolean }>;
}

function flows(profile: AppProfile, locale: Locale, secretFields: ReadonlySet<string>): Flow[] {
  const out: Flow[] = [];
  for (const def of profile.macros) {
    const first = def.phrases[locale][0];
    if (!first) continue;
    const counted = first.text.includes('{n}');
    // "add one item", "أضف منتجين": the profile's own wording for a count comes first; a bare number is the fallback.
    const phrase = (count?: number): string => {
      const n = count ?? 1;
      const fixed = counted ? def.phrases[locale].find((p) => p.count === n && !p.text.includes('{n}')) : undefined;
      return fixed ? fixed.text : first.text.replace('{n}', locale === 'en' && n > 1 ? (NUMBER_WORDS[n] ?? String(n)) : String(n));
    };
    const steps = (count?: number): DraftStep[] => understand(phrase(count), { profile, locale }).parts.flatMap((part) => (part.status === 'ok' ? part.steps : []));
    const fields = steps(1).flatMap((s) => (s.kind === 'fill' ? [{ name: s.target.name, secret: secretFields.has(s.target.name) }] : []));
    out.push({ def, phrase, counted, max: counted ? (def.each?.[locale].length ?? 1) : 0, steps, fields });
  }
  return out;
}

function pageName(profile: AppProfile, pageId: string, locale: Locale): string {
  return profile.pages.find((p) => p.id === pageId)?.names[locale][0] ?? pageId;
}

/** Say a recorded path in plain words, using the flow names where the path is exactly a flow. */
function sayPath(path: PathStep[], all: Flow[], profile: AppProfile, locale: Locale): string[] {
  const w = WORDS[locale];
  const sigs = path.map((s) => stepSignature(s));
  const expansions: Array<{ words: string; sigs: string[] }> = [];
  for (const flow of all) {
    const counts = flow.counted ? Array.from({ length: flow.max }, (_v, i) => i + 1) : [undefined];
    for (const count of counts) {
      const steps = flow.steps(count).filter((s) => s.kind === 'open' || s.kind === 'click' || s.kind === 'fill');
      if (steps.length > 1) expansions.push({ words: flow.phrase(count), sigs: steps.map((s) => stepSignature(s)) });
    }
  }
  expansions.sort((a, b) => b.sigs.length - a.sigs.length);
  const said: string[] = [];
  for (let i = 0; i < path.length; ) {
    const hit = expansions.find((e) => e.sigs.every((sig, k) => sigs[i + k] === sig));
    const step = path[i];
    if (hit) {
      said.push(hit.words);
      i += hit.sigs.length;
    } else if (step) {
      said.push(step.kind === 'open' ? w.open(pageName(profile, step.pageId, locale)) : step.kind === 'click' ? w.click(step.target.name) : w.fill(step.value, step.target.name));
      i++;
    }
  }
  return said;
}

const usesSecret = (path: PathStep[], secrets: ReadonlySet<string>): boolean => path.some((s) => s.kind === 'fill' && secrets.has(s.target.name));

/** Texts the explorer flagged as raw or technical; a person should decide what the app must say instead. */
function rawTexts(map: AppMap): Set<string> {
  const raw = new Set<string>();
  for (const state of map.states) for (const issue of state.survey.issues) if (issue.code === 'raw-text') raw.add(issue.detail);
  return raw;
}

/** The buttons that take away exactly what these presses added ("Remove: ..." for each "Add: ..."). */
function undoFamily(at: MapState, added: string[]): string | undefined {
  const items = added.map((name) => familyOf(name)?.item ?? name);
  const groups = new Map<string, string[]>();
  for (const name of at.survey.buttons) {
    const hit = familyOf(name);
    if (hit && !added.includes(name)) groups.set(hit.family, [...(groups.get(hit.family) ?? []), hit.item]);
  }
  return [...groups].find(([, list]) => list.length === items.length && items.every((item) => list.includes(item)))?.[0];
}

function removeButton(at: MapState, added: string[]): string | undefined {
  const family = undoFamily(at, added);
  const last = added.at(-1);
  return family && last ? `${family}: ${familyOf(last)?.item ?? last}` : undefined;
}

/** A value of the same kind that is certainly another one. */
const wrongOf = (value: string): string => (/^\d+$/.test(value) ? value.replace(/\d$/, (digit) => String((Number(digit) + 1) % 10)) : `${value}x`);

export function suggestScenarios(profile: AppProfile, map: AppMap, locale: Locale): Scenario[] {
  const w = WORDS[locale];
  const secrets = new Set(map.states.flatMap((s) => s.survey.fields.filter((f) => f.secret).map((f) => f.name)));
  const all = flows(profile, locale, secrets);
  const raw = rawTexts(map);
  const out: Scenario[] = [];
  const seen = new Set<string>();
  const add = (s: Omit<Scenario, 'id' | 'runnable'> & { runnable?: boolean }): void => {
    const sentence = capital(s.sentence);
    const id = `sc-${hash(`${profile.id}|${locale}|${s.rule}|${sentence}`)}`;
    if (seen.has(id)) return;
    seen.add(id);
    out.push({ ...s, sentence, id, runnable: s.runnable ?? true });
  };
  const state = (id: string): MapState | undefined => map.states.find((s) => s.id === id);
  // A test starts on the start page, so opening it first changes nothing: two paths that differ only by that are the same path.
  const keyOf = (path: ReadonlyArray<DraftStep | PathStep>): string => {
    const sigs = path.map((s) => stepSignature(s));
    return (sigs[0] === stepSignature({ kind: 'open', source: '', pageId: profile.startPageId, path: '' }) ? sigs.slice(1) : sigs).join('>');
  };
  const byPath = new Map<string, MapState>();
  for (const s of map.states) if (!byPath.has(keyOf(s.path))) byPath.set(keyOf(s.path), s);
  const stateAt = (path: ReadonlyArray<DraftStep | PathStep>): MapState | undefined => byPath.get(keyOf(path));
  const acts = (flow: Flow, count?: number): PathStep[] => flow.steps(count).filter((s): s is Extract<DraftStep, { kind: 'open' | 'click' | 'fill' }> => s.kind === 'open' || s.kind === 'click' || s.kind === 'fill') as PathStep[];
  const open = (pageId: string): PathStep => ({ kind: 'open', source: '', pageId, path: '' });
  const sayStep = (step: PathStep): string => (step.kind === 'open' ? w.open(pageName(profile, step.pageId, locale)) : step.kind === 'click' ? w.click(step.target.name) : w.fill(step.value, step.target.name));
  const controls = (s: MapState): string[] => [...s.survey.buttons, ...s.survey.links];
  const shown = (s: MapState): Set<string> => new Set([...s.survey.messages, ...s.survey.texts, ...s.survey.headings, ...controls(s), ...s.survey.values.map((v) => v.label)]);
  /** The first value recorded for each label: a screen keeps every value it ever showed, and the first belongs to its own path. */
  const valuesAt = (s: MapState): Array<{ label: string; value: string }> => s.survey.values.filter((pair, i, list) => list.findIndex((other) => other.label === pair.label) === i);
  const valueChecks = (pairs: Array<{ label: string; value: string }>): string[] => pairs.slice(0, 4).map((pair) => w.value(pair.label, pair.value));
  const byRule: Reason = { code: 'expected-by-rule', params: {} };

  /* Flows from the profile: the happy path, then the ways to break it. */
  for (const flow of all) {
    const { def } = flow;
    const name = flow.phrase(2);
    if (def.success && !flow.counted) {
      add({ rule: 'flow-works', category: 'happy', priority: 'high', type: 'automation', feature: def.id, why: { code: 'core-flow', params: { flow: name } }, typeReason: { code: 'stable-check', params: {} }, sentence: join(locale, [name, w.visible(def.success[locale])]) });
    }
    if (def.failure && !def.success) {
      add({ rule: 'flow-refused', category: 'negative', priority: 'high', type: 'automation', feature: def.id, why: { code: 'must-refuse', params: { flow: name } }, typeReason: { code: 'stable-check', params: {} }, sentence: join(locale, [name, w.visible(def.failure[locale])]) });
      add({ rule: 'message-clear', category: 'negative', priority: 'low', type: 'manual', feature: def.id, why: { code: 'message-quality', params: {} }, typeReason: { code: 'needs-judgement', params: {} }, sentence: join(locale, [name, w.clear]) });
    }
    // Breaking an input only makes sense for a flow that can succeed.
    const own = def.success ? acts(flow) : [];
    for (const field of def.success ? flow.fields : []) {
      if (def.success && def.failure) {
        add({ rule: 'wrong-field', category: 'negative', priority: 'high', type: 'automation', feature: def.id, why: { code: 'wrong-input', params: { field: field.name } }, typeReason: { code: 'stable-check', params: {} }, sentence: join(locale, [w.wrong(name, field.name), w.visible(def.failure[locale]), w.hidden(def.success[locale])]) });
      }
      // An empty field, said the way a person does it: every step of the flow except typing in that field.
      const without = own.filter((step) => !(step.kind === 'fill' && step.target.name === field.name));
      if (def.success && without.length < own.length) {
        const checks = [...(def.failure ? [w.visible(def.failure[locale])] : []), w.hidden(def.success[locale])];
        add({ rule: field.secret ? 'empty-secret' : 'empty-field', category: 'validation', priority: field.secret ? 'high' : 'medium', type: 'automation', feature: def.id, why: { code: field.secret ? 'empty-secret' : 'empty-input', params: { field: field.name } }, typeReason: { code: 'stable-check', params: {} }, sentence: join(locale, [...without.map(sayStep), ...checks]) });
      }
      // The right value typed the way people really type it (capitals, a number in groups) must still work.
      const typed = own.find((step) => step.kind === 'fill' && step.target.name === field.name);
      if (def.success && !field.secret && typed?.kind === 'fill') {
        for (const variant of typedVariants(typed.value)) {
          add({ rule: 'typed-differently', category: 'edge', priority: 'medium', type: 'automation', feature: def.id, why: { code: 'typing-style', params: { field: field.name } }, typeReason: { code: 'stable-check', params: {} }, sentence: join(locale, [...own.map((step) => (step === typed ? sayStep({ ...typed, value: variant }) : sayStep(step))), w.visible(def.success[locale])]) });
        }
      }
    }
  }

  /* A known flow with a hitch: refused once and then done right, and left half way for another page. */
  for (const { def, phrase } of all) {
    const own = def.success ? acts(all.find((flow) => flow.def === def) as Flow) : [];
    const fills = own.filter((step): step is Extract<PathStep, { kind: 'fill' }> => step.kind === 'fill');
    const key = fills.find((step) => secrets.has(step.target.name)) ?? fills.at(-1);
    if (!def.success || !key) continue;
    const name = phrase(2);
    if (def.failure) {
      const wrong = own.map((step) => (step === key ? { ...key, value: wrongOf(key.value) } : step));
      add({ rule: 'second-try', category: 'edge', priority: 'medium', type: 'first-manual', feature: def.id, why: { code: 'second-try', params: { flow: name } }, typeReason: byRule, sentence: join(locale, [...wrong.map(sayStep), ...own.slice(own.findIndex((step) => step.kind === 'fill')).map(sayStep), w.visible(def.success[locale])]) });
    }
    const firstFill = own.findIndex((step) => step.kind === 'fill');
    const away = profile.pages.find((page) => !own.some((step) => step.kind === 'open' && step.pageId === page.id));
    if (fills.length >= 2 && away) add({ rule: 'left-half-way', category: 'interruption', priority: 'medium', type: 'first-manual', feature: def.id, why: { code: 'left-half-way', params: { flow: name } }, typeReason: byRule, sentence: join(locale, [...own.slice(0, firstFill + 1).map(sayStep), w.open(pageName(profile, away.id, locale)), name, w.visible(def.success[locale])]) });
  }

  /* A counted flow (add items, book appointments), with the sign-in first when the app asks for it. */
  const authFlow = all.find((f) => f.def.success && f.fields.some((x) => x.secret));
  interface Setup {
    steps: PathStep[];
    said: string[];
    state: MapState;
  }
  /** The flow done `count` times and the page opened, as the explorer recorded it: alone when that shows figures, else after signing in. */
  const onPage = (flow: Flow, count: number, pageId: string): Setup | undefined => {
    const alone = { steps: acts(flow, count), said: [flow.phrase(count)] };
    const ways = authFlow && authFlow !== flow ? [alone, { steps: [...acts(authFlow), ...alone.steps], said: [authFlow.phrase(), ...alone.said] }] : [alone];
    for (const way of ways) {
      const steps = [...way.steps, open(pageId)];
      const here = stateAt(steps);
      if (here && here.survey.values.length > 0) return { steps, said: [...way.said, w.open(pageName(profile, pageId, locale))], state: here };
    }
    return undefined;
  };
  /** Input fields handled with their sums below; pressing their button twice is covered there. */
  const summed = new Set<string>();
  /** What the profile says a known bad value must be answered with ("apply an expired coupon" names both the value and the words). */
  const refusalFor = (field: string, value: string): string | undefined => all.find((f) => !f.def.success && f.def.failure && acts(f).some((step) => step.kind === 'fill' && step.target.name === field && step.value === value))?.def.failure?.[locale];
  for (const flow of all.filter((f) => f.counted)) {
    for (const page of profile.pages) {
      const one = onPage(flow, 1, page.id);
      const two = flow.max >= 2 ? onPage(flow, 2, page.id) : undefined;

      /* The figures after one, two, three ... of them. */
      for (let count = 1; count <= flow.max; count++) {
        const at = onPage(flow, count, page.id);
        if (!at) continue;
        const pairs = valuesAt(at.state);
        const last = pairs[pairs.length - 1];
        if (!last) continue;
        const broken = at.state.survey.issues.some((i) => i.code === 'sum-mismatch' || i.code === 'negative-amount' || i.code === 'percent-mismatch');
        add({ rule: 'value-after-flow', category: count === 2 ? 'happy' : 'edge', priority: count === 2 ? 'high' : 'medium', type: 'first-manual', feature: flow.def.id, why: { code: 'money-math', params: { label: last.label } }, typeReason: { code: broken ? 'looks-wrong' : 'expected-from-app', params: { value: last.value } }, sentence: join(locale, [...at.said, ...valueChecks(pairs)]) });
        if (count === 2) {
          const detour = profile.pages.find((p) => p.id !== page.id && p.id !== profile.startPageId) ?? profile.pages.find((p) => p.id !== page.id);
          if (detour) add({ rule: 'leave-and-return', category: 'interruption', priority: 'medium', type: 'first-manual', feature: flow.def.id, why: { code: 'state-kept', params: {} }, typeReason: { code: 'expected-from-app', params: { value: last.value } }, sentence: join(locale, [...at.said.slice(0, -1), w.open(pageName(profile, detour.id, locale)), at.said[at.said.length - 1] ?? '', w.value(last.label, last.value)]) });
        }
      }
      if (!one) continue;
      // Signing in half way: what was gathered as a guest is still there. The figures are the ones the app showed.
      const guest = stateAt([...acts(flow, 2), open(page.id)]);
      if (authFlow && authFlow !== flow && two && guest && valuesAt(guest).length > 0) {
        const after = stateAt([...acts(flow, 2), ...acts(authFlow), open(page.id)]);
        const pairs = after ? valuesAt(after) : [];
        if (pairs.length > 0) add({ rule: 'sign-in-half-way', category: 'interruption', priority: 'high', type: 'first-manual', feature: flow.def.id, why: { code: 'state-kept', params: {} }, typeReason: { code: 'expected-from-app', params: { value: pairs.at(-1)?.value ?? '' } }, sentence: join(locale, [flow.phrase(2), authFlow.phrase(), w.open(pageName(profile, page.id, locale)), ...valueChecks(pairs)]) });
      }
      const added = (count: number): string[] => acts(flow, count).flatMap((step) => (step.kind === 'click' ? [step.target.name] : []));
      const firstItem = added(1)[0];

      /* Taking the last one away again leaves exactly what one alone gives. */
      if (two) {
        const items = added(2).map((name) => familyOf(name)?.item ?? name);
        const undo = undoFamily(two.state, added(2));
        const lastItem = items[items.length - 1];
        // The page with nothing on it, and what it says then.
        const none = stateAt([open(page.id)]);
        const says = none && none.survey.values.length === 0 ? [...none.survey.messages, ...none.survey.texts].find((text) => !shown(two.state).has(text) && !controls(none).includes(text)) : undefined;
        if (undo && says && items[0]) {
          const button = `${undo}: ${items[0]}`;
          add({ rule: 'remove-last', category: 'edge', priority: 'medium', type: 'first-manual', feature: flow.def.id, why: { code: 'remove-last', params: { button, message: says } }, typeReason: byRule, sentence: join(locale, [...one.said, w.click(button), w.visible(says)]) });
        }
        // One press that took everything away ("Empty the cart") leaves the page as if nothing had been there.
        if (says) {
          for (const t of map.transitions) {
            const to = t.from === two.state.id && t.action.kind === 'click' ? state(t.to) : undefined;
            if (!to || t.action.kind !== 'click' || to.pageId !== two.state.pageId || to.survey.values.length > 0 || !shown(to).has(says)) continue;
            add({ rule: 'empty-all', category: 'edge', priority: 'medium', type: 'first-manual', feature: flow.def.id, why: { code: 'remove-last', params: { button: t.action.name, message: says } }, typeReason: { code: 'expected-from-app', params: { value: says } }, sentence: join(locale, [...two.said, w.click(t.action.name), w.visible(says)]) });
          }
        }
        if (undo && lastItem) {
          const button = `${undo}: ${lastItem}`;
          add({ rule: 'remove-item', category: 'edge', priority: 'high', type: 'first-manual', feature: flow.def.id, why: { code: 'remove-one', params: { button } }, typeReason: { code: 'expected-from-app', params: { value: valuesAt(one.state).map((pair) => pair.value).pop() ?? '' } }, sentence: join(locale, [...two.said, w.click(button), ...valueChecks(valuesAt(one.state))]) });
        }
      }

      /* The number in the menu follows what was added. */
      if (flow.max >= 2) {
        const after = stateAt(one.steps.slice(0, -1));
        const counter = after ? controls(after).find((name) => counterOf(name).count === 1) : undefined;
        if (counter) {
          const expected = counter.replace(/\d+(?=\D*$)/, '2');
          add({ rule: 'count-shown', category: 'happy', priority: 'medium', type: 'first-manual', feature: flow.def.id, why: { code: 'count-shown', params: { name: counterOf(counter).base } }, typeReason: byRule, sentence: join(locale, [...(two ?? one).said.slice(0, -2), flow.phrase(2), w.visible(expected)]) });
        }
      }

      /* The same one twice: either the app says so, or everything doubles. */
      const before = stateAt(one.steps.slice(0, -2));
      const press = (from: MapState | undefined, name: string): AppMap['transitions'][number] | undefined => (from ? map.transitions.find((t) => t.from === from.id && t.action.kind === 'click' && t.action.name === name) : undefined);
      const firstPress = firstItem ? press(before, firstItem) : undefined;
      if (firstItem && firstPress) {
        const answer = firstPress.newMessages[0] ?? '';
        // The shortest recorded place where pressing it works the same way.
        const works = map.transitions.filter((t) => t.action.kind === 'click' && t.action.name === firstItem && (t.newMessages[0] ?? '') === answer && t.changed);
        const from = works.map((t) => state(t.from)).filter((s): s is MapState => !!s).sort((a, b) => a.path.length - b.path.length)[0];
        const again = press(state(firstPress.to), firstItem);
        const differs = !!again?.newMessages[0] && again.newMessages[0] !== answer;
        if (from && !differs) {
          const doubled = valuesAt(one.state).flatMap((pair) => {
            const n = amountOf(pair.value);
            return n === null ? [] : [{ label: pair.label, value: withAmount(pair.value, n * 2) }];
          });
          if (doubled.length > 0) add({ rule: 'same-item-twice', category: 'edge', priority: 'medium', type: 'first-manual', feature: flow.def.id, why: { code: 'same-twice', params: { button: firstItem } }, typeReason: byRule, sentence: join(locale, [...sayPath(from.path, all, profile, locale), w.click(firstItem), w.click(firstItem), one.said[one.said.length - 1] ?? '', ...valueChecks(doubled)]) });
        }
      }

      /* Codes typed on this page (a coupon, an insurance number), with the sums they must give. */
      const base = two ?? one;
      const figures = valuesAt(base.state);
      const role = (wanted: string): { label: string; value: string } | undefined => {
        const hits = figures.filter((pair) => moneyRole(pair.label) === wanted && amountOf(pair.value) !== null);
        return hits.length === 1 ? hits[0] : undefined;
      };
      for (const field of base.state.survey.fields) {
        const input = profile.inputs?.find((i) => i.field[locale] === field.name);
        const submit = field.submit;
        if (!input || !submit || secrets.has(field.name)) continue;
        summed.add(field.name);
        const send = (value: string): string[] => [w.fill(value, field.name), w.click(submit)];
        for (const value of input.values) {
          // The profile says what a known refusal must read; otherwise the app's own answer is the rule to keep.
          const refusal = refusalFor(field.name, value);
          const answered = map.transitions.find((t) => t.from === base.state.id && t.action.kind === 'fill' && t.action.field === field.name && t.action.value === value)?.newMessages[0];
          const message = refusal ?? answered;
          if (!message) continue;
          const isRaw = !refusal && raw.has(message);
          const rate = refusal ? null : rateIn(message);
          const [before2, minus, result] = [role('base'), role('minus'), role('result')];
          const feature = `f:${field.name}=${value}`;
          if (rate !== null && before2 && minus && result) {
            const whole = amountOf(before2.value) ?? 0;
            const sums = [w.value(result.label, withAmount(result.value, whole - whole * rate)), w.value(minus.label, withAmount(minus.value, whole * rate)), w.value(before2.label, before2.value)];
            const why = { code: 'sums', params: { message } };
            add({ rule: 'input-sums', category: 'happy', priority: 'high', type: 'first-manual', feature, why, typeReason: byRule, sentence: join(locale, [...base.said, ...send(value), w.visible(message), ...sums]) });
            add({ rule: 'submit-twice', category: 'interruption', priority: 'high', type: 'first-manual', feature, why: { code: 'double-submit', params: { button: submit } }, typeReason: byRule, sentence: join(locale, [...base.said, ...send(value), ...send(value), ...sums]) });
            // The code stays when the person goes away and comes back.
            const elsewhere = profile.pages.find((other) => other.id !== page.id);
            if (elsewhere) add({ rule: 'code-kept', category: 'interruption', priority: 'medium', type: 'first-manual', feature, why: { code: 'state-kept', params: {} }, typeReason: byRule, sentence: join(locale, [...base.said, ...send(value), w.open(pageName(profile, elsewhere.id, locale)), base.said.at(-1) ?? '', ...sums]) });
            // A refused code first, then this one: the first must leave nothing behind.
            const refused = input.values.find((other) => other !== value && refusalFor(field.name, other)) ?? input.values.find((other) => other !== value && !map.transitions.some((t) => t.from === base.state.id && t.action.kind === 'fill' && t.action.field === field.name && t.action.value === other && rateIn(t.newMessages[0] ?? '') !== null));
            if (refused) add({ rule: 'second-code', category: 'edge', priority: 'medium', type: 'first-manual', feature, why: { code: 'second-code', params: { value: refused } }, typeReason: byRule, sentence: join(locale, [...base.said, ...send(refused), ...send(value), ...sums]) });
            // Taking one away after the code: the percentage follows what is left.
            const removal = two && base === two ? removeButton(two.state, added(2)) : undefined;
            const [wholeOfOne] = valuesAt(one.state).filter((pair) => pair.label === before2.label).map((pair) => amountOf(pair.value));
            if (removal && wholeOfOne) add({ rule: 'remove-after-code', category: 'edge', priority: 'medium', type: 'first-manual', feature, why: { code: 'remove-one', params: { button: removal } }, typeReason: byRule, sentence: join(locale, [...base.said, ...send(value), w.click(removal), w.value(result.label, withAmount(result.value, wholeOfOne - wholeOfOne * rate)), w.value(minus.label, withAmount(minus.value, wholeOfOne * rate))]) });
            for (const variant of typedVariants(value)) {
              add({ rule: 'typed-differently', category: 'edge', priority: 'medium', type: 'first-manual', feature, why: { code: 'typing-style', params: { field: field.name } }, typeReason: byRule, sentence: join(locale, [...base.said, ...send(variant), w.visible(message), ...sums.slice(0, 1)]) });
            }
          } else {
            // A code that is refused must say so and leave every figure as it was.
            add({ rule: 'input-refused', category: 'negative', priority: 'high', type: isRaw ? 'first-manual' : 'automation', feature, why: { code: 'must-stay', params: { message } }, typeReason: { code: isRaw ? 'raw-message' : 'stable-check', params: { message } }, sentence: join(locale, [...base.said, ...send(value), w.visible(message), ...valueChecks([minus, result, before2].filter((pair): pair is { label: string; value: string } => !!pair))]) });
          }
        }
      }

      /* The same page with nothing on it yet says so. */
      const empty = stateAt([open(page.id)]);
      const note = empty ? [...empty.survey.messages, ...empty.survey.texts].find((text) => !shown(one.state).has(text) && !controls(empty).includes(text)) : undefined;
      if (empty && note && empty.survey.values.length === 0) {
        add({ rule: 'empty-state', category: 'edge', priority: 'medium', type: 'first-manual', feature: page.id, why: { code: 'empty-state', params: { page: pageName(profile, page.id, locale) } }, typeReason: { code: 'expected-from-app', params: { value: note } }, sentence: join(locale, [w.open(pageName(profile, page.id, locale)), w.visible(note)]) });
      }
    }
  }

  /* Signing out: the way back out of the account must really end the session. */
  const home = map.states[0];
  const signedIn = authFlow ? stateAt(acts(authFlow)) : undefined;
  if (authFlow && home && signedIn && authFlow.def.success) {
    const names = (s: MapState): string[] => controls(s).map((name) => counterOf(name).base);
    for (const exit of controls(signedIn).filter((name) => !names(home).includes(counterOf(name).base))) {
      const move = map.transitions.find((t) => t.from === signedIn.id && t.action.kind === 'click' && t.action.name === exit);
      const to = move ? state(move.to) : undefined;
      if (!to || shown(to).has(authFlow.def.success[locale]) || to.id === signedIn.id) continue;
      const back = controls(home).find((name) => !names(signedIn).includes(counterOf(name).base) && controls(to).includes(name));
      add({ rule: 'sign-out', category: 'permission', priority: 'high', type: 'automation', feature: authFlow.def.id, why: { code: 'sign-out', params: { button: exit } }, typeReason: { code: 'stable-check', params: {} }, sentence: join(locale, [authFlow.phrase(), w.click(exit), ...(back ? [w.visible(back)] : []), w.hidden(authFlow.def.success[locale])]) });
      break;
    }
  }

  /* What the app answered while exploring: each distinct answer is worth one test. */
  const byAction = new Map<string, Array<{ path: PathStep[]; message: string; authed: boolean; kind: 'click' | 'fill'; tail: string[]; variants: string[][] }>>();
  for (const t of map.transitions) {
    const from = state(t.from);
    const told = t.newMessages[0];
    if (!from || !told) continue;
    const message = (t.action.kind === 'fill' ? refusalFor(t.action.field, t.action.value) : undefined) ?? told;
    const action = t.action;
    const tail = action.kind === 'click' ? [w.click(action.name)] : [w.fill(action.value, action.field), w.click(action.submit)];
    // An accepted code typed in small letters or capitals must be answered the same way.
    const variants = action.kind === 'fill' && rateIn(message) !== null && !secrets.has(action.field) ? typedVariants(action.value).map((value) => [w.fill(value, action.field), w.click(action.submit)]) : [];
    const key = t.action.kind === 'click' ? `c:${t.action.name}` : `f:${t.action.field}=${t.action.value}`;
    const list = byAction.get(key) ?? [];
    list.push({ path: from.path, message, authed: usesSecret(from.path, secrets), kind: t.action.kind, tail, variants });
    byAction.set(key, list);
  }
  const families = new Set<string>();
  for (const [key, list] of byAction) {
    const messages = [...new Set(list.map((x) => x.message))];
    for (const message of messages) {
      const cases = list.filter((x) => x.message === message).sort((a, b) => a.path.length - b.path.length);
      const best = cases[0];
      if (!best) continue;
      // The same button answers differently for a signed-in user: that difference is a permission rule.
      const guestOnly = cases.every((x) => !x.authed) && list.some((x) => x.authed && x.message !== message);
      const authedOnly = cases.every((x) => x.authed) && list.some((x) => !x.authed && x.message !== message);
      const permission = !!authFlow && (guestOnly || authedOnly);
      // Every button of a list ("Add to cart: ...") answers the same way: one of them is enough.
      const family = key.startsWith('c:') ? familyOf(key.slice(2))?.family : undefined;
      if (family) {
        const id = `${family}|${message}|${permission}`;
        if (families.has(id)) continue;
        families.add(id);
      }
      const isRaw = raw.has(message);
      // Pressing the very button the way here ended with is a repeat: say both presses, so nobody reads them as one.
      const lastStep = best.path[best.path.length - 1];
      const repeat = best.kind === 'click' && lastStep?.kind === 'click' && key === `c:${lastStep.target.name}`;
      const lead = repeat ? [...sayPath(best.path.slice(0, -1), all, profile, locale), w.click(lastStep.target.name)] : sayPath(best.path, all, profile, locale);
      add({
        rule: permission ? 'permission-answer' : best.kind === 'fill' ? 'input-answer' : 'button-answer',
        category: permission ? 'permission' : best.kind === 'fill' ? 'validation' : 'edge',
        priority: permission ? 'high' : 'medium',
        type: isRaw ? 'first-manual' : 'automation',
        feature: key,
        why: { code: permission ? 'who-may' : best.kind === 'fill' ? 'input-rule' : 'button-rule', params: { message } },
        typeReason: { code: isRaw ? 'raw-message' : 'stable-check', params: { message } },
        sentence: join(locale, [...lead, ...best.tail, w.visible(message)]),
      });
      for (const variant of best.variants) {
        add({ rule: 'typed-differently', category: 'edge', priority: 'medium', type: 'automation', feature: key, why: { code: 'typing-style', params: { field: key.slice(2, key.lastIndexOf('=')) } }, typeReason: { code: 'stable-check', params: { message } }, sentence: join(locale, [...sayPath(best.path, all, profile, locale), ...variant, w.visible(message)]) });
      }
    }
  }

  /* Pressing the same submit twice: the rule for a repeat is rarely written down. */
  const repeated = new Set<string>();
  for (const t of map.transitions) {
    if (t.action.kind !== 'fill' || !t.changed) continue;
    const from = state(t.from);
    const id = `${t.action.field}=${t.action.value}`;
    if (!from || repeated.has(id) || secrets.has(t.action.field) || summed.has(t.action.field)) continue;
    repeated.add(id);
    add({ rule: 'submit-twice', category: 'interruption', priority: 'medium', type: 'first-manual', feature: `f:${id}`, why: { code: 'double-submit', params: { button: t.action.submit } }, typeReason: { code: 'expected-unknown', params: {} }, sentence: join(locale, [...sayPath(from.path, all, profile, locale), w.fill(t.action.value, t.action.field), w.click(t.action.submit), w.click(t.action.submit), w.look]) });
  }

  /* Pages a guest can open: whether they should is a product decision. */
  if (authFlow) {
    const authPage = authFlow.steps(1).find((s) => s.kind === 'open');
    for (const page of profile.pages) {
      if (page.id === profile.startPageId || (authPage?.kind === 'open' && authPage.pageId === page.id)) continue;
      add({ rule: 'guest-opens-page', category: 'permission', priority: 'medium', type: 'first-manual', feature: page.id, why: { code: 'guest-access', params: { page: pageName(profile, page.id, locale) } }, typeReason: { code: 'needs-product-answer', params: {} }, sentence: join(locale, [w.open(pageName(profile, page.id, locale)), w.look]) });
    }
  }

  /* Things only a person can judge. */
  for (const page of profile.pages) {
    add({ rule: 'look-and-feel', category: 'edge', priority: 'low', type: 'manual', feature: page.id, why: { code: 'layout', params: {} }, typeReason: { code: 'needs-human-eye', params: {} }, sentence: w.lookAt(pageName(profile, page.id, locale)), runnable: false });
  }

  const rank: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
  return out.sort((a, b) => rank[a.priority] - rank[b.priority]);
}

/** Scenarios that belong to one page or flow; used when the user asks for a broad goal such as "test the cart". */
export function scenariosFor(scenarios: Scenario[], profile: AppProfile, locale: Locale, pageId: string | undefined): Scenario[] {
  if (!pageId) return scenarios;
  const name = WORDS[locale].open(pageName(profile, pageId, locale)).toLowerCase();
  const flowIds = new Set(profile.macros.filter((m) => (m.steps?.[locale] ?? []).concat(m.phrases[locale].map((p) => p.text)).some((s) => s.toLowerCase().includes(pageName(profile, pageId, locale).toLowerCase()))).map((m) => m.id));
  return scenarios.filter((s) => s.feature === pageId || flowIds.has(s.feature) || s.sentence.toLowerCase().includes(name));
}

/* ---------- A site that was explored by reading only ---------- */

const SITE_CAPS = { pages: 10, links: 12, perPage: 4, fields: 4, buttons: 3, looks: 5 } as const;
const SAMPLE: Record<Locale, string> = { en: 'test', ar: '\u062A\u062C\u0631\u0628\u0629' };

/**
 * Suggestions for a website the engine only read (see exploreSite): there is no app profile with flows,
 * so the rules are the ones that hold for any site. Each expected text was read from the site itself,
 * so every check is marked as an assumption for the user to confirm. Rule-based; no AI.
 * Each suggestion carries its exact steps, so running it needs no sentence to be understood.
 */
export function suggestSiteScenarios(profile: AppProfile, map: AppMap, locale: Locale): Scenario[] {
  const w = WORDS[locale];
  const out: Scenario[] = [];
  const seen = new Set<string>();
  const add = (s: Omit<Scenario, 'id' | 'runnable'> & { runnable?: boolean }): void => {
    const sentence = capital(s.sentence);
    const id = `sc-${hash(`${profile.id}|${locale}|${s.rule}|${sentence}`)}`;
    if (seen.has(id)) return;
    seen.add(id);
    out.push({ ...s, sentence, id, runnable: s.runnable ?? true });
  };
  const name = (pageId: string): string => pageName(profile, pageId, locale);
  const route = (pageId: string): string => profile.pages.find((page) => page.id === pageId)?.route ?? '';
  const open = (pageId: string): DraftStep => ({ kind: 'open', source: w.open(name(pageId)), pageId, path: route(pageId) });
  const see = (text: string): DraftStep => ({ kind: 'expectVisible', source: w.visible(text), text });
  const usable = (text: string): boolean => text.length >= 2 && text.length <= 80;
  const byId = new Map(map.states.map((state) => [state.id, state]));

  /* Every page opens and shows its own heading. */
  for (const state of map.states.slice(0, SITE_CAPS.pages)) {
    const heading = state.survey.headings.find(usable);
    const first = state.pageId === profile.startPageId;
    if (heading) {
      add({ rule: 'page-opens', category: 'happy', priority: first ? 'high' : 'medium', type: 'first-manual', feature: state.pageId, why: { code: 'page-opens', params: { page: name(state.pageId) } }, typeReason: { code: 'expected-from-app', params: { value: heading } }, sentence: join(locale, [w.open(name(state.pageId)), w.visible(heading)]), steps: [open(state.pageId), see(heading)] });
    } else {
      add({ rule: 'page-opens', category: 'happy', priority: first ? 'high' : 'medium', type: 'first-manual', feature: state.pageId, why: { code: 'page-opens', params: { page: name(state.pageId) } }, typeReason: { code: 'expected-unknown', params: {} }, sentence: join(locale, [w.open(name(state.pageId)), w.look]), steps: [open(state.pageId), { kind: 'observe', source: w.look }] });
    }
  }

  /* A link leads where it says: the page it opens shows something the page before it did not. */
  let links = 0;
  const perPage = new Map<string, number>();
  for (const t of map.transitions) {
    if (links >= SITE_CAPS.links || t.action.kind !== 'click' || t.from === t.to) continue;
    const from = byId.get(t.from);
    const to = byId.get(t.to);
    if (!from || !to || (perPage.get(from.id) ?? 0) >= SITE_CAPS.perPage) continue;
    // The proof is a text the page before did not show in any form. A check that already held before the press proves nothing about it.
    const proof = [...to.survey.headings, ...to.survey.texts.slice(0, 10)].find((text) => usable(text) && !surveyShows(from.survey, text));
    if (!proof) continue;
    links++;
    perPage.set(from.id, (perPage.get(from.id) ?? 0) + 1);
    const click: DraftStep = { kind: 'click', source: w.click(t.action.name), target: { name: t.action.name } };
    add({ rule: 'link-leads', category: 'happy', priority: 'medium', type: 'first-manual', feature: from.pageId, why: { code: 'link-leads', params: { link: t.action.name } }, typeReason: { code: 'expected-from-app', params: { value: proof } }, sentence: join(locale, [w.open(name(from.pageId)), w.click(t.action.name), w.visible(proof)]), steps: [open(from.pageId), click, see(proof)] });
  }

  /* A field with its own button: what the site answers is for a person to judge. Secret fields are never touched. */
  let fields = 0;
  const tried = new Set<string>();
  for (const state of map.states) {
    for (const field of state.survey.fields) {
      if (fields >= SITE_CAPS.fields || field.secret || !field.submit || tried.has(field.name)) continue;
      tried.add(field.name);
      fields++;
      const fill: DraftStep = { kind: 'fill', source: w.fill(SAMPLE[locale], field.name), target: { name: field.name }, value: SAMPLE[locale] };
      const click: DraftStep = { kind: 'click', source: w.click(field.submit), target: { name: field.submit } };
      add({ rule: 'field-answers', category: 'validation', priority: 'medium', type: 'first-manual', feature: state.pageId, why: { code: 'field-answers', params: { field: field.name } }, typeReason: { code: 'expected-unknown', params: {} }, sentence: join(locale, [w.open(name(state.pageId)), w.fill(SAMPLE[locale], field.name), w.click(field.submit), w.look]), steps: [open(state.pageId), fill, click, { kind: 'observe', source: w.look }] });
    }
  }

  /* A button on the first page: exploring did not press it, so nobody knows yet what it does. */
  const home = map.states.find((state) => state.pageId === profile.startPageId);
  const submits = new Set(map.states.flatMap((state) => state.survey.fields.map((field) => field.submit ?? '')));
  for (const button of (home?.survey.buttons ?? []).filter((text) => usable(text) && !submits.has(text)).slice(0, SITE_CAPS.buttons)) {
    const click: DraftStep = { kind: 'click', source: w.click(button), target: { name: button } };
    add({ rule: 'button-answers', category: 'edge', priority: 'low', type: 'first-manual', feature: profile.startPageId, why: { code: 'button-answers', params: { button } }, typeReason: { code: 'expected-unknown', params: {} }, sentence: join(locale, [w.open(name(profile.startPageId)), w.click(button), w.look]), steps: [open(profile.startPageId), click, { kind: 'observe', source: w.look }] });
  }

  /* Things only a person can judge. */
  for (const page of profile.pages.slice(0, SITE_CAPS.looks)) {
    add({ rule: 'look-and-feel', category: 'edge', priority: 'low', type: 'manual', feature: page.id, why: { code: 'layout', params: {} }, typeReason: { code: 'needs-human-eye', params: {} }, sentence: w.lookAt(name(page.id)), runnable: false });
  }

  const rank: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
  return out.sort((a, b) => rank[a.priority] - rank[b.priority]);
}
