# STATUS

Live link: https://heyamalnowaiser.github.io/qa-platform/
Repository: https://github.com/heyamalnowaiser/qa-platform
Last updated: 2026-12-24 (Stage 2X session: the local app; see "Stage 2X: result")

## Owner's decision (2026-12-24): Stage 2 is accepted with one known gap; Stage 2X comes before Stage 3

- **Stage 2 is accepted with one known gap**: the built-in rules handle only 35% of new everyday sentences on the first try (target 95%). **No more language rules are to be added.** The 35% stays published exactly as it is, marked as missed.
- **New order.** A new stage, **Stage 2X: the local app**, is built now, before Stage 3: QA Platform running on the owner's own computer and testing any website she names. Stage 3 (held-out benchmark only) follows it. No held-out tests are written in Stage 2X.
- **Real AI is a future feature.** The owner has no AI account. Its place is prepared and stays switched off. Never ask her for an account, key, payment or token. The exact activation steps for later are in `docs/LATER.md`.
- The CLI and the MCP server stay in Stage 6.
- `docs/SPEC.md` is not edited; this decision and `docs/DECISIONS.md` (35 onwards) record the change of order.

## Stage 2X: result (2026-12-24)

**Stage 2X is finished.** QA Platform runs on the owner's computer from one desktop icon and tests any website she names in a real browser. Everything below was run and seen in this session; what does not work is listed at the end.

**How it is opened.** Double-click **QA Platform** on the desktop (made by `npm run desktop-icon`; it runs `apps/local/start.mjs`). It opens in the browser at `http://127.0.0.1:4817/`, same design as the live site. `npm run local` does the same without the icon.

**What was built** (decisions 35 to 47 in `docs/DECISIONS.md`):

1. **Local Playwright engine** (`packages/runner-playwright`): the Lab's own page code inside a real browser, the same test model, waiting rule, evidence and verdict rules, plus a picture after every step.
2. **Local app** (`apps/local`): a server on 127.0.0.1 only, guarded against requests from other websites, serving the existing interface.
3. **Build a test without typing**, in Arabic and English, desktop and phone width; and the closest real choices when a sentence is not understood.
4. **Projects**: each website has its own saved tests, runs, issues, glossary and map, in one folder outside git (`%USERPROFILE%\.qa-platform-local`).
5. **AI ready and switched off**: OpenRouter adapter tested only against a fake server, Windows credential store vault, cost cap per run, model names in one file, one "coming later" card in Settings with no control, activation steps in `docs/LATER.md`.
6. **The public live site stays the demo** and says that testing any website works from the local app.
7. The CLI and the MCP server were left for Stage 6.

**Proof 1: the seeded-bug benchmark on the local engine** (`npm run benchmark:local`, published on the Quality page from `apps/web/public/quality/local-engine.json`). Every benchmark test was run on the Lab engine and on the local engine, and counted as the same only when result, reason and failed step all match.

| Runs | Compared | Same verdict as the Lab |
|------|----------|-------------------------|
| No bug | 80 | 80 |
| With each of the 40 seeded bugs | 1600 | 1600 |
| Harmless change, self-repair on | 400 | 400 |

Seeded bugs missed by the local engine: 0 of 40. Measured in the night of 2026-12-23 to 24 (file time 22:39 UTC) on Chromium 161.0.8219.4.

**Proof 2: three public websites, read-only** (`node scripts/prove-real-sites.mjs`, published on the Quality page from `apps/web/public/quality/real-sites.json`). Each was driven through the local app's own interface: explore, run and accept a suggested scenario, build one test without typing, run, save, replay from the library. Nothing was approved to be sent to any site. One run each, in the same night (file time 22:23 UTC on 2026-12-23).

| Site | Explore | Suggested scenario run | Test built without typing | Saved | Replayed |
|------|---------|------------------------|---------------------------|-------|----------|
| ar.wikipedia.org (interface: ar) | 8 pages read, 867 links, 42 buttons, 3 fields | 25 suggested; first one: inconclusive (needs-judgement) | اضغط "نقاش" then تحقق أن "المحتويات" ظاهر: passed | worked | passed |
| books.toscrape.com (interface: en) | 8 pages read, 123 links, 1 buttons, 0 fields | 21 suggested; first one: passed | Click "Books" then Check that "Books" is visible: passed | worked | passed |
| the-internet.herokuapp.com (interface: en) | 8 pages read, 81 links, 2 buttons, 3 fields | 19 suggested; first one: passed | Click "A/B Testing" then Check that "A/B Test Variation 1" is visible: inconclusive (attempts-disagree) | worked | passed |

What these runs showed honestly:

- **the-internet.herokuapp.com**: the built test landed on a page that shows one of two headings at random (the site's A/B test page). The first attempt failed, the second passed, so the verdict was **inconclusive: the attempts disagree**, not a pass. The replay happened to pass. This is the engine being correct about a page that is not stable; it is not a pass to count.
- **ar.wikipedia.org**: the first suggested scenario is "open the page and see what happens", so it is inconclusive by design until a person judges it. Some page names are weak (a heading such as "المحتويات" used as a page name).
- **books.toscrape.com**: a second listing page got the name "next" (its link text), because its title is the same as the first page's.
- The first proof run found three real defects, fixed before the run recorded here: a redirect could carry the browser to another website and that page was read (now left at once and reported as `left-site`); "skip to content" links were used as page names; "/" and "/index.html" were counted as two pages.

**Proof 3: opened from the desktop icon after a clean start.** Done on 2026-12-24: the app's data folder did not exist and nothing was listening on port 4817. Starting the desktop shortcut started the app by itself (it answered on `http://127.0.0.1:4817/` within about a minute). Opening that address showed the local Lab in Arabic; exploring `books.toscrape.com` read 8 pages; the first suggested scenario ran in the real browser and passed with a picture of the page; Settings showed the data folder, the site and the "coming later" AI card; removing the site and "Close QA Platform" worked, and the port was free afterwards. One thing was not seen: the shortcut asks Windows to open the owner's default browser, and that window cannot be observed from the agent's side, so the same address was opened in another browser to check the app.

**Other things run and seen:**

- A step that would change data on a site set to "ask" is held (**blocked: needs approval**), and runs after the on-screen approval (browser test, Arabic interface).
- The sign-in window opens visibly, other jobs are refused while it is open, the session is saved for that site only in the project folder, a later run uses it, and the delete button removes it (tried on a small pretend site on this computer that sets a sign-in cookie; no real account was used).
- The local server refuses a request without its token, with a wrong Host, or from another website (unit tests and a browser test).
- Arabic and English, desktop and phone width, no sideways scrolling, no console errors (12 browser tests on the local app, `e2e/local`).

**Published and checked live (2026-12-24).** Pull request 5 was merged after its cloud run passed (that run built the local app on Linux and drove it: 12 of 12). The publishing run on main (run 51558203075, commit `99247e4`) finished green in all three jobs: check and test, publish, and the test of the live link. The live link was then checked by hand with a real browser in Arabic and English at desktop width and at 375 px phone width: it serves commit `99247e4`; the Lab says the public page is the demo and that any website is tested from the local app; it offers no website box and no Settings; the Quality page shows the local-engine comparison (80, 1600 and 400 of the same, 0 of 40 bugs missed), the three real-site rows, and the everyday-language score still at 35% marked as missed; no page scrolls sideways; no console errors. After that the desktop icon was started once more on the final code: the app answered in about 2 seconds, explored the demo shop running on this computer (3 pages, 5 buttons, 2 fields listed by name), and closed cleanly from Settings.

**Checks.** Run on the final code on 2026-12-24, all finished before this was written:

- `npm run check`: passed. Types, lint, module boundaries (10 modules), secret scan (0 findings), unit tests 286 passed and 22 skipped (the skipped ones are the long benchmark runs, started by their own commands), site build, local app build.
- `npm run e2e`: passed. Lab suite 86 passed, generated code 8 passed, parity 40 of 40 runs the same in the Lab and in the generated code, local app suite 12 passed (6 tests at desktop width and 6 at phone width).
- One existing Lab test ("a finding from exploring...") went over its one-minute limit on this computer on the first full run. Its exploring step alone takes about 55 seconds (54.7 s in the last cloud run on main, before this stage), so the limit left no room; the published version behaves the same from this computer. The test now has an explicit time limit like the other exploring test. Nothing about what it checks was changed.
- **Two faults were caught while publishing and fixed before merging.** (1) The first cloud run failed: the script that builds the local app did nothing on Linux (its "started directly?" test only matched Windows paths), so the cloud had no local app to test. Fixed in `scripts/build-local.mjs`; the cloud run then has to build and drive the local app for the merge to go through. (2) At phone width the new tables on the Quality page widened the whole page by about 240 px. Fixed in the page layout, measured at 375 px in Arabic and English on every page (0 px sideways), and a browser test now checks it.
- The site build now warns that the main script is larger than 500 kB (630 kB, 116 kB compressed). It works; splitting it is not done.

**What still does not work or is limited:**

- **Exploring a website reads only the first pages it reaches** (8, or 25 on request) and only what a visitor sees without acting. It presses nothing, so what a button or form does is suggested as "see what happens", not as a ready check.
- **Page names can be clumsy** on real sites (see above).
- **An action a site performs with a plain link (GET) is not stopped by the request check**, only by the check on the button's name (words for buy, pay, send, delete, create, sign out, in English and Arabic). A site that words such a link unusually would not be held.
- **A redirect to another website costs one request to that site** before the engine leaves it; nothing is read there.
- **Sign-in was tried on a pretend site only**, never with a real account.
- **Sites with a captcha or a human check stop the run**, by design.
- **Windows only for the icon.** `npm run local` works anywhere Node and the test browser are installed.
- **The language gap is unchanged on purpose**: 35% of new everyday sentences handled on the first try (target 95%), published as missed. No language rule was added in this stage; the builder and the closest-choice buttons are the way around it.
- The local app's browser tests run in CI against a locally served copy of the demo shop; the real-site proof needs the internet and other people's sites, so it is run by hand and is not part of CI.

## Owner's decision (2026-12-23), now closed: finish Stage 2

Kept for the record. It asked for four fixes; three reached their targets and everyday language did not (see "Stage 2 finish: result"). The decision above closes it.

The text of that decision, unchanged:

The next session finishes Stage 2 only. It must not start Stage 3 and must not write any held-out tests. It works alone (no technical questions, tokens or permissions asked of the owner) and uses only the `heyamalnowaiser` account. Four fixes, in this order:

1. **Everyday language** (live check: 9 of 25 new sentences failed; target 95% handled correctly). Fix the causes as general rules, never as special cases: requests opening with "can you check" / "ابي اتأكد", "without" / "بدون", "after" / "بعد", question forms with the condition at the end, blank fields, logging out, and "خطأ" matching unrelated text. Hard rule: if the only thing understood is "see what happens", never run; ask one short question. Then write 60 NEW sentences (30 Saudi Arabic, 30 English, both demo apps) before testing any, run them once and report that first score unchanged. Below 95%: fix the causes and write another new 60. A set that was fixed against is never used for the score again. Report separately: understood fully, asked a sensible question, failed, misread but ran (must be 0).
2. **Exploring** (20% of seeded bugs; target 70%). General checks: sums and quantities that do not add up, repeated actions, the wrong item changed or removed, missing confirmation or error message, empty or invalid input accepted, access without login, state lost after reload. Compare with a known-good map only when one legitimately exists, and say so in the finding. Every finding needs evidence and replay steps. Report false alarms on the healthy apps too.
3. **Scenario suggestions** (25% coverage; target 90%). General rules for valid and invalid coupons with sums checked, removing an item, repeating an action, letter case and spacing, logging out, empty forms and permissions. Fix the awkward Arabic number wording ("أضف 1 منتجات").
4. **Checks that run too early.** Not by raising the number: if a value was already true before the action, a pass must be confirmed again after the page has settled; if that cannot be shown, the verdict is inconclusive. Same rule in the Lab and in generated code, with regression tests for reactions delayed by 500 ms, 1 s and 3 s.

No cheating: never hard-code bug IDs, demo app names, exact texts or the reference list into the engine; do not lower a target, edit the seeded bugs or change the reference list. A target that cannot be reached honestly is published as it is, with the reason. Keep every target that is met today. Then run the full benchmark and all checks, publish, verify on the live link (Arabic and English, desktop and phone), and update this file and the Quality page.

## Stage 2 finish: result (2026-12-23)

**Stage 2 is not completely finished.** Three of the four fixes reach their targets. Everyday language does not: new sentences are handled correctly 35% of the time on the first try, against a target of 95%. The number is published as it is.

| What | Before | After | Target | State |
|------|--------|-------|--------|-------|
| New everyday sentences handled correctly, first try | 16 of 25 (64%) on the live check | 21 of 60 (35%) on the newest unseen set | at least 95% | **MISSED** |
| New sentences misread but run anyway | 2 of 25 | 0 of 60 on the newest unseen set | exactly 0 | MET |
| Seeded bugs found by exploring alone (its own checks) | 20% | 87.5% (35 of 40) | at least 70% | MET |
| False alarms from exploring on the healthy apps | not measured | 0 | none set | reported |
| Reference behaviours covered by suggested scenarios | 25% | 92.5% (37 of 40) | at least 90% | MET |
| A check passing on the screen from before the click | possible (250 ms wait) | not possible: confirmed after the page reacts, otherwise inconclusive | rule, not a number | DONE, tested at 500 ms, 1 s, 3 s |

The "before" and "after" for language are not the same sentences, so they are not a like-for-like comparison: the 25 were tried by hand on the live link; the 60 were written by a separate writer that never saw the engine, and judged strictly by `apps/web/src/corpus/fresh/judge.ts`.

### 1. Everyday language

- The causes behind the nine reported failures are fixed as general rules (requests that open with "can you check" / "ابي اتأكد", "without" / "بدون", "after" / "بعد", a question with its condition at the end, blank fields, logging out, and a word such as "خطأ" no longer matching unrelated text). All nine are regression tests.
- Hard rule in place: when the only thing understood is "see what happens", nothing runs; the engine asks one short question.
- Four sets of 60 new sentences (30 Saudi Arabic, 30 English, both demo apps) were written blind, committed before their first run, and scored once. After each of the first three the causes were fixed and that set was never scored again. Nothing was fixed against set 04.

| Set | Understood fully | Asked a sensible question | Failed (asked needlessly, or a wrong reading that waited for a yes) | Misread but ran | Handled correctly |
|-----|------------------|---------------------------|----------------------------------------------------------------------|-----------------|-------------------|
| 01 | 18 | 4 | 35 | 3 | 36.7% |
| 02 | 22 | 3 | 34 | 1 | 41.7% |
| 03 | 28 | 4 | 26 | 2 | 53.3% |
| 04 (the score) | 16 | 5 | 39 | 0 | **35%** |

- Why the target is not reached: the engine is a rule engine. It reads the sentence shapes it has rules for and asks about the rest. Each blind set brought mostly new shapes (slang verbs such as "throw ... in the basket", several things in one sentence, expected results said loosely), so fixing three sets did not carry over to the fourth. The failures are almost all needless questions (38 of 39 in set 04), not wrong runs. Reaching 95% on unseen everyday speech needs either a far larger rule base built over many more blind sets, or the model provider that the plan keeps switched off until a later stage. This is a decision for the owner.
- After the fixes the three used sets stand at 70%, 61.7% and 56.7% with 0 misread but ran. These are regression numbers, not scores.

### 2. Exploring

- General checks added: sums and percentages that do not add up, rows against totals, counters in the menu, one press counting twice, the wrong item changed or removed, a press that changes something and says nothing, an empty or made-up or wrong value accepted, the right value typed another way refused, the same value sent twice changing the figures again, two controls with the same name, state lost after a reload.
- Access without login is a profile check: the clinic profile says a guest who tries to book must be told to sign in. The shop has no such rule in its profile, so "a visitor can place an order" is seen only by comparison.
- Every finding carries the steps to see it again, what the screen showed, and where it comes from (general rule, app profile, or comparison with a known-good map). The Lab shows all three.
- A known-good map is used only in the benchmark, where it legitimately exists (the same app with no bug switched on). The shipped maps are not known-good (the shop runs with three seeded bugs by default), so the Lab never compares.
- Result: 35 of 40 by its own checks (87.5%); 40 of 40 when it may also compare with the healthy app; 0 findings on the two healthy apps. The five seen only by comparison: shop B8 (guest can order), B9 (cart not emptied after an order), B18 (empty cart shows no message); clinic B9 (appointments stay after paying), B17 (empty list shows no message).
- The reload check is skipped on both demo apps because they keep everything in memory on purpose; it is tested on a small made-up app.

### 3. Scenario suggestions

- New general rules: a valid code with its sums (from the percentage in the app's own message), a refused code that must leave every figure unchanged, the same code sent twice, removing the last item, the same item twice, the number in the menu, letter case and number grouping, an empty field, signing out, an empty page, and one case per list button instead of one per item.
- Arabic and English counts are worded properly: "أضف منتج واحد", "أضف منتجين", "أضف 3 منتجات", "add one item", "add two items".
- Result: 37 of 40 reference behaviours covered (92.5%). Not covered: two use an arbitrary wrong value ("wrong1", "9999") that no rule could know, and one books the fourth doctor alone. The suggested scenarios alone now catch 38 of the 40 seeded bugs (95%; no target).

### 4. Checks that run too early

- The page is watched from just before every click. If the app shows no reaction within 5 seconds and a check after that click holds, the step is "unconfirmed" and the verdict is inconclusive, never passed. The same rule, with the same number, is in the generated Playwright code.
- Regression cases with reactions delayed by 500 ms, 1 s and 3 s run in the Lab and as generated code; 40 of 40 runs gave the same verdict.
- Limit: an app that reacts later than 5 seconds gives "inconclusive", not a wrong pass.

### Live check after publishing (2026-12-23)

Published as commit 8ca7955. The cloud run for that commit is green in all three jobs, including "Test the live link" (Arabic and English, phone and desktop, no console errors).

Checked again by hand on the live link:

- **Desktop, real Chrome, Arabic and English.** The Quality page shows the new numbers and the table of the four blind sets, with the missed target marked "Missed". "شوف وش يصير" alone asked one short question and ran nothing. "ابي اتأكد ان تسجيل الدخول شغال" and "can you check the login works" now show the login steps with the expected welcome text and wait for a yes. "جرب تطلب بدون ما تسجل دخول" keeps the login out and waits for a yes. A clear sentence ("أضف منتجين وافتح السلة وتأكد إن الإجمالي 105 ريال") ran and passed. Suggestions read "أضف منتج واحد", "أضف منتجين", "Add one item", "Add two items". Exploring the clinic with one seeded bug switched on (fees count only the first appointment) reported it with eight replay steps, the figures the screen showed, and "found by a general rule".
- **Phone width (375 px), Arabic and English**, in the test browser with phone emulation (the desktop Chrome window cannot be made that narrow): a clear sentence passed, "see what happens" ran nothing, the Quality page shows the same numbers, no sideways page scrolling, no console errors. Wide tables scroll inside their own box, so the last column of the blind-set table needs a sideways swipe on a phone.

## Stages

| # | Stage | State |
|---|-------|-------|
| 1 | Foundation and first live link | DONE and ACCEPTED by the owner (2026-12-23) |
| 2 | Web testing core | DONE and ACCEPTED by the owner (2026-12-24) **with one known gap**: everyday language, 35% on new sentences against a target of 95%, published as missed. No more language rules are to be added |
| 2X | The local app: QA Platform on the owner's computer, testing any website (added by the owner, before Stage 3) | BUILT and published (2026-12-24); see "Stage 2X: result". Waiting for the owner to try it |
| 3 | Held-out benchmark only | not started (next) |
| 4 | Android | not started |
| 5 | iOS | not started |
| 6 | Manual testing and reports, CLI, MCP | not started |
| 7 | Stand-out features 1 to 3 | not started |
| 8 | Stand-out features 4 to 6 | not started |
| 9 | Stand-out features 7 to 10, plus chosen new ideas | not started |
| 10 | Hardening and final proof | not started |

## Stage 1: what exists

- Research (`docs/RESEARCH.md`), new ideas (`docs/IDEAS.md`), architecture, test model, safety design (`docs/ARCHITECTURE.md`), UX direction (`docs/UX.md`), decisions (`docs/DECISIONS.md`), user guide.
- Packages: `core` (test model, driver interface, runner, verdict rules), `language` (Arabic and English rule-based parser), `runner-web` (in-page driver), `codegen` (Playwright TypeScript).
- Site: chat-first Lab with the Dukkan demo shop, tabs Steps / Code / Evidence, Cloud runs page, Coming later page, Arabic RTL and English, light and dark, phone and desktop.
- CI: one workflow that checks, builds, drives the Lab, runs the code the Lab generated, publishes results and screenshots to the site, deploys, then tests the live link.

Stage 1 "done when" check: a plain-language test runs live in the Lab in Arabic and English, gives an evidence-backed verdict, and the generated Playwright code passes in GitHub Actions. See the Cloud runs page on the live site for the run date and commit.

## Stage 2: what exists

- **Language (R1).** `packages/language` was rewritten. It reads the app's real buttons, fields, texts and labelled values from an explored map, so quotes are optional and synonyms, spelling variants, missing hamza, attached "و", Arabic digits and word order are handled. It shows what it understood, asks one short question about one unclear part, proposes a labelled assumption when no expected result was stated, offers scenarios for a broad goal and asks for the user's judgement on a vague check. 186 development sentences in `apps/web/src/corpus/dev-sentences.ts`.
- **Parity (R2).** One waiting rule for the Lab and for generated code (decision 16), with a regression suite: `e2e/lab/parity.spec.ts` plus `scripts/check-parity.mjs` run the Lab's own code for 12 cases (late messages included) and fail on any different verdict.
- **2A.** Project glossary (idea A8), test library with save, run all, export, import, reset, and the Home summary.
- **2B.** Explore in the Lab (with stop) and scenario suggestions with accept, edit, reject, run.
- **2C.** Editable code with two-way sync shown as a difference first, issues, replay, healing as a proposal.
- **2D.** A second demo app (Mawid clinic), 40 seeded bugs, 40 correct behaviours, 10 harmless changes, `npm run benchmark`, and the Quality page.
- **Model-provider interface** with a scripted fake model, switched off (`packages/core/src/provider.ts`).

## Left over from Stage 2 (exactly what is not done)

- **New everyday sentences: 35% handled correctly on the first try, target 95%.** See "Stage 2 finish: result". Nothing runs on a wrong reading (0 of 60), but the engine asks far too often. How to close this gap is the owner's decision.
- Exploring by its own checks misses five seeded bugs that only a comparison with the healthy app shows (listed above).
- Three reference behaviours are not covered by the suggestions (listed above).
- The Lab's sample chips and the development sentences are about the shop; the clinic has 8 examples and its 20 benchmark behaviours.
- Accessibility has been built in (roles, focus, contrast by design) but not audited with a tool; the audit is Stage 10.

## Known problems

- A check after a click the app never reacts to is "inconclusive" after 5 seconds; an app slower than that never gets a pass from such a check (see decision 28). Exploring in the Lab waits 0.8 seconds for a reaction, so a demo app slowed beyond that with `?latency=` is explored less reliably.
- `npm run check` explores both demo apps in both languages to prove the committed maps are real (four test files, about four minutes). `npm run benchmark` takes about 15 minutes on a 22-core machine.
- The in-page accessible-name logic is simplified; it matches Playwright on the demo apps (proven by the generated and parity suites) but is not a full implementation.
- Playwright logs one "Blocked script execution in about:srcdoc" console message when it probes the sandboxed evidence frame. A normal browser does not (checked by hand). The Lab suite ignores exactly that message and nothing else.
- Review sites (G2, Capterra, TrustRadius) blocked automated reading, so some competitor complaints in `docs/RESEARCH.md` are marked "not verified".

## Stage 2X: what exists

- `packages/runner-playwright` (page agent, `PlaywrightDriver`, safety rules), `packages/provider-openrouter` (switched off), `apps/local` (server, engine, store, guard, vault, launcher, icon).
- `packages/core/src/web.ts` (addresses, robots rules), `packages/explorer/src/site.ts` (read-only site explorer), `suggestSiteScenarios` in `packages/scenarios`, `testFromSteps` and `closestChoices` in `packages/language` (no change to the language rules).
- In `apps/web`: `local.ts` (talks to the local app), `builder.ts` (no-typing builder), `settings.ts`, `quality-local.ts`, and the Lab's website projects, approvals and pictures.
- Commands: `npm run local`, `npm run desktop-icon`, `npm run build:local`, `npm run benchmark:local`, `node scripts/prove-real-sites.mjs`; `npm run check` now also builds the local app and `npm run e2e` also drives it.

## Benchmark numbers (visible part, measured 2026-12-23)

Run with `npm run benchmark`; published as it is on the Quality page (`apps/web/public/quality/results.json`). 40 seeded bugs, 40 correct behaviours (each in Arabic and English), 10 harmless UI changes, over 2 demo apps. This benchmark was written by this project and its sentences were used while building the engine: development evidence, not an independent audit.

| Measure | Target | Result | Sample | State |
|---------|--------|--------|--------|-------|
| Arabic development sentences understood exactly | at least 95% | 100% | 95 | MET |
| English development sentences understood exactly | at least 95% | 100% | 91 | MET |
| Sentences silently misread (both languages) | exactly 0 | 0 | 186 | MET |
| Critical seeded bugs wrongly passed | exactly 0 | 0 | 17 | MET |
| Seeded bugs wrongly passed | below 3% | 0% | 40 | MET |
| Correct behaviours wrongly failed (behaviour x language) | below 3% | 0% | 80 | MET |
| Harmless UI changes survived (with or without a repair) | at least 90% | 100% | 10 | MET |
| Repairs made (auto-accepted in the benchmark) | none set | 73 | 10 | no target |
| Checks changed by healing | exactly 0 | 0 | 10 | MET |
| New everyday sentences handled correctly on the first try (newest unseen set) | at least 95% | 35% | 60 | **MISSED** |
| New everyday sentences misread but run anyway (newest unseen set) | exactly 0 | 0 | 60 | MET |
| Seeded bugs found by exploring alone, by its own checks | at least 70% | 87.5% | 40 | MET |
| Seeded bugs found by exploring when it may also compare with the healthy app | none set | 100% | 40 | no target |
| False alarms from exploring on the healthy apps | none set | 0 | 2 apps | no target |
| Reference behaviours covered by suggested scenarios | at least 90% | 92.5% | 40 | MET |
| Seeded bugs caught by suggested scenarios alone | none set | 95% | 40 | no target |
| Lab and generated code gave the same verdict | exactly 100% | measured in every cloud run (20 cases x phone and desktop) | 40 | see the Quality page |

Seeded bugs wrongly passed in this run: none.

Not measured yet (they need the held-out part or later stages): generated code runs first time on 40 held-out tests; 50 consecutive replays; language on 100 held-out sentences; prompt-injection fixtures.

## The owner's choices

- Stage 1 is accepted.
- New ideas:
  - **A8 Project glossary and question queue: approved, build in Stage 2A.**
  - **A2 Suite strictness ledger, A1 Must-reach situations, A5 Twin runs (Arabic and English only): approved for Stage 9.**
  - A6 Open benchmark kit: not now. Nothing else is approved yet.
- Testing real websites stays in Stage 6 as planned. Keep the notice on the site.
- Competitor complaints that could not be verified stay marked "not verified" and must not drive decisions. No more research is needed now.
- The `qa-platform/` folder is approved. Never touch the personal files next to it.

## Reported by the owner (fix before anything else)

### R1. The product does not understand normal speech (reported 2026-12-23, start of Stage 2)

On the live site in Arabic these were all rejected:

1. "سجل دخول وضيف منتجين للسلة وتأكد إن المجموع 105 ريال"
2. "جرب أدخل بكلمة مرور غلط وشف وش يصير"
3. "اختبر لي السلة"

Testing in plain language is the heart of the product. Exact sentence shapes and quotation marks must not be required.

Required behaviour (acceptance list):

- Understand everyday Saudi Arabic, standard Arabic and casual English: spelling variants, missing hamza, attached "و", synonyms, different word order, Arabic and Western digits, and several actions in one sentence without commas.
- Quotation marks are optional. Match words to the real buttons, fields, pages and texts in the app under test.
- Sentence 1 runs and checks that the total itself is 105 SAR, not just that "105" appears somewhere.
- Sentence 2 is a negative test. If the expected result is not stated, propose one, label it an assumption, and let the owner confirm with one click.
- Sentence 3 is a broad goal: suggest cart scenarios that run with one click.
- For a vague check such as "the error is clear", show the actual message and ask what counts as clear. Never invent a verdict.
- Always show what was understood before running. If only one part is unclear, keep the rest and ask one short question about that part. Never run a guess silently, and never reject the whole sentence because of one word.
- Do not solve this by hardcoding the examples. Write at least 150 development sentences, varied in dialect and wording, and publish the pass rate separately for Arabic and English. The held-out sentence set belongs to Stage 3; do not create or read it now.
- Keep it honest: rule-based, not labelled as AI. Also build the missing model-provider interface with its scripted fake model, switched off.

### R2. From the known problems (owner asked for it in Stage 2)

- Generated "not visible" checks must handle a late message the same way the Lab does. The Lab and the generated code must never give different verdicts for the same test. Add a regression test.

## Stage 2 order (set by the owner)

- **2A.** R1 language fix, project glossary (idea A8), test library with save, export, import and reset, and the Home summary (what is broken, what needs me, can we release).
- **2B.** Explore and scenario suggestions with accept, edit and reject.
- **2C.** Editable code with two-way sync, issues, replay and healing.
- **2D.** The visible benchmark: at least 40 seeded bugs, 40 correct behaviours and 10 harmless UI changes, with real published numbers, spread over at least 2 different demo apps (to prove nothing is built only for the shop).

If it does not all fit in one session: finish complete parts in this order, record exactly what is left here, and tell the owner to write "كمل" again. Do not start Stage 3.

Before reporting Stage 2 (or any finished part of it):

- On the live link, type at least 20 new everyday sentences that are not in the tests, in both languages. Report how many worked and list every one that failed.
- Test on phone and desktop sizes, with no console errors.
- Use only the `heyamalnowaiser` account.
- Report in simple Saudi Arabic, in the SPEC section 13 format.

### Stage 2 progress

| Part | State | What is left |
|------|-------|--------------|
| R1 language fix | done | nothing; the held-out sentences are Stage 3 |
| R2 late-message parity | done, with a regression suite | nothing |
| 2A glossary, library, Home | done | nothing |
| 2B explore, scenarios | done, both targets met in the finish session | five bugs seen only by comparison; three reference behaviours not covered |
| Stage 2 finish: everyday language | **target missed** (35% on new sentences, target 95%) | the owner decides how to close the gap |
| Stage 2 finish: checks that run too early | done, with regression tests | nothing |
| 2C code sync, issues, replay, healing | done | nothing |
| 2D visible benchmark | done, real numbers published | nothing |

### Live check before the Stage 2 report

Done on 2026-12-23 on the live link (commit d953ff0), in a real Chrome, Arabic and English, desktop width and phone width (375 px). No console errors, no sideways scrolling. The three sentences the owner reported all work on the live link.

25 new everyday sentences that are in no test and no development list (13 Arabic, 12 English; 3 about the clinic, 2 deliberate nonsense):

- **5 understood fully and handled right** (ran, offered scenarios, or correctly refused nonsense).
- **11 mostly understood**: the clear parts were kept and one short question was asked about the rest. Nothing ran before the answer.
- **9 failed.** Every one is listed:
  1. "ابي اتأكد ان تسجيل الدخول شغال" and
  2. "can you check the login works": read as "see what happens" and run without logging in at all. The verdict was "inconclusive", not a pass, but this is a wrong reading that ran. The worst of the nine.
  3. "جرب تطلب بدون ما تسجل دخول" and
  4. "try checking out without logging in": "without" is not understood; a wrong question was asked.
  5. "ادخل بايميل غلط وتأكد انه يطلع خطأ": "خطأ" was matched to the unrelated text "خطأ 17" (it asked before running).
  6. "هل رسالة الخطأ واضحة لما ادخل كلمة سر غلط؟" and
  7. "is the error message clear when the password is wrong": a question form with the condition after it is not understood.
  8. "what happens if i leave the email blank and hit login": only "hit login" was understood.
  9. "make sure i can log out after logging in": "log out" and "after" are not understood.

So the 100% on the development sentences does not carry over to new sentences: 16 of 25 (64%) were handled acceptably and 5 of 25 (20%) with no question at all. The fixes (requests that start with "can you check / ابي اتأكد", "without", "after", question forms, logging out, never running when the only thing understood is "see what happens") are the first job of the next language pass, and the held-out set in Stage 3 will measure it properly.

## Where things are

- The project folder is `qa-platform/` inside the folder the owner opened. The owner's other files next to it are unrelated and must not be touched.
