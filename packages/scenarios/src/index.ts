import type { AppMap, AppProfile, Locale, MacroDef, MapState } from '@qa/core';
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
    const phrase = (count?: number): string => first.text.replace('{n}', String(count ?? 1));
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
  const stateByPath = (path: DraftStep[]): MapState | undefined => {
    const want = path.map((s) => stepSignature(s)).join('>');
    return map.states.find((s) => s.path.map((p) => stepSignature(p)).join('>') === want);
  };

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
    for (const field of def.success ? flow.fields : []) {
      if (def.success && def.failure) {
        add({ rule: 'wrong-field', category: 'negative', priority: 'high', type: 'automation', feature: def.id, why: { code: 'wrong-input', params: { field: field.name } }, typeReason: { code: 'stable-check', params: {} }, sentence: join(locale, [w.wrong(name, field.name), w.visible(def.failure[locale]), w.hidden(def.success[locale])]) });
      }
      if (def.success && field.secret) {
        add({ rule: 'empty-secret', category: 'validation', priority: 'high', type: 'automation', feature: def.id, why: { code: 'empty-secret', params: { field: field.name } }, typeReason: { code: 'stable-check', params: {} }, sentence: join(locale, [w.empty(name, field.name), w.hidden(def.success[locale])]) });
      } else {
        add({ rule: 'empty-field', category: 'validation', priority: 'medium', type: 'first-manual', feature: def.id, why: { code: 'empty-input', params: { field: field.name } }, typeReason: { code: 'expected-unknown', params: {} }, sentence: join(locale, [w.empty(name, field.name), w.look]) });
      }
    }
  }

  /* Numbers the app shows after a counted flow: one item, a few, and the most the profile knows. */
  const authFlow = all.find((f) => f.def.success && f.fields.some((x) => x.secret));
  for (const flow of all.filter((f) => f.counted)) {
    for (const page of profile.pages) {
      for (const count of [...new Set([1, 2, flow.max])]) {
        const here = stateByPath([...flow.steps(count), { kind: 'open', source: '', pageId: page.id, path: '' }]);
        // A screen keeps every value it ever showed; the first one recorded belongs to this exact path.
        const lastLabel = here?.survey.values.map((v) => v.label).filter((label, i, labels) => labels.indexOf(label) === i).pop();
        const pair = here?.survey.values.find((v) => v.label === lastLabel);
        if (!here || !pair) continue;
        const broken = here.survey.issues.some((i) => i.code === 'sum-mismatch' || i.code === 'negative-amount');
        add({ rule: 'value-after-flow', category: count === 2 ? 'happy' : 'edge', priority: count === 2 ? 'high' : 'medium', type: 'first-manual', feature: flow.def.id, why: { code: 'money-math', params: { label: pair.label } }, typeReason: { code: broken ? 'looks-wrong' : 'expected-from-app', params: { value: pair.value } }, sentence: join(locale, [flow.phrase(count), w.open(pageName(profile, page.id, locale)), w.value(pair.label, pair.value)]) });
        if (count === 2) {
          const detour = profile.pages.find((p) => p.id !== page.id && p.id !== profile.startPageId) ?? profile.pages.find((p) => p.id !== page.id);
          if (detour) add({ rule: 'leave-and-return', category: 'interruption', priority: 'medium', type: 'first-manual', feature: flow.def.id, why: { code: 'state-kept', params: {} }, typeReason: { code: 'expected-from-app', params: { value: pair.value } }, sentence: join(locale, [flow.phrase(count), w.open(pageName(profile, detour.id, locale)), w.open(pageName(profile, page.id, locale)), w.value(pair.label, pair.value)]) });
        }
      }
    }
  }

  /* What the app answered while exploring: each distinct answer is worth one test. */
  const byAction = new Map<string, Array<{ path: PathStep[]; message: string; authed: boolean; kind: 'click' | 'fill'; tail: string[] }>>();
  for (const t of map.transitions) {
    const from = state(t.from);
    const message = t.newMessages[0];
    if (!from || !message) continue;
    const tail = t.action.kind === 'click' ? [w.click(t.action.name)] : [w.fill(t.action.value, t.action.field), w.click(t.action.submit)];
    const key = t.action.kind === 'click' ? `c:${t.action.name}` : `f:${t.action.field}=${t.action.value}`;
    const list = byAction.get(key) ?? [];
    list.push({ path: from.path, message, authed: usesSecret(from.path, secrets), kind: t.action.kind, tail });
    byAction.set(key, list);
  }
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
      // A message that only repeats what a button already says ("Added") on a click is low value on its own.
      if (best.kind === 'click' && !permission && messages.length === 1 && list.length > 4) continue;
      const isRaw = raw.has(message);
      add({
        rule: permission ? 'permission-answer' : best.kind === 'fill' ? 'input-answer' : 'button-answer',
        category: permission ? 'permission' : best.kind === 'fill' ? 'validation' : 'edge',
        priority: permission ? 'high' : 'medium',
        type: isRaw ? 'first-manual' : 'automation',
        feature: key,
        why: { code: permission ? 'who-may' : best.kind === 'fill' ? 'input-rule' : 'button-rule', params: { message } },
        typeReason: { code: isRaw ? 'raw-message' : 'stable-check', params: { message } },
        sentence: join(locale, [...sayPath(best.path, all, profile, locale), ...best.tail, w.visible(message)]),
      });
    }
  }

  /* Pressing the same submit twice: the rule for a repeat is rarely written down. */
  const repeated = new Set<string>();
  for (const t of map.transitions) {
    if (t.action.kind !== 'fill' || !t.changed) continue;
    const from = state(t.from);
    const id = `${t.action.field}=${t.action.value}`;
    if (!from || repeated.has(id) || secrets.has(t.action.field)) continue;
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
