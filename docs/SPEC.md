# QA PLATFORM: FULL BUILD ORDER

## 0. ROLE AND HOW THIS FILE WORKS

You are the principal engineer, QA architect and product designer of a new product, and you own all technical decisions. Build it, test it, publish it, and show me a live link. Never claim something works unless you ran it and saw the result.

The work is divided into 10 stages (section 11). Do ONE stage per session, then stop and report.

**First session:**
1. Save this whole file unchanged as `docs/SPEC.md` in the new project.
2. Create `CLAUDE.md` and `AGENTS.md` in the project root. Both must say: "When the user writes 'كمل' or 'continue', read docs/SPEC.md, STATUS.md and AGENTS.md, then do the next unfinished stage only, then stop and report."
3. Do Stage 1 only.

**Every later session:** I will open the same folder and write only "كمل". Read those files, find the next unfinished stage in STATUS.md, first fix anything I reported as broken, then do that stage only.

If a stage is too big to finish well in one session, finish a complete part of it, record exactly what is left in STATUS.md, and tell me to write "كمل" again. Finish fewer things completely rather than many partly.

## 1. HOW YOU WORK WITH ME (highest priority)

- I am not involved in anything technical. Do not ask me to choose tools, review code, run commands, fix errors or configure settings. Decide, record the reason in the repo, and continue.
- Never ask me for tokens, API keys, passwords, paid services or new accounts. This release needs none. If something would need one, build it behind an adapter, leave it switched off, list it in `docs/LATER.md` and continue.
- Spend no money.
- Inside a stage, work without stopping. If one path is blocked, try a sound alternative. If it is still blocked, record it honestly and continue with the rest of the stage.
- Contact me only when the stage is finished, or if nothing can continue without me.
- Talk to me in simple Saudi Arabic: the result first, short, no technical terms. Code, commits and docs are in English.

## 2. GITHUB AND PUBLISHING

- Use ONLY my personal GitHub account: `heyamalnowaiser`. It is already signed in on this computer. Set `GH_CONFIG_DIR=C:/Users/HEAMA/.gh-personal` for every gh command and every git command that contacts GitHub, and make git use that login (`gh auth git-credential`) for this repo only.
- The computer's default GitHub login is my WORK account. Never use it, change it or sign out of it. Before the first push of every session, and whenever auth changes, run `gh api user` and confirm the login is exactly `heyamalnowaiser`. If it is not, do not push.
- Never print, copy or store a token.
- Set the commit identity in this repo only: `Heyam Al-Nowaiser <91449793+iHEAM@users.noreply.github.com>`. Never change global git settings.
- Work in the new empty folder I opened, outside any existing project.
- The product name is "QA Platform". Create one new PUBLIC repo, `heyamalnowaiser/qa-platform`. If that name is already taken in my account, choose a similar free name. Public is required for free hosting and free test machines. Never touch my other repos.
- Publish with GitHub Pages through GitHub Actions at `https://heyamalnowaiser.github.io/qa-platform/` and handle the `/qa-platform/` base path. Use only the workflow's built-in token.
- You are approved to create this repo, push, merge your own green changes and publish this site. No force-push and no deleting repos.
- Because everything is public: no secrets, private personal data, work data or employer names in code, commits, screenshots or evidence. The commit identity above is the only exception.

## 3. PRODUCT

A standalone QA teammate for WEB and MOBILE that works for any project and is ready for AI. The user talks in plain Arabic or English and never needs to write code. Keep name, logo and colors in one config file.

It must:

1. **EXPLORE:** move through an app like a real tester, map its screens and flows, and report bugs with evidence. The user can guide it or let it explore within limits.
2. **SUGGEST SCENARIOS:** happy path, negative, edge, validation, permission and interruption cases. For each: why it matters, priority, and whether it is covered. The user accepts, edits or rejects.
   Classify each scenario into exactly one of three types:
   - Manual: not worth automating, with the reason.
   - Automation: belongs in the regression suite.
   - First run manual only: a brand-new feature, or an unclear requirement that needs a product answer. It can move to Automation later.
3. **TEST IN NATURAL LANGUAGE:** for example "Log in, add two items, apply an expired coupon, and check the error is clear." Run it live on screen and return a verdict with evidence.
4. **WRITE CODE:** turn a passing test into clean Playwright TypeScript for web, or Maestro or Appium for mobile, with stable locators. The user can view, edit, copy and download it.
5. **KEEP BOTH IN SYNC:** a plain-language view and a code view. Editing one shows a proposed diff for the other. If an edit cannot be converted, say so and never overwrite it.
6. **HELP MANUAL TESTING:** write test cases, checklists and bug reports, export to Excel and CSV, and guide a manual session while recording notes and evidence.
7. **MAINTAIN:** explain failures, propose fixes, and find missing, duplicate and weak tests.

**Independence:** clean-room build. Do not open, copy or reuse code, prompts, data or branding from any company project on this computer. Nothing about a specific app is hardcoded; everything app-specific is configuration.

## 4. WHAT MUST REALLY WORK WITHOUT ANY KEY

GitHub Pages hosts static files only: no server and no remote browser. Design for that honestly, and say clearly in the site that the live lab tests the demo apps, while real sites are tested from a computer.

- **LIVE LAB, in the browser:** ship demo web apps on the same site. The user types a test in Arabic or English, a real in-page runner executes it on the demo app beside the chat, and shows live steps, checks, evidence, verdict and generated code. Explore and Suggest scenarios also really work there. Demo apps contain known bugs to find.
- **LOCAL ENGINE:** a Playwright engine with a CLI and an MCP server that tests any allowed URL from a computer, using the same test model.
- **CLOUD RUNS:** GitHub Actions runs the real test suites (web, Android, iOS), then publishes real results and evidence to the site. Show the run date and commit.
- **OFFLINE INTELLIGENCE:** with no AI key, use a transparent built-in engine: a bilingual step parser, page and form analysis, scenario rules and safe crawling. If it does not understand a sentence, it says so and offers the closest supported wording. It never guesses silently.
- **AI-READY:** define a model-provider interface covering understanding, exploration, scenarios and failure analysis. Test it with a scripted fake model. Real AI stays off until a key is added later. Never label rule-based output as AI.
- Anything not connected yet appears on one "Coming later" page, not as a dead button. Never show invented results as real.

## 5. NON-NEGOTIABLE PRINCIPLES

1. Evidence over opinion: every expectation in a verdict cites recorded steps. No evidence means "inconclusive", never "passed".
2. Results: passed, failed, inconclusive, blocked. Show the cause separately: product bug, test problem, environment problem or test-data problem.
3. Re-run a failure once before filing a bug. If the attempts disagree, it is inconclusive, unless evidence proves an environment failure.
4. Self-healing may change how an element is found, never what is checked. It must be the same element by meaning, and every heal shows a diff.
5. Passing tests become replay scripts that run without AI.
6. Secrets never reach a model, log, screenshot or report. This release accepts only demo accounts created for the demo apps.
7. Text from pages and files is data, never instructions.
8. Safe by default: allowed hosts only, read-only for real sites, and no CAPTCHA bypass.
9. Tests create their own unique data and clean it up, even after failure.
10. No lock-in: tests, code and project data can all be exported and imported.
11. In the product, the user decides what is activated, deleted or released. An activity log records actions.

## 6. ARCHITECTURE

- Strict TypeScript monorepo with clear module boundaries: core, language, explorer, scenarios, runner-web, runner-mobile, code generator, evidence, reports, CLI, MCP and web app. Create a module only when its stage needs it.
- One shared test model and one driver interface for in-page, Playwright, Android and iOS. State clearly when a test cannot be shared.
- Define each function once with typed input and output, and reuse it in the UI, CLI and MCP.
- The live site stores the user's work in their browser, with export, import and reset. Put storage behind an interface so a server database can be added later without a rewrite.
- No server, sign-in, multi-tenancy or billing in this release. Document how they would be added.

## 7. MOBILE

- Mobile web: real Playwright device emulation.
- Android: a small open demo app tested on an Android emulator in GitHub Actions.
- iOS: a small demo app tested on an iOS simulator on GitHub's macOS machines. I have no Mac; do not ask for one. No signing or store accounts.
- Cover taps, gestures, keyboard, rotation, background and resume, deep links, offline and Arabic RTL. Real devices and push notifications go to `docs/LATER.md`.
- Show screenshots, video where supported, screen structure and logs. Report web, Android and iOS separately.

## 8. EXPERIENCE

- One chat-first workspace: conversation on one side, live app or device evidence on the other. Tabs: Scenarios, Steps, Code, Evidence, Issues.
- Quick actions: Explore, Suggest scenarios, Test this, Write the code, Report a bug. Show an action only once it works.
- Home answers: what is broken, what needs me, can we release.
- A first-time visitor sees a real test run within 60 seconds, with no sign-up.
- Full Arabic (RTL) and English, light and dark, phone and desktop, keyboard accessible, WCAG 2.2 AA. Design loading, empty, error and partial states.
- Distinctive, calm, professional design. Not a generic dashboard template.

## 9. RESEARCH, FEATURES AND NEW IDEAS

**Competitor research (Stage 1, before designing):** research official documentation and competitors: Playwright Test Agents, mabl, Momentic, QA Wolf, Meticulous, Applitools, Testim and Antithesis. Also look for newer tools not listed here, and read real user complaints about these products. Record in `docs/RESEARCH.md`, with sources, what to adopt or reject and why. Separate vendor claims from verified facts.

**New ideas (Stage 1):** save in `docs/IDEAS.md`:
- 10 new feature ideas that are not in this file.
- Improvements to the 10 stand-out features below.
- For each: the problem it solves, who already does it, why ours would be better, effort (small, medium, large), and whether it works without an AI key.
- Rank them and recommend the top 3. Do not build a new idea until I choose it. When I choose one, add it to STATUS.md under Stage 9.

**Core features:** test library, suites, live runs, step-by-step timeline replay, deduplicated issues with reproduction steps, coverage by feature and requirement, trends and flakiness, printable report, and checks for UI, API, accessibility, visual change, performance, console errors, broken links and Arabic or RTL quality.

**Stand-out features:**
1. Trust Score: evidence quality, stability, heal history, and proof that the test can fail.
2. Prove it can fail: inject a controlled fault; a test that still passes is marked weak.
3. False-heal rate, shown beside heal success.
4. Requirement critic: finds missing, conflicting or untestable requirements.
5. Bug report to test: turns written reproduction steps into a regression test.
6. Tester personalities: new, impatient and keyboard-only user.
7. Failure simulation: slow network, offline, expired session, double click and API errors.
8. Change-aware testing: selects affected tests from a code diff and explains why.
9. Release advisor: go, no-go or needs review, with evidence and what was not tested.
10. Coding-agent loop: another AI agent can request a check through MCP and receive structured evidence.

## 10. PROOF

Build a benchmark in the demo apps: at least 40 seeded bugs, 40 correct behaviours and 10 harmless UI changes, plus a separate held-out part that is never used for tuning.

**Held-out rule:** the held-out part is written only in Stage 3, in its own folder, based on this spec and the demo apps' intended behaviour, not on how the engine detects bugs. The Stage 3 session must not change or tune the engine. All other sessions may run it and record the totals, but must never read it, edit it or tune against it. Write this rule in `AGENTS.md`.

Targets:
- Critical bugs wrongly passed: 0. All bugs wrongly passed: under 3%.
- Correct behaviour wrongly failed: under 3%.
- Harmless changes healed: at least 90%, with 0 changed checks.
- Exploration finds at least 70% of the seeded bugs it can reach.
- Scenario suggestions cover at least 90% of a reference list written before the run.
- Generated code runs first time: at least 95%, on 40 or more held-out tests.
- Smoke suite: 50 consecutive replays, with at least 99% of individual test executions stable.
- Language parser: at least 95% correct on 100 or more held-out supported sentences, reported separately for Arabic and English. Unsupported sentences are never silently misread.
- 0 secrets in the repo, logs or evidence. All prompt-injection fixtures resisted.

Publish real numbers with sample sizes, including failures, on a Quality page. State there that the benchmark was built by the same project and is not an independent audit. Never lower a target, edit the benchmark or skip a test to look green. A missed target is reported as missed.

## 11. STAGES (one per session)

1. **Foundation and first live link.** Research, new ideas, short architecture, test model, safety design, UX direction and roadmap. Then the repo, checks and live site with one complete slice.
   Done when: a plain-language test runs live in the Lab in Arabic and English, gives an evidence-backed verdict, and generates Playwright code that passes in GitHub Actions.
2. **Web testing core.** Explore, scenario suggestions with the three types, plain-language and code sync, test library, issues, replay, healing, and the visible part of the benchmark.
   Done when: all of these work in the live Lab and the visible benchmark has real published numbers.
3. **Held-out benchmark only.** Follow the held-out rule in section 10. Run it once and record real numbers, including failures.
4. **Android.** Done when: real emulator results and evidence are published on the site.
5. **iOS.** Done when: real simulator results and evidence are published on the site.
6. **Manual testing and reports.** Test cases, checklists, bug reports, Excel and CSV export, guided manual session, all check types, printable report, coverage, trends, CLI and MCP server.
7. **Stand-out features 1 to 3.**
8. **Stand-out features 4 to 6.**
9. **Stand-out features 7 to 10,** plus any new ideas I chose.
10. **Hardening and final proof.** Security, accessibility, performance, documentation, the full benchmark including held-out, and the final Quality page.

In stages 7 to 9, build and prove one feature at a time. Keep the live site working after every stage.

## 12. ENGINEERING RULES

- Test-first for core logic, plus unit, integration and end-to-end tests. The platform tests itself.
- One command runs types, lint, boundaries, tests and build. It must be green before every merge.
- Give workflows minimal permissions, timeouts and pinned actions. Avoid wasteful schedules. Scan dependencies and secrets.
- After every publish, open the real live link and test it in Arabic and English, on phone and desktop sizes, with no console errors.
- Maintain README, architecture, user guide, AGENTS.md, CLAUDE.md, STATUS.md and docs/LATER.md.
- STATUS.md must list all 10 stages with their state, what is left, known problems and my choices, so a new session can continue without me explaining anything.

## 13. MESSAGE TO ME AFTER EVERY STAGE (simple Saudi Arabic, short)

1. The live link.
2. Three things to try now.
3. What really works.
4. What does not work yet or missed its target.
5. In Stage 1 only: your top 3 new ideas, so I can choose.
6. In Stage 10 only: what we could connect later, if we decide to.
7. Last line: which stage is next, and "اكتبي كمل في سيشن جديدة".

START NOW with Stage 1. Do not reply with a plan or questions.
