import { describe, expect, it } from 'vitest';
import type { AppProfile, Driver, PageSurvey, Step, StepObservation } from '@qa/core';
import { explore } from './explore';

/**
 * A tiny made-up list app, driven without a browser, so each general check can be shown
 * to fire on exactly the fault it is for and to stay silent on the healthy app.
 */
type Fault = 'none' | 'forgets-on-reload' | 'removes-first' | 'wrong-total' | 'jumps' | 'silent' | 'other-words';

const PRICES: Record<string, number> = { A: 10, B: 20 };

const profile: AppProfile = {
  id: 'tiny',
  names: { en: 'Tiny list', ar: 'قائمة صغيرة' },
  basePath: 'tiny/',
  startPageId: 'home',
  pages: [
    { id: 'home', route: '#/', names: { en: ['home'], ar: ['الرئيسية'] } },
    { id: 'list', route: '#/list', names: { en: ['list'], ar: ['القائمة'] } },
  ],
  macros: [
    {
      id: 'add',
      phrases: { en: [{ text: 'add {n} things' }], ar: [{ text: 'أضف {n} أشياء' }] },
      steps: { en: ['Open the home page'], ar: ['افتح صفحة الرئيسية'] },
      each: { en: ['Click "Add: A"', 'Click "Add: B"'], ar: ['اضغط "Add: A"', 'اضغط "Add: B"'] },
    },
  ],
};

function tiny(fault: Fault): Driver {
  let items: string[] = [];
  let page = 'home';
  let message = '';
  const ok: StepObservation = { status: 'ok', note: { code: 'ok', params: {} } };
  const missing: StepObservation = { status: 'not-found', note: { code: 'not-found', params: {} } };
  const survey = (): PageSurvey => {
    const total = items.reduce((sum, item) => sum + (PRICES[item] ?? 0), 0) + (fault === 'wrong-total' && items.length > 1 ? 5 : 0);
    const onList = page === 'list';
    return {
      url: `tiny/#/${onList ? 'list' : ''}`,
      title: 'Tiny',
      buttons: onList ? items.map((item) => `Remove: ${item}`) : Object.keys(PRICES).map((item) => `Add: ${item}`),
      links: ['Home', items.length > 0 ? `List (${items.length})` : 'List'],
      fields: [],
      headings: [onList ? 'Your list' : 'Things'],
      messages: message ? [message] : [],
      values: onList && items.length > 0 ? [{ label: 'Total', value: `${total} SAR` }] : [],
      texts: onList && items.length === 0 ? ['Nothing here yet'] : [],
      rows: onList ? items.map((item) => [item, `${PRICES[item] ?? 0} SAR`, `Remove: ${item}`]) : [],
      issues: [],
    };
  };
  return {
    kind: 'in-page',
    reset: async () => {
      items = [];
      page = 'home';
      message = '';
    },
    perform: async (step: Step): Promise<StepObservation> => {
      if (step.kind === 'open') {
        page = step.pageId;
        message = '';
        return ok;
      }
      if (step.kind !== 'click') return missing;
      const name = step.target.name;
      const current = survey();
      if (![...current.buttons, ...current.links].includes(name)) return missing;
      if (name === 'Home' || name.startsWith('List')) {
        page = name === 'Home' ? 'home' : 'list';
        message = '';
      } else if (name.startsWith('Add: ')) {
        const item = name.slice(5);
        if (!items.includes(item)) items.push(item);
        if (fault === 'jumps' && !items.includes('B')) items.push('B');
        message = fault === 'silent' ? '' : fault === 'other-words' ? 'Saved' : 'Added';
      } else if (name.startsWith('Remove: ')) {
        const item = fault === 'removes-first' ? items[0] : name.slice(8);
        items = items.filter((other) => other !== item);
        message = 'Removed';
      }
      return ok;
    },
    capture: async () => ({ takenAt: 0, url: survey().url, title: 'Tiny', visibleText: '' }),
    survey: async () => survey(),
    reload: async () => {
      message = '';
      if (fault === 'forgets-on-reload') items = [];
    },
  };
}

const run = (fault: Fault, options = {}) => explore(tiny(fault), profile, 'en', { quietMs: 0, pollMs: 0, ...options });

describe('general checks while exploring', { timeout: 60_000 }, () => {
  it('reports nothing on the healthy app', async () => {
    const { findings, map } = await run('none');
    expect(findings).toEqual([]);
    expect(map.truncated).toBe(false);
  });

  it('state lost after a reload', async () => {
    const { findings } = await run('forgets-on-reload');
    const lost = findings.filter((f) => f.code === 'lost-on-reload');
    expect(lost.length).toBeGreaterThan(0);
    expect(lost[0]?.basis).toBe('general');
    expect(lost[0]?.path.length).toBeGreaterThan(0);
  });

  it('skips the reload check for an app that keeps nothing on purpose', async () => {
    const { findings } = await explore(tiny('forgets-on-reload'), { ...profile, keepsStateOnReload: false }, 'en', { quietMs: 0, pollMs: 0 });
    expect(findings.filter((f) => f.code === 'lost-on-reload')).toEqual([]);
  });

  it('the wrong item removed', async () => {
    const { findings } = await run('removes-first');
    expect(findings.some((f) => f.code === 'wrong-item')).toBe(true);
  });

  it('a total that does not add up, with what the screen showed and the steps to see it again', async () => {
    const { findings } = await run('wrong-total');
    const sum = findings.find((f) => f.code === 'sum-mismatch');
    expect(sum?.basis).toBe('general');
    expect(sum?.evidence.join(' ')).toContain('Total');
    expect(sum?.path.some((step) => step.kind === 'click')).toBe(true);
  });

  it('one press that counts twice', async () => {
    const { findings } = await run('jumps');
    expect(findings.some((f) => f.code === 'count-jump')).toBe(true);
  });

  it('a change with no message', async () => {
    const { findings } = await run('silent');
    expect(findings.some((f) => f.code === 'no-confirmation')).toBe(true);
  });

  it('compares with a known-good map only when one is given, and says so', async () => {
    const good = await run('none');
    const alone = await run('other-words');
    expect(alone.findings.filter((f) => f.basis === 'known-good')).toEqual([]);
    const compared = await run('other-words', { knownGood: good.map });
    const differences = compared.findings.filter((f) => f.code === 'differs-from-good');
    expect(differences.length).toBeGreaterThan(0);
    expect(differences.every((f) => f.basis === 'known-good')).toBe(true);
    expect((await run('none', { knownGood: good.map })).findings).toEqual([]);
  });
});

/** A made-up club with a sign-in and four pages, for the checks that need more to compare with. */
type ClubFault = 'none' | 'link-elsewhere' | 'answers-like-leaving' | 'no-refusal' | 'no-heading' | 'only-heading';

const club: AppProfile = {
  id: 'club',
  names: { en: 'Club', ar: 'نادي' },
  basePath: 'club/',
  startPageId: 'home',
  pages: [
    { id: 'home', route: '#/', names: { en: ['home'], ar: ['الرئيسية'] } },
    { id: 'door', route: '#/door', names: { en: ['door'], ar: ['الباب'] } },
    { id: 'rules', route: '#/rules', names: { en: ['rules'], ar: ['القواعد'] } },
    { id: 'desk', route: '#/desk', names: { en: ['desk'], ar: ['المكتب'] } },
  ],
  macros: [
    {
      id: 'enter',
      phrases: { en: [{ text: 'say the word' }], ar: [{ text: 'ادخل' }] },
      steps: { en: ['Open the door page', 'Type "blue42" in "Word"', 'Click "Go in"'], ar: ['افتح صفحة الباب', 'اكتب "blue42" في "Word"', 'اضغط "Go in"'] },
      success: { en: 'Welcome in', ar: 'Welcome in' },
      failure: { en: 'Wrong word', ar: 'Wrong word' },
    },
  ],
};

function clubDriver(fault: ClubFault): Driver {
  const all = ['Chess', 'Tennis', 'Judo'];
  let joined: string[] = [];
  let page = 'home';
  let message = '';
  let word = '';
  const ok: StepObservation = { status: 'ok', note: { code: 'ok', params: {} } };
  const missing: StepObservation = { status: 'not-found', note: { code: 'not-found', params: {} } };
  const survey = (): PageSurvey => ({
    url: `club/${club.pages.find((one) => one.id === page)?.route ?? ''}`,
    title: 'Club',
    buttons: page === 'home' ? all.map((one) => (joined.includes(one) ? `Leave: ${one}` : `Join: ${one}`)) : page === 'door' ? ['Go in'] : [],
    links: ['Rules', 'Desk'],
    fields: page === 'door' ? [{ name: 'Word', secret: true, required: false, submit: 'Go in' }] : [],
    headings: fault === 'no-heading' && page === 'rules' ? [] : [`This is ${page}`],
    messages: message ? [message] : [],
    values: page === 'home' ? [{ label: 'Groups', value: `${joined.length} groups` }] : [],
    texts: page === 'desk' ? ['Open from nine'] : page === 'rules' && fault !== 'only-heading' ? ['Be kind'] : [],
    rows: [],
    issues: [],
  });
  const reset = async (): Promise<void> => {
    joined = [];
    page = 'home';
    message = '';
    word = '';
  };
  return {
    kind: 'in-page',
    reset,
    perform: async (step: Step): Promise<StepObservation> => {
      if (step.kind === 'open') {
        page = step.pageId;
        message = '';
        return ok;
      }
      if (step.kind === 'fill' && page === 'door') {
        word = step.value;
        return ok;
      }
      if (step.kind !== 'click') return missing;
      const name = step.target.name;
      const now = survey();
      if (![...now.buttons, ...now.links].includes(name)) return missing;
      const [verb, item = ''] = name.split(': ');
      if (name === 'Rules' || name === 'Desk') {
        page = fault === 'link-elsewhere' ? 'desk' : name.toLowerCase();
        message = '';
      } else if (name === 'Go in') message = word === 'blue42' ? 'Welcome in' : fault === 'no-refusal' ? 'Something went wrong' : 'Wrong word';
      else if (verb === 'Join') {
        joined.push(item);
        message = fault === 'answers-like-leaving' && item === 'Judo' ? 'You left the group' : 'You are in the group';
      } else {
        joined = joined.filter((one) => one !== item);
        message = 'You left the group';
      }
      return ok;
    },
    capture: async () => ({ takenAt: 0, url: survey().url, title: 'Club', visibleText: '' }),
    survey: async () => survey(),
    reload: async () => {
      message = '';
    },
  };
}

describe('checks that compare one part of the app with the others', { timeout: 60_000 }, () => {
  const codes = async (fault: ClubFault): Promise<string[]> => [...new Set((await explore(clubDriver(fault), club, 'en', { quietMs: 0, pollMs: 0 })).findings.map((f) => `${f.code}: ${f.detail}`))];

  it('says nothing about the healthy app', async () => {
    expect(await codes('none')).toEqual([]);
  });
  it('a link named after one page that opens another', async () => {
    expect(await codes('link-elsewhere')).toEqual(['wrong-page: Rules: desk']);
  });
  it('one button that answers with the words of another action', async () => {
    expect(await codes('answers-like-leaving')).toEqual(['odd-answer: Join: Judo: "You left the group"']);
  });
  it('a wrong password that is not answered with the refusal the profile names', async () => {
    expect(await codes('no-refusal')).toEqual(['wrong-refusal: enter, Word: Wrong word']);
  });
  it('the only page without a heading, and the only one with nothing under it', async () => {
    expect(await codes('no-heading')).toEqual(['no-heading: rules']);
    expect(await codes('only-heading')).toEqual(['empty-page: rules']);
  });
});
