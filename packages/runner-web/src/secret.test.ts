// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { runTest, type RunEvent, type RunResult, type Step, type TestCase } from '@qa/core';
import { DomDriver, type PageHost } from './driver';

/**
 * A made-up password the page prints back, in every way a page can print it. None of these
 * pages or values come from a benchmark; they were written for this rule.
 */
const FORM = '<form><label>Password <input id="pw" type="password"></label><button type="button">Send</button></form><div id="out"></div>';

function run(value: string, react: (typed: string, out: HTMLElement) => void, options: { field?: string; steps?: Step[]; errors?: string[] } = {}): Promise<{ run: RunResult; events: RunEvent[] }> {
  const load = (): void => {
    document.body.innerHTML = options.field ?? FORM;
    document.title = 'Sign in';
    window.location.hash = '';
    document.querySelector('button')?.addEventListener('click', () => react((document.querySelector('#pw') as HTMLInputElement).value, document.querySelector('#out') as HTMLElement));
  };
  const host: PageHost = { hardLoad: async () => load(), navigate: async () => undefined, document: () => document, ...(options.errors ? { takeErrors: () => options.errors ?? [] } : {}) };
  const steps: Step[] = options.steps ?? [
    { id: 's1', kind: 'fill', source: `Type "${value}" in "Password"`, target: { name: 'Password' }, value },
    { id: 's2', kind: 'click', source: '', target: { name: 'Send' } },
    { id: 's3', kind: 'expectVisible', source: '', text: 'Done' },
  ];
  const test: TestCase = { id: 't', title: 't', locale: 'en', appId: 'a', startPath: 'start', source: '', steps };
  const events: RunEvent[] = [];
  return runTest(test, new DomDriver(host, { useLayout: false, timeoutMs: 60, pollMs: 5, settleMs: 5, confirmMs: 60, quietMs: 5 }), { onEvent: (event) => events.push(event) }).then((result) => ({ run: result, events }));
}

const lastHtml = (result: RunResult): Document => new DOMParser().parseFromString(result.attempts[0]?.steps.at(-1)?.evidence.html ?? '', 'text/html');
const PASSWORD = 'Zx9-made-up!';
const ARABIC = 'سر-تجريبي٧٨';

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('a secret the page prints back never reaches the evidence', () => {
  for (const value of [PASSWORD, ARABIC]) {
    it(`"${value === PASSWORD ? 'English' : 'Arabic'}" value: in a sentence, a field, an attribute, the address and the title`, async () => {
      const { run: result, events } = await run(value, (typed, out) => {
        out.innerHTML = '<p>Done. You typed <b></b></p><input id="echo" type="text"><textarea></textarea><a title="" href="#">again</a>';
        (out.querySelector('b') as HTMLElement).textContent = typed;
        (out.querySelector('#echo') as HTMLInputElement).value = typed;
        (out.querySelector('textarea') as HTMLTextAreaElement).value = typed;
        out.querySelector('a')?.setAttribute('title', typed);
        out.querySelector('a')?.setAttribute('href', `/again?p=${encodeURIComponent(typed)}`);
        document.title = `Hello ${typed}`;
        window.location.hash = `#/welcome?p=${encodeURIComponent(typed)}`;
      });
      expect(result.verdict.result).toBe('passed');
      const all = JSON.stringify([result, events]);
      expect(all).not.toContain(value);
      expect(all).not.toContain(encodeURIComponent(value));
      // The page was really read: only the secret is gone from it.
      expect(result.attempts[0]?.steps.at(-1)?.evidence.visibleText).toContain('You typed');
      expect(lastHtml(result).body.textContent).toContain('You typed');
      // The page under test itself still shows what it showed.
      expect(document.querySelector('b')?.textContent).toBe(value);
    });
  }

  it('split across elements, also with line breaks between them', async () => {
    const { run: result } = await run(PASSWORD, (_typed, out) => {
      out.innerHTML = '<p>Done</p><p><span>Zx9</span><span>-made</span>\n   <em>-up!</em></p>';
    });
    expect(result.verdict.result).toBe('passed');
    const evidence = result.attempts[0]?.steps.at(-1)?.evidence;
    expect(evidence?.visibleText.replace(/\s/g, '')).not.toContain(PASSWORD);
    expect((lastHtml(result).body.textContent ?? '').replace(/\s/g, '')).not.toContain(PASSWORD);
    expect(evidence?.html).toBeDefined();
  });

  it('escaped as HTML source, as an address and as code', async () => {
    const value = `a<b>&"c' d`;
    const { run: result } = await run(value, (_typed, out) => {
      out.innerHTML = '<p>Done</p><pre id="a"></pre><pre id="b"></pre><pre id="c"></pre>';
      (out.querySelector('#a') as HTMLElement).textContent = '&quot;a&lt;b&gt;&amp;&quot;c&#39; d&quot;';
      (out.querySelector('#b') as HTMLElement).textContent = 'q=a%3Cb%3E%26%22c%27+d';
      (out.querySelector('#c') as HTMLElement).textContent = JSON.stringify({ p: value });
    });
    const text = result.attempts[0]?.steps.at(-1)?.evidence.visibleText ?? '';
    expect(text).not.toContain('a&lt;b&gt;');
    expect(text).not.toContain('a%3Cb');
    expect(text).not.toContain('a<b>');
    expect(lastHtml(result).body.textContent).not.toMatch(/a(<|&lt;|%3C)b/);
  });

  it('a very short value is hidden too, and nothing the runner relies on changes', async () => {
    for (const value of ['7', 'ok', 'pass', 's1', 'hid']) {
      const { run: result } = await run(value, (typed, out) => {
        out.innerHTML = `<p>Done</p><p class="c${typed}">Code: ${typed}.</p>`;
      });
      expect(result.verdict).toMatchObject({ result: 'passed', reason: 'all-checks-held' });
      expect(result.attempts[0]?.steps.map((step) => [step.stepId, step.status])).toEqual([['s1', 'ok'], ['s2', 'ok'], ['s3', 'ok']]);
      const evidence = result.attempts[0]?.steps.at(-1)?.evidence;
      expect(evidence?.visibleText.toLowerCase()).not.toContain(value);
      expect(lastHtml(result).body.textContent?.toLowerCase()).not.toContain(value);
    }
  });

  it('cut at the end of a long page: no half of it is left behind', async () => {
    const { run: result } = await run(PASSWORD, (typed, out) => {
      out.innerHTML = '<p id="long"></p><p>Done</p>';
      (out.querySelector('#long') as HTMLElement).textContent = `${'x'.repeat(3975)} ${typed}`;
    });
    expect(result.attempts[0]?.steps.at(-1)?.evidence.visibleText).not.toContain('Zx9');
  });

  it('shown by the page before it was typed: the earlier pictures are cleaned as well', async () => {
    // The field gives no hint in its name, so it is known as a secret only once the driver has typed in it.
    const field = '<p>Demo: use Zx9-made-up!</p><button type="button">Send</button><label>Entry <input id="pw" type="password"></label><div id="out"></div>';
    const steps: Step[] = [
      { id: 's1', kind: 'expectVisible', source: '', text: 'Demo' },
      { id: 's2', kind: 'fill', source: '', target: { name: 'Entry' }, value: PASSWORD },
      { id: 's3', kind: 'expectVisible', source: '', text: 'Demo' },
    ];
    const { run: result } = await run(PASSWORD, () => undefined, { field, steps });
    expect(result.verdict.result).toBe('passed');
    expect(JSON.stringify(result)).not.toContain(PASSWORD);
  });

  it('in a check, a message, a failed check and the words of the page', async () => {
    const steps = (last: Step): Step[] => [
      { id: 's1', kind: 'fill', source: '', target: { name: 'Password' }, value: PASSWORD },
      { id: 's2', kind: 'click', source: '', target: { name: 'Send' } },
      last,
    ];
    const react = (typed: string, out: HTMLElement): void => {
      out.innerHTML = `<p role="status">Hello ${typed}</p><div><span>Name</span><span>${typed}</span></div>`;
    };
    for (const last of [
      { id: 's3', kind: 'expectVisible', source: '', text: `Hello ${PASSWORD}` },
      { id: 's3', kind: 'expectHidden', source: '', text: `Hello ${PASSWORD}` },
      { id: 's3', kind: 'expectValue', source: '', label: 'Name', expected: { text: 'Sara' } },
      { id: 's3', kind: 'observe', source: '' },
    ] satisfies Step[]) {
      const { run: result, events } = await run(PASSWORD, react, { steps: steps(last) });
      // The check still ran on the real page: seen, seen though it should not be, and a different value.
      expect(result.verdict.result).toBe(last.kind === 'expectVisible' ? 'passed' : last.kind === 'observe' ? 'inconclusive' : 'failed');
      expect(JSON.stringify([result, events])).not.toContain(PASSWORD);
    }
  });

  it('typed into an ordinary field but marked as a secret by the test', async () => {
    const field = '<label>Code <input id="pw" type="text"></label><button type="button">Send</button><div id="out"></div>';
    const steps: Step[] = [
      { id: 's1', kind: 'fill', source: '', target: { name: 'Code' }, value: PASSWORD, secret: 'ask' },
      { id: 's2', kind: 'expectVisible', source: '', text: 'Send' },
    ];
    const { run: result } = await run(PASSWORD, () => undefined, { field, steps });
    expect(JSON.stringify(result)).not.toContain(PASSWORD);
    expect((document.querySelector('#pw') as HTMLInputElement).value).toBe(PASSWORD);
  });

  it('in an error the page logged', async () => {
    const errors = [`TypeError: bad password ${PASSWORD}`];
    document.body.innerHTML = FORM;
    const driver = new DomDriver({ hardLoad: async () => undefined, navigate: async () => undefined, document: () => document, takeErrors: () => errors }, { useLayout: false });
    await driver.perform({ id: 's1', kind: 'fill', source: '', target: { name: 'Password' }, value: PASSWORD });
    expect(JSON.stringify((await driver.survey()).issues)).not.toContain(PASSWORD);
  });
});
