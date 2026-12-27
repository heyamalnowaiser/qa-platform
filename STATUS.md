# STATUS

Live link: https://heyamalnowaiser.github.io/qa-platform/
Repository: https://github.com/heyamalnowaiser/qa-platform
Last updated: 2026-12-27 (Stage 10, part B; see "Stage 10")

## Stage 10: hardening and final proof (started 2026-12-27)

No new features. Delivered in four parts, each a pull request of its own. The owner has not accepted the stage.

| Part | What | State |
|---|---|---|
| A | Records, security review, known engine gaps | DONE: [pull request 33](https://github.com/heyamalnowaiser/qa-platform/pull/33) |
| B | Accessibility, performance, everyday use | DONE: pull request 34 |
| C | Final proof on frozen code | not started |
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

## Stages

| # | Stage | State |
|---|-------|-------|
| 1 | Foundation and first live link | DONE and ACCEPTED by the owner (2026-12-23) |
| 2 | Web testing core | DONE and ACCEPTED by the owner (2026-12-24) **with one known gap**: everyday language, 35% on new sentences against a target of 95%, published as missed. No more language rules are to be added |
| 2X | The local app: QA Platform on the owner's computer, testing any website (added by the owner, before Stage 3) | CLOSED (2026-12-24): built and published, with the follow-up; see `docs/HISTORY.md` |
| 3 | Held-out benchmark only | DONE (2026-12-24): scored and published, 9 of 16 targets met; scored again after the Stage 3X fixes, 9 of 16; see `docs/HISTORY.md` |
| 4 | Android | DONE (2026-12-25): recorded emulator runs published, 1100 of 1100 results as expected in 10 rounds, on our own demo app only; see `docs/HISTORY.md` |
| 5 | iOS | DONE (2026-12-26): recorded simulator runs published, 1119 of 1120 results as expected in 10 rounds, on our own demo app only; see `docs/HISTORY.md` |
| 6 | Manual testing and reports, CLI, MCP | DONE (2026-12-26); no acceptance by the owner is on record; see `docs/HISTORY.md` |
| 7 | Stand-out features 1 to 3 | DONE (2026-12-26); no acceptance by the owner is on record; see `docs/HISTORY.md` |
| 8 | Stand-out features 4 to 6 | DONE (2026-12-26) and ACCEPTED by the owner (2026-12-27); see `docs/HISTORY.md` |
| 9 | Stand-out features 7 to 10, plus chosen new ideas | DONE and ACCEPTED by the owner (2026-12-27); see `docs/HISTORY.md` |
| 10 | Hardening and final proof | IN PROGRESS; see "Stage 10" |

## The owner's choices

- **No more language rules** (2026-12-24). The target for everyday sentences stays missed.
- **Real AI stays off.** Nothing asks for a key or an account.
- Of the ten new ideas four were chosen and built: A8 (glossary), A2 (strictness ledger), A1 (must-reach situations), A5 (Arabic beside English). A6 (open benchmark kit): not now. Nothing else is approved.
- The notice on the site that it tests demo apps stays.
- Competitor complaints marked "not verified" in `docs/RESEARCH.md` must not drive decisions.
- The held-out exam may be scored a third time under the name "final-code", once (2026-12-27).

## Reported by the owner (fix before anything else)

Nothing is open. The two reports of 2026-12-23 (everyday speech; Lab and generated code must agree) were worked on in Stage 2 and are kept in `docs/HISTORY.md`. The second is fixed. The first is better but misses its target; the owner accepted that.

## Known problems

- **Everyday sentences are often not understood.** The engine asks instead of guessing. Picking steps from the page's own buttons and fields always works.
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

## Where things are

- The project folder is `qa-platform/` inside the folder the owner opened. The owner's other files next to it are unrelated and must not be touched.
- The desktop icon opens the local app from the main checkout of that folder. After a merge it needs `git merge --ff-only origin/main`, `npm ci` and `npm run build && npm run build:local`.
- Saved work of the local app: `.qa-platform-local` in the user's home folder, outside the project.
- What each stage did, in its own words of that day: [`docs/HISTORY.md`](docs/HISTORY.md).
