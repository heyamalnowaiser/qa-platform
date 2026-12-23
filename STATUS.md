# STATUS

Live link: https://heyamalnowaiser.github.io/qa-platform/
Repository: https://github.com/heyamalnowaiser/qa-platform
Last updated: 2026-12-23 (Stage 2 in progress)

## Stages

| # | Stage | State |
|---|-------|-------|
| 1 | Foundation and first live link | DONE and ACCEPTED by the owner (2026-12-23) |
| 2 | Web testing core | IN PROGRESS (see "Stage 2 order" below) |
| 3 | Held-out benchmark only | not started |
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

## Left over from Stage 1 (pick up in Stage 2)

- Home summary (what is broken, what needs me, can we release): not built; listed on Coming later.
- Saving work in the browser with export, import and reset: only the storage interface and language/theme preferences exist.
- Model-provider interface with a scripted fake model: not built yet. The offline parser is the only "understanding" path today.
- Code view is read-only (view, copy, download). Editing and two-way sync are Stage 2.
- Only 3 seeded bugs exist in the demo shop; the benchmark (40 bugs, 40 correct behaviours, 10 harmless changes) starts in Stage 2.
- Accessibility has been built in (roles, focus, contrast by design) but not audited with a tool; the audit is Stage 10 and an automated check should be added in Stage 6 with the other check types.

## Known problems

- "Not visible" checks wait 0.4 s in the Lab before trusting absence; the generated Playwright line does not wait. A very late message could pass in generated code. Revisit in Stage 2.
- The in-page accessible-name logic is simplified; it matches Playwright on the demo shop (proven by the generated suite) but is not a full implementation.
- Playwright logs one "Blocked script execution in about:srcdoc" console message when it probes the sandboxed evidence frame. A normal browser does not (checked by hand). The Lab suite ignores exactly that message and nothing else.
- Review sites (G2, Capterra, TrustRadius) blocked automated reading, so some competitor complaints in `docs/RESEARCH.md` are marked "not verified".

## Benchmark targets (SPEC section 10)

No benchmark numbers exist yet. Nothing is claimed.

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
| R1 language fix | in progress | everything |
| R2 late-message parity | not started | everything |
| 2A glossary, library, Home | not started | everything |
| 2B explore, scenarios | not started | everything |
| 2C code sync, issues, replay, healing | not started | everything |
| 2D visible benchmark | not started | everything |

## Where things are

- The project folder is `qa-platform/` inside the folder the owner opened. The owner's other files next to it are unrelated and must not be touched.
