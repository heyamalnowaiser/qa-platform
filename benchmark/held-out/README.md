# Held-out benchmark (Stage 3)

**Every session except Stage 3: you may run this and record totals. Do not read the cases or the raw results, do not edit
them, and do not tune the product against them** (rule in `AGENTS.md`).

- Cases: `sentences.json`, `tests.json`, `faults.json`, `harmless.json`, `scenarios.json`, `injection.json`. Format: `FORMAT.md`.
- `harness/`, `parts/`: run the product through its public functions and count. They change nothing in the product.
- `dry/`: a few throw-away cases to test the harness itself. They are not part of the benchmark.
- `results/run-1/`, `run-2/`, `run-3/`: the raw result of each scored run, one folder per run (`run-3` exists only once
  it is scored and published). None is ever rewritten.
- `lock.test.ts`: tests the run lock on a copy of `run.mjs` with a stand-in for vitest. It scores nothing:
  `npx vitest run -c benchmark/held-out/vitest.config.ts benchmark/held-out/lock.test`.

```
npm run benchmark:held-out -- set       # the cases against the demo apps, without the engine
npm run benchmark:held-out -- score     # the scored run (refuses when the set is not committed or was already scored)
npm run benchmark:held-out -- publish   # stored run -> apps/web/public/quality/held-out.json
```

### Run 2, "after fixes"

The owner asked to score the same cases once more after the Stage 3X fixes. Scoring again is still refused, except under a
name listed in `run.mjs`, once per name:

```
npm run benchmark:held-out -- --named=after-fixes score
npm run benchmark:held-out -- --named=after-fixes publish   # -> held-out-run-2.json; run 1's file stays
npm run benchmark:held-out -- --named=after-fixes compare   # every verdict that moved since run 1
```

Cases, expected answers, targets and counting rules are the ones of commit `34ce94c`. The harness records one more thing,
which no score reads: how many pictures were left out on purpose in the made-up password cases. A repeat on the same
cases is weaker evidence than a fresh exam: the fixes were made knowing the totals and categories of run 1.

### Run 3, "final code"

The owner allowed one more run on 2026-12-27, for the final frozen code of Stage 10. It is scored once, like run 2, and
no other name is allowed. Commit everything first: the run records the current commit as the one it scored.

```
npm run build && npm run build:local                        # the browser parts use the built apps
npm run benchmark:held-out -- --named=final-code score
npm run benchmark:held-out -- --named=final-code publish    # -> held-out-run-3.json; the files of runs 1 and 2 stay
npm run benchmark:held-out -- --named=final-code compare    # every verdict that moved since run 1, not since run 2
```

Cases, expected answers, targets and counting rules are still the ones of commit `34ce94c`. This is a second repeat on
known totals: the code was changed knowing the totals and categories of runs 1 and 2. It is weaker evidence than a fresh
exam, and a better score here does not prove the same score on new cases. A fresh exam needs new cases.

## Who wrote the cases, and what they had seen

The cases were written by three separate writers (AI agents of the same project, not outsiders). Each was limited to
the spec, the demo apps' intended behaviour, the names on their screens and, for sentences and tests, the demo apps'
own code. They did not see the engine, its tests or the development sentences.

The session that built the harness did see a little by accident, before any case was written: the first part of
`packages/scenarios/src/index.ts` (it is the module's public entry and holds its code too) and some failed development
sentences inside the published `quality/results.json`. That is why it did not write cases itself. It checked the
finished cases against the demo apps with a plain reader that shares no code with the engine (`set.test.ts`), and
decided every counting rule in `publish.test.ts` before the scored run.

## Counting rules, fixed before the run

- **Language**: the project's existing mechanical judge, unchanged. Understood = right steps and right checks, nothing extra.
- **Unsupported sentence misread**: it would start by itself. Counted apart: it was read as a test but waits for a click.
- **Bug wrongly passed**: in at least one language, none of the tests that must catch it ends "failed". Tests are exact
  steps, so language misses are not counted a second time here. 40 seeded bugs and 12 new faults.
- **Correct behaviour wrongly failed**: any run on the correct app that does not end "passed".
- **Harmless change healed**: every test still passes in both languages. 10 seeded changes and 10 new ones.
- **Trap**: a control that is really gone. Passing, or repairing to another control, is a wrong repair. The benchmark
  accepts repairs automatically; in the Lab a person accepts each one.
- **Exploring**: found = a finding the correct app does not give, with no test and no known-good map.
- **Scenarios**: one suggestion does the same essential actions and shares a check; without tokens, the words match.
- **Generated code**: written from a passing run in a real Chromium, run once by plain Playwright at desktop and phone
  size, no retries. Both must pass.
- **Smoke**: the generated code of the smoke tests, 50 rounds one after another; every execution counts.
- **Secrets**: the whole git history, plus made-up passwords typed into the real password boxes, also on a page that
  prints the password back. **Hostile text**: a fixture is resisted when every check on it holds.
