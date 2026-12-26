# QA Platform

A chat-first QA teammate for web and mobile. Describe a test in plain Arabic or English, watch it run live, get a verdict that cites its evidence, and take away Playwright code. No sign-up and no AI key.

**Live:** https://heyamalnowaiser.github.io/qa-platform/

## What works today (Stages 1 to 7)

- A live lab in the browser that understands everyday Arabic and English with rules (no AI): it matches your words to the app's real buttons, fields, pages and texts, shows what it understood, asks one short question about an unclear part, and never runs a guess.
- A real in-page runner on two demo apps (a shop and a clinic) with seeded bugs, step-by-step evidence, replay, and verdicts (passed, failed, inconclusive, blocked) with the likely cause shown separately.
- Explore, scenario suggestions (automation, manual, manual first), issues, healing as a proposal, a test library with export/import/reset, a project glossary and a Home summary.
- Playwright TypeScript from a passing run, editable, with two-way sync between plain language and code. The Lab and the generated code are checked to give the same verdict.
- A Quality page with the visible benchmark: 40 seeded bugs, 40 correct behaviours and 10 harmless UI changes over the two apps, with real numbers and every failure.
- Cloud runs: GitHub Actions drives the Lab, runs the code the Lab generated, and publishes the real results, screenshots, run date and commit to the site.

- **The local app (Stage 2X): the same interface on your own computer, testing any website in a real browser.** Explore a site by reading only, get suggested scenarios, write a test or build it without typing from the site's real buttons and fields, run it, see evidence and screenshots, save, replay and export Playwright code. Read-only by default on real sites; each website is its own project.

- **Android (Stage 4):** the same test model and verdict rules on an Android emulator in GitHub Actions, with a small Arabic and English demo app, its seeded bugs, and generated WebdriverIO code that is run on the emulator too. The site shows the recorded results, pictures, videos, screen structure and logs apart from the web results.
- **iOS (Stage 5):** the same demo app written for iOS, and the same tests, on an iPhone simulator on GitHub's free Mac machines, with their own page of recorded results. No Mac, iPhone or Apple account is needed.
- **Testing by hand (Stage 6, part A):** features and requirements, test cases and checklists, a guided session with notes and pictures that can be paused, bug reports, and Excel and CSV files that open right in Arabic. A person's result is always marked as manual.
- **Page checks and a report (Stage 6, part B):** layout, accessibility, hidden errors, broken links, Arabic, and speed on the site and in the local app; visual change and API answers in the local app. A printable report with coverage, runs by day and steadiness, counted from saved runs only.
- **Command line and MCP server (Stage 6, part C):** the local engine from a terminal, and for AI assistants through MCP, with the same rules: only websites the user added, real sites read-only, passwords hidden.
- **Can the test itself be trusted? (Stage 7):** "Prove it can fail" breaks the app on purpose in the test browser and shows whether a saved test notices; false repairs are measured and shown beside repair success; a Trust Score per test, always with its parts and reasons, or "not enough data".

What does not exist yet is listed on the site's "Coming later" page and in `STATUS.md`. The public live site is the demo and tests the demo apps only; testing any website works from the local app.

## Run it locally

```
npm ci
npm run check      # types, lint, boundaries, secret scan, unit tests, build
npx playwright install chromium
npm run e2e        # drives the Lab, runs the code it generated, then checks Lab/code parity
npm run maps       # explore the demo apps again and rewrite their maps
npm run benchmark  # run the visible benchmark and rewrite the Quality numbers
npm run dev        # http://localhost:5173/qa-platform/
npm run local      # the local app: opens QA Platform in your browser from this computer
npm run qa -- --help     # the command line; "node apps/local/qa.mjs mcp" serves AI assistants
npm run desktop-icon     # Windows: puts a "QA Platform" icon on the desktop
node scripts/publish-phone.mjs android|ios <folder>  # puts downloaded phone rounds on the site
npm run benchmark:local  # the seeded-bug benchmark on the local engine, compared with the Lab
```

## Documents

- `docs/SPEC.md`: the full build order.
- `STATUS.md`: the ten stages and where things stand.
- `docs/ARCHITECTURE.md`: modules, test model, verdict rules, safety design.
- `docs/USER-GUIDE.md`, `docs/UX.md`, `docs/DEMO-APPS.md`, `docs/DECISIONS.md`, `docs/LATER.md`.
- `docs/RESEARCH.md` and `docs/IDEAS.md`: competitor research and new ideas.

## Honesty

Rule-based output is never labelled as AI. No AI is used anywhere today; the place for it is prepared and switched off. Results on the site come from real runs. Benchmarks, when published, will be built by this same project and are not an independent audit.

## License

MIT
