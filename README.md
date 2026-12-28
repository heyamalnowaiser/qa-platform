# QA Platform

A QA teammate for web and mobile. Describe a test in plain Arabic or English, watch it run, get a verdict that cites its evidence, and take the Playwright code with you. No sign-up, no AI key.

**Live:** https://heyamalnowaiser.github.io/qa-platform/ (tests two demo apps). **On your own computer:** the same interface tests any website, reading only until you allow more.

New here? Read [`STATUS.md`](STATUS.md) first: what is done, what is missed, what is left.

## What it does

| | |
|---|---|
| **Write a test** | In everyday words, by picking from the page's own buttons and fields, from a bug report, or by accepting a suggestion. Rules, no AI: an unclear part becomes a question, never a guess |
| **Run it** | Four verdicts: passed, failed, inconclusive, blocked. The likely cause stands apart, and every check cites its recorded step |
| **Take it with you** | Playwright code that is checked to give the same verdict; Excel, CSV, a report to print, and the whole library as a file |
| **Look around** | Exploring, page checks (layout, accessibility, links, Arabic, speed), test cases and sessions by hand, a critic for requirements |
| **Trust the test itself** | Prove it can fail, Trust Score, strictness ledger, false repairs shown |
| **Try it harder** | Tester personalities, simulated failures, Arabic beside English, must-reach situations |
| **Decide** | Which tests a code change needs, and a release advice with its reasons |
| **Phones** | The same tests and rules on an Android emulator and an iOS simulator, on our own demo app, as recorded runs |
| **From a terminal or an AI assistant** | A command line and an MCP server, with the same limits |

What is not connected: the site's "Coming later" page in short, [`docs/LATER.md`](docs/LATER.md) in full.

## Run it

Node 22 or newer.

```
npm ci
npx playwright install chromium
npm run local            # the local app: opens in your browser, from this computer only
npm run desktop-icon     # Windows: an icon on the desktop
npm run qa -- --help     # the command line; "node apps/local/qa.mjs mcp" serves AI assistants
```

## Work on it

```
npm run dev              # the site, at http://localhost:5173/qa-platform/
npm run check            # types, lint, boundaries, secret scan, unit tests, build
npm run e2e              # drives the Lab, runs its code, compares the two, drives the local app
npm run maps             # explore the demo apps again and rewrite their maps
```

Both `check` and `e2e` must be green before a merge. A merge to `main` publishes the site.

**Measuring** rewrites the numbers on the Quality page, whatever they are: `npm run benchmark` and `benchmark:proof`, `:personas`, `:failures`, `:changes`, `:twins`, `:critic`, `:heals`, `:local`, `:smoke`. `benchmark:held-out` is the exam: read the rule in [`AGENTS.md`](AGENTS.md) before touching it. `node scripts/measure-speed.mjs` times the site. `node scripts/publish-phone.mjs android|ios <folder>` puts downloaded phone rounds on the site (`gh run download <run> --pattern 'android-*' --dir <folder>`; for iOS `'ios-*'`).

## Documents

| File | What is in it |
|---|---|
| [`STATUS.md`](STATUS.md) | Where things stand, missed targets, known problems |
| [`AGENTS.md`](AGENTS.md) | The rules for whoever works here, person or AI |
| [`docs/USER-GUIDE.md`](docs/USER-GUIDE.md) | How to use it |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Modules, test model, verdict rules, safety |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Every decision, numbered, with its reason |
| [`docs/SECURITY.md`](docs/SECURITY.md) | The security review and the known limits |
| [`docs/LATER.md`](docs/LATER.md) | What is off, and where it would be connected |
| [`docs/HISTORY.md`](docs/HISTORY.md) | The record of stages 1 to 9, as written then |
| [`docs/SPEC.md`](docs/SPEC.md) | The build order this was made from. Never edited |
| [`docs/DEMO-APPS.md`](docs/DEMO-APPS.md), [`docs/UX.md`](docs/UX.md) | The demo apps with their seeded bugs, and how to start phone rounds; the design direction |
| [`docs/RESEARCH.md`](docs/RESEARCH.md), [`docs/IDEAS.md`](docs/IDEAS.md) | Competitors and ideas, as of Stage 1 |

## Honesty

No AI is used anywhere, and rule-based output is never called AI. Results come from real runs. The benchmarks were built by this same project: they are not an independent audit.

## License

MIT
