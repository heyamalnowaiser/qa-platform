# QA Platform

A chat-first QA teammate for web and mobile. Describe a test in plain Arabic or English, watch it run live, get a verdict that cites its evidence, and take away Playwright code. No sign-up and no AI key.

**Live:** https://heyamalnowaiser.github.io/qa-platform/

## What works today (Stage 1 of 10)

- A live lab in the browser: a rule-based Arabic/English parser, a real in-page runner on a demo shop with seeded bugs, step-by-step evidence, and verdicts (passed, failed, inconclusive, blocked) with the likely cause shown separately.
- Playwright TypeScript generated from a passing run, with role and label locators.
- Cloud runs: GitHub Actions drives the Lab, runs the code the Lab generated, and publishes the real results, screenshots, run date and commit to the site.

What does not exist yet is listed on the site's "Coming later" page and in `STATUS.md`. The live lab tests the demo apps only; real sites will be tested from a computer in a later stage.

## Run it locally

```
npm ci
npm run check      # types, lint, boundaries, secret scan, unit tests, build
npx playwright install chromium
npm run e2e        # drives the Lab, then runs the code it generated
npm run dev        # http://localhost:5173/qa-platform/
```

## Documents

- `docs/SPEC.md`: the full build order.
- `STATUS.md`: the ten stages and where things stand.
- `docs/ARCHITECTURE.md`: modules, test model, verdict rules, safety design.
- `docs/USER-GUIDE.md`, `docs/UX.md`, `docs/DEMO-APPS.md`, `docs/DECISIONS.md`, `docs/LATER.md`.
- `docs/RESEARCH.md` and `docs/IDEAS.md`: competitor research and new ideas.

## Honesty

Rule-based output is never labelled as AI. Results on the site come from real runs. Benchmarks, when published, will be built by this same project and are not an independent audit.

## License

MIT
