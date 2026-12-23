# QA Platform: New Ideas and Improvements

**Nothing here is built until the owner chooses it.**

Access date for all links: 2026-12-23. Background and full source list: `docs/RESEARCH.md`.

How to read each entry:
- **Problem**: what goes wrong today.
- **Who does it**: an existing product or project, with a link we opened, or "no one found" (meaning: not found among the tools reviewed in `docs/RESEARCH.md`, which is not proof that nobody does it).
- **Why ours is better**: the specific difference.
- **Effort**: small (days), medium (about one stage-sized slice), large (more than one).
- **No AI key**: yes / partly / no.

---

## Part A: 10 new feature ideas (not in the spec)

### A1. Must-reach situations

- **Problem.** A suite can be all green while never reaching the situations that matter (the expired-coupon error, the empty cart, the locked account). Coverage by feature does not show this.
- **What it is.** The user lists situations in plain language ("the expired coupon message is shown"). After a suite run the product reports each one as reached or never reached, with the step that reached it.
- **Who does it.** Antithesis, for backend systems, under the name "sometimes assertions": https://antithesis.com/docs/best_practices/sometimes_assertions/ . No one found doing it for UI tests in plain language.
- **Why ours is better.** Written in Arabic or English, checked from recorded evidence, and shown next to scenario coverage so "not reached" is visible before a release.
- **Effort.** Small to medium.
- **No AI key.** Yes.

### A2. Suite strictness ledger

- **Problem.** Suites get weaker quietly: a check is removed, a locator is loosened, a test is skipped. Each change looks reasonable; together they hide bugs.
- **What it is.** For every change to a test, record the number of checks, locator specificity, skipped tests and negative-only checks, and show the trend. A drop in strictness needs an explicit accept.
- **Who does it.** A Playwright reporting vendor recommends tracking this by hand when reviewing AI-written tests: https://currents.dev/posts/reviewing-ai-generated-playwright-tests-before-they-reach-ci . No one found shipping it as a product feature.
- **Why ours is better.** Automatic, per test and per suite, and wired into the activity log the spec already requires.
- **Effort.** Medium.
- **No AI key.** Yes.

### A3. Show me once (record to test)

- **Problem.** Some users cannot describe a flow in words but can perform it. Today they would have to type every step.
- **What it is.** The user performs the flow in the Lab or the local engine; the product turns the actions into plain-language steps in the shared test model and asks what the expected result is before saving.
- **Who does it.** Playwright codegen records actions into code and prefers role, text and test-ID locators: https://playwright.dev/docs/codegen . Meticulous records sessions for visual replay: https://www.meticulous.ai/ .
- **Why ours is better.** Output is plain language first (Arabic or English) with code in sync, and a recording cannot be saved as a test until it has a real check.
- **Effort.** Medium.
- **No AI key.** Yes.

### A4. One-file evidence replay

- **Problem.** A verdict is hard to share. Screenshots lose the steps; a link needs an account or a server.
- **What it is.** Export any run as a single file that opens in the static site and replays the timeline, checks and evidence locally. Nothing is uploaded.
- **Who does it.** Playwright's hosted trace viewer loads a trace entirely in the browser and sends nothing out: https://playwright.dev/docs/trace-viewer .
- **Why ours is better.** Includes the plain-language steps, the verdict with cause, and both languages, and it runs through a secret-redaction pass before export.
- **Effort.** Medium.
- **No AI key.** Yes.

### A5. Twin runs (language and platform parity)

- **Problem.** A flow that works in English can break in Arabic, and one that works on web can break on Android. Teams test one variant and assume the rest.
- **What it is.** Run the same test in two variants (Arabic and English, or web and mobile) and report only the differences: different verdict, missing element, truncated or untranslated text, mirrored-layout faults.
- **Who does it.** No one found.
- **Why ours is better.** It follows directly from the shared test model and the bilingual parser, which most tools do not have.
- **Effort.** Medium (language twin), large (platform twin).
- **No AI key.** Yes.

### A6. Open benchmark kit

- **Problem.** Vendors in this field publish claims without methods, and practitioners ask how false positives are measured. See the launch discussion at https://news.ycombinator.com/item?id=41924787 .
- **What it is.** Package the visible part of our seeded-bug demo apps with a scoring script so anyone can run any tool against them and compare. The held-out part stays private under the spec's held-out rule.
- **Who does it.** No one found among testing vendors. One vendor reports an internal evaluation without a public benchmark: https://www.qawolf.com/how-it-works .
- **Why ours is better.** Public, reproducible, includes our own misses, and states that it is self-built and not an independent audit.
- **Effort.** Small (the benchmark is already required by the spec; this is packaging and documentation).
- **No AI key.** Yes.

### A7. Visual change cause

- **Problem.** A visual check says "something changed" and the user has to find out what and why.
- **What it is.** For each visual difference, show the element and the style or structure property that changed (for example "font size 16 to 14 on the price label"), and classify it as layout, text, colour or content.
- **Who does it.** Applitools Eyes offers a root-cause view tied to CSS and DOM: https://applitools.com/platform/eyes/ .
- **Why ours is better.** Free, rule-based and explainable, and it feeds the "harmless change or real change" decision the benchmark already measures.
- **Effort.** Medium.
- **No AI key.** Yes.

### A8. Project glossary and question queue

- **Problem.** Each team names things its own way ("basket", "bag", "السلة"). A rule-based parser that does not know the word must refuse, and refusing the same word every time is annoying.
- **What it is.** When the engine does not understand a term it asks once, stores the answer in a per-project glossary (exportable), and reuses it. Open questions wait in a queue instead of blocking the run.
- **Who does it.** No one found as a product feature.
- **Why ours is better.** Keeps the "never guess silently" rule while removing its cost, and the glossary is a plain file the team owns.
- **Effort.** Small to medium.
- **No AI key.** Yes.

### A9. Flake quarantine with an expiry date

- **Problem.** An unstable test either blocks every release or gets ignored forever.
- **What it is.** A test that crosses a flakiness threshold can be quarantined by the user. It still runs and is reported separately, it carries a reason and an expiry date, and when the date passes it counts again. The release advisor lists everything in quarantine.
- **Who does it.** QA Wolf states that customers of its managed service are never alerted to a flake: https://www.qawolf.com/pricing . Playwright agents can mark a test as skipped: https://playwright.dev/docs/test-agents .
- **Why ours is better.** Quarantine is the user's decision, never silent, always temporary, and always visible in the release verdict.
- **Effort.** Small.
- **No AI key.** Yes.

### A10. Scheduled read-only live checks

- **Problem.** Regression tests run when code changes. Breakages caused by content, configuration or third parties appear between releases.
- **What it is.** Mark a few smoke tests as "live checks" that run on a low-frequency schedule from GitHub Actions against an allowed host in read-only mode, and publish the result with date and commit to the site.
- **Who does it.** Checkly runs Playwright-based checks as monitors: https://www.checklyhq.com/docs/ .
- **Why ours is better.** Same test, no second tool, no paid service. Limits: schedules must stay modest (the spec says to avoid wasteful schedules) and this is not a replacement for real uptime monitoring.
- **Effort.** Small to medium.
- **No AI key.** Yes.

---

## Part B: one improvement for each stand-out feature in the spec

### B1. Trust Score: show the parts and the next step

- **Problem.** A single number invites gaming and hides why a test is weak.
- **Improvement.** Always show the four components separately (evidence quality, stability, heal history, proof it can fail) and one line saying what would raise the score. Never show the total without the parts.
- **Who does it.** No one found.
- **Why ours is better.** The score becomes a to-do list, not a badge.
- **Effort.** Small. **No AI key.** Yes.

### B2. Prove it can fail: static check before fault injection

- **Problem.** Fault injection is slow, and some weak tests can be caught without running anything.
- **Improvement.** First run a fast static pass that flags checks that cannot fail (a "not visible" check on a locator that matches nothing, an empty-count check with no presence check, tests with navigation only). Then inject faults only where the static pass is clean, using a small catalogue of faults per check type.
- **Who does it.** Stryker does mutation testing for unit tests: https://stryker-mutator.io/docs/ . The vacuous-check patterns are described at https://currents.dev/posts/reviewing-ai-generated-playwright-tests-before-they-reach-ci . No one found combining both for plain-language UI tests.
- **Why ours is better.** Cheap check first, expensive proof second, and the result feeds the Trust Score.
- **Effort.** Medium. **No AI key.** Yes.

### B3. False-heal rate: provisional results and a heal ledger

- **Problem.** A wrong heal turns a real failure into a pass, and the rate is only known if someone measures it.
- **Improvement.** A run that passed only because of a heal is marked "passed (provisional)" until the heal is accepted. Keep a ledger of every heal with its outcome (accepted, rejected, rolled back) and compute the false-heal rate from the benchmark's harmless-change and breaking-change sets.
- **Who does it.** mabl states it records each heal with a screenshot and confidence and updates its element history only after a pass: https://www.mabl.com/auto-healing . No published false-heal rate was found for any product.
- **Why ours is better.** The rate is measured on a public benchmark and shown beside heal success, as the spec asks.
- **Effort.** Medium. **No AI key.** Yes.

### B4. Requirement critic: named rules with stable IDs

- **Problem.** Feedback like "this requirement is unclear" is hard to act on or to trust.
- **Improvement.** Each finding cites a named rule with an ID (for example: no measurable outcome, undefined actor, conflicting limits, missing error case, vague word such as "fast"), the exact text that triggered it, and a suggested rewrite pattern. Rules work on Arabic and English text.
- **Who does it.** No one found.
- **Why ours is better.** Transparent and repeatable; the same input always gives the same findings.
- **Effort.** Medium. **No AI key.** Yes for the rule set; an AI provider could later add deeper findings, labelled as such.

### B5. Bug report to test: the test must fail first

- **Problem.** A regression test written from a bug report may never have reproduced the bug, so it proves nothing when it passes.
- **Improvement.** The new test is accepted only after it has failed on the buggy behaviour with evidence that matches the report. If it cannot be made to fail, it is labelled "could not reproduce" and kept out of the regression suite.
- **Who does it.** QA Wolf states its agent reproduces each failure before filing a bug: https://www.qawolf.com/how-it-works . No one found enforcing fail-first for tests created from written bug reports.
- **Why ours is better.** Directly applies the spec's "evidence over opinion" principle to new tests.
- **Effort.** Small. **No AI key.** Yes.

### B6. Tester personalities: defined as editable files, with three more

- **Problem.** Three fixed personalities will not fit every product.
- **Improvement.** Define each personality as a small configuration file (pace, input method, patience, mistakes it makes) that users can copy and edit. Add three: Arabic-first user (RTL, Arabic digits and names), screen-reader user (navigates by headings and labels), and returning user (stale session, saved data).
- **Who does it.** No one found.
- **Why ours is better.** Explainable behaviour that a team can tune, and the Arabic-first profile is rare.
- **Effort.** Medium. **No AI key.** Yes.

### B7. Failure simulation: a resilience matrix

- **Problem.** Simulations run one at a time leave no overall picture.
- **Improvement.** Show a grid of scenarios against simulated failures (slow network, offline, expired session, double click, API error) with one cell each: handled well, handled badly, not tried. Gaps become suggested scenarios.
- **Who does it.** Antithesis makes fault injection the default for backend systems: https://antithesis.com/docs/introduction/how_antithesis_works/ . No one found presenting a UI resilience matrix.
- **Why ours is better.** One view answers "what happens when things go wrong", and "not tried" is visible.
- **Effort.** Medium. **No AI key.** Yes.

### B8. Change-aware testing: say when it is unsure, and keep a safety net

- **Problem.** Selecting tests from a code diff can skip the one test that mattered.
- **Improvement.** Build the mapping from recorded evidence (which pages, routes and requests each test touched). For every selection give the reason, list what was skipped, and fall back to the full suite when a change cannot be mapped. Always run the full suite on a schedule or before release.
- **Who does it.** QA Wolf states it selects relevant tests for a pull request: https://www.qawolf.com/how-it-works . Momentic sells AI test selection per call: https://momentic.ai/pricing .
- **Why ours is better.** Free, explained, and it never trades safety for speed without saying so.
- **Effort.** Large. **No AI key.** Partly (file-to-route mapping works by rules; unusual project layouts would benefit from AI later).

### B9. Release advisor: "not tested" first, and stale evidence blocks "go"

- **Problem.** A "go" based on old results or partial coverage is worse than no advice.
- **Improvement.** The advice opens with what was not tested. It cannot be "go" if the evidence is older than the commit being released, if a critical scenario is unrun or in quarantine, or if any result is provisional because of an unreviewed heal. Each reason links to evidence.
- **Who does it.** No one found.
- **Why ours is better.** It refuses to give comfort it cannot support.
- **Effort.** Small to medium. **No AI key.** Yes.

### B10. Coding-agent loop: small answers and a no-weakening contract

- **Problem.** Agent tools return too much text, and coding agents tend to chase a green result.
- **Improvement.** Every MCP response has a size budget: a short structured verdict plus references to stored evidence that the agent can request piece by piece. Through this interface an agent may run and read, but may not delete or loosen a check or accept a heal; those stay with the user.
- **Who does it.** Size complaints are among the most upvoted issues on Playwright MCP: https://github.com/microsoft/playwright-mcp/issues?q=is%3Aissue+sort%3Areactions-%2B1-desc . No one found stating a no-weakening rule for agents.
- **Why ours is better.** Cheaper for the agent to use and safe for the human to trust.
- **Effort.** Small. **No AI key.** Yes.

---

## Part C: ranking and recommendation

Ranking weighs four things: how much it raises trust in results, how different it is from what exists, effort, and whether it works with no AI key.

| Rank | Idea | Value | Difference from others | Effort | No AI key |
|---|---|---|---|---|---|
| 1 | A2. Suite strictness ledger | High | High | Medium | Yes |
| 2 | A1. Must-reach situations | High | High | Small to medium | Yes |
| 3 | A6. Open benchmark kit | High | High | Small | Yes |
| 4 | A5. Twin runs (language first) | High | High | Medium | Yes |
| 5 | A3. Show me once (record to test) | High | Low | Medium | Yes |
| 6 | A8. Project glossary and question queue | Medium | Medium | Small to medium | Yes |
| 7 | A9. Flake quarantine with expiry | Medium | Medium | Small | Yes |
| 8 | A4. One-file evidence replay | Medium | Low | Medium | Yes |
| 9 | A7. Visual change cause | Medium | Low | Medium | Yes |
| 10 | A10. Scheduled read-only live checks | Low to medium | Low | Small to medium | Yes |

### Recommended top 3

1. **A2. Suite strictness ledger.** The most common failure reported with AI-assisted testing is suites that get weaker without anyone noticing. This catches it automatically and fits the Trust Score and activity log already planned.
2. **A1. Must-reach situations.** A cheap, clear answer to "did we actually test the cases that matter", borrowed from a proven idea in backend testing and not found in UI tools.
3. **A6. Open benchmark kit.** The spec already pays for the benchmark; opening the visible part costs little and is the strongest proof of honesty in a field full of unsupported numbers.

Close fourth: **A5 Twin runs (Arabic and English)**, the idea most specific to this product's bilingual strength. It is ranked below the top 3 only because it costs more to build.

Suggested order for the Part B improvements, if any are chosen: B5, B10, B1 (small and directly tied to trust), then B2 and B3.
