import { bareProfile, failureIssue, questionText, readReport, reportIssue, testFromReport, type ReportReading, sayStep, sealSecrets, secretByName, secretFieldOf, secretSteps, siteFindingIssue, tellStep, type About } from '@qa/authoring';
import type { CheckKind, CheckResult } from '@qa/checks';
import { type AppProfile, hideSecrets, isActionAddress, type Locale, type RunResult, type Step, type TestCase } from '@qa/core';
import type { SiteData } from '@qa/explorer';
import { buildTestCase, detectLocale, lexiconFromMap, understand, type Understanding } from '@qa/language';
import { cleanVersion, baselineKey, bugAnswer, knownPasswords, locatorsOf, summariseRun, type BugAnswer, type FromBug, type SavedRun, type SavedTest, type Workspace, versionNow } from '@qa/workspace';
import type { FailureReport } from '@qa/failures';
import type { TwinReport } from '@qa/twins';
import type { Persona, PersonaReport } from '@qa/personas';
import { sameTest, stepsMark } from '@qa/proof';
import { isLoopback } from './address';
import { WIDTHS, type CheckOrder, type WidthName } from './checks';
import { checkTest, type Engine, type Send } from './engine';
import { isRelativePath } from './guard';
import { putAway, readWork } from './inbox';
import { evidenceOf } from './evidence';
import { hideEverywhere, runSecrets, secretsFor } from './secrets';
import type { Project, ProjectInfo, Store } from './store';

/**
 * What the command line and MCP can do, on the same engine, language rules, verdicts, issues and
 * saved work as the page. It decides nothing by itself: a step that would change something on a real
 * site is never approved here, and no picture is accepted here.
 */

export interface Ran {
  test: TestCase;
  run: RunResult;
  /** The run and its issue were kept with the project. Only saved tests are. */
  kept: boolean;
  /** Not kept, because the saved test from the same words has other steps by now. */
  otherSteps?: true;
  /** The steps in words, without a secret value. */
  lines: string[];
  /** For a test made from a bug report: what this run says about the bug. */
  bug?: BugAnswer;
}
/** A bug report as it was read. Nothing ran unless every line was settled. */
export type Reported = { kind: 'unclear'; reading: ReportReading; steps: string[][] } | { kind: 'confirm'; reading: ReportReading; steps: string[][] } | { kind: 'ran'; reading: ReportReading; steps: string[][]; ran: Ran };
export type Said =
  | { kind: 'unclear'; questions: string[] }
  /** Something was matched by a close guess: these are the steps, and nothing ran. */
  | { kind: 'confirm'; lines: string[] }
  | { kind: 'ran'; ran: Ran; assumption: string[] };

/** A refusal with a code the caller words. */
export class DeskError extends Error {
  constructor(
    readonly code: 'no-project' | 'many-projects' | 'no-test' | 'many-tests' | 'bad-test' | 'needs-secret' | 'shared-secret' | 'bad-path' | 'action-path' | 'unreadable' | 'stopped' | 'failed',
    readonly detail = '',
  ) {
    super(detail ? `${code}: ${detail}` : code);
  }
}

export class Desk {
  constructor(
    readonly store: Store,
    private readonly engine: Engine,
  ) {}

  projects(): ProjectInfo[] {
    return this.store.projects();
  }

  /** By id, or by a part of its name when only one project has it. Never by an address that is not a project yet. */
  project(wanted: string): Project {
    const all = this.projects();
    const exact = all.find((one) => one.id === wanted || one.name === wanted);
    if (exact) return this.careful(exact);
    const near = wanted.trim() === '' ? [] : all.filter((one) => one.id.includes(wanted) || one.name.includes(wanted));
    if (near.length > 1) throw new DeskError('many-projects', near.map((one) => one.id).join(', '));
    if (!near[0]) throw new DeskError('no-project', wanted);
    return this.careful(near[0]);
  }

  /** On a real site every step that would change something is held here, even when the user lets the app do them: nobody is watching the screen. */
  private careful(project: Project): Project {
    return isLoopback(new URL(project.origin).hostname) ? project : { ...project, writes: 'ask' };
  }

  /** The saved work, whole. Work that is there and cannot be read is refused: taken for "no work" it would hide what failed. */
  work(project: Project): Workspace {
    const work = readWork(this.store, project.id);
    if (!work) throw new DeskError('unreadable', project.id);
    return work.value;
  }

  private about(project: Project): { about: About; site: SiteData | null; lexicon: ReturnType<typeof lexiconFromMap> | undefined } {
    const site = this.store.site(project.id);
    const lexicon = site ? lexiconFromMap(site.map) : undefined;
    return { about: { profile: site?.profile ?? bareProfile(project), isSecret: secretByName(lexicon) }, site, lexicon };
  }

  /** The pages and names that exploring found, or only the first page. */
  profileOf(project: Project): AppProfile {
    return this.about(project).about.profile;
  }

  /** What exploring saw, for whoever writes a test in words. All of it is text from the website. */
  describe(project: Project, locale: Locale): { explored: boolean; pages: Array<{ name: string; path: string }>; buttons: string[]; links: string[]; fields: Array<{ name: string; secret: boolean }> } {
    const { about, site, lexicon } = this.about(project);
    const surveys = site?.map.states.map((state) => state.survey) ?? [];
    const unique = (values: string[]): string[] => [...new Set(values)];
    return {
      explored: !!site,
      pages: about.profile.pages.map((page) => ({ name: page.names[locale][0] ?? page.id, path: `/${page.route}` })),
      buttons: unique(surveys.flatMap((survey) => survey.buttons)),
      links: unique(surveys.flatMap((survey) => survey.links)),
      fields: unique(surveys.flatMap((survey) => survey.fields.map((field) => field.name))).map((name) => ({ name, secret: lexicon?.fields.some((field) => field.name === name && field.secret) ?? false })),
    };
  }

  /** Every value that must not be printed for this project. */
  hidden(project: Project): string[] {
    return knownPasswords(this.work(project), []);
  }

  /** Saved tests with their last result. A title may quote what the test types, so it is cleaned. */
  savedTests(project: Project): Array<{ id: string; title: string; type: string; saved: SavedTest }> {
    const hide = this.hidden(project);
    return this.work(project).tests.filter((one) => one.appId === project.id).map((one) => ({ id: one.id, title: hideSecrets(one.title, hide), type: one.type, saved: one }));
  }

  private async ask<T>(job: (send: (event: Record<string, unknown>) => void) => Promise<unknown>, pick: (event: Record<string, unknown>) => T | undefined, follow?: (event: Record<string, unknown>) => void): Promise<T> {
    let found: T | undefined;
    let stopped = false;
    await job((event) => {
      if (event.type === 'stopped') stopped = true;
      found = pick(event) ?? found;
      follow?.(event);
    });
    if (found === undefined) throw new DeskError(stopped ? 'stopped' : 'failed');
    return found;
  }

  /** One run, exactly as the page does it: secrets sealed, nothing approved, a failure kept as an issue. */
  private async execute(project: Project, given: TestCase, secrets: Readonly<Record<string, string>>, onStep?: (line: string, status: string) => void): Promise<{ test: TestCase; run: RunResult; values: string[] }> {
    const { about, lexicon } = this.about(project);
    const sealed = sealSecrets(given, secretFieldOf(about, given));
    const test = checkTest(sealed.test, project);
    if (!test || test.steps.length === 0) throw new DeskError('bad-test');
    const values = runSecrets({ ...secrets, ...Object.fromEntries(sealed.values) }, test.steps);
    if (!values.ok) throw new DeskError('needs-secret', test.steps.filter((step) => step.kind === 'fill' && step.secret === 'ask' && !(step.id in secrets) && !sealed.values.has(step.id)).map((step) => step.id).join(', '));
    // A field with a misspelled name is never found, so nobody learns whether it was the password. Its value is not shown or kept.
    const known = (name: string): boolean => lexicon?.fields.some((field) => field.name === name) ?? false;
    const typed = new Set<string>();
    const unsure = (step: Step): boolean => step.kind === 'fill' && step.value !== '' && !known(step.target.name) && !typed.has(step.id);
    const run = await this.ask(
      (send) => this.engine.run(project, test, [], false, send, values.values),
      (event) => (event.type === 'done' ? (event.run as RunResult) : undefined),
      (event) => {
        if (event.type !== 'step-end') return;
        const record = event.record as RunResult['attempts'][number]['steps'][number];
        const step = test.steps[record.index];
        if (!step) return;
        if (record.status === 'ok') typed.add(step.id);
        onStep?.(this.words(about, test, step, [...values.values.values(), ...test.steps.flatMap((one) => (one.kind === 'fill' && unsure(one) ? [one.value] : []))]), record.status);
      },
    );
    // A secret field nobody knew of shows itself when the browser types into it. From here on its value is out of the test.
    const met = secretSteps(run);
    const again = sealSecrets(test, (name) => test.steps.some((step) => step.kind === 'fill' && step.target.name === name && (met.has(step.id) || unsure(step))));
    const all = [...values.values.values(), ...again.values.values()].filter((value) => value !== '');
    return { test: again.test, run: hideEverywhere(run, all), values: all };
  }

  private wordsOf(project: Project, test: TestCase, run: RunResult, values: readonly string[]): string[] {
    const { about } = this.about(project);
    return test.steps.map((step) => this.words(about, test, step, values, run));
  }

  private words(about: About, test: TestCase, step: Step, values: readonly string[], run?: RunResult): string {
    const asked = step.kind === 'fill' && step.secret === 'ask';
    return hideSecrets(asked ? sayStep(about.profile, test.locale, step, true) : tellStep(about, test, step, run), [...values]);
  }

  /** The values of a saved test out of what the caller has. `together`: the tests that run with it, so that no value goes to the wrong one. */
  private valuesOf(project: Project, saved: SavedTest, secrets: Readonly<Record<string, string>>, together: readonly string[] = []): Record<string, string> {
    const { values, unsure } = secretsFor(saved.test, this.work(project).tests.filter((one) => together.includes(one.id)).map((one) => one.test), secrets);
    if (unsure.length > 0) throw new DeskError('shared-secret', unsure.join(', '));
    return values;
  }

  async runSaved(project: Project, wanted: string, secrets: Readonly<Record<string, string>> = {}, onStep?: (line: string, status: string) => void, together: readonly string[] = []): Promise<Ran> {
    const saved = this.savedTest(project, wanted);
    const { test, run, values } = await this.execute(project, saved.test, this.valuesOf(project, saved, secrets, together), onStep);
    const { about } = this.about(project);
    const issue = failureIssue(about, test, run, saved);
    const summary = summariseRun(test, run, 0, saved.fromBug);
    putAway(this.store, project.id, { kind: 'run', testId: test.id, run: summary, test, ...(run.verdict.result === 'passed' ? { locators: locatorsOf(run) } : {}), ...(issue ? { issue: hideEverywhere(issue, values) } : {}) });
    return { test, run, kept: true, lines: this.wordsOf(project, test, run, values), ...(saved.fromBug ? { bug: this.bugOf(saved.fromBug, summary, test) } : {}) };
  }

  /** Saved tests run one after the other for an assistant. One that cannot start is named with the reason, never left out. */
  async runFor(project: Project, wanted: readonly string[] | null, secrets: Readonly<Record<string, string>> = {}): Promise<{ ran: Array<{ ran: Ran; evidence: string }>; skipped: Array<{ test: string; why: DeskError['code'] }> }> {
    const ids = wanted ? [...new Set(wanted.map((one) => this.savedTest(project, one).id))] : this.savedTests(project).filter((one) => one.type === 'automation').map((one) => one.id);
    const out: Awaited<ReturnType<Desk['runFor']>> = { ran: [], skipped: [] };
    for (const id of ids) {
      try {
        const ran = await this.runSaved(project, id, secrets, undefined, ids);
        const evidence = evidenceOf(ran, Date.now());
        this.store.saveEvidence(project.id, evidence);
        out.ran.push({ ran, evidence: evidence.id });
      } catch (error) {
        if (!(error instanceof DeskError) || error.code === 'stopped') throw error;
        out.skipped.push({ test: id, why: error.code });
      }
    }
    return out;
  }

  /** The saved test with this id, or the only one whose title holds these words. */
  private savedTest(project: Project, wanted: string): Workspace['tests'][number] {
    const tests = this.work(project).tests.filter((one) => one.appId === project.id);
    const near = tests.filter((one) => one.id === wanted);
    const found = near.length > 0 ? near : tests.filter((one) => wanted.trim() !== '' && one.title.includes(wanted));
    if (found.length > 1) throw new DeskError('many-tests', found.map((one) => one.id).join(', '));
    if (!found[0]) throw new DeskError('no-test', wanted);
    return found[0];
  }

  /** A saved test done the way a tester personality would. Kept beside the test, never as a run of it. */
  async tryAs(project: Project, wanted: string, persona: Persona, secrets: Readonly<Record<string, string>> = {}, onMoment?: (n: number, of: number) => void): Promise<{ test: TestCase; report: PersonaReport; say: (step: Step) => string }> {
    const done = await this.trial(project, wanted, secrets, (test, send, values) => this.engine.persona(project, test, persona, send, values), onMoment);
    putAway(this.store, project.id, { kind: 'persona', testId: done.test.id, report: done.report });
    return done;
  }

  /** A saved test done again while something around the app goes wrong. Kept beside the test as well. */
  async tryFailures(project: Project, wanted: string, secrets: Readonly<Record<string, string>> = {}, onStep?: (n: number, of: number) => void): Promise<{ test: TestCase; report: FailureReport; say: (step: Step) => string }> {
    const done = await this.trial(project, wanted, secrets, (test, send, values) => this.engine.failures(project, test, send, values), onStep);
    putAway(this.store, project.id, { kind: 'failures', testId: done.test.id, report: done.report });
    return done;
  }

  /** A person says which version is installed. Not offered over MCP: only a person knows. False when it is that version already. */
  setVersion(project: Project, name: string): boolean {
    const entry = { kind: 'version', appId: project.id, name: cleanVersion(name), at: Date.now() } as const;
    if (entry.name === '' || versionNow(this.work(project), project.id)?.name === entry.name) return false;
    putAway(this.store, project.id, entry);
    return true;
  }

  /** A saved test done in Arabic and in English. Kept beside the test as well. */
  async tryTwins(project: Project, wanted: string, secrets: Readonly<Record<string, string>> = {}, onStep?: (n: number, of: number) => void): Promise<{ test: TestCase; report: TwinReport; say: (step: Step) => string }> {
    const done = await this.trial(project, wanted, secrets, (test, send, values) => this.engine.twins(project, test, send, values), onStep);
    putAway(this.store, project.id, { kind: 'twins', testId: done.test.id, report: done.report });
    return done;
  }

  private async trial<T>(project: Project, wanted: string, secrets: Readonly<Record<string, string>>, work: (test: TestCase, send: Send, values: ReadonlyMap<string, string>) => Promise<T | null>, onStep?: (n: number, of: number) => void): Promise<{ test: TestCase; report: T; say: (step: Step) => string }> {
    const saved = this.savedTest(project, wanted);
    const { about } = this.about(project);
    const test = checkTest(saved.test, project);
    if (!test || test.steps.length === 0) throw new DeskError('bad-test');
    const given = this.valuesOf(project, saved, secrets);
    const values = runSecrets(given, test.steps);
    if (!values.ok) throw new DeskError('needs-secret', test.steps.filter((step) => step.kind === 'fill' && step.secret === 'ask' && !(step.id in given)).map((step) => step.id).join(', '));
    const report = await this.ask(
      (send) => work(test, send, values.values),
      (event) => (event.type === 'done' ? (event.report as T) : undefined),
      (event) => {
        if (event.type === 'moment' || event.type === 'failure' || event.type === 'twin') onStep?.(Number(event.n), Number(event.of));
      },
    );
    const hide = [...values.values.values(), ...this.hidden(project)];
    return { test, report, say: (step) => this.words(about, test, step, hide) };
  }

  private bugOf(bug: Pick<FromBug, 'seen'>, summary: SavedRun, test: TestCase): BugAnswer {
    return bugAnswer(bug, summary, summary.steps ?? stepsMark(test));
  }

  /** The saved test has other steps than what ran: it is left as it is, and so are its results. A failure is still kept, as an issue of its own. */
  private keepIssue(project: Project, about: About, done: { test: TestCase; run: RunResult; values: string[] }): void {
    const issue = failureIssue(about, done.test, done.run);
    if (issue) putAway(this.store, project.id, { kind: 'issue', at: done.run.finishedAt, issue: hideEverywhere(issue, done.values) });
  }

  /**
   * A written bug report as a regression test. The report is read line by line; while a line asks, nothing
   * runs. The test checks what should happen, so a pass here means "did not reproduce", not success.
   */
  async fromReport(project: Project, text: string, options: { expected?: string; confirmed?: boolean; save?: boolean; onStep?: (line: string, status: string) => void }): Promise<Reported> {
    const { about, lexicon } = this.about(project);
    const context = { profile: about.profile, isSecret: about.isSecret, glossary: this.work(project).glossary, locale: detectLocale(text), ...(lexicon ? { lexicon } : {}) };
    const given = options.expected ? { expected: options.expected } : {};
    let reading = readReport(text, context, given);
    // "Yes" is said to guesses only. A line that asks anything else has to be written differently by the person.
    const yes: Record<string, { ok: true }> = {};
    // Settling one guess can bring up the next one: a later line is read after the steps before it.
    for (let left = reading.lines.length; options.confirmed && left > 0; left--) {
      const guess = reading.lines.filter((line) => line.ask === 'confirm');
      if (guess.length === 0) break;
      for (const line of guess) yes[line.id] = { ok: true };
      reading = readReport(text, context, { ...given, lines: yes });
    }
    const steps = reading.lines.map((line) => line.steps.map((step) => hideSecrets(sayStep(about.profile, reading.locale, { id: '', ...step } as Step, step.kind === 'fill' && (step.secret !== undefined || reading.values.includes(step.value))), reading.values)));
    const made = testFromReport(reading, about.profile);
    if (!made) return { kind: reading.missing.length === 0 && reading.lines.every((line) => line.state !== 'ask' || line.ask === 'confirm') ? 'confirm' : 'unclear', reading, steps };
    const done = await this.execute(project, made.test, Object.fromEntries(made.values), options.onStep);
    const saved = this.work(project).tests.find((one) => one.id === done.test.id);
    const known = saved?.fromBug;
    const summary = summariseRun(done.test, done.run, 0, made);
    const otherSteps = options.save === true && !!saved && !sameTest(saved.test, done.test);
    if (otherSteps) this.keepIssue(project, about, done);
    else if (options.save) {
      putAway(this.store, project.id, { kind: 'test', test: done.test, bug: { at: Date.now(), saw: hideEverywhere(made.saw, done.values), issue: hideEverywhere(reportIssue(reading, { ...made, test: done.test }, about.profile), done.values) } });
      const issue = failureIssue(about, done.test, done.run);
      putAway(this.store, project.id, { kind: 'run', testId: done.test.id, run: summary, test: done.test, ...(done.run.verdict.result === 'passed' ? { locators: locatorsOf(done.run) } : {}), ...(issue ? { issue: hideEverywhere(issue, done.values) } : {}) });
    }
    return { kind: 'ran', reading, steps, ran: { test: done.test, run: done.run, kept: options.save === true && !otherSteps, ...(otherSteps ? { otherSteps } : {}), lines: this.wordsOf(project, done.test, done.run, done.values), bug: this.bugOf(known ?? {}, summary, done.test) } };
  }

  /** A test in everyday words. What is not clear is asked, never guessed. */
  async say(project: Project, text: string, options: { locale: Locale; confirmed?: boolean; save?: boolean; onStep?: (line: string, status: string) => void }): Promise<Said> {
    const { locale } = options;
    const { about, lexicon } = this.about(project);
    const u: Understanding = understand(text, { profile: about.profile, locale, glossary: this.work(project).glossary, ...(lexicon ? { lexicon } : {}) });
    const say = (step: Omit<Step, 'id'>): string => sayStep(about.profile, locale, { id: '', ...step } as Step, step.kind === 'fill');
    if (u.kind !== 'test') return { kind: 'unclear', questions: [questionText(locale, 'no-action', text.slice(0, 200))] };
    const questions = u.parts.flatMap((part) => (part.status === 'question' ? [`${questionText(locale, part.question.code, part.question.term, part.question.detail)}${part.question.options.length > 0 ? ` (${part.question.options.slice(0, 6).map((option) => option.label).join(' | ')})` : ''}`] : []));
    const test = buildTestCase(u, about.profile);
    if (questions.length > 0 || !test) return { kind: 'unclear', questions };
    if (u.needsConfirm && !options.confirmed) return { kind: 'confirm', lines: test.steps.map((step) => say(step)) };
    const done = await this.execute(project, test, {}, options.onStep);
    const saved = options.save ? this.work(project).tests.find((one) => one.id === done.test.id) : undefined;
    const otherSteps = !!saved && !sameTest(saved.test, done.test);
    if (otherSteps) this.keepIssue(project, about, done);
    else if (options.save) {
      putAway(this.store, project.id, { kind: 'test', test: done.test });
      const issue = failureIssue(about, done.test, done.run);
      putAway(this.store, project.id, { kind: 'run', testId: done.test.id, run: summariseRun(done.test, done.run), test: done.test, ...(done.run.verdict.result === 'passed' ? { locators: locatorsOf(done.run) } : {}), ...(issue ? { issue: hideEverywhere(issue, done.values) } : {}) });
    }
    return { kind: 'ran', ran: { test: done.test, run: done.run, kept: options.save === true && !otherSteps, ...(otherSteps ? { otherSteps } : {}), lines: this.wordsOf(project, done.test, done.run, done.values) }, assumption: u.assumption?.steps.map((step) => say(step)) ?? [] };
  }

  async check(project: Project, input: { path?: string; kinds: readonly CheckKind[]; size: WidthName; locale: Locale; api?: CheckOrder['api']; keepApi?: boolean; unasked?: boolean }, onCheck?: (check: CheckResult) => void, onSkip?: (kind: CheckKind) => void): Promise<CheckResult[]> {
    // "/products" is a path here; "//other.site" is another website written short.
    const path = (input.path ?? project.startPath).replace(/^\/(?!\/)/, '');
    if (!isRelativePath(path)) throw new DeskError('bad-path', input.path);
    // Opening "/logout" is doing it. On a site that must not be changed only a person may, in the app.
    if (project.writes !== 'allow' && isActionAddress(path)) throw new DeskError('action-path', path);
    const before = this.work(project).baselines[baselineKey(path, WIDTHS[input.size].width)]?.pictureId;
    const results: CheckResult[] = [];
    await this.engine.check(project, { kinds: [...input.kinds], path, size: input.size, locale: input.locale, ...(before ? { before } : {}), ...(input.api ? { api: input.api } : {}), ...(input.unasked ? { unasked: true } : {}) }, (event) => {
      if (event.type === 'not-for-page') onSkip?.(event.kind as CheckKind);
      if (event.type !== 'checked') return;
      const check = event.check as CheckResult;
      results.push(check);
      // Kept one by one: what was finished is not lost when the rest is stopped.
      // An API check passes or fails by what the caller expects. An assistant's looser one must not stand in place of the user's.
      if (check.kind !== 'api' || input.keepApi !== false) putAway(this.store, project.id, { kind: 'check', check });
      onCheck?.(check);
    });
    return results;
  }

  /** Reads the site as the page's "Explore" does. What it found is kept as issues, one per cause. */
  async explore(project: Project, maxPages: number, locale: Locale, onPage?: (pages: number, last: string) => void): Promise<{ site: SiteData; kept: boolean }> {
    const result = await this.ask(
      (send) => this.engine.explore(project, maxPages, send),
      (event) => (event.type === 'done' ? { site: event.site as SiteData, kept: event.kept === true } : undefined),
      (event) => {
        if (event.type === 'progress') onPage?.(Number(event.pages), String(event.last ?? ''));
      },
    );
    if (result.kept) {
      const { about } = this.about(project);
      const at = Date.now();
      for (const finding of result.site.findings) putAway(this.store, project.id, { kind: 'issue', at, issue: siteFindingIssue(about, locale, finding) });
    }
    return result;
  }

  stop(): Promise<boolean> {
    return this.engine.stop();
  }

  close(): Promise<void> {
    return this.engine.close();
  }
}
