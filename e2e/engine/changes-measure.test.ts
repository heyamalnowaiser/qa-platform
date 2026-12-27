import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { selectTests, type KnownTest } from '@qa/changes';
import { describe, expect, it } from 'vitest';

/**
 * Change-aware testing against diffs with known answers. The set was written by an AI agent that had not seen the
 * rules, and was committed after them. The number that matters is "wrongly skipped": an affected test left out.
 * `npm run benchmark:changes` measures and rewrites the published file, whatever the numbers are.
 */
const ROOT = resolve(import.meta.dirname, '..', '..');
const FILE = resolve(ROOT, 'apps/web/public/quality/changes.json');

interface SetTest {
  id: string;
  title: string;
  steps: Array<{ kind: string; path?: string; name?: string; text?: string }>;
  pages: string[];
}
interface ChangeSet {
  projects: Array<{ id: string; layout: string; pages: Array<{ route: string; name: string }>; tests: SetTest[]; cases: Array<{ id: string; what: string; diff: string; affected: string[]; why: string }> }>;
}
interface Score {
  set: string;
  projects: number;
  cases: number;
  /** Tests that should have been chosen, over all cases, and how many were. */
  affected: number;
  chosenRightly: number;
  wronglySkipped: string[];
  /** Tests that did not need to be chosen, and how many were. */
  notAffected: number;
  chosenNeedlessly: number;
  /** Cases where everything was chosen because the change could not be tied to a page. */
  everything: number;
}
export interface ChangeResults {
  generatedAt: string;
  sets: Score[];
}

const known = (test: SetTest): KnownTest => ({ id: test.id, title: test.title, pages: test.pages, words: test.steps.flatMap((step) => [step.name, step.text].filter((one): one is string => one !== undefined)) });

export function scoreSet(id: string): Score {
  const set = JSON.parse(readFileSync(resolve(ROOT, `benchmark/changes/${id}.json`), 'utf8')) as ChangeSet;
  const score: Score = { set: id, projects: set.projects.length, cases: 0, affected: 0, chosenRightly: 0, wronglySkipped: [], notAffected: 0, chosenNeedlessly: 0, everything: 0 };
  for (const project of set.projects)
    for (const one of project.cases) {
      const got = selectTests(one.diff, project.tests.map(known), project.pages.map((page) => page.route));
      const chosen = new Set(got.selected.map((each) => each.id));
      // Nothing is left out silently: every test is in one of the two lists.
      expect(got.selected.length + got.skipped.length).toBe(project.tests.length);
      score.cases++;
      if (got.everything) score.everything++;
      for (const test of project.tests) {
        const wanted = one.affected.includes(test.id);
        const has = chosen.has(test.id);
        if (wanted) score.affected++;
        else score.notAffected++;
        if (wanted && has) score.chosenRightly++;
        if (!wanted && has) score.chosenNeedlessly++;
        if (wanted && !has) score.wronglySkipped.push(`${project.id} ${one.id} (${one.what}): ${test.id}`);
      }
    }
  return score;
}

const SETS = ['set-1', 'set-2'].filter((id) => existsSync(resolve(ROOT, `benchmark/changes/${id}.json`)));

describe('change-aware testing, measured', () => {
  it.runIf(process.env.RUN_BENCHMARK === 'changes')('on every known-answer set', () => {
    const results: ChangeResults = { generatedAt: new Date().toISOString(), sets: SETS.map(scoreSet) };
    writeFileSync(process.env.CHANGES_FILE ?? FILE, `${JSON.stringify(results, null, 1)}\n`, 'utf8');
  });
  it('the published numbers are the numbers of the rules as they are', () => {
    if (process.env.RUN_BENCHMARK === 'changes') return;
    const published = JSON.parse(readFileSync(FILE, 'utf8')) as ChangeResults;
    expect(published.sets).toEqual(SETS.map(scoreSet));
  });
});
