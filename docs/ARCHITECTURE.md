# Architecture

## Shape

A strict TypeScript monorepo (npm workspaces). A module is created only when its stage needs it.

```
packages/core        test model, Driver interface, runner, verdict rules, value pattern,
                     model-provider interface (off)                        (imports nothing)
packages/language    Arabic/English rule-based understanding               (imports core)
packages/runner-web  in-page Driver for a same-origin page, healing        (imports core)
packages/codegen     Playwright TypeScript generator and reader            (imports core)
packages/explorer    walks an app through a Driver and draws its map       (imports core, language)
packages/scenarios   scenario suggestions from a profile and a map         (imports core, language)
apps/web             the site: Lab, Home, Library, Quality, demo apps      (imports all six)
e2e                  Playwright suites: drive the Lab, run its generated code, check parity
scripts              boundary check, secret scan, cloud-results builder, parity check
```

Planned modules, added in their stage: `evidence`, `reports`, `runner-playwright` (local engine), `runner-mobile`, `cli`, `mcp`.

`scripts/check-boundaries.mjs` enforces the import rules above and keeps `core`, `language` and `codegen` free of browser and Node APIs, so the same code runs in the site, the CLI and the MCP server.

## Test model (`packages/core/src/model.ts`)

- `TestCase`: id, title, locale, app id, start path, the plain-language source, and `Step[]`.
- `Step`: `open`, `click`, `fill`, `expectVisible`, `expectHidden`. Each keeps the clause it came from. Targets are named the way a user names them (`{ name: "Apply" }`), never by CSS selector.
- `Driver`: `reset(startPath)`, `perform(step)`, `capture()`. One interface for in-page, Playwright, Android and iOS. A step kind a platform cannot do must be reported as such, never skipped silently.
- `StepObservation` -> `StepRecord`: status (`ok`, `check-failed`, `not-found`, `error`), a machine-readable note, how the element was found (`ResolvedLocator`), timing, and `Evidence` (address, visible text, page snapshot).
- `Verdict`: result (`passed`, `failed`, `inconclusive`, `blocked`), the cause shown separately (`product-bug`, `test-problem`, `environment-problem`, `test-data-problem`), and for every expectation the recorded steps it cites.
- `AppProfile`: pages, their names in both languages, and macros written as plain-language sentences. Everything app-specific is here; the engine has no app knowledge.

## Verdict rules (`packages/core/src/runner.ts`)

1. Every check held and each cites recorded steps -> **passed**. A pass without cited evidence is impossible; the code downgrades it to inconclusive.
2. A test with no checks -> **inconclusive** (cause: test problem).
3. A check does not hold -> the attempt is re-run once from a clean state. Same outcome twice -> **failed** (cause: product bug). Different outcomes -> **inconclusive**, unless one attempt shows a driver error, which makes it **blocked** (cause: environment problem).
4. An element needed for an action is not found -> **blocked** (cause: test problem; the note says the element may truly be missing).

## Flow of one Lab run

text -> `language.parse` (per clause: understood, or not understood with closest wordings) -> `buildTestCase` (only if every clause was understood) -> `core.runTest` with the in-page `DomDriver` on the demo app iframe (live events drive the Steps tab) -> `Verdict` with evidence -> `codegen.generatePlaywright` (only for a passing run, using the locators the run recorded).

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
- **Sync** (`apps/web/src/sync.ts`, `packages/codegen/src/parse.ts`): steps to sentences, steps to code lines, and both back. Differences are computed with a longest-common-subsequence diff.
- **Healing** (`packages/runner-web/src/heal.ts`): a `Driver` wrapper that, when a click or field target is missing, looks at the real screen for a clearly similar name or for the submit button of the field just filled.
- **Workspace** (`apps/web/src/workspace.ts`): glossary, saved tests with their last run, issues and scenario decisions behind `KeyValueStore`.

## Benchmark (`apps/web/src/benchmark`)

The demo apps run in jsdom through the same in-page driver (`apps/web/src/testing`). `npm run benchmark` switches on each seeded bug and each harmless change through the app's address and writes `apps/web/public/quality/results.json`. The method is described in `docs/DEMO-APPS.md`.

## Offline intelligence and AI readiness

Understanding, exploring, scenario suggestions and healing are all rules over the app's real vocabulary. They never guess: anything unclear becomes a question, an assumption to confirm, or a request for the user's judgement. The interface labels this "rule-based engine, no AI".

`packages/core/src/provider.ts` defines the model-provider interface (understanding, exploration, scenarios, failure analysis). It is switched off: `selectProvider` returns nothing unless a provider is enabled and has a key, and this release never asks for a key. It is exercised only by `ScriptedFakeModel`, which reports `isAI: false`. `redactRequest` removes secrets before a request could leave, and `validateModelSteps` rejects any step that names an element the page does not have, so text on a page cannot steer a run.

## Safety design

- **Hosts.** The hosted Lab can only drive same-origin demo apps (the browser enforces this). The local engine (Stage 6) will take an explicit allow-list of hosts and enforce it itself, including redirects, and will be read-only for real sites by default.
- **Secrets.** Only demo accounts made for the demo apps are accepted. Password fields are masked in notes and snapshots. A secret scan runs in `npm run check`; GitHub secret scanning and push protection are enabled.
- **Page content is data.** Text read from a page is only ever compared, displayed as text, or quoted through an escaping function in generated code. It is never executed or interpreted as an instruction. Evidence snapshots have scripts and event handlers removed and are shown in an iframe with `sandbox=""`.
- **Generated code.** Every user or page string passes through `quoteJs`; a test proves a hostile title cannot break out of the string.
- **Site.** A Content-Security-Policy allows only same-origin scripts, frames and requests. There are no third-party requests.
- **No CAPTCHA bypass**, no credential entry on real sites, no destructive actions.
- **CI.** Minimal permissions (read by default; Pages permissions only on the deploy job), timeouts, actions pinned to commit SHAs, built-in token only, dependency audit.
- **User control.** Nothing is activated, deleted or released by the product on its own; an activity log is planned with the test library in Stage 2.

## Adding a server later (not in this release)

- **Storage.** The site reads and writes through `KeyValueStore` (`apps/web/src/storage.ts`). A server adapter with the same interface replaces `BrowserStore`; export and import give a migration path.
- **Sign-in and teams.** Add an auth adapter in front of the storage adapter; project data already carries ids that can be scoped per workspace.
- **Remote browsers.** A server-side `Driver` (Playwright) implements the same interface the in-page driver does; the UI consumes the same run events.
- **Billing.** Outside the engine entirely; it would wrap the server API.

## Roadmap

The ten stages in `docs/SPEC.md` section 11; current state in `STATUS.md`.
