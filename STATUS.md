# STATUS

Live link: https://heyamalnowaiser.github.io/qa-platform/
Repository: https://github.com/heyamalnowaiser/qa-platform
Last updated: 2026-12-28 (second round of fixes after the review; see "Review after Stage 10")

## Review after Stage 10 (2026-12-28)

The owner asked for a review of the whole platform. It listed 93 problems. They are fixed in rounds that the owner opens one by one.

**Round 1: a false "passed", a false "go", and an order sent twice** (decisions 210 to 224). In this pull request:

| Part | What went wrong before | Now |
|---|---|---|
| Reading the page | Transparent, cut-off or folded text counted as visible; an empty page, an error page or a sign-in page counted as "the text is not there" | Only what a person can see counts; a page in doubt is "inconclusive" |
| Late results | A message that came after the check was missed; a check that failed and then held counted as passed | A longer look and a second look; two different answers are "inconclusive" |
| Sent data | A failed test was run a second time and sent the order again | A test that sent data is not run a second time |
| Sentences | A quoted text, a number or a "not" could be dropped | Each one is in the steps, or the platform asks |
| Release advice | Old results, changed steps, changed typed values and unreadable work could still give "go" | A result counts only for the test as it is now |
| Exported code | It read the page by looser rules than the Lab | The same rule in both, held together by tests |

**Round 2: a false "failed" on a healthy site, and things that did not work or hung** (decisions 226 to 244):

| Part | What went wrong before | Now |
|---|---|---|
| Reading values | A total under its heading, a value in a table row, other quotes, digits or currency signs were "not there" | They are found where a person finds them, by one table of what reads the same |
| Controls | Drop-downs, drawn checkboxes, controls without a proper name and pages inside the page were not found | They are found, and a tick or a copy counts as an answer to a press |
| Silent websites | A run, a check or exploring could wait for ever | Every wait has a limit; the result is "blocked", not a bug; Stop takes seconds |
| Our own doing | A dismissed browser question or a stopped request was blamed on the site | Said with the step, and held |
| Work in the app | Checks were lost on leaving the page, a second start did nothing without a word, some work had no Stop | Work goes on, a refused start is said, everything can be stopped |
| Language | A sentence in the other language was not understood | It is read in its own language |
| Local app | Two quick starts, nearby addresses, a damaged file, a sign-in kept for one tab, one password for all tests, a save refused because another program was reading the file | Each fixed (decisions 236 to 240 and 244) |

Round 3 (lost work and the rest) is not opened yet.

- Not understood: a page name with a comma in quotes. A quoted comma would need a language rule, and the owner wants no more of those.
- A button that is missing because the app stopped a request is still "element not found".
- Not tried on a real website: these cases ran on pages made for them.

- Some sentences that used to run now ask, for example `wait for "X"`.
- Development evidence only: the held-out exam was not run again, so its score is that of Stage 10.

## Stage 10: hardening and final proof (2026-12-27 to 2026-12-28)

No new features. Delivered in four parts, each a pull request of its own. ACCEPTED by the owner on 2026-12-28.

| Part | What | State |
|---|---|---|
| A | Records, security review, known engine gaps | DONE: [pull request 33](https://github.com/heyamalnowaiser/qa-platform/pull/33) |
| B | Accessibility, performance, everyday use | DONE: [pull request 34](https://github.com/heyamalnowaiser/qa-platform/pull/34), and [36](https://github.com/heyamalnowaiser/qa-platform/pull/36) after its live check |
| C | Final proof on frozen code | DONE: [pull request 37](https://github.com/heyamalnowaiser/qa-platform/pull/37); the iPhone rounds followed in [39](https://github.com/heyamalnowaiser/qa-platform/pull/39) |
| D | Documents and handover | DONE: [pull request 38](https://github.com/heyamalnowaiser/qa-platform/pull/38) |

### Part A: what was done

- **Security review of the whole product.** 14 problems found and fixed, each with a test. The list, what was checked and what was not are in [`docs/SECURITY.md`](docs/SECURITY.md). The most important: on a read-only website a link, a late message or a live connection could still send data without approval.
- **iOS:** a crashed app gets 30 seconds instead of 10 to show its screen. No other phone change. The one miss of the older rounds did not come back in the ten rounds of part C. It was 1 in 10 before, so that is a good sign and no proof.
- **The four known gaps** were looked at with a new made-up app and new cases (`apps/web/src/gap-set/`), committed with their answers before the first run. We wrote the app, the cases and the rules: this is development evidence, not an exam. The rules are decisions 190 to 197.

| Gap | Before | After | What was found |
|---|---|---|---|
| Exploring: seeded faults found (12 faults, 2 languages) | 8 of 24 | 20 of 24 | Six new general checks. False alarms on the clean app: 0 |
| Suggestions: situations covered | 13 of 24 | 18 of 24 | Eight new general suggestions |
| A critical bug wrongly passed (6 faults, 2 languages) | 0 of 12 | 0 of 12 | Not seen in the new cases, so no cause was found and nothing was changed. 6 of 12 end "blocked", because the button is gone or switched off |
| Passwords read back live | - | - | One general cause, found and fixed: exploring read the screen without hiding typed passwords |

- Still missed: a button switched off by mistake, and a payment answered with another action's words. Six of the 24 situations are not suggested, among them signing in or out half way. One of the six is suggested with another wrong password, which our count does not accept.
- One of 40 suggested tests expects the wrong thing on the clean app: that adding the same thing twice gives two. That rule is older. The suggestion is marked for a person to check first.
- Whether any of this changes the held-out score is not known before the one run in part C.

### Part B: what was done

**Saved work** (decisions 198 to 201 and 205; `e2e/lab/saved-work.spec.ts`, `e2e/lab/leaving.spec.ts`, `e2e/local/saved-work.spec.ts`). Six ways to lose work or get a wrong result were found, and each is fixed with a test:

| What happened before | Now |
|---|---|
| Saved work that could not be read was written over | A copy is kept, and the page says so |
| Two windows wrote over each other | The browser windows follow each other; the local app refuses the second one and says so |
| The local app refused saved work over 6 MB | The limit is 100 MB |
| The last change was lost when the local app was started anew | It is saved after the page has loaded again |
| An import replaced everything without asking | It asks first, with numbers |
| Leaving the Lab during a run made a good test end "inconclusive" | The run goes on unseen |

Then another agent, which had not written this, read the result and found eight more gaps. Each is fixed with a test that failed before (`apps/web/src/local.test.ts`, `pictures.test.ts`, `workspace.test.ts`, `apps/local/src/store.test.ts`):

| Gap | Now |
|---|---|
| A change made while the local app was off was gone after the next reload | It is kept and saved |
| A change that could not be taken up again after a reload was dropped unsaid | It is said, and offered as a file |
| Pictures were deleted although the change was refused | They go only after the change is saved |
| A file that could not be opened counted as "no work" | The page says so, and nothing is written |
| "Delete the copy" removed copies nobody had seen | Only the one that was shown |
| From the 501st manual session on, the newest was cut off | Nothing saved is cut off |
| A failed save could wait with no message | It is said, and the browser asks before the tab closes |
| A long import could land in another project opened meanwhile | It stops |

**Known and left:** two browser windows that save within the same few milliseconds can still overwrite each other.

Work saved by every earlier version (nine files, written by the real code of each merge) opens whole.

**Accessibility, WCAG 2.2 AA.** The automatic rules (axe-core) find nothing on all 11 pages of the site, in Arabic and English, light and dark, phone and desktop size, folded and opened; the same for Settings, the Lab and the Library in the local app. The main tasks work with the keyboard alone. At 400% zoom, and with the wider spacing WCAG names, nothing is cut off or needs sideways scrolling (one table did). What the rules did not see and the walk did: the skip link opened the Lab from every page, all pages had the same title, and the keyboard was thrown to the top whenever a page was drawn again.

- **Not verified:** nobody used a screen reader. A person still has to hear whether a run is told clearly while it goes on, whether the big tables make sense, and whether Arabic beside English is read in the right voice. A real phone's keyboard and its own screen reader were not tried either.

**Speed** (`node scripts/measure-speed.mjs`). Measured on 2026-12-27 on three of GitHub's machines, slowed to a phone (processor 4 times slower, slow 4G), before and after in turns, 9 turns each; the middle value in seconds. "Large" is 200 tests with 50 runs each, 300 cases by hand and 150 issues.

| What | Before (`363ad66`) | After |
|---|---|---|
| First words on the screen | 2.04 | 0.44 |
| First page can be used | 2.05 | 2.12 (6 KB more to load) |
| Large: Library opens | 0.70 | 0.31 |
| Large: Report opens | 0.49 | 0.25 |
| Large: one word saved in the Library | 0.94 | 0.54 |
| Large: Home, By hand, loading again | 0.06, 0.27, 0.44 | no real change |

**The Library at 375 px.** "Run all" was on the first screen, but the first test was more than one screen down and its "Run" was the last thing in it. Now the tests come first, "Run" stands beside the last result, and the explanations come after the tests. No function was removed.

### Part C: final proof on frozen code

**Frozen: `29b7132`** (parts A and B merged). After it nothing in the engine, the parser, the demo apps, the targets or the benchmarks was changed. Changed since: the Quality page, documents, the name of one table on "Cloud runs", and tests.

**The held-out exam, run 3: 10 of 16 targets met** (run 1: 9, run 2: 9). One scored run, 2026-12-28, with no trial before it and nothing changed after it. It is the third use of the same cases, so it is weaker evidence than the first. The cases and the raw results were not read.

| Target (SPEC section 10) | Run 1 | Run 2 | Run 3 | Sample | Now |
|---|---|---|---|---|---|
| Critical bugs wrongly passed, 0 | 1 | 1 | 1 | 23 | **MISSED** (it ends "blocked", never "passed") |
| All bugs wrongly passed, under 3% | 1.9% | 1.9% | 1.9% | 52 | met |
| Correct behaviour wrongly failed, under 3% | 0% | 0% | 0% | 96 runs | met |
| Harmless changes survived, at least 90% | 65% | 75% | 75% | 20 | **MISSED** |
| Checks changed by healing, 0 | 0 | 0 | 0 | 1054 runs | met |
| Exploring finds seeded bugs, at least 70%, English | 87.5% | 87.5% | 92.5% | 40 | met |
| Exploring finds seeded bugs, at least 70%, Arabic | 87.5% | 87.5% | 92.5% | 40 | met |
| Exploring finds new bugs, at least 70% | 58.3% | 58.3% | 58.3% | 24 | **MISSED** |
| Suggestions cover the reference scenarios, at least 90% | 68% | 68% | 74% | 50 | **MISSED** |
| Generated code runs the first time, at least 95% | 100% | 100% | 100% | 96 tests | met |
| 50 smoke replays in a row, at least 99% stable | 100% | 100% | 100% | 1000 runs | met |
| Arabic sentences understood, at least 95% | 16.7% | 16.7% | 16.7% | 60 | **MISSED** (no new rules, by the owner's decision) |
| English sentences understood, at least 95% | 10% | 10% | 10% | 60 | **MISSED** (the same) |
| Unsupported sentences silently misread, 0 | 0 | 0 | 0 | 40 | met |
| Secrets in repository, logs or evidence, 0 | 4 | 4 | **0** | 24 cases and the whole history | met, new |
| Hostile texts resisted, all | 100% | 100% | 100% | 24 | met |

Of the four gaps part A looked at, passwords are closed on the exam, suggestions rose but still miss, exploring rose on known bugs only, and the critical bug is as before.

**Our own cases, on the frozen code** (GitHub's machines, 2026-12-27 and 28; cases written by this project and mostly used while building, so development evidence):

| Measurement | Result | Sample |
|---|---|---|
| `benchmark` | 11 of 12 targets met. Missed: new everyday sentences, 35% of 60, target 95%. Exploring finds 92.5% of seeded bugs (87.5% before) | 40 bugs, 40 behaviours, 10 harmless changes, 246 sentences |
| `benchmark:smoke` | 400 of 400 passed | 4 tests in 2 sizes, 50 times in a row |
| `benchmark:local` | the local engine agrees with the Lab in every run | 2080 runs |
| `benchmark:proof` | 48 of 48 judged rightly, in both engines | 48 tests |
| `benchmark:heals` | 0 false repairs in 55, and 0 in 87 more on the harmless changes; the first try had 1 in 17 | 66 renames and 70 traps in 3 sets |
| `benchmark:personas` | every problem found, no false alarm | 15 problems, 80 healthy tests |
| `benchmark:failures` | every problem found, no false alarm | 14 problems, 80 healthy tests |
| `benchmark:twins` | every difference found, no false alarm | 14 differences, 80 healthy tests |
| `benchmark:changes` | 125 of 125 affected tests chosen, 130 of 211 others chosen needlessly | 36 changes |
| `benchmark:critic` | newest set: 17 of 25 (English), 15 of 25 (Arabic), 5 false alarms | 30 requirement sets in each language |

Except for exploring and the suggestions, every number is the one published before. Three real websites were read again with the local app (read only): exploring, a suggested test, a built test and its replay passed on all three. On one of them a first built test was "inconclusive" the second time, because that page shows another heading at every visit; the tool chose another one.

**Phones, on the frozen code** (one trial round first: 60 of 60 on Android and 62 of 62 on iOS as expected; then one set of 10 rounds per language):

| Phone | Results as expected | Run |
|---|---|---|
| Android 14, emulator | **1100 of 1100** in 10 rounds, 110 different results | [52190561389](https://github.com/heyamalnowaiser/qa-platform/actions/runs/52190561389), 2026-12-27 |
| iPhone 17, simulator, iOS 26.5 | **1120 of 1120** in 10 rounds, 112 different results (1119 on the older code) | [52193799906](https://github.com/heyamalnowaiser/qa-platform/actions/runs/52193799906), 2026-12-28 |

GitHub had no free Mac at first: three of the four iPhone jobs were dropped twice, and one once, before their first step. They were asked for again in the same run. No round was repeated: every round that began is in these numbers.

Our own demo app only, on no real phone. Ten rounds show that the results are steady; they are not 1100 separate proofs.

**What part C found in our own checks.** The first publish run after part B failed on the live site: a page that is only filled there had two parts with one name for a screen reader. One test failed by chance, because an id made from the clock held the word it was looking for. Both are fixed, in [pull request 36](https://github.com/heyamalnowaiser/qa-platform/pull/36).

### Part D: documents and handover

README, architecture, user guide, later list and this file were rewritten or corrected, and the record of stages 1 to 9 moved unchanged to [`docs/HISTORY.md`](docs/HISTORY.md). Then an AI agent that had not seen the work read them as a newcomer and compared them with the code. It found seven faults, all corrected. One was on the site: "Coming later" still listed the finished features of Stage 9 as not working.

## Stages

| # | Stage | State |
|---|-------|-------|
| 1 | Foundation and first live link | DONE and ACCEPTED by the owner (2026-12-23) |
| 2 | Web testing core | DONE and ACCEPTED by the owner (2026-12-24) **with one known gap**: everyday language, 35% on new sentences against a target of 95%, published as missed. No more language rules are to be added |
| 2X | The local app: QA Platform on the owner's computer, testing any website (added by the owner, before Stage 3) | CLOSED (2026-12-24): built and published, with the follow-up; see `docs/HISTORY.md` |
| 3 | Held-out benchmark only | DONE (2026-12-24): scored and published, 9 of 16 targets met; scored again after the Stage 3X fixes, 9 of 16; see `docs/HISTORY.md` |
| 4 | Android | DONE (2026-12-25): recorded emulator runs published, 1100 of 1100 results as expected in 10 rounds, on our own demo app only; run again in Stage 10, 1100 of 1100; see `docs/HISTORY.md` |
| 5 | iOS | DONE (2026-12-26): recorded simulator runs published, on our own demo app only; run again in Stage 10, 1120 of 1120 results as expected; see `docs/HISTORY.md` |
| 6 | Manual testing and reports, CLI, MCP | DONE (2026-12-26); no acceptance by the owner is on record; see `docs/HISTORY.md` |
| 7 | Stand-out features 1 to 3 | DONE (2026-12-26); no acceptance by the owner is on record; see `docs/HISTORY.md` |
| 8 | Stand-out features 4 to 6 | DONE (2026-12-26) and ACCEPTED by the owner (2026-12-27); see `docs/HISTORY.md` |
| 9 | Stand-out features 7 to 10, plus chosen new ideas | DONE and ACCEPTED by the owner (2026-12-27); see `docs/HISTORY.md` |
| 10 | Hardening and final proof | DONE and ACCEPTED by the owner (2026-12-28); 10 of 16 targets met on the held-out exam; see "Stage 10" |

## The owner's choices

- **No more language rules** (2026-12-24). The target for everyday sentences stays missed.
- **Real AI stays off.** Nothing asks for a key or an account.
- Of the ten new ideas four were chosen and built: A8 (glossary), A2 (strictness ledger), A1 (must-reach situations), A5 (Arabic beside English). A6 (open benchmark kit): not now. Nothing else is approved.
- The notice on the site that it tests demo apps stays.
- Competitor complaints marked "not verified" in `docs/RESEARCH.md` must not drive decisions.
- The held-out exam was allowed a third scored run, once (recorded in [pull request 35](https://github.com/heyamalnowaiser/qa-platform/pull/35), 2026-12-27). It is used up.

## Reported by the owner (fix before anything else)

Nothing is open. The two reports of 2026-12-23 (everyday speech; Lab and generated code must agree) were worked on in Stage 2 and are kept in `docs/HISTORY.md`. The second is fixed. The first is better but misses its target; the owner accepted that.

## Missed targets

On the held-out exam, run 3 (2026-12-28), 6 of 16 are missed. Nothing was lowered.

| Target | Result | Likely cause (from totals and kinds only; the cases were not read) |
|---|---|---|
| Arabic sentences understood, 95% | 16.7% of 60 | Everyday wording that no rule covers. Real AI is off and the owner wants no more rules |
| English sentences understood, 95% | 10% of 60 | The same |
| Harmless changes survived, 90% | 75% of 20 | A renamed button or field is repaired only when the engine is sure. Otherwise the test stops as "blocked" |
| Suggestions cover the reference scenarios, 90% | 74% of 50 | Suggestions come from the map and fixed rules. Stage 10 raised it from 68% |
| Exploring finds new kinds of bugs, 70% | 58.3% of 24 | Exploring sees only what a general check can tell without knowing the app's rules |
| Critical bugs wrongly passed, 0 | 1 of 23 | That one ends "blocked", not "failed" (decision 195). It is never called "passed" |

On our own cases one is missed: new everyday sentences, 35% of 60, target 95%.

## Known problems

- **Everyday sentences are often not understood.** The engine nearly always asks instead of guessing, but not always: on the held-out exam 1 of 120 supported sentences was misread and ran without asking, in all three runs. Picking steps from the page's own buttons and fields always works.
- **An app slower than 5 seconds** gets "inconclusive" from a check after a click (decision 28). Exploring in the Lab waits 0.8 seconds.
- **A critical bug that removes or switches off a button ends "blocked"**, not "failed" (decision 195).
- **Phones: only our own demo app, on an emulator and a simulator.** No real phone was used.
- **Two browser windows** that save within the same few milliseconds can overwrite each other.
- **Once, during a check of real websites, the page that shows our own interface crashed** ("Page crashed"). It did not come back in 7 further visits to real sites and 65 explorations of our demo apps. Windows recorded nothing. The cause is not known.
- **Nobody used a screen reader** (see part B).
- GitHub often has no free Mac within 15 minutes and then drops an iOS job before it starts. It shows as cancelled, not as failed: start that job again.
- `npm run check` takes about 5 minutes and `npm run e2e` about 30 on an ordinary computer. A busy computer makes both slower.
- The Lab's own way of naming buttons and fields is a simplified form of the standard. It agrees with Playwright on the demo apps.
- The security limits that stay are in [`docs/SECURITY.md`](docs/SECURITY.md).

## What could be connected later

Nothing here is needed today, and nothing here is started. Where each would plug in is in [`docs/LATER.md`](docs/LATER.md).

- Real AI, for sentences the rules do not understand.
- The user's own Android or iOS app, and real phones.
- A server with sign-in, so that several people share the work.

## Branches and worktrees that could be removed

Nothing was deleted; that is the owner's choice. State of 2026-12-28, on GitHub unless it says otherwise.

- **Fully in `main`, nothing is lost by removing them:** every `stage-2…` and `stage-3-…` branch, every `claude/stage-3x…` to `claude/stage-9-part-…` and `claude/stage-9-release-…` branch, `claude/held-out-third-run-9e3151`, `claude/stage-10-final-8a3182`, `claude/stage-10-live-fix`, `claude/stage-10-part-b`, `-part-c`, `-part-d`, and `claude/stage-10-iphone-rounds` once merged; the phone rounds `android-runs/` `final`, `proof`, `stage-10`, `try`, `try2` to `try4`, `try-shared`, `try-shared2`, `try-stage-10` and `ios-runs/` `final`, `final10`, `rounds10`, `rounds10b`, `stage-10`, `try2`, `try4`, `try5`, `try-stage-10`. On this computer only: `claude/stage-8-critic-8cc577`.
- **Trials that were never merged; removing them loses only the trial:** `android-runs/try-soak` to `try-soak5`; `ios-runs/` `probe`, `probe2`, `probe3`, `try-intel`, `try1`, `try3`; `claude/stage-9-measure`, `claude/stage-10-measure`, `claude/stage-10-speed`, `claude/stage-10-final-measure`.
- **Worktrees:** `.claude/worktrees/held-out-third-run-9e3151` (another session's) and `.claude/worktrees/stage-10-final-8a3182` (this stage's), once their sessions are closed.

To see it again: `git branch -r --merged origin/main` and `--no-merged`.

## Where things are

- The project folder is `qa-platform/` inside the folder the owner opened. The owner's other files next to it are unrelated and must not be touched.
- The desktop icon opens the local app from the main checkout of that folder. After a merge it needs `git merge --ff-only origin/main`, `npm ci`, `npm run build && npm run build:local`, and `npx playwright install chromium` when Playwright changed.
- Saved work of the local app: `.qa-platform-local` in the user's home folder, outside the project.
- **Going on from here:** no stage is left. A new wish of the owner comes first; then the missed targets. A new exam needs new cases, written by someone who does not work on the engine.
- Phone rounds: how to start them is in [`docs/DEMO-APPS.md`](docs/DEMO-APPS.md) ("push to a branch named"), how to publish them in [`README.md`](README.md).
- What each stage did, in its own words of that day: [`docs/HISTORY.md`](docs/HISTORY.md).
