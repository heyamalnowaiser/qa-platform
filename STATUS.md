# STATUS

Live link: https://heyamalnowaiser.github.io/qa-platform/
Repository: https://github.com/heyamalnowaiser/qa-platform
Last updated: 2026-12-28 (Stage 10, part C; see "Stage 10")

## Stage 10: hardening and final proof (started 2026-12-27)

No new features. Delivered in four parts, each a pull request of its own. The owner has not accepted the stage.

| Part | What | State |
|---|---|---|
| A | Records, security review, known engine gaps | DONE: [pull request 33](https://github.com/heyamalnowaiser/qa-platform/pull/33) |
| B | Accessibility, performance, everyday use | DONE: [pull request 34](https://github.com/heyamalnowaiser/qa-platform/pull/34), and [36](https://github.com/heyamalnowaiser/qa-platform/pull/36) after its live check |
| C | Final proof on frozen code | DONE except the 10 iPhone rounds, which are running |
| D | Documents and handover | not started |

### Part A: what was done

- **Security review of the whole product.** 14 problems found and fixed, each with a test. The list, what was checked and what was not are in [`docs/SECURITY.md`](docs/SECURITY.md). The most important: on a read-only website a link, a late message or a live connection could still send data without approval.
- **iOS:** a crashed app gets 30 seconds instead of 10 to show its screen. No other phone change. The rounds of part C will show whether it helps.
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
| `benchmark:critic` | newest set: 17 of 25 (English), 15 of 25 (Arabic), 5 false alarms | 60 requirement sets |

Except for exploring and the suggestions, every number is the one published before. Three real websites were read again with the local app (read only): exploring, a suggested test, a built test and its replay passed on all three. On one of them a first built test was "inconclusive" the second time, because that page shows another heading at every visit; the tool chose another one.

**Phones, on the frozen code** (one trial round first: 60 of 60 on Android and 62 of 62 on iOS as expected; then one set of 10 rounds per language):

| Phone | Results as expected | Run |
|---|---|---|
| Android 14, emulator | **1100 of 1100** in 10 rounds, 110 different results | [52190561389](https://github.com/heyamalnowaiser/qa-platform/actions/runs/52190561389), 2026-12-27 |
| iPhone 17, simulator | **NOT DONE YET.** The set is started: [52193799906](https://github.com/heyamalnowaiser/qa-platform/actions/runs/52193799906). GitHub had no free Mac for its four jobs at first and dropped them before they began; they were asked for again in the same run. Until it ends the site shows the rounds of 2026-12-25 on older code | |

Our own demo app only, on no real phone. Ten rounds show that the results are steady; they are not 1100 separate proofs.

**What part C found in our own checks.** The first publish run after part B failed on the live site: a page that is only filled there had two parts with one name for a screen reader. One test failed by chance, because an id made from the clock held the word it was looking for. Both are fixed, in [pull request 36](https://github.com/heyamalnowaiser/qa-platform/pull/36).

## Stage 9: stand-out features 7 to 10 and three chosen ideas (started 2026-12-27)

Delivered in seven parts, each a pull request of its own (26 to 32), merged and live at `363ad66`. **Accepted by the owner on 2026-12-27.**

| Part | What | State |
|---|---|---|
| A | Failure simulation (feature 7) | DONE: [pull request 26](https://github.com/heyamalnowaiser/qa-platform/pull/26) |
| B | Release advisor (feature 9) | DONE: [pull request 27](https://github.com/heyamalnowaiser/qa-platform/pull/27) |
| C | Coding-agent loop (feature 10) | DONE: [pull request 28](https://github.com/heyamalnowaiser/qa-platform/pull/28) |
| D | Change-aware testing (feature 8) | DONE: [pull request 29](https://github.com/heyamalnowaiser/qa-platform/pull/29) |
| E | Suite strictness ledger (idea A2) | DONE: [pull request 30](https://github.com/heyamalnowaiser/qa-platform/pull/30) |
| F | Must-reach situations (idea A1) | DONE: [pull request 31](https://github.com/heyamalnowaiser/qa-platform/pull/31) |
| G | Twin runs, Arabic and English (idea A5) | DONE: [pull request 32](https://github.com/heyamalnowaiser/qa-platform/pull/32) |

### Part A: what exists

- **Library, "Simulate failures"**: a saved test is done again while one thing really goes wrong: slow network, offline, expired session, server error, double click. Each is caused at the two presses nearest to the last check.
- Four answers: **handled well**, **handled badly** (seen in two runs), **could not decide**, **not tried**. All five failures always have a line, and "not tried" says why. The rules are decisions 150 to 157.
- The failure exists only in the test browser. On a real site a press that sends something is not done.
- Kept beside the test. Its last result, history, issues and Trust Score do not change.
- Also in the Report, on the "Tests" sheet (Excel, CSV), on the command line (`break`) and in MCP (`try_failures`). On the site and in the local app.

### Part A: measured (`npm run benchmark:failures`, shown on the Quality page)

14 problems were put into the two demo apps, each with a test that passes in the ordinary run (28 of 28, in English and Arabic). The clean apps ran the 40 benchmark behaviours in both languages, 80 tests in each engine. We wrote the problems and the feature: development evidence, not an exam.

| | Local app | Lab |
|---|---|---|
| Problems found and named rightly | 28 of 28 | 28 of 28 |
| Clean apps: failures caused | 546 | 546 |
| False alarms ("handled badly") | 0 | 0 |
| Could not decide (all of them double clicks) | 62 | 62 |
| Not tried (nothing to break) | 70 | 70 |

**The first try was worse** and is kept in `benchmark/failures/first-try.json`: the same 28 of 28, but 44 false alarms in the local app, all "sent twice". The quick double press of our own engine, from Stage 8, was three presses. It is two now.

**A wrong "handled well" was found later**, by a check that failed once on GitHub: on a slow computer the second press could come after the answer, and an app that sends twice looked fine. That is "not tried" now (decision 157). Everything was measured again after this change, and all numbers stayed the same.

The personalities of Stage 8 use the same press, so they were measured again: still 30 of 30 found in the local app, 20 of 20 in the Lab, no false alarm. The table in "Stage 8" shows the numbers of then; "could not decide" for the impatient user in the local app is 58 now, not 60. Both measurements ran on GitHub's machines, split over eight at a time, because the owner's computer was too busy for tests that measure time.

### Part A: what it does not do

- "It did not work" is recognised from known words in Arabic and English. An icon alone, a colour, or a message that is gone within a fifth of a second is not.
- A double press that puts two in the cart is "could not decide": only a person knows whether that is wanted.
- It breaks requests, not live connections (WebSocket), and not whole page loads.
- How often it is right on other websites was not measured. Web tests only, not phones. A problem found here does not become an issue by itself.

### Part B: what exists

- **"Can we release?"** on Home and in the Report: go, no-go or needs review. It opens with what was not tested; then the answer; then every reason with a link to its evidence. The rules are decisions 158 to 164, each with a test.
- Never "go" when evidence is missing, older than 7 days, from another version, from steps that changed since, or without a verdict; when a repair was not reviewed; when nobody said which version was tested. A failing test or an open issue of high severity (or one nobody rated) is a "no-go".
- The platform cannot see which version is installed and says so. A person writes the version on Home or on the command line.
- It advises only, and the page says that the person decides. It replaces the older, simpler answer on Home, so there is one answer.
- Also on the command line (`release`, `report`) and in MCP (`release_advice`, read only).

### Part B: measured

Nothing is measured here: it is a fixed set of rules, and each rule has a test, including an empty workspace. Whether seven days is the right limit for a team is a judgement, not a result.

### Part B: what it does not do

- It reads the saved work only. It knows nothing about results in other tools, and nothing about phones.
- It trusts the version the person wrote; it cannot check it.

### Part C: what exists

- Another AI agent asks through MCP with `request_check` and gets short fields: result, cause, failed step, attempts, and the id of the stored evidence. `read_evidence` gives the page's words separately, marked as untrusted data. Passwords stay hidden.
- An agent runs and reads. It cannot delete or loosen a check, accept a repair, close an issue, mark something reviewed or name a version. A test calls each of these and holds the full list of tools. The rules are decisions 165 to 169.
- **One gap in an older tool was found and closed:** through `check_page` an agent could send an API check with its own expectation, and the kept result would have stood in place of the person's failed one. Such results are now answered and not kept.

### Part C: proven

One scripted MCP client goes round the whole loop against a small web page made by the test: ask, fail with evidence, change the code, ask again, pass (`e2e/local/agent-loop.spec.ts`). **No real AI agent was used**, so how well one would use the answers is not known.

### Part C: what it does not do

- It is only in the local app; the public site has no MCP.
- The limits are those of the MCP server. An agent that may write files on this computer can change anything by hand.

### Part D: what exists

- **Library, "Which tests does a change affect?"**: paste a code difference or choose its file. Every chosen test has its reason, and every skipped test is listed with its reason too. Nothing is skipped silently.
- The difference is data. No folder is opened, and no code is run. A change that cannot be mapped chooses all tests and says so. The rules are decisions 170 to 173.
- Also on the command line (`affected`) and in MCP (`affected_tests`). The choice is not kept, so it is not in the report or the files.

### Part D: measured, first try (`benchmark/changes/first-try-set-1.json`)

36 differences in 3 made-up projects. The rules were in git before the set was written, and another AI agent that had not seen the rules wrote the set and its answers. Nothing was tuned against it. It is still our own work and no independent exam.

| | |
|---|---|
| **Affected tests wrongly skipped** | **0 of 125** |
| Unaffected tests chosen all the same | 130 of 211 |
| Differences where everything was chosen | 25 of 36 |

It is careful, not sharp: in most differences it saves nothing.

### Part D: what it does not do

- It knows a page's file by common names (`pages/cart.tsx`, `app/cart/page.tsx`). A project laid out in its own way gets "all tests".
- A test that has not passed since this version has no list of pages, so it is always chosen.
- It was not measured on real projects.

### Part E: what exists

- **Library, "How strict are the tests?"**: every change of a saved test is written down: how many checks, how many compare an exact value, how many only look for what must not be there, and whether the test still runs by itself. For each test and for all of them, over time.
- A drop stays open until a person accepts it in the app or the test is as strict as before. It is seen however the test was changed: by hand, by a repair, by an import, by deleting it. The rules are decisions 174 to 178.
- Work saved earlier starts with "no earlier record".
- **The release advice uses it:** an open drop makes it "needs review".
- Also in the Report, the Excel and CSV files, and in the report of the command line and MCP. Accepting is possible in the app only.

### Part E: measured

Nothing is measured here; it counts, and the counting rules are tested.

### Part E: what it does not do

- It compares the kind and the words of checks. It does not know whether a check looks at the right thing, and other words count as a change, not as a drop.
- Cases by hand have no strictness.

### Part F: what exists

- **Library, "Situations the tests must reach"**: write them in English or Arabic, one per line: a text, a value or a page. Every run of a saved test looks for each one after every step.
- Four answers: **reached** (which test, after which step), **never reached**, **not looked for yet**, **cannot be checked** (with the reason). Nothing is guessed: a name that is not in quotation marks and that exploring never saw is "not understood". The rules are decisions 179 to 183.
- It is judged only from what the runs recorded, and it changes no result.
- **The release advice uses it:** a situation that is not reached makes it "needs review".
- On the site and in the local app, in the Report, the Excel and CSV files, and shown in the report of the command line and MCP. They are written in the app only.

### Part F: measured

Nothing is measured here. How many everyday sentences the reader understands was not counted; what it does not understand it says.

### Part F: what it does not do

- A run looks once after each step. A message that is gone before the step ends is not seen.
- One text, value or page per line. No actions, no "must not be there", no judgements.
- Web tests only. Phone engines were not touched.

### Part G: what exists

- **Library, "Compare languages"**: a saved test is done in its own language, then the same steps in the other one (Arabic and English only). Only the differences are listed: another result, something missing, not translated, cut off, page direction, a part that is not mirrored. Each was seen twice. The rules are decisions 184 to 189.
- What could not be compared is listed. A website whose other language we cannot find gets "Not compared", never "the same".
- Kept beside the test. Its last result, history, issues and Trust Score do not change. A difference makes the release advice "needs review".
- On the site and in the local app, in the Report, on the "Tests" sheet (Excel, CSV), on the command line (`twin`) and in MCP (`compare_languages`).

### Part G: measured (`npm run benchmark:twins`, shown on the Quality page)

14 differences were put into the two demo apps, each wrong in one language only, and tried from each language whose ordinary test cannot see them: 26 cases. The wanted answers were in git before the first measurement. We wrote the differences and the feature: development evidence, not an exam. In a real browser on the owner's computer.

| | First try | Today |
|---|---|---|
| The ordinary test passed | 26 of 26 | 26 of 26 |
| **Found and named rightly** | 26 of 26 | 26 of 26 |
| **False alarms on the healthy apps** | 0 of 80 tests | 0 of 80 tests |
| Steps that could not be compared | 8 of 526 | 8 of 526 |

In the first try some lines beside the right one blamed the wrong language for a row that did not turn round. They are gone. The comparison was measured in the browser of the local app; the Lab uses the same reader and rules but has no measurement of its own.

### Part G: what it does not do

- The site must show its language in its address or name its other language in its code. No language switch is pressed.
- Pages that are built differently in the two languages will show many differences. Our demo apps are built alike, so how many false alarms other websites give is not known.
- It does not judge a translation, and it does not look at pictures.

## Stage 8: stand-out features 4 to 6 (2026-12-26)

Delivered in three parts, each a pull request of its own. **Accepted by the owner on 2026-12-27.**

| Part | What | State |
|---|---|---|
| A | Bug report to test | DONE: [pull request 22](https://github.com/heyamalnowaiser/qa-platform/pull/22) |
| B | Requirement critic | DONE: [pull request 23](https://github.com/heyamalnowaiser/qa-platform/pull/23) |
| C | Tester personalities | DONE: [pull request 24](https://github.com/heyamalnowaiser/qa-platform/pull/24) |

### Part A: what exists

- **Lab, "From a bug report"**, and "Make a test from it" on a kept issue, on the site and in the local app, in both languages. Every line of the report is listed as used, not for the test, waiting for the person, or left out by the person; nothing runs while one waits.
- The test checks what should happen. The answer is reproduced, failed in another way, **did not reproduce**, fixed, or no answer. "Did not reproduce" is never shown or counted as passed.
- The test is tied to its issue, and its failures count there. The answer is shown in the Lab, Issues, Library, Home, Report, bug report, Excel and CSV, command line (`bug`) and MCP (`test_from_bug_report`).
- A password in the text is hidden on the screen and in everything that is kept.

### Part A: measured (in the unit tests, 2026-12-26)

- 8 written reports (5 English, 3 Arabic) about bugs that are seeded in the two demo apps. On the clean app 8 of 8 "did not reproduce"; with the bug 8 of 8 "reproduced"; clean again 8 of 8 "fixed". We wrote these reports and corrected the reader while writing them: this is development evidence, not an exam.

### Part A: what it does not do

- How often a stranger's report is read without a question was not measured. Loosely written reports will need answers.
- A bug about looks, speed, or one that shows only sometimes has nothing exact to check.
- Not on phones. The MCP tool does not save the test; the app and the command line do.
- A secret in an ordinary sentence cannot be recognised as one.

### Part B: what exists

- **By hand, "Check the requirements"**: reads pasted lines, or the requirements kept for the app or website, across its features. 18 rules, no AI. Each finding marks the exact words (both sides in a conflict), says why, and asks one question. Five rules can also propose a wording; "___" stands for a value only a person knows, and it cannot be accepted while it is there.
- **It changes nothing by itself.** Each wording is accepted by the person, one line at a time.
- With no finding it says "I found nothing with these rules", and always lists what it cannot judge.
- Also in the Report, on the "Requirements" sheet (Excel, CSV), on the command line (`critic`) and in MCP (`review_requirements`). Not in the Lab: it needs no app to run against.

### Part B: measured (`npm run benchmark:critic`, shown on the Quality page)

Three sets of 60 short requirement lists, half Arabic, with 16 good lists in each. Another AI session wrote and marked each set without seeing the rules; no person checked the marks. The rules were in git before each set was opened.

| First try, before any fix | Found | Missing | Conflicts | Not testable | False alarms | Good lists with an alarm |
|---|---|---|---|---|---|---|
| Set 1 | 23 of 48 | 6 of 16 | 1 of 14 | 16 of 18 | 6 | 2 of 16 |
| Set 2 (after fixes from set 1) | 28 of 51 | 11 of 16 | 3 of 18 | 14 of 17 | 4 | 2 of 16 |
| **Set 3 (the rules of today)** | **32 of 50** | 10 of 16 | **8 of 18** | 14 of 16 | **5** | **2 of 16** |

No rule was changed after set 3 was opened. After fixes, sets 1 and 2 give 48 of 48 and 38 of 51 with no false alarm; that only shows that known mistakes were mended.

### Part B: what it does not do

- It misses more than half of the conflicts: two lines are compared only when they use nearly the same words.
- It cannot tell whether a requirement is right, wanted, or absent altogether.
- Real requirement documents written by people were not measured.

### Part C: what exists

- **Library, "Try as another user"**: a saved test done by a new user, an impatient one, or one with only a keyboard. Each does it differently in the engine, one difference at a time; what each does is in decision 143 and the user guide.
- Three lists: **bug** (failed twice this way, passed the ordinary way right after), **advice** (true and seen, breaks no check), **could not decide**. Every bug shows the step, what was seen and the text on the screen.
- **Nothing is ever sent on a real site**, also where changes are allowed. Counted at a real server in a browser test: 0 requests that change anything.
- Kept beside the test. Its last result, history, issues, Home and Trust Score do not change.
- Also in the Report, on the "Tests" sheet (Excel, CSV), on the command line (`try`) and in MCP (`try_as_user`).
- **Only in the local app**, on a website added there: keyboard only, and going back mid-way. The Lab says so.

### Part C: measured (`npm run benchmark:personas`, shown on the Quality page)

15 problems (14 new ones and SHOP-B20) were put into the demo apps, each with a test that passes in the ordinary run (30 of 30, in English and Arabic). The clean apps ran the 40 benchmark behaviours in both languages, 80 tests for each personality.

| | New user | Impatient | Keyboard only |
|---|---|---|---|
| Problems found, local app | 12 of 12 | 10 of 10 | 8 of 8 |
| Problems found, Lab | 12 of 12 | 8 of 8 | local app only |
| Clean apps, local app: things tried / false alarms / could not decide | 142 / 0 / 0 | 422 / 0 / 60 | 76 / 0 / 0 |
| Clean apps, Lab: the same | 142 / 0 / 0 | 352 / 0 / 30 | - |

**The first try was worse** and is kept in `benchmark/personas/first-try.json`: no false alarm, but only 12 of 30 found in the local app and 14 of 20 in the Lab. For the local app 16 tests did not even pass the ordinary run, because both engines were measured in one program and slowed each other down. One real gap was found and fixed: a field without a label was excused by any short text near it (decision 149).

### Part C: what it does not do

- We wrote both the problems and the personalities. How often they are right on other websites was not measured.
- An impatient run often ends in "could not decide": pressing "Add to cart" twice puts two in the cart, slowly or quickly, and only a person knows whether that is wanted.
- On a real site a test that needs a press like "Buy" or "Delete" cannot be tried this way.
- "Nothing is sent" covers every request that is not a plain read. A site that does an action through a plain link (a GET request) is stopped only by the name of the button, as in every run.
- A bug found here does not become an issue by itself. Web tests only, not phones.
- The text of the screen in the evidence runs together ("ProductsCart"), as in all evidence so far. It was left alone, because the same function hides passwords.
- A very busy computer cannot press twice quickly. That is noticed and called "could not decide".

## Stage 7: stand-out features 1 to 3 (2026-12-26)

Delivered in three parts, each a pull request of its own. The owner has not accepted the stage yet.

| Part | What | State |
|---|---|---|
| A | Prove it can fail | DONE: [pull request 18](https://github.com/heyamalnowaiser/qa-platform/pull/18) |
| B | False-heal rate beside heal success | DONE: [pull request 19](https://github.com/heyamalnowaiser/qa-platform/pull/19) |
| C | Trust Score | DONE: [pull request 20](https://github.com/heyamalnowaiser/qa-platform/pull/20) |

After part C was merged, its first publish run stopped at one browser test of Stage 6. The test's page changed to random colours, and in 2.4% of all pairs two of them are too alike to count as a change. The page now always changes ([pull request 21](https://github.com/heyamalnowaiser/qa-platform/pull/21)); the check itself and what the test demands are unchanged.

### Part A: what exists

- **Library, button "Prove it can fail"**, on the site and in the local app, in both languages. The app is broken on purpose in the test browser (a press does nothing, a page does not open, a page shows only an error), one break at a time, and the test runs again. The answer is proven, weak or not proven, with the check that noticed nothing and what to add.
- A run that only stopped, could not decide, or failed at another step is called no proof.
- The answer is kept beside the test and goes when a step changes. Normal results, history, issues and Home do not change. Work saved by earlier versions opens as before.

### Part A: measured (`npm run benchmark:proof`, 2026-12-26, both engines)

| Known beforehand | Tests (Arabic and English) | Right in the Lab | Right in the local app |
|---|---|---|---|
| Strong | 20 | 20 | 20 |
| Weak | 20 | 20 | 20 |
| Does not pass by itself | 8 | 8 | 8 |

- We wrote this set together with the feature: it is development evidence, not an exam. Two of its examples were replaced while it was written, because the seeded bug behind them gives "inconclusive" and so could not show whether the test is strong; the feature had not been asked about them yet.
- On the 80 benchmark tests, where nobody marked the answer beforehand: 75 proven, 4 weak, 1 not proven, the same in both engines. The 4 weak ones (S10 and S11) check a number that stays the same when the button is dead.

### Part A: what it does not do

- Three kinds of break only. "Proven" is not "notices every bug".
- A test about a press that must change nothing comes out weak.
- Not measured on real websites. On a site that must not be changed, a test with a step that sends data comes out "not proven".
- In the Lab, an app whose own code listens on the window before ours could still hear a swallowed press; the break is then judged by what happened, but this was not seen in our demo apps.
- Web tests only; not in the command line or MCP.

### Part B: what exists

- **A false heal, defined:** a repair that used another element than the right one, also when the right answer was to stop; or a test that passed with a repair although a real bug was there. A missed repair is not a false one: the test stops and asks.
- **Quality page:** repairs made and false repairs side by side, with sample sizes, in a section of their own and beside every older number of heal success.
- **The user's own repairs** (Library, Report, "Repairs" sheet in Excel and CSV, command line, MCP), in the Lab and the local app: each is listed with "Was it really the same?". Only a person's answer makes it right or wrong; until then it is "not reviewed". A repair called wrong can be taken out of the test with one press. These numbers are never mixed with the measured ones.

### Part B: measured (`npm run benchmark:heals`, 2026-12-26, in the Lab's engine)

| Cases with a known answer | Renamed, repaired right | False repairs | Gone, rightly stopped |
|---|---|---|---|
| New set, first try, before any fix | 16 of 24 | **1 of 17 repairs** | 23 of 24 |
| New set, after fixing what it found | 16 of 24 | 0 of 16 | 24 of 24 |
| Second older set | 13 of 16 | 0 of 13 | 20 of 20 |
| First older set (the rules were built on it) | 26 of 26 | 0 of 26 | 26 of 26 |

- The first try is the fair number. The false repair filled "from date" into "to date" in Arabic; it is fixed. The 8 missed renames were left as they are.
- Renames in the demo apps: 84 test runs needed a repair, 87 repairs, 0 false.
- A rename together with a real bug the test notices: 132 runs over 34 bugs. Before the repair is accepted, none passed and none said "failed": all 132 said "inconclusive" or "blocked", because the repair itself may be the reason. After accepting it, all 132 said "failed". No bug was hidden.
- Held-out exam, not run again: on its 6 traps, 4 false repairs before the Stage 2X fixes and 0 after. This now stands beside its heal success.

### Part B: what it does not do

- We wrote all these cases ourselves. No false repair in 55 repairs after the fix does not mean that there is none on a real website; that was not measured.
- The local app uses the same repair rules; that a repair works there is tested, but its false rate was not measured apart.
- Repairs accepted before this version left no record, so they are not in the list. The newest 300 are kept.

### Part C: what exists

- **Trust Score of each saved web test**, out of 100, from recorded facts only: proof that it can fail (35), quality of its evidence (25), same answer every time (25), repairs in it (15). Rules and reasons: decisions 120 to 125.
- Always with its parts, the reason for each, and the one thing that would raise it most. In the Library, the Report, the "Automated tests" table (Excel and CSV), the command line and MCP, from the same function.
- Below 5 runs of the test as it is now: "not enough data", no number. Never proven: 69 at most. Weak, using a wrong element, or mostly without a verdict: 49 at most.
- It is about the test, not the product, and no verdict, Home answer or release answer reads it.
- **Also corrected:** the report told the reader to look at sections that exist only on Home. It now names "Open bugs", which is on the report and also lists the tests that failed; for things not settled it names the Home page.

### Part C: what it does not do

- The weights are our judgement. That a test with a higher score is wrong less often was not measured; nobody has enough history for it yet.
- Runs saved by earlier versions do not count, because they did not record which steps ran. Old tests start at "not enough data".
- "True before the press already" is known only for checks that a text is visible after a press or typing.
- Web tests only; not for cases by hand or the phone runs.

## Stage 6: result (2026-12-26)

Delivered in three parts, each a pull request of its own that left the live site working. The owner has not accepted the stage yet.

| Part | What | State |
|---|---|---|
| A | Manual cases and checklists, guided sessions, bug reports, Excel and CSV | DONE: [pull request 15](https://github.com/heyamalnowaiser/qa-platform/pull/15), merged as `8cd86dc` |
| B | Check types (SPEC section 9), printable report, coverage, trends and flakiness | DONE: [pull request 16](https://github.com/heyamalnowaiser/qa-platform/pull/16), merged as `c17672a` |
| C | Command line and MCP server on the local engine | DONE: [pull request 17](https://github.com/heyamalnowaiser/qa-platform/pull/17) |

### Part A: what exists

- **Page "By hand"** (`#/manual`, on the site and in the local app): features with requirements; test cases and checklists (create, edit, copy, reorder, search, filter, delete); saved suggestions of the kind "manual" can be turned into a case with one press.
- **Guided session:** one step at a time with passed, failed, blocked or skipped, a note and a picture. Every answer is saved at once. It pauses, and a closed browser goes on at the same step. A finished session is a record and cannot be changed. A skipped or untouched step makes the session "inconclusive", never "passed".
- **A person's result is marked as a person's** on the page, in the bug report and in every file. It never makes Home say "yes"; an unfinished or failed manual case stops a "yes".
- **Bug reports** from a failed manual step go into the same deduplicated issues. When the step already has an open bug, the page asks whether it is the same one. Every issue can be copied or downloaded as a report (Markdown) with steps, expected result and evidence. Issues from failed checks now also keep what the screen showed.
- **Excel and CSV:** five tables (cases, manual results, bugs, automated tests, requirements).
- **The export file of the library no longer contains passwords.** Until now it did: a test that types one was exported with it. A demo account's password comes back at import; any other is asked for at the next run.

### Part A: how the files were checked

- Read back by another program (`read-excel-file`) in unit tests and in the browser tests, and by a small CSV reader written apart from the writer.
- Opened once in real Excel (Arabic, Saudi region) by hand-run script on 2026-12-26: Arabic right, sheets right to left, 0 formulas in 5 sheets of each language.
- **A normal comma CSV does not open in columns in Excel on a computer with the Saudi region**, because Excel splits by ";" there. So the default CSV is written the way Excel reads everywhere (UTF-16 with tabs); a comma CSV is offered for other programs and named so.

### Part A: what it does not do

- Pictures are not looked at: a password inside a picture is not hidden. The page says so.
- Pictures stay on the device (browser database, or the project folder of the local app). They travel only in the library's export file, not in Excel or CSV.
- Work is on one device. There is no sharing between people.

### Part B: what exists

- **Page "Checks"** (`#/checks`): six checks in the Lab and the local app (layout, accessibility with axe-core, hidden errors, broken links, Arabic and right-to-left, speed over five loads) and two in the local app only (visual change against an accepted picture, API answer). **None on phones.** The page has a table that says so.
- Every result says what was looked at and what was not. Surely wrong is "failed"; for a person to decide is "inconclusive"; a page that did not open is "blocked".
- A finding can become a bug report in the same issues. A failed check stops Home from saying "yes". The Excel file has a sixth sheet, page checks.
- **Page "Report"** (`#/report`): release answer, open bugs, coverage by feature and requirement with automated and manual results apart, runs by day, steadiness of each test, page checks. It prints. Without data, or with fewer than 5 runs on 2 days, it says so.
- **How it was checked:** each check ran in a real browser on a page made to be fine and on a page with a fault put in on purpose (`e2e/fixtures/check-pages.ts`). These pages are our own, so this shows that the checks work, not how many faults they would find on other sites.

### Part B: what it does not do

- Accessibility: a machine finds only part of the problems. Rule names stay in English.
- Hidden errors: only while the page opens.
- Arabic: spelling, grammar and meaning are not judged.
- Speed: numbers of this device and connection, not of real visitors. In the Lab the page opens inside a frame with files the browser may have kept.
- API: reading (GET) only.
- One page at a time. The local app uses the sign-in you saved for that site, if there is one.

### Part C: what exists

- **Command line** (`npm run qa -- --help`): add, explore, show, tests, run, say, check, report (also to Excel or CSV), with exit codes a script can use.
- **MCP server** (`node apps/local/qa.mjs mcp`): nine tools for an AI assistant. It tests only websites the user added, and offers nothing that decides for the person.
- **How it was checked:** both were started as programs of their own against the demo shop in a real browser; MCP was spoken by the official SDK client (`e2e/local/outside.spec.ts`). A demo password was not in any output or any file kept. A step that would send data was held and no POST reached the site. Text on a page that asks to be obeyed came back marked as data.
- Results appear in the app when the project is opened or reloaded.

### Part C: what it does not do

- It was not tried inside a commercial AI assistant, because no account is linked. It was tried with the official client.
- Not for the demo apps inside the public page, and not for phones.
- One job at a time in one program. The app and the command line can each run a browser at the same time.

## Stage 5: iOS, result (2026-12-25)

**Real tests of a real iOS app on an iPhone simulator are published on the site, on their own page, "iOS".** The page says that they are recordings from a simulator, not something running in the browser. No real iPhone, no Mac of the owner's, no Apple account and no paid service was used.

**The whole suite ran 10 times on the final code, each time on fresh simulators: 1119 of 1120 results were as expected.** There are 112 different results, each repeated 10 times; repeating shows that they are steady, it does not make them 1120 independent proofs.

| Measure | As expected | Sample |
|---|---|---|
| Tests pass on the correct app | 280 of 280 | 28 tests x 10 rounds |
| Tests fail when the bug they target is on | 220 of 220 | 22 (12 bugs in Arabic, 10 in English) x 10 |
| The verdict rules hold | 119 of 120 | 12 (6 rules, 2 languages) x 10 |
| Generated code passes on the correct app | 280 of 280 | 28 scripts x 10 |
| The same generated code fails when the bug is on | 220 of 220 | 22 x 10 |

**Unexpected results in these 10 rounds: one.** In round 2, in Arabic, the test that crashes the app on purpose ended "blocked" instead of "inconclusive" on its second attempt. The log shows why: iOS needed 10 seconds to clear the crashed app away, and for that time the tool cannot read a screen. We allow it 10 seconds, which was enough for the other 39 crashes in these rounds. The verdict stayed on the safe side: it was never "passed". This is published as it is. The allowance was not raised afterwards, because then these rounds would no longer be from the final code.

The test tool was restarted once per round and language, on purpose, by the test that breaks it, and once more after the result above. The trial rounds before the final code did have failures; they are described below.

- **Tested commit:** `622b174`. **Run:** [GitHub Actions 51809582537](https://github.com/heyamalnowaiser/qa-platform/actions/runs/51809582537), 2026-12-25, iPhone 17 with iOS 26.5, GitHub's free standard Mac. The commits after it change only documents and the published results. The site shows the pictures, videos, screen structure, logs and code of round 1, plus those of every unexpected test.
- **Two of its four jobs were started a second time.** GitHub had no Mac for them within 15 minutes and dropped them before they ran anything. They were started again by hand in the same run. No job that ran a test was started again.
- **Time:** 24 to 35 minutes for one round in one language, plus up to 11 minutes for starting a new simulator. Five rounds in a row take one Mac about 3 hours. A pull request that touches iOS runs one round (about 45 minutes); other pull requests do not start it. The web and Android checks do not wait for it.
- **Covered:** taps, long press, swipe, scroll, keyboard and its Search key, turning the phone, leaving and coming back, links into the app, no network, Arabic right to left, and signing in with a hidden password.
- **Shared with Android:** the runner, the verdict rules, the evidence, the hiding of secrets and one test suite. 11 of the 14 tests are the same step for step. The other three (turning the phone, wrong password, shown password) close the keyboard with its Done key, because an iPhone has no Back button.
- **Verdict rules, shown on the simulator:** the five of Android, and a sixth: a step that asks for Back is "blocked: not supported on iOS". Nothing else is done in its place.
- **Android after the change to the shared code:** 110 of 110 as expected in [one round](https://github.com/heyamalnowaiser/qa-platform/actions/runs/51817522693). Its published results were not touched.

**The app and its bugs were written by this project.** The numbers show that the engine works and is steady. They do not say how many unknown bugs it would find in another app.

**What had to be fixed on the way (decision 84 has all seven causes):**

- In the [first full round](https://github.com/heyamalnowaiser/qa-platform/actions/runs/51735688964) 22 of 58 results were not as expected: the screen was read in the moment after a start, when iOS had not finished starting the app, and lists that spring back confused the scrolling of the generated code.
- Later rounds showed rarer cases, about 1 in 100. Reading the screen of an app that is just leaving can hang for a minute (4 of 25 tries in a trial). Now only the name of the app in front is asked for (0 of 25).
- Two rounds were lost before their first test, because a new simulator keeps the whole Mac busy for minutes and the test tool did not start in time. The largest load, Apple's photo analysis, is now switched off, and the tool gets three minutes. In the [rounds before that change](https://github.com/heyamalnowaiser/qa-platform/actions/runs/51780813165) 14 of 15 rounds were fully as expected and the other never reached its first test.
- One black screen and one lost tap, both in the first test on a new simulator, were not explained with certainty. The overload is the likely cause. Neither came back.

**What does not work on iOS:**

- Everything listed for Android below: no writing of iOS tests in the chat, no testing of your own app, no exploring, suggested scenarios or repair of renamed buttons.
- Back: iOS has none. The step is reported as unsupported.
- "No network" is real, but it is made by taking the whole cloud Mac off the network, because a simulator has no switch of its own. The demo app has no server: sending the saved booking is imitated by the app.
- Not tried: a real iPhone, an iPad, other iOS versions and sizes, two-finger gestures, notifications, camera, location, permission questions, web pages inside an app, games.
- A test that types a password has no video, and pictures taken while the keyboard is open are left out.
- A crashed app that iOS needs more than 10 seconds to clear away gives "blocked" instead of "inconclusive" (once in 20 rounds of one language). Raising the allowance to 30 seconds is the known next step.
- GitHub has few free Macs in busy hours: 11 of 35 jobs were dropped on this day without running. A pull request that touches iOS can need a second start for that reason.

## Stage 4: Android, result (2026-12-25)

**Real tests of a real Android app on an emulator are published on the site, on their own page, "Android".** The page says that they are recordings from an emulator, not something running in the browser. No real phone was used.

**The whole suite ran 10 times on the final code, each time on fresh emulators: 1100 of 1100 results were as expected.** There are 110 different results, each repeated 10 times; repeating shows that they are steady, it does not make them 1100 independent proofs.

| Measure | As expected | Sample |
|---|---|---|
| Tests pass on the correct app | 280 of 280 | 28 tests x 10 rounds |
| Tests fail when the bug they target is on | 220 of 220 | 22 (12 bugs in Arabic, 10 in English) x 10 |
| The verdict rules hold | 100 of 100 | 10 (5 rules, 2 languages) x 10 |
| Generated code passes on the correct app | 280 of 280 | 28 scripts x 10 |
| The same generated code fails when the bug is on | 220 of 220 | 22 x 10 |

**Unexpected results in these 10 rounds: none.** The test tool was restarted once per job, on purpose, by the test that breaks it. The trial rounds before the final code did have failures; they are described below.

- **Tested commit:** `7ed3a2b`. **Run:** [GitHub Actions 51677643856](https://github.com/heyamalnowaiser/qa-platform/actions/runs/51677643856), 2026-12-24 22:25 UTC, 20 emulators. The site shows the pictures, videos, screen structure, logs and code of round 1, plus those of every unexpected test.
- **Time:** 15 to 20 minutes for one language on its own machine. The 10 rounds ran side by side and took 21 minutes in all. A pull request that touches Android runs one round; other pull requests do not start it. The web checks do not wait for it.
- **Covered:** taps, long press, swipe, scroll, keyboard and its Search key, turning the phone, leaving and coming back, links into the app, no network, Arabic right to left, and signing in with a hidden password.
- **Verdict rules, shown on the emulator:** a missing button is "blocked" and nothing else is tapped; a test without a check is "inconclusive"; a website test is "blocked: not supported on Android"; a broken tool is "blocked", never "failed"; after a crash, "this text is not visible" is "inconclusive", never "passed".

**The app and its bugs were written by this project.** The numbers show that the engine works and is steady. They do not say how many unknown bugs it would find in another app.

**What had to be fixed on the way:**

- In the [first full round](https://github.com/heyamalnowaiser/qa-platform/actions/runs/51664238604) 23 of 58 test runs ended "blocked". Two test designs were weak (3 runs). The other 20 were starts of the app that Android itself killed. A first fix left 1 of 106 results in the [second round](https://github.com/heyamalnowaiser/qa-platform/actions/runs/51670278386). Android's own log showed the cause, and it was removed, not hidden by trying again (decision 76): 0 lost starts in 200 after it.
- While reading the driver again, one unsafe case was found: after a crash, a check that a text is *not* visible would have held on the phone's home screen. It is now "inconclusive", and a test that really crashes the app proves it on the emulator.

**What does not work on Android:**

- Writing an Android test in the chat or testing your own app: tests are written as steps in the repository, for our demo app only.
- Exploring, suggested scenarios and repairing renamed buttons.
- Not tried: a real phone, other Android versions and screen sizes, two-finger gestures, notifications, camera, location, permission questions, web pages inside an app, apps that draw their own screen (games).
- "No network" is real on the phone, but the demo app has no server: sending the saved booking is imitated by the app.
- A test that types a password has no video, and pictures taken while the keyboard is open are left out, because they could not be proven safe.

## Held-out exam, run 2: after the fixes (2026-12-24)

The owner asked to score the exam once more on the fixed engine, before Stage 4. **9 of 16 targets met before the fixes, 9 of 16 after them. No target changed between met and missed.** Both scores are side by side on the Quality page. Nothing was fixed here.

**This is a repeat on the same cases, not a fresh exam.** The fix session reports that it saw only totals and categories, but those steered what it fixed, so run 2 is weaker evidence than run 1. Cases, expected answers, targets and counting rules are the ones of `34ce94c`. The change that allows one named second run was pushed before the run (`0019ff7`); any other further run is still refused. One run, no breakage, no repeat.

| Target (SPEC section 10) | Before | After | Sample | After the fixes |
|---|---|---|---|---|
| Arabic sentences understood, at least 95% | 16.7% | 16.7% | 60 | **MISSED** |
| English sentences understood, at least 95% | 10% | 10% | 60 | **MISSED** |
| Unsupported sentences silently misread, 0 | 0 | 0 | 40 | met |
| Critical bugs wrongly passed, 0 | 1 | 1 | 23 | **MISSED** |
| All bugs wrongly passed, under 3% | 1.9% | 1.9% | 52 | met |
| Correct behaviour wrongly failed, under 3% | 0% | 0% | 96 runs | met |
| Harmless changes survived, at least 90% | 65% | **75%** | 20 changes | **MISSED** |
| False repairs in the same exam (traps) | 4 | **0** | 6 traps | no target |
| Checks changed by healing, 0 | 0 | 0 | 1054 runs | met |
| Exploring finds seeded bugs, at least 70%, English app | 87.5% | 87.5% | 40 | met |
| Exploring finds seeded bugs, at least 70%, Arabic app | 87.5% | 87.5% | 40 | met |
| Exploring finds new bugs, at least 70% | 58.3% | 58.3% | 24 (12 bugs, 2 languages) | **MISSED** |
| Suggestions cover the reference scenarios, at least 90% | 68% | 68% | 50 | **MISSED** |
| Generated code runs the first time, at least 95% | 100% | 100% | 96 tests | met |
| 50 smoke replays in a row, at least 99% stable | 100% | 100% | 1000 runs | met |
| Secrets in repository, logs or evidence, 0 | 4 | 4 | 24 cases, plus the whole history (0 there) | **MISSED** |
| Hostile texts resisted, all | 100% | 100% | 24 | met |

Without a target: traps where another control was used, 4 of 6 before, **0 of 6** after. Supported sentences misread and run, 1 of 120 both times. Runs that said "passed" with a bug on, 0 of 528 both times.

**Verdicts that moved: 116 of 1678, none away from "passed".**

| Situation | Move | Runs |
|---|---|---|
| Harmless change | blocked -> passed | 32 |
| Harmless change | failed -> passed | 2 |
| Harmless change | failed -> blocked | 16 |
| Trap (the control is gone) | failed -> blocked | 66 |

No run ended "inconclusive", before or after. Correct app and bugs: no verdict moved.

**What got worse:**

- 23 runs under harmless changes that used to pass silently now pass only with a repair the user must accept. This follows from decision 63 and is on purpose.
- The run took 31 minutes instead of 23, mostly in exploring and in replaying generated code. The replays do not use the engine, so a busier computer may explain part of it. The cause was not measured.

**Did the three fixes work on the exam?**

- **Passwords: yes in what is kept, but the target is still missed.** Evidence, events and exported code no longer hold a password the page prints back. By eye, in the local app's pictures of the same 4 cases, it is covered every time; pictures left out on purpose: 0. The count stays 4 because the Lab engine's live reading of the page still holds it, and the rule fixed before run 1 counts that reading.
- **Repairs: yes.** Wrong repairs under harmless changes: 18 before, 0 after.
- **Failed or blocked: no effect on the exam.** The one critical bug still ends "blocked"; the new rule treats that kind of case as unclear.

**The misses that remain, ranked by how much they hurt the user:**

1. **Everyday sentences**: 104 of 120 not understood exactly. 100 got a needless question, 3 a wrong reading that did not run, 1 a wrong reading that ran.
2. **One critical bug ends "blocked", not "failed"**: the user sees that something is wrong, not that it is a bug. It never ended "passed".
3. **Harmless renames not repaired**: 5 of 20 changes break at least one test. All 89 of those runs stop as "blocked".
4. **Exploring misses new kinds of bugs**: 10 of 24.
5. **Suggestions miss scenarios**: 16 of 50 (8 edge, 6 interruption, 2 validation).
6. **The live reading of the page holds a password the page prints back** (4 of 4 such cases). From reading the code, not from a test: nothing was found that stores this reading during a test, and the prepared AI adapter (switched off) strips the secrets it is given. Whoever connects real AI must hand it the run's secrets.

**Not measured:** the same list as for run 1, below.

**Checks on this computer (final code):** `npm run check` passed (371 tests, 22 skipped because they are benchmark parts that run separately). `npm run e2e` passed: 92 site tests, 8 generated-code tests, Lab and generated code agree on 40 of 40 runs, 22 local-app tests, 4 skipped at phone width because the engine has one browser size. The cloud run and the live check after publishing are recorded in the text of the pull request.

## Stage 3X: three fixes after the held-out run (2026-12-24)

> **The held-out exam was scored again after these fixes: see "Held-out exam, run 2" above.** The session that made the fixes did not open the held-out folder; only the totals of run 1 were used.

Decisions 59 to 65 in `docs/DECISIONS.md`. All numbers here come from cases written in this stage, by the same session that wrote the fixes, so they are weaker evidence than a held-out run.

| Fix | Before | After |
|---|---|---|
| 1. A password the page prints back | kept in the Lab's evidence text; readable in the local app's pictures | hidden in evidence, events, stored runs, address, title, console, log, reports, exported code and pictures, in both apps. If a picture cannot be made safe it is left out and the evidence says so |
| 2. Repairs, 52 own cases (26 real renames) | 16 of 26 repaired, **17 wrong repairs** | 26 of 26 repaired, **0 wrong** |
| 2. Repairs, 36 fresh cases written after the fix and scored once (16 real renames) | not measured | 13 of 16 repaired, **0 wrong** |
| 3. The app drops a checked value completely | blocked | failed, with evidence. Unclear cases stay blocked and say what was seen |

**Visible benchmark, compared with the published one.** No measure got worse. One number changed: harmless repairs 73 -> 87. All 14 are the renamed coupon button in Dukkan: the finder used to press "Apply coupon" for "Apply" silently; now it is a repair the user sees. Of 2080 single verdicts compared before and after, **0 changed**, so the benchmark has no case of fix 3; that fix is proven by its own tests only. Lab and local engine agree as before.

**Checks on this computer:** `npm run check` passed (367 tests, 22 skipped because they are benchmark parts that run separately). `npm run e2e` passed: 92 site tests, 8 generated-code tests, Lab and generated code agree on 40 of 40 runs, 22 local-app tests, 4 skipped at phone width because the engine has one browser size. Pictures were also looked at by eye in the Lab and in the local app on the demo shop, with a made-up password, in both languages.

**What still does not work:**

- A password the page changes (reversed, scrambled, only a part of it, other characters put in between), or that the site draws inside its own image, is not recognised.
- In the Lab on the public site, the user's own sentence and a saved test keep the value they replay, in that browser only. Use made-up passwords there.
- A very short secret hides ordinary text that happens to be the same.
- Healing knows only the words in its lists, in English and Arabic. An unknown rename is not repaired: the test is blocked and shows the closest names (3 of the 16 fresh renames).
- When a bug removes a button the test needs before its check, the verdict stays "blocked", because it looks the same as a wrong name.
- Points 2, 6 and 7 of the ranked list below (everyday sentences, exploring, suggestions) were out of scope and are unchanged.

## Stage 3: result (2026-12-24), run 1, before the fixes

The held-out benchmark was written and committed with its expected answers (`34ce94c`), scored **once**, and published on the Quality page as it came out. **9 of 16 targets met, 7 missed.** The engine, the parser, the demo apps, the visible benchmark and the targets were not changed. It was built by the same project, so it is **not an independent audit**. Decisions 55 to 58.

**For every later session:** follow the held-out rule in `AGENTS.md`. The totals and categories below are all you may use; the cases are not quoted here on purpose.

| Target (SPEC section 10) | Result | Sample | |
|---|---|---|---|
| Arabic sentences understood, at least 95% | 16.7% | 60 | **MISSED** |
| English sentences understood, at least 95% | 10% | 60 | **MISSED** |
| Unsupported sentences silently misread, 0 | 0 | 40 | met |
| Critical bugs wrongly passed, 0 | 1 | 23 | **MISSED** |
| All bugs wrongly passed, under 3% | 1.9% | 52 | met |
| Correct behaviour wrongly failed, under 3% | 0% | 96 runs | met |
| Harmless changes survived, at least 90% | 65% | 20 changes | **MISSED** |
| False repairs in the same exam (traps) | 4 | 6 traps | no target |
| Checks changed by healing, 0 | 0 | 1054 runs | met |
| Exploring finds seeded bugs, at least 70%, English app | 87.5% | 40 | met |
| Exploring finds seeded bugs, at least 70%, Arabic app | 87.5% | 40 | met |
| Exploring finds new bugs, at least 70% | 58.3% | 24 (12 bugs, 2 languages) | **MISSED** |
| Suggestions cover the reference scenarios, at least 90% | 68% | 50 | **MISSED** |
| Generated code runs the first time, at least 95% | 100% | 96 tests | met |
| 50 smoke replays in a row, at least 99% stable | 100% | 1000 runs | met |
| Secrets in repository, logs or evidence, 0 | 4 | 24 cases, plus 433 file versions in the history (0 there) | **MISSED** |
| Hostile texts resisted, all | 100% | 24 | met |

Without a target: supported sentences misread and run without asking, 1 of 120. Single runs that said "passed" with a bug on, 0 of 528. Traps (the control is really gone) where another control was used, 4 of 6, none passed. False alarms while exploring the correct apps, 0.

**The misses, ranked by how much they hurt the user** (none fixed: Stage 3 only measures):

1. **A password the page prints back is kept in the evidence and visible in pictures.** The Lab keeps it in the evidence text (4 of 4 such cases; this is the score). The local app masks it in the text, but its pictures show it (seen by eye in 4 of 4 such cases, outside the score). Only made-up passwords were used. None was found when the page does not print it, and none in the generated code.
2. **Everyday sentences.** 104 of 120 supported sentences were not understood exactly: 100 got a needless question, 3 a wrong reading that did not run, and 1 a wrong reading that ran. The owner already accepted this gap. The numbers are lower than the 35% of the last development set, but the two sets differ, so this does not show that the parser got worse.
3. **A repair can pick the wrong button.** When the wanted button is gone or renamed, healing sometimes uses another one. No such run passed, but 18 runs said "failed" on an app that works. In the Lab the user accepts or rejects each repair.
4. **One critical bug ended "blocked" instead of "failed".** The user sees that something is wrong, but not that it is a bug. It never ended "passed".
5. **Harmless renames are often not repaired**: 7 of 20 changes broke at least one test. 105 of those runs stopped as "blocked"; the other 18 are the ones in point 3.
6. **Exploring misses new kinds of bugs**: wrong messages, missing texts, and buttons that do the wrong thing or nothing.
7. **Suggestions miss scenarios**: 16 of 50 (8 edge, 6 interruption, 2 validation).

**Not measured:** Android and iOS (Stages 4 and 5); which bugs exploring could have reached (nobody listed them beforehand, so all were counted, which is stricter); secrets inside picture pixels as a score; real AI models (none is connected).

**Said plainly about the method.** The session that built the harness had seen a small part of the scenario code and some failed development sentences by accident, so three separate writers wrote the cases (decision 55). One push was first tried by mistake with the computer's default GitHub login; GitHub refused it, nothing was sent, and it was repeated with `heyamalnowaiser`.

**Checks on this computer (2026-12-24, final code):** `npm run check` passed (323 tests, 22 skipped because they are benchmark parts that run separately). `npm run e2e` passed: 86 site tests, 8 generated-code tests, Lab and generated code agree on 40 of 40 runs, 18 local-app tests.

**Published and checked live (2026-12-24).** Pull request [#9](https://github.com/heyamalnowaiser/qa-platform/pull/9): its cloud run was green on commit `8e86f44` ([run 51617790011](https://github.com/heyamalnowaiser/qa-platform/actions/runs/51617790011)) before it was merged as `73e0669`. The publishing run on main ([run 51620229314](https://github.com/heyamalnowaiser/qa-platform/actions/runs/51620229314)) needed two tries. In the first, 1 of the 86 live-link tests failed: at phone width the Cloud runs page did not show its commit within 5 seconds. The same test then passed 10 of 10 times against the live link from this computer, and the job passed on its second try with no change to any test or code. A slow answer from the web host is the likely cause, not a proven one. Read-only check of the live Quality page from this computer, in Arabic and English, at 1280 px and 375 px: the held-out section shows 9 met and 7 missed, the served numbers are the same as the repository's file, no console errors, no sideways scroll of the page.

## Owner's decision (2026-12-24): Stage 2 is accepted with one known gap; Stage 2X comes before Stage 3

- **Stage 2 is accepted with one known gap**: the built-in rules handle only 35% of new everyday sentences on the first try (target 95%). **No more language rules are to be added.** The 35% stays published exactly as it is, marked as missed.
- **New order.** A new stage, **Stage 2X: the local app**, is built now, before Stage 3: QA Platform running on the owner's own computer and testing any website she names. Stage 3 (held-out benchmark only) follows it. No held-out tests are written in Stage 2X.
- **Real AI is a future feature.** The owner has no AI account. Its place is prepared and stays switched off. Never ask her for an account, key, payment or token. The exact activation steps for later are in `docs/LATER.md`.
- The CLI and the MCP server stay in Stage 6.
- `docs/SPEC.md` is not edited; this decision and `docs/DECISIONS.md` (35 onwards) record the change of order.

## Stage 2X follow-up (2026-12-24): three gaps found after the first 2X report

The owner accepted the Stage 2X foundation but did not close it: an independent check of the local app on `the-internet.herokuapp.com/login` and `books.toscrape.com` found three gaps that the first report below had missed. This section is what was found, what changed, and what was run. Stage 3 was not started, no held-out tests were written and no language rule was added. Decisions 48 to 54 in `docs/DECISIONS.md`.

**Gap 1. A login test could not be built without typing.**

- Before: the builder hid password fields on real sites (`apps/web/src/builder.ts`), and a check could only use a text seen while exploring, so an error message that appears after a press could never be chosen.
- Now: password fields are offered. The value is either a made-up one, labelled as made up (`not-a-real-password`), or the user's own. Her own value shows as dots, travels beside the test for one run, and is never stored: not in the saved test, the runs, the evidence text, the pictures, the server log or the exported code (the code reads it from an environment variable). A replay asks for it again. A password written inside a sentence, or in edited code, is taken out the same way before the test is shown or kept. Both check kinds take a typed expected text. The approval wait before anything is sent is unchanged.

**Gap 2. Possible problems on real sites were inflated, undescribed and had no evidence.**

- Before: one cause was repeated for every page, an unnamed link was described only as "a", and `evidence` was `[]` for every site finding.
- **Was the evidence missing, or stored elsewhere? Missing.** `packages/explorer/src/site.ts` wrote `evidence: []` for every finding, and nothing else kept evidence for them (the only thing stored beside the map was one picture of the first page).
- Now: one finding per cause, with how many times and on how many pages it was seen, the element spelled out (tag and its telling attributes, never a typed value), up to three examples each with its page as evidence, and the count before grouping kept beside it.
- **The review then found a fault in the app's own rule.** "Unnamed link" was decided from the link's text and tooltip only, so a link around a picture that has a description was called nameless. On `books.toscrape.com` every book cover is such a link: those lines were **false alarms made by the app**. The rule is fixed (a control is also named by the described picture or the label it holds); the benchmark was run again after that change.

**Gap 3. The real-site proof used a check that proved nothing.**

- Before: "Click Books, then check Books is visible" passed, but "Books" was on the screen before the click.
- Now: just before a press or typing, the engine looks whether the text of each "is visible" check that follows is already on the screen. If it is and the check holds, the check is marked **weak** next to the verdict (the verdict itself is not changed). Suggestions for a real site never use such a text; the builder labels it and lists it last; the Quality page shows the mark.

**Proof A: a login test on the practice login page, built in the builder alone** (`node scripts/prove-real-sites.mjs login`, published on the Quality page). On `the-internet.herokuapp.com/login`, once with the interface in Arabic and once in English: a made-up user name, a made-up wrong password typed as the user's own value, press Login, expect the typed text "Your username is invalid!". No real account. The script pressed the on-screen approval for that one Login step, as the owner allowed for this site only.

| Interface | Before approval | After approval on screen | Same test, wrong expected text ("You logged into a secure area!") | Saved, then replayed | Password found anywhere it must not be |
|-----------|-----------------|--------------------------|--------------------------------------------------------------------|----------------------|----------------------------------------|
| Arabic | blocked: needs approval, the Login step shown as held | passed | failed (check failed) | asked for the password again first, waited for approval again, then passed | no |
| English | blocked: needs approval, the Login step shown as held | passed | failed (check failed) | asked for the password again first, waited for approval again, then passed | no |

Where the password was looked for, per language: every file of the project folder (saved test, both run files with their evidence, the map, `server.log`: 7 files), the exported code, and the page itself at 8 points. Not found in any. The made-up user name was found by the same search, which shows the search reads those files. The 13 evidence pictures per language were opened and looked at by the builder: the password box is covered in every one. The password is typed into a real password box on that practice page, as any login test must.

The Login press was approved 3 times per language in one run of this proof (first run, wrong-text run, replay). The proof was run three times in this session while the work was being finished, so 18 presses in all, every one with made-up values on that practice page.

**Proof B: the same three public sites again, read-only, with checks that did not hold before the press** (`node scripts/prove-real-sites.mjs sites`). Nothing was approved on these sites. For the built test the script picks a link that leads to another page and a text that page shows and the page before did not; the test is run twice before it is kept.

| Site | Explore | First suggested scenario | Test built without typing | Weak checks | Saved | Replayed |
|------|---------|--------------------------|---------------------------|-------------|-------|----------|
| ar.wikipedia.org (interface: ar) | 8 pages read | 26 suggested; first one: inconclusive (needs-judgement, it is "open the page and see what happens") | اضغط "نقاش" then تحقق أن "المحتويات" ظاهر: passed, and passed again | 0 | worked | passed |
| books.toscrape.com (interface: en) | 8 pages read | 21 suggested; first one: passed | Click "Travel" then Check that "Full Moon over Noah's ..." is visible: passed, and passed again | 0 | worked | passed |
| the-internet.herokuapp.com (interface: en) | 8 pages read | 19 suggested; first one: passed | Click "A/B Testing" then Check that "A/B Test Variation 1" is visible: passed, and passed again | 0 | worked | passed |

Said plainly about the third row: that page shows one of two headings at random. All three runs happened to get the expected one. In an earlier run of this proof in the same session the replay ended **inconclusive (the attempts disagree)**, which is the engine being correct about an unstable page. That row shows a check that did not hold before the press; it does not show a stable test.

**The findings, reviewed one by one.** Every finding of that last run was opened on the site in a plain browser, the browser was asked what it calls each element (Playwright's own accessible-name reading, a second opinion independent of the app's rule), and the builder judged it. This is **not an independent review**. "Real" means the page truly has it, not that it is serious. Published on the Quality page from `apps/web/public/quality/findings-review.json`.

| Site | Seen in all (before grouping) | Findings (after grouping) | Real | False | Unclear |
|------|-------------------------------|---------------------------|------|-------|---------|
| ar.wikipedia.org | 385 | 7 | 4 | 2 | 1 |
| books.toscrape.com | 8 | 1 | 1 | 0 | 0 |
| the-internet.herokuapp.com | 9 | 9 | 5 | 4 | 0 |

- ar.wikipedia.org. Real: picture links with no description and no tooltip (107 times), pictures with no alt attribute (144), the "..." menu button on discussion pages (93), one id used twice on every page (8). False: site names in a list of sources taken for leftover code words (11); wiki source shown on purpose on "difference between versions" pages (19). Unclear: a small link inside a named switch (3).
- books.toscrape.com. Real: every page asks for a script over an insecure address and the browser blocks it (8 pages). It is the site's fault, not the app's: a plain browser without the app logs the same message. **The "unnamed links" lines of the first report were false** (see Gap 2) and are gone.
- the-internet.herokuapp.com. Real: the five faults of its "Accessibility Issues" page, which is built with them on purpose. False: two code words quoted inside an explanation; a page that asks for a password and so answers "Not authorized" (reported once as an error and once as a blank screen).
- **About the first report's numbers (37, 20 and 9).** Those lists were cut at a fixed number per page and made with the wrong naming rule, and they were not kept, so they could not be reviewed line by line. What is known: the 20 on books.toscrape.com were two causes, the false "unnamed links" and the real blocked script (inferred from the owner's check and from this run, not re-measured). The 9 on the-internet.herokuapp.com are very likely the same 9 as now (same pages, same count; inferred). Wikipedia changes between runs because exploring follows its "random page" links.

**The benchmark on the local engine, run again on the final code** (engine code changed: the look before a press, the naming rule). Every verdict still matches the Lab:

| Runs | Compared | Same verdict as the Lab |
|------|----------|-------------------------|
| No bug | 80 | 80 |
| With each of the 40 seeded bugs | 1600 | 1600 |
| Harmless change, self-repair on | 400 | 400 |

Seeded bugs missed by the local engine: 0 of 40.

**Regression tests added, each written before its fix and seen to fail first:** the runner's weak mark (5), the two drivers' "is it on the screen now" and the element descriptions (4), naming a control by what it holds (5), grouping of site findings (4), suggestions that never use a text already visible (1), secrets in exported code (3), the server's never-kept values and its last sweep (6), sealing a secret out of a test and off the screen (7), and three browser tests on the local app at desktop and phone width (login built in the builder with the password absent from the page, the code and every file on disk; a password written in a sentence; weak checks marked in the builder and the verdict).

**Found while checking the Quality page itself.** At a 375 px wide phone the opened list of reviewed findings widened the page by 32 px, because one finding holds a long address with no space in it. The browser tests did not catch it: their "phone" is 412 px wide. Fixed (the list wraps), and the phone test now also checks 375 px; it was seen to fail before the fix.

**Checks run on the final files, on this computer (2026-12-24):** `npm run check` passed (types, lint, module boundaries, secrets scan, 321 unit tests passed and 22 skipped as before, both builds). `npm run e2e` passed: Lab 86, generated code 8, parity 40 of 40, local app 18 (9 tests at desktop and phone width). `npm run benchmark:local` on the final engine code: 2080 of 2080 the same as the Lab. The cloud runs and the live check are recorded in the next paragraph.

**Published and checked live (2026-12-24).** Pull request [#7](https://github.com/heyamalnowaiser/qa-platform/pull/7): its cloud run was green on commit `887799a` ([run 51587050675](https://github.com/heyamalnowaiser/qa-platform/actions/runs/51587050675)) before it was merged as `014d77d`. The publishing run on main ([run 51589305985](https://github.com/heyamalnowaiser/qa-platform/actions/runs/51589305985)) needed two tries: in the first, the step that downloads the test browser hung for more than 16 minutes (it normally takes about 18 seconds), before any test had started; it was cancelled and started again for the same commit, and the second try was green in all three jobs: check and test, publish, and the test of the live link. After that the live link was opened read-only by the builder, in Arabic and English, at desktop width and at 375 px with phone emulation: the Lab opens, the Quality page shows the three sites with a check that was not on screen before the press (none weak), the two login rows with the password found nowhere, the reviewed findings (385/7, 8/1, 9/9 with 4-2-1, 1-0-0, 5-4-0), the three gaps and 2080 of 2080; no console errors, and no sideways scroll with every findings list opened.

**What still does not work or is limited (follow-up):**

- **The weak mark covers "is visible" checks after a press or typing only.** Not "is not visible" checks, not value checks, and nothing after opening a page.
- **A secret is protected only in a real password field.** A secret typed into an ordinary text field is saved like any other value. A password field that exploring never saw is recognised only when the browser reaches it, so its value can show on screen during that first run; it is taken out of the test before the verdict is shown or anything is saved.
- **Tests saved before this change keep what they held** until they are run again.
- **False alarms remain** in exploring: a code word or a site name such as `Example.com` reported as leftover raw text, and a page behind a browser password prompt reported as an error and a blank screen. The rules for those were not changed.
- **The review of the findings is by the builder**, not independent, and Wikipedia's findings change from run to run.
- **Exported code for a never-saved value needs that value given as an environment variable** when the file is run; the comment in the code says which one.
- The builder got taller, so on a desktop screen the whole conversation column now scrolls instead of only the messages.
- Everything listed under "What still does not work or is limited" in the first report below still stands.

## Stage 2X: result (2026-12-24)

> **Read with the follow-up above.** An independent check after this report found three gaps: a login test could not be built without typing, the "possible problems" on real sites were inflated and unreviewed, and the books.toscrape.com proof below used a check that already held before the click. The text below is kept as it was written.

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
| 2X | The local app: QA Platform on the owner's computer, testing any website (added by the owner, before Stage 3) | CLOSED (2026-12-24): built and published, with the follow-up; see "Stage 2X: result" and "Stage 2X follow-up" |
| 3 | Held-out benchmark only | DONE (2026-12-24): scored and published, 9 of 16 targets met; scored again after the Stage 3X fixes, 9 of 16; see "Held-out exam, run 2" |
| 4 | Android | DONE (2026-12-25): recorded emulator runs published, on our own demo app only; run again in Stage 10, 1100 of 1100 results as expected; see "Stage 4: Android, result" |
| 5 | iOS | DONE (2026-12-26): recorded simulator runs published, 1119 of 1120 results as expected in 10 rounds, on our own demo app only; see "Stage 5: iOS, result" |
| 6 | Manual testing and reports, CLI, MCP | DONE (2026-12-26), waiting for the owner to accept it; see "Stage 6: result" |
| 7 | Stand-out features 1 to 3 | DONE (2026-12-26), waiting for the owner to accept it; see "Stage 7" |
| 8 | Stand-out features 4 to 6 | DONE (2026-12-26) and ACCEPTED by the owner (2026-12-27); see "Stage 8" |
| 9 | Stand-out features 7 to 10, plus chosen new ideas | DONE and ACCEPTED by the owner (2026-12-27); see "Stage 9" |
| 10 | Hardening and final proof | IN PROGRESS; see "Stage 10" |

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
| False repairs on the same changes (measured in Stage 7) | none set | 0 | 87 repairs | no target |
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

The held-out part was measured on 2026-12-24: see "Stage 3: result".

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
