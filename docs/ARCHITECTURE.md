# Architecture

## Shape

A strict TypeScript monorepo (npm workspaces). A module is created only when its stage needs it.

```
packages/core        test model, Driver interface, runner, verdict rules, value pattern,
                     model-provider interface (off)                        (imports nothing)
packages/language    Arabic/English rule-based understanding               (imports core)
packages/runner-web  in-page Driver for a same-origin page, healing        (imports core)
packages/codegen     Playwright TypeScript generator and reader; Android and iOS code   (imports core)
packages/explorer    walks an app through a Driver and draws its map       (imports core, language)
packages/scenarios   scenario suggestions from a profile and a map         (imports core, language)
packages/workspace   the user's saved work: tests, runs, issues, features, manual
                     cases and sessions; export and import
                     (imports checks, core, failures, language, personas, proof, scenarios,
                     situations, twins)
packages/checks      page checks: what was seen in, verdict out (pure)      (imports core)
packages/proof       "prove it can fail": which breaks fit a test, what counts as
                     proof, the record that is kept (pure)                 (imports core)
packages/personas    tester personalities: what each does differently and where, bug,
                     advice or undecided, the record that is kept (pure)   (imports core, proof)
packages/failures    failure simulation: what was seen while something went wrong, and
                     what that counts as (pure)                    (imports core, proof, personas)
packages/changes     change-aware testing: reads a diff, ties files to pages, chooses tests
                     (pure)                                                (imports nothing)
packages/advisor     the release advice: what was not tested, the answer, the reasons with
                     their evidence (pure)
                     (imports checks, core, failures, personas, proof, situations, twins,
                     workspace)
packages/critic      the requirement critic: rules, findings, known-answer score
                     (pure)                                      (imports core, language)
packages/situations  must-reach situations: one condition from a sentence, looked for during a
                     run (pure)                                  (imports core, language)
packages/twins       twin runs: pairs two pages by structure, compares two languages (pure)
                     (imports core, proof)
packages/reports     result words, tables, Excel, CSV, bug reports, words of the
                     checks, coverage, trend, steadiness, proof in words
                     (imports advisor, changes, checks, core, critic, failures, personas, proof,
                     situations, twins, workspace)
packages/authoring   a test in words and as code, secrets sealed out of it, and the
                     issue a run leaves behind      (imports core, codegen, explorer, language, workspace)
packages/runner-playwright  the local engine: the Lab's page code inside a real browser,
                     a Node Driver around it, and the safety rules
                     (imports checks, core, runner-web)
packages/runner-mobile  the Android and iOS Drivers: read a screen, find by exact name,
                     speak to a phone through Appium                      (imports core)
packages/provider-openrouter  AI adapter, switched off, fake-server tests  (imports core)
apps/web             the site: Lab, Home, Library, Quality, demo apps      (imports the packages above)
apps/local           the local app: a 127.0.0.1 server that serves apps/web
                     and runs the local engine                             (imports the packages above)
apps/android-demo    "Rihla", the Android demo app (Java, debug build only)
apps/ios-demo        the same app for iOS (Swift, simulator build only)
e2e/mobile           the suite and its bench, shared by both phones
e2e/android, e2e/ios  what each phone needs, and the tools only its cloud job installs
e2e                  Playwright suites: drive the Lab, run its generated code, check parity,
                     drive the local app; e2e/engine compares the two engines
scripts              boundary check, secret scan, cloud-results builder, parity check,
                     local build, desktop icon, real-site proof
```

## The local app (Stage 2X)

```
desktop icon -> apps/local/start.mjs -> apps/local/dist/server.mjs (127.0.0.1 only)
                                          |- serves the built apps/web, with a per-launch token in the page
                                          |- /api: projects, saved work, explore, run, sign-in (one job at a time)
                                          '- Engine -> PlaywrightDriver -> Chromium -> the website the user named
```

- **One engine, two homes.** `packages/runner-web` holds the DOM logic (find by role, name, label, text; survey a page; watch a press). The Lab runs it inside the page. `packages/runner-playwright` bundles the same code as a page agent, injects it into every page of a real browser, and wraps it in `PlaywrightDriver`, which implements the same `Driver` interface with the same waiting numbers. `runTest` and the verdict rules are literally the same code. `e2e/engine/local-engine.test.ts` runs the whole seeded-bug benchmark on both and compares result, reason and failed step.
- **Projects.** Each website is a project in `%USERPROFILE%\.qa-platform-local\projects\<id>`: `project.json`, the explored map (`site.json`), saved work (`workspace.json`), last runs, and the site's browser session if the user signed in. The pages keep using `WorkspaceStore`; in the local app its `KeyValueStore` writes through the server instead of to the browser.
- **The same pages.** `apps/web` detects the token the local server puts in the page (`apps/web/src/local.ts`). With it, the Lab offers website projects, sends runs to the engine and shows the browser's pictures; without it (the public site) nothing changes.
- **Exploring a website** (`packages/explorer/src/site.ts`) only opens and reads pages; `suggestSiteScenarios` turns what was read into suggestions whose expectations are labelled as assumptions.

`scripts/check-boundaries.mjs` enforces the import rules above and keeps `core`, `language` and `codegen` free of browser and Node APIs, so the same code runs in the site, the CLI and the MCP server.

## Android (Stage 4)

```
android.yml: build the app once -> per round and language: fresh emulator -> e2e/android/dist/run.mjs
  e2e/mobile/suite.ts (tests as steps) -> core.runTest -> AndroidDriver -> Phone (Appium client) -> UiAutomator2 -> the app
                                   |                \- screen.ts: XML -> items -> find, compare, describe, cover
                                   \- verdict and evidence -> codegen.generateAndroid -> node --test on the same emulator
  out/ -> artifact -> scripts/publish-phone.mjs android -> apps/web/public/android -> the Android page
```

- The runner, the verdict rules and the secret hiding are the web's own code (`packages/core`). The driver adds only what a phone needs.
- `Phone` is the seam to the tool: `AppiumPhone` in the cloud, `FakePhone` in unit tests.
- `Evidence.structure` is the screen as an indented tree, with secrets hidden.
- Decisions 68 to 76 hold the reasons.

## iOS (Stage 5)

```
ios.yml: bundle the suite on Linux -> on a Mac, for one language: build the app -> e2e/ios/rounds.sh: per round a fresh simulator -> e2e/ios/dist/run.mjs
  e2e/mobile/suite.ts -> core.runTest -> IosDriver -> Phone (Appium client) -> XCUITest -> the app
                                   |          \- screen-ios.ts: XML -> the same items as on Android
                                   \- verdict and evidence -> codegen.generateIos -> node --test on the same simulator
  out/ -> artifact -> scripts/publish-phone.mjs ios -> apps/web/public/ios -> the iOS page
```

- `PhoneDriver` is one class for both phones: every rule, wait, search and picture cover. `AndroidDriver` and `IosDriver` say only how a screen is read, how an item is named to the tool, where a box lies in the picture, and which steps the phone cannot do.
- `AppiumSession` holds what both phones do in exactly the same way through Appium; `AppiumPhone` and `AppiumIosPhone` add the rest.
- `e2e/mobile/bench.ts` runs the suite, keeps the evidence and searches it for secrets. Each phone hands it a small `Bench`: how to connect, film, read logs and break the tool.
- Decisions 77 and later hold the reasons.

## Manual testing and files (Stage 6)

- **Saved work is a package** (`packages/workspace`), no longer part of the site, so the site, the reports, the command line and MCP read the same work with the same rules. `apps/web/src/workspace.ts` only passes it on. The version stays 2: features, cases and sessions are added lists, and work without them opens as before.
- **A session holds its own copy of the steps.** Editing or deleting a case never changes what was tested. `source: 'manual'` is set when a session is read, whatever the file says.
- **Pictures** are kept beside the work behind `PictureStore`: IndexedDB in a browser, `pictures/` in the project folder of the local app. They are drawn again as JPEG first, which removes the hidden data of a photo and anything that is not a picture.
- **Files are written by our own code** (`packages/reports`): an `.xlsx` is a zip of a few XML files. `sheet.ts` is the one place that disarms formulas, for both formats.
- **What leaves the app holds no password** (`exchange.ts`, `apps/web/src/exports.ts`).

## Page checks and the report (Stage 6)

- **Looking and judging are apart.** `packages/runner-web/src/look.ts` and `packages/runner-playwright/src/look.ts` only write down what a page shows. `packages/checks` turns that into a verdict and never touches a page, so the Lab and the local app cannot disagree about the rules.
- **One rule for every check:** a surely wrong thing is failed; a thing a person must decide is inconclusive; nothing to look at is inconclusive; a page that did not open is blocked. A check carries what it looked at and its limits.
- **The Lab** (`apps/web/src/lab-checks.ts`) opens a demo page in a frame. **The local engine** (`apps/local/src/checks.ts`) opens a real browser with the same guards as every other job: one site, reading only.
- **Links** are asked with HEAD, then GET. Other sites are never asked, robots.txt is kept, and an address that looks like an action (sign out, delete) is left alone. In an app with `#/` screens a link is compared with a made-up screen.
- **Speed** first visits the page with the guards on. Only when it stayed on the site are five clean loads measured without them, because the guards slow a page down.
- **Visual change** takes two pictures one after the other. What differs between them moves by itself and is left out; when that is more than a fifth of the page, nothing is judged. Accepted pictures are local and are not exported.
- **The report** (`apps/web/src/report.ts`) draws `coverageOf`, `trendOf` and `steadinessOf` from `packages/reports/src/stats.ts`. They only count saved runs.

## Command line and MCP (Stage 6)

- **One engine, three doors.** The page, `apps/local/src/cli.ts` and `apps/local/src/mcp.ts` use the same `Engine`, language rules, verdicts and wording. `desk.ts` holds what the last two can do; `tell.ts` turns results into text. What the Lab knew alone (sealing secrets, wording a step, the issue of a failed run) moved to `packages/authoring`.
- **They never write the saved work.** The page keeps it in memory and writes all of it at each change, so a second writer would lose results. They add lines to `outside-work.ndjson` in the project's folder; the server takes them in when the page opens the project (`inbox.ts`). A line is counted once, also when the app stops half way.
- **Limits of an assistant** are in what is offered: no tool takes a website address, approves a step or accepts a picture. On a real site, steps that change data are held whatever the project's own setting is.
- **Text from a website** is put between marks with a random number, and the server's instructions say that it is data. This lowers the risk that an assistant follows such text; it cannot remove it. That is why the limits above do not depend on the assistant.
- MCP runs over standard input and output, through the official SDK. It opens no port.

## Prove it can fail (Stage 7)

```
saved test -> planFaults -> run as it is (must pass)
                         -> for each fault: FaultDriver(real driver) -> runTest -> judgeFault
                         -> sumUp: proven | weak | not proven -> kept on the saved test
```

- **`packages/proof`** is pure. `plan.ts` finds the places, `judge.ts` says what one run means, `driver.ts` wraps any `Driver` that is also a `FaultSite`, `prove.ts` runs it all with the ordinary `runTest`. Verdict rules are not touched: a fault is judged from a normal verdict.
- **The breaks themselves** live in `runner-web/faults.ts` (`PageFaults`), used by the Lab's driver and, inside the page agent, by the local engine. A swallowed press is caught on the window before the app; a failed page hides what the app drew and also what it draws later. Everything is undone at the next page or run. The code is in the page only when the driver was opened with `faults: true`.
- **Nothing is sent** once a press was swallowed: the local driver then treats the site as one where nothing is approved. `e2e/local/prove.spec.ts` counts the requests that reach a real server.
- **Screens and words.** `apps/web/src/prove.ts` is the part of the Library page; `reports/proof-words.ts` holds the sentences once, for every place that shows them. The local app adds one route, `/api/projects/:id/prove`.
- **Measured** by `npm run benchmark:proof` in both engines, written to `quality/proof.json` and shown on the Quality page.

## False heals (Stage 7)

- **Known answers:** `runner-web/heal-safety-cases.ts` (new set), scored by `heal-score.ts`; the renames of the demo apps; and each rename together with each seeded bug, to see whether a repair hides the bug. `npm run benchmark:heals` writes `quality/heals.json`, shown by `apps/web/src/quality-heals.ts`.
- **The user's own repairs:** `packages/workspace/src/heals.ts`, a list in the saved work. The Lab writes a proposal and the decision; only a person sets `review`. `reports/heal-words.ts` makes the sentences for the Library, the Report, the command line and MCP. Nothing of this is mixed with the measured numbers.

## Trust Score (Stage 7)

- **One function:** `trustOf(saved, heals)` in `packages/reports/src/trust.ts` turns recorded facts into parts, score, ceiling and the next step; `trust-words.ts` says it in both languages. The Library and the Report (`apps/web/src/trust.ts`), the tables for Excel and CSV (`tables.ts`), the command line and MCP (`apps/local/src/tell.ts`) call these two and count nothing themselves.
- **Recorded facts:** `SavedRun` keeps `steps` (the mark of `stepsMark`, without any typed value) and `weakChecks`; the proof and the list of repairs come from the two parts above. Runs without a mark, or with another one, are not counted.
- Nothing reads the score: not the verdict, not Home, not the release answer (a weak test is mentioned there and changes nothing). Rules and weights: decisions 120 to 125.

## Bug report to test (Stage 8)

```
pasted text or kept issue -> readReport (each line: used | noted | ask | left out) -> answers of the person
                          -> testFromReport (checks what should happen) -> saved test + issue -> ordinary run -> bugAnswer
```

- **`authoring/from-bug.ts`** is pure: it cuts the text into lines, gives each a role, and hands the words to `understand`. `bug-line-words.ts` says the result in both languages for the page, the command line and MCP.
- **`workspace/bug.ts`** turns a normal verdict into one of five answers (`bugAnswer`) and into the result it counts with (`resultOf`). The link is `SavedTest.fromBug`: the issue, the quoted texts of the bug, and when the bug was seen with which steps. Work saved earlier has no such field and opens as before.
- **Screens and words:** `apps/web/src/from-bug.ts` (third way to write in the Lab), `reports/bug-words.ts`. The local app's `bug` command and the MCP tool `test_from_bug_report` call the same functions; only the command line can save.
- **Known reports:** `apps/web/src/bug-set/reports.ts`, each run on the clean app, with its bug, and clean again. Rules: decisions 126 to 135.

## Requirement critic (Stage 8)

```
pasted lines or kept requirements -> lineOf (one form of each letter, labels blanked, map back to the exact words)
   -> judgeLine (one line) + judgePair (two statements) -> findings -> words (reports/critic-words.ts) -> the person accepts, or not
```

- **`critic/single.ts`** holds the one-line rules, **`critic/pairs.ts`** the ones that hold two lines against each other. Word lists are in `lexicon.ts`, in English and Arabic side by side.
- **`critic/score.ts`** compares findings with sets of known answers (`benchmark/critic/`); `npm run benchmark:critic` writes `quality/critic.json`. A test fails when the published numbers are not what the rules give.
- **Screens and words:** `apps/web/src/critic.ts` (By hand page), `quality-critic.ts`; the `critic` command and the MCP tool `review_requirements` use the same functions. Rules: decisions 136 to 141.

## Tester personalities (Stage 8)

```
saved test + personality -> ordinary run (must pass) -> planMoments (one difference at one place)
   -> for each: PersonaDriver(real driver) -> runTest -> weigh: fine | undecided | suspect
      -> suspect: the same again, calmly -> passes: bug; fails too: undecided ("same-slowly")
   -> report, kept on the saved test beside its proof
```

- **`packages/personas`** is pure. `plan.ts` finds the places, `driver.ts` wraps any `Driver` that is also a `PersonaSite`, `try.ts` runs it all with the ordinary `runTest` and decides. The verdict rules are not touched.
- **The engines do the acting.** `press(step, 'once' | 'twice' | 'no-wait' | 'keys')`, `reload`, `follow` (a visible link), `look` are in both drivers. `backAndForth` and `type` exist only in `runner-playwright`; what an engine lacks is listed in the report as `cannot` and said on the page. `runner-playwright/src/keyboard.ts` presses the real Tab key until the control has the focus; no script ever sets it.
- **Nothing is sent.** The local engine opens its driver with `sendNothing`: the network gate is closed from the first press on, WebSocket messages included, whatever the project allows. On other sites (`'hold'`) a press that reads like an action is not even made. Our two demo apps, known by their address (`onlyDemo`), use `'try'`: the press is made, sending is still stopped. `e2e/local/personas.spec.ts` counts what reaches a real server.
- **Kept apart:** `SavedTest.personas`, one report for each personality, dropped when the steps change. History, last result, issues and Trust Score never read it; the release advice does (decision 164). Work saved earlier has no such field and opens as before.
- **Screens and words:** `apps/web/src/personas.ts` (Library and Report), `reports/persona-words.ts`; the `try` command and the MCP tool `try_as_user` call the same functions.
- **Measured** by `npm run benchmark:personas` (`apps/web/src/persona-set/cases.ts`), written to `quality/personas.json` and shown by `quality-personas.ts`. The very first try is kept in `benchmark/personas/first-try.json`. Rules: decisions 142 to 149.

## Failure simulation (Stage 9)

```
saved test -> ordinary run (must pass; WatchingDriver writes down what every press asks for and shows)
   -> slow, offline, session, api: at the two last presses that ask the server something
        FailureDriver: listen -> cause -> press -> watch the page -> mend -> facts -> outcome
        "bad" -> the same once more -> bad both times: bad; otherwise undecided
   -> double: tryMoment of @qa/personas (the impatient press), and a count of what was sent
   -> report, kept on the saved test beside its proof
```

- **`packages/failures`** is pure. `model.ts` has the outcomes and every reason, `driver.ts` judges one press, `try.ts` runs it all. The verdict rules are not touched.
- **The engines cause it** (`FailureSite`: `listen`, `asked`, `cause`, `mend`, `notice`, `typedIn`). In `runner-playwright` the network gate answers the page's own `fetch` and XHR requests itself (500, 401 or no connection), so a broken request never leaves the computer; a slow one is held up and then passes the same rules as ever. In the Lab, `runner-web/src/failures.ts` does it at the `fetch` of the frame, which is enough for our two demo apps.
- **What was sent** is compared by a short mark of method, address and body, never kept as text.
- **Kept apart** like the personalities: `SavedTest.failures`, dropped when the steps change, read by no verdict, history, issue or score; the release advice does (decision 164).
- **Screens and words:** `apps/web/src/failures.ts` on the shared Library box `trial.ts`, `reports/failure-words.ts`; the `break` command and the MCP tool `try_failures`. Measured by `npm run benchmark:failures` (`apps/web/src/failure-set/cases.ts`). Rules: decisions 150 to 156.

## Release advisor (Stage 9)

```
saved work + the version a person named + now -> adviseRelease() -> { untested, answer, found, passed }
```

- **`packages/advisor`** is one pure function over the workspace. Every reason has a code, a weight (`no-go`, `review`, `note`) and its evidence; one reason is enough and there is no score. Rules: decisions 158 to 164.
- **The version** is `Workspace.versions`, a short list of names with times, written by a person (`setVersion`). A result belongs to the version named last before it.
- **Screens and words:** `reports/advice-words.ts`, `apps/web/src/advice.ts` (Home and Report). A piece of evidence is a link (`?at=kind:id`) to the row with that `data-ref`. The same function feeds the "Release" sheet, the `release` command and the MCP tool `release_advice`, which reads only.

## Coding-agent loop (Stage 9)

```
request_check -> runs saved tests -> { result, cause, failedStep, evidence: "ev-..." } -> read_evidence (steps | screen) -> the agent changes its code -> request_check
```

- **`apps/local/src/mcp.ts`**: `request_check` answers as structured content and as the same JSON in text, with codes and ids of our own only. `read_evidence` quotes the page between the marks of `fromWebsite()`.
- **`apps/local/src/evidence.ts`, `store.ts`**: one file per run in the project's folder, the newest 200 kept, no pictures, secrets already hidden by the engine.
- The runs reach the app through the inbox, like those of the command line. No tool writes the workspace. Proved by `e2e/local/agent-loop.spec.ts` with a scripted client. Rules: decisions 165 to 169.

## Change-aware testing (Stage 9)

```
diff text -> parseDiff -> placeOf(file): one page | does not run | unknown
saved tests -> testsAndPages (pages of the last passing run) -> selectTests -> { selected + reasons, skipped + reasons }
```

- **`packages/changes`** is pure and imports nothing. Unknown is the default: a file must earn "one page" by the layout of a known framework, and lose nothing to other files that the changed lines show.
- **`workspace/visited.ts`** records and compares pages. **Screens and words:** `apps/web/src/changes.ts`, `reports/change-words.ts`, the `affected` command and the MCP tool `affected_tests`.
- Measured by `npm run benchmark:changes` on `benchmark/changes/set-1.json`; an ordinary test run fails when the published numbers are not those of the rules. Rules: decisions 170 to 173.

## Strictness ledger (Stage 9)

- **`workspace/strictness.ts`**: `follow()` runs in `WorkspaceStore.commit()`, compares each test with `ledger.base` and writes to `ledger.log` (500 entries; an open drop is never trimmed). `acceptDrop()` is called by the page only.
- Passwords are hidden before a text enters the ledger, because it outlives the test.
- **Screens and words:** `apps/web/src/strict.ts` (Library and Report), `reports/strict-words.ts`, the "Strictness" sheet, `strictLines` in the short report. Rules: decisions 174 to 178.

## Must-reach situations (Stage 9)

- **`packages/situations`** is pure. `read.ts` turns a sentence into one condition (text, value or page) with the same reader as a test, and refuses a guess. `look.ts` has `lookFor(driver, situations)`: it wraps `capture()` and writes `evidence.situations`; `lookedIn()` sums up a run into `SavedRun.looked`; `stateOfSituation()` gives the answer.
- Both engines wrap their driver for ordinary runs only, so a personality, a broken network or a twin run does not count as "reached". The one method an engine adds for it (`valueNow`) is asked for in this package (`SituationSite`), so the core and the phone engines were not touched.
- **Screens and words:** `apps/web/src/situations.ts`, `reports/situation-words.ts`, the "Situations" sheet. Rules: decisions 179 to 183.

## Twin runs (Stage 9)

```
test -> FirstRun (remembers the page around each step and where its element stood)
     -> SecondRun on the other address (finds that place, takes the name there, does the step)
     -> comparePages() after every step -> a second round if anything differed -> report on the saved test
```

- **`packages/twins`** is pure. `match.ts` pairs two pages as trees by tag, code marks, order and numbers, never by words; `compare.ts` has the six differences; `address.ts` finds the other address; `try.ts` runs it with the ordinary `runTest`. The verdict rules are not touched.
- **The engines only read** (`TwinSite`: `twin`, `twinOf`, `otherPage`), with one reader for both, `runner-web/src/twin.ts`, which also measures what is cut and which side a text or box stands on. Secrets are dotted out as they are read.
- **Kept apart** like the personalities: `SavedTest.twins`, dropped when the steps change.
- **Screens and words:** `apps/web/src/twins.ts` on the shared Library box `trial.ts`, `reports/twin-words.ts`; the `twin` command and the MCP tool `compare_languages`. Measured by `npm run benchmark:twins` (`apps/web/src/twin-set/cases.ts`), in a real browser, because half of it is layout. Rules: decisions 184 to 189.

## Test model (`packages/core/src/model.ts`)

- `TestCase`: id, title, locale, app id, start path, the plain-language source, and `Step[]`.
- `Step`: `open`, `click`, `fill`, `expectVisible`, `expectHidden`, `expectValue`, `observe`, and nine steps only a phone knows (`DeviceStep`). Each keeps the clause it came from. Targets are named the way a user names them (`{ name: "Apply" }`), never by CSS selector.
- `Driver`: `reset(startPath)`, `perform(step)`, `capture()`. One interface for in-page, Playwright, Android and iOS. A step kind a platform cannot do must be reported as such, never skipped silently.
- `StepObservation` -> `StepRecord`: status (`ok`, `check-failed`, `not-found`, `error`), a machine-readable note, how the element was found (`ResolvedLocator`), timing, and `Evidence` (address, visible text, page snapshot).
- `Verdict`: result (`passed`, `failed`, `inconclusive`, `blocked`), the cause shown separately (`product-bug`, `test-problem`, `environment-problem`, `test-data-problem`), and for every expectation the recorded steps it cites.
- `AppProfile`: pages, their names in both languages, and macros written as plain-language sentences. Everything app-specific is here; the engine has no app knowledge.

## Verdict rules (`packages/core/src/runner.ts`)

1. Every check held and each cites recorded steps -> **passed**. A pass without cited evidence is impossible; the code downgrades it to inconclusive.
2. A test with no checks -> **inconclusive** (cause: test problem).
3. A check does not hold -> the attempt is re-run once from a clean state. Same outcome twice -> **failed** (cause: product bug). Different outcomes -> **inconclusive**, unless one attempt shows a driver error, which makes it **blocked** (cause: environment problem).
   When the first attempt sent data (an order, a new record), its steps are not done again. The failed check is looked at a second time on the same screen instead: not there twice -> **failed**, there the second time -> **inconclusive** (decision 213).
4. A step the platform cannot do -> **blocked** (`step-unsupported`), not tried again, never skipped.
   An element needed for an action is not found -> **blocked** (cause: test problem; the note says the element may truly be missing).
5. A checked label that is nowhere, with its value nowhere either -> a check that does not hold (rule 3). If the value could be there under another name -> **blocked** (`missing.ts`; the whole table is decision 65).
6. A check that does not hold after a control was replaced -> **inconclusive** until the user accepts the repair.
7. "Not visible" that holds on an empty page, an error page, or a sign-in page that came instead of the one that was opened -> **inconclusive** (`page-in-doubt`, decision 211).

What counts as visible is one rule (`packages/runner-web/src/seen.ts`, decision 210), and so is what counts as an answer to a press (`reaction.ts`, decision 212). Exported code carries both, and `e2e/local/on-screen.spec.ts` runs the same pages through the engine and through the exported code.

## Flow of one Lab run

text -> `language.understand` (per clause: understood, or a question with closest wordings) -> `buildTestCase` (only if every clause was understood) -> `core.runTest` with the in-page `DomDriver` on the demo app iframe (live events drive the Steps tab) -> `Verdict` with evidence -> `codegen.generatePlaywright` (only for a passing run, using the locators the run recorded).

In CI the Lab suite does exactly this through the real UI, saves the generated files, and a second suite runs them unchanged. Results and screenshots from that run are written to `cloud/results.json` and published with the site.

## How a sentence becomes a test (`packages/language`)

1. `text.ts` normalises Arabic and English (hamza, taa marbuta, digits, attached "و", light stems) and splits the sentence into clauses, with or without commas.
2. `vocab.ts` holds the general words (verbs, check words, fillers, number words) as concepts. `lexicon.ts` holds the app's own words, read from its explored map: buttons, fields, texts and labelled values, plus the project glossary.
3. `understand.ts` turns each clause into steps by matching its words to the real names. A match that is not exact is kept but marked; two equally good matches become a question with the options; an unknown word becomes a question about that word only.
4. The result is an `Understanding`: the parts that are ready, at most one question at a time, an optional assumption for a missing expected result, and flags for "needs one click" and "needs your judgement". `buildTestCase` only returns a test when every part is ready.

The same engine reads the macro sentences in an app profile, the scenario sentences, and the canonical sentence of every step (which is what makes plain-language edits round-trip).

## Explore, scenarios, sync, healing

- **Explore** (`packages/explorer`): breadth-first over pages, buttons, profile flows and sample inputs through the `Driver` interface. States are merged by their shape with numbers masked. It records transitions, labelled values, messages and findings (a broken flow, a raw error code, a console error). The same code runs in the Lab's frame and in jsdom.
- **Findings while exploring** come from general checks only (sums, percentages, counts, the chosen item, empty or made-up values, a repeated send, a press that tells nothing, state after a reload), from what the profile says about a flow, or from a comparison with a known-good map when the caller passes one. Each finding has a basis (`general`, `profile`, `known-good`), the steps to see it again and what the screen showed. The shared reading of figures lives in `packages/core/src/figures.ts`.
- **Scenarios** (`packages/scenarios`): rules over the profile and the map. Every scenario carries a sentence the engine understands, so it runs with one click.
- **Sync** (`packages/authoring/src/say.ts`, `packages/codegen/src/parse.ts`): steps to sentences, steps to code lines, and both back. Differences are computed with a longest-common-subsequence diff.
- **Healing** (`packages/runner-web/src/heal.ts`): a `Driver` wrapper that, when a click or field target is missing, looks at the real screen for the same control by meaning (`meaning.ts`), with the form just filled as evidence of place. When none is clearly the same it presses nothing and lists the candidates.
- **Workspace** (`packages/workspace/src/workspace.ts`): glossary, saved tests with their last run, issues and scenario decisions behind `KeyValueStore`.

## Benchmark (`apps/web/src/benchmark`)

The demo apps run in jsdom through the same in-page driver (`apps/web/src/testing`). `npm run benchmark` switches on each seeded bug and each harmless change through the app's address and writes `apps/web/public/quality/results.json`. The method is described in `docs/DEMO-APPS.md`.

## Offline intelligence and AI readiness

Understanding, exploring, scenario suggestions and healing are all rules over the app's real vocabulary. They never guess: anything unclear becomes a question, an assumption to confirm, or a request for the user's judgement. The interface labels this "rule-based engine, no AI".

`packages/provider-openrouter` completes that interface for OpenRouter and is equally switched off: nothing constructs it, it is tested only against a fake server on this computer, and `docs/LATER.md` lists the exact steps that would turn it on.

`packages/core/src/provider.ts` defines the model-provider interface (understanding, exploration, scenarios, failure analysis). It is switched off: `selectProvider` returns nothing unless a provider is enabled and has a key, and this release never asks for a key. It is exercised only by `ScriptedFakeModel`, which reports `isAI: false`. `redactRequest` removes secrets before a request could leave, and `validateModelSteps` rejects any step that names an element the page does not have, so text on a page cannot steer a run.

## Safety design

- **Hosts.** The hosted Lab can only drive same-origin demo apps (the browser enforces this). The local engine drives only the site the user named: a navigation to another host is stopped before it is sent, and a redirect that lands elsewhere is left at once with nothing read (`left-site`).
- **Read-only by default.** On a real site, a press that looks like buying, paying, sending, deleting, creating or signing out, or that tries to send a non-read request, is held until the user approves that step on screen (`needs-approval`). Approvals are per step, per test, in memory only.
- **Bot checks.** A captcha or human check stops the run (`bot-check`). Nothing tries to pass it; the browser does not hide what it is.
- **The local server** listens on 127.0.0.1 only, checks Host, Origin and Sec-Fetch-Site, requires a per-launch token on every API call, accepts JSON only and sends no CORS headers (`apps/local/src/guard.ts`, unit-tested).
- **Sign-in on a real site** happens in a visible window where the user types. The session is stored for that site only, on this computer, outside git, with a delete button.
- **Secrets.** In the Lab only the demo accounts are meant to be used. On a real site the user may type a value of their own; it is used for that run and never saved. What is typed into a password field is hidden in every text and picture of the evidence (`core/secrets.ts`, `runner-web/cover.ts`, `runner-playwright/picture.ts`; decisions 59 to 61). A secret scan runs in `npm run check`; GitHub secret scanning and push protection are enabled.
- **Page content is data.** Text read from a page is only ever compared, displayed as text, or quoted through an escaping function in generated code. It is never executed or interpreted as an instruction. Evidence snapshots have scripts and event handlers removed and are shown in an iframe with `sandbox=""`.
- **Generated code.** Every user or page string passes through `quoteJs`; a test proves a hostile title cannot break out of the string.
- **Site.** A Content-Security-Policy allows only same-origin scripts, frames and requests. There are no third-party requests.
- **No CAPTCHA bypass.** On a real site nothing is signed in, sent, bought or deleted unless the user approves that step.
- **CI.** Minimal permissions (read by default; Pages permissions only on the deploy job), timeouts, actions pinned to commit SHAs, built-in token only, dependency audit.
- **User control.** Nothing is activated, deleted or released by the product on its own; there is no activity log; runs, repairs, versions and the strictness ledger are recorded with the saved work.

## Adding a server later (not in this release)

- **Storage.** The site reads and writes through `KeyValueStore` (`packages/workspace/src/storage.ts`). A server adapter with the same interface replaces `BrowserStore`; export and import give a migration path.
- **Sign-in and teams.** Add an auth adapter in front of the storage adapter; project data already carries ids that can be scoped per workspace.
- **Remote browsers.** A server-side `Driver` (Playwright) implements the same interface the in-page driver does; the UI consumes the same run events.
- **Billing.** Outside the engine entirely; it would wrap the server API.

## Roadmap

The ten stages are in `docs/SPEC.md` section 11, the current state in `STATUS.md`, the record of each stage in `docs/HISTORY.md`.
