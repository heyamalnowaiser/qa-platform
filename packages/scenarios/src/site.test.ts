import { describe, expect, it } from 'vitest';
import type { AppMap, AppProfile, PageSurvey } from '@qa/core';
import { suggestSiteScenarios } from './index';

const survey = (over: Partial<PageSurvey>): PageSurvey => ({ url: '', title: '', buttons: [], links: [], fields: [], headings: [], messages: [], values: [], texts: [], issues: [], ...over });
const profile: AppProfile = {
  id: 'site',
  names: { en: 'Site', ar: 'Site' },
  basePath: '',
  startPageId: 'home',
  pages: [
    { id: 'home', route: '', names: { en: ['Home'], ar: ['Home'] } },
    { id: 'p-about', route: 'about', names: { en: ['About'], ar: ['About'] } },
    { id: 'p-blank', route: 'blank', names: { en: ['Blank'], ar: ['Blank'] } },
  ],
  macros: [],
};
const map: AppMap = {
  appId: 'site',
  locale: 'en',
  actions: 3,
  truncated: false,
  states: [
    { id: 's1', pageId: 'home', path: [{ kind: 'open', source: '', pageId: 'home', path: '' }], survey: survey({ headings: ['Welcome'], links: ['About', 'Blank'], buttons: ['Menu', 'Go'], fields: [{ name: 'Search', secret: false, required: false, submit: 'Go' }, { name: 'Password', secret: true, required: true, submit: 'Go' }, { name: 'Notes', secret: false, required: false }] }) },
    { id: 's2', pageId: 'p-about', path: [{ kind: 'open', source: '', pageId: 'p-about', path: 'about' }], survey: survey({ headings: ['Our story'], links: ['About', 'Blank'] }) },
    { id: 's3', pageId: 'p-blank', path: [{ kind: 'open', source: '', pageId: 'p-blank', path: 'blank' }], survey: survey({ links: ['About', 'Blank'] }) },
  ],
  transitions: [
    { from: 's1', to: 's2', action: { kind: 'click', name: 'About' }, newMessages: [], changed: true },
    { from: 's1', to: 's3', action: { kind: 'click', name: 'Blank' }, newMessages: [], changed: true },
    { from: 's2', to: 's2', action: { kind: 'click', name: 'About' }, newMessages: [], changed: true },
  ],
};

describe('suggestSiteScenarios', () => {
  const got = suggestSiteScenarios(profile, map, 'en');
  const rule = (name: string) => got.filter((scenario) => scenario.rule === name);

  it('suggests that every page opens, with a check only where the page has a heading', () => {
    const opens = rule('page-opens');
    expect(opens).toHaveLength(3);
    expect(opens[0]).toMatchObject({ priority: 'high', feature: 'home', sentence: 'Open the Home page, and check that "Welcome" is visible' });
    expect(opens[0]?.steps).toEqual([
      { kind: 'open', source: 'open the Home page', pageId: 'home', path: '' },
      { kind: 'expectVisible', source: 'check that "Welcome" is visible', text: 'Welcome' },
    ]);
    expect(opens.find((scenario) => scenario.feature === 'p-blank')?.steps?.at(-1)).toMatchObject({ kind: 'observe' });
  });

  it('marks every expected text it read from the site as an assumption to confirm', () => {
    for (const scenario of [...rule('page-opens'), ...rule('link-leads')]) {
      expect(scenario.type).toBe('first-manual');
      expect(['expected-from-app', 'expected-unknown']).toContain(scenario.typeReason.code);
    }
  });

  it('suggests a link check only when the page it opens shows something new', () => {
    const leads = rule('link-leads');
    expect(leads).toHaveLength(1);
    expect(leads[0]?.steps?.map((step) => step.kind)).toEqual(['open', 'click', 'expectVisible']);
    expect(leads[0]?.typeReason).toEqual({ code: 'expected-from-app', params: { value: 'Our story' } });
  });

  it('never suggests a check that already held before the press: the proof is a text the page before did not show in any form', () => {
    const before = (texts: string[], after: Partial<PageSurvey>): AppMap => ({
      ...map,
      states: map.states.map((state) => (state.id === 's1' ? { ...state, survey: { ...state.survey, texts } } : state.id === 's2' ? { ...state, survey: { ...state.survey, ...after } } : state)),
    });
    // "Our story" is inside a longer text of the first page, in other letter case: a visible-check for it would hold before the press.
    const next = suggestSiteScenarios(profile, before(['Read OUR STORY so far'], { texts: ['Founded in 1999'] }), 'en').filter((scenario) => scenario.rule === 'link-leads');
    expect(next[0]?.typeReason).toEqual({ code: 'expected-from-app', params: { value: 'Founded in 1999' } });
    // Nothing new to look for: no check is suggested at all, rather than a weak one.
    const none = suggestSiteScenarios(profile, before(['Read OUR STORY so far', 'founded in 1999!'], { texts: ['Founded in 1999'] }), 'en').filter((scenario) => scenario.rule === 'link-leads');
    expect(none).toEqual([]);
  });

  it('tries a field only with its own button, never a secret one, and leaves the judgement to a person', () => {
    const fields = rule('field-answers');
    expect(fields).toHaveLength(1);
    expect(fields[0]?.steps).toMatchObject([{ kind: 'open' }, { kind: 'fill', target: { name: 'Search' }, value: 'test' }, { kind: 'click', target: { name: 'Go' } }, { kind: 'observe' }]);
  });

  it('offers the buttons exploring did not press, and a look by eye that cannot be run', () => {
    expect(rule('button-answers').map((scenario) => scenario.why.params.button)).toEqual(['Menu']);
    expect(rule('look-and-feel').every((scenario) => !scenario.runnable && !scenario.steps)).toBe(true);
  });

  it('gives each suggestion its own id, and the same ids every time', () => {
    expect(new Set(got.map((scenario) => scenario.id)).size).toBe(got.length);
    expect(suggestSiteScenarios(profile, map, 'en').map((scenario) => scenario.id)).toEqual(got.map((scenario) => scenario.id));
  });
});
