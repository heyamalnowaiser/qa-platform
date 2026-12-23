# STATUS

Live link: https://heyamalnowaiser.github.io/qa-platform/
Repository: https://github.com/heyamalnowaiser/qa-platform
Last updated: 2026-12-23 (Stage 2 built; two benchmark targets missed, see below)

## Owner's decision (2026-12-23): Stage 2 is NOT accepted yet

The next session finishes Stage 2 only. It must not start Stage 3 and must not write any held-out tests. It works alone (no technical questions, tokens or permissions asked of the owner) and uses only the `heyamalnowaiser` account. Four fixes, in this order:

1. **Everyday language** (live check: 9 of 25 new sentences failed; target 95% handled correctly). Fix the causes as general rules, never as special cases: requests opening with "can you check" / "ابي اتأكد", "without" / "بدون", "after" / "بعد", question forms with the condition at the end, blank fields, logging out, and "خطأ" matching unrelated text. Hard rule: if the only thing understood is "see what happens", never run; ask one short question. Then write 60 NEW sentences (30 Saudi Arabic, 30 English, both demo apps) before testing any, run them once and report that first score unchanged. Below 95%: fix the causes and write another new 60. A set that was fixed against is never used for the score again. Report separately: understood fully, asked a sensible question, failed, misread but ran (must be 0).
2. **Exploring** (20% of seeded bugs; target 70%). General checks: sums and quantities that do not add up, repeated actions, the wrong item changed or removed, missing confirmation or error message, empty or invalid input accepted, access without login, state lost after reload. Compare with a known-good map only when one legitimately exists, and say so in the finding. Every finding needs evidence and replay steps. Report false alarms on the healthy apps too.
3. **Scenario suggestions** (25% coverage; target 90%). General rules for valid and invalid coupons with sums checked, removing an item, repeating an action, letter case and spacing, logging out, empty forms and permissions. Fix the awkward Arabic number wording ("أضف 1 منتجات").
4. **Checks that run too early.** Not by raising the number: if a value was already true before the action, a pass must be confirmed again after the page has settled; if that cannot be shown, the verdict is inconclusive. Same rule in the Lab and in generated code, with regression tests for reactions delayed by 500 ms, 1 s and 3 s.

No cheating: never hard-code bug IDs, demo app names, exact texts or the reference list into the engine; do not lower a target, edit the seeded bugs or change the reference list. A target that cannot be reached honestly is published as it is, with the reason. Keep every target that is met today. Then run the full benchmark and all checks, publish, verify on the live link (Arabic and English, desktop and phone), and update this file and the Quality page.

## Stages

| # | Stage | State |
|---|-------|-------|
| 1 | Foundation and first live link | DONE and ACCEPTED by the owner (2026-12-23) |
| 2 | Web testing core | BUILT and published; waiting for the owner to accept. Two targets missed (exploring, scenario coverage) |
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

## Stage 2: what exists

- **Language (R1).** `packages/language` was rewritten. It reads the app's real buttons, fields, texts and labelled values from an explored map, so quotes are optional and synonyms, spelling variants, missing hamza, attached "و", Arabic digits and word order are handled. It shows what it understood, asks one short question about one unclear part, proposes a labelled assumption when no expected result was stated, offers scenarios for a broad goal and asks for the user's judgement on a vague check. 186 development sentences in `apps/web/src/corpus/dev-sentences.ts`.
- **Parity (R2).** One waiting rule for the Lab and for generated code (decision 16), with a regression suite: `e2e/lab/parity.spec.ts` plus `scripts/check-parity.mjs` run the Lab's own code for 12 cases (late messages included) and fail on any different verdict.
- **2A.** Project glossary (idea A8), test library with save, run all, export, import, reset, and the Home summary.
- **2B.** Explore in the Lab (with stop) and scenario suggestions with accept, edit, reject, run.
- **2C.** Editable code with two-way sync shown as a difference first, issues, replay, healing as a proposal.
- **2D.** A second demo app (Mawid clinic), 40 seeded bugs, 40 correct behaviours, 10 harmless changes, `npm run benchmark`, and the Quality page.
- **Model-provider interface** with a scripted fake model, switched off (`packages/core/src/provider.ts`).

## Left over from Stage 2 (exactly what is not done)

- **New everyday sentences still fail too often**: 9 of 25 on the live link (listed under "Live check before the Stage 2 report"). Two of them ran a wrong reading instead of asking.
- **Exploring finds few seeded bugs by itself** (target 70%, see the table). The explorer reports broken flows, raw error codes and console errors. It does not yet compare what it sees with a known-good map, and it has no rules for wrong sums, missing confirmations or permissions.
- **Scenario suggestions cover few of the reference behaviours** (target 90%, see the table). The rules do not yet suggest: applying a valid coupon and checking the sums, removing an item, repeating an action, letter-case and spacing variants, logging out, or an empty form.
- Scenario sentences use a number where Arabic wants a word form ("أضف 1 منتجات"). They are understood and run, but read awkwardly.
- The Lab's sample chips and the development sentences are about the shop; the clinic has 8 examples and its 20 benchmark behaviours.
- Accessibility has been built in (roles, focus, contrast by design) but not audited with a tool; the audit is Stage 10.

## Known problems

- **A check can run before the app has reacted.** After a click the engine waits up to 250 ms for the page to start changing. In the first two full benchmark runs the jsdom harness used a 30 ms wait; on a busy machine the shop had not yet applied the coupon when "the subtotal is 105 SAR" was checked, so seeded bug B17 passed unseen in Arabic (2.5% of bugs wrongly passed). Run alone it was caught every time. The harness now uses the Lab's 250 ms and the whole benchmark was run a third time; the published numbers are from that one full run. The risk itself remains for any app that reacts later than 250 ms without changing the page first: a value check that is already true before the reaction can pass too early. Stage 3's held-out run will show whether it matters; a stronger rule (wait for the app's own busy signal) belongs to Stage 6's local engine.
- `npm run check` now explores both demo apps to prove the committed maps are real, which takes a few minutes.
- The in-page accessible-name logic is simplified; it matches Playwright on the demo apps (proven by the generated and parity suites) but is not a full implementation.
- Playwright logs one "Blocked script execution in about:srcdoc" console message when it probes the sandboxed evidence frame. A normal browser does not (checked by hand). The Lab suite ignores exactly that message and nothing else.
- Review sites (G2, Capterra, TrustRadius) blocked automated reading, so some competitor complaints in `docs/RESEARCH.md` are marked "not verified".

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
| Seeded bugs found by exploring alone (all 40 in the sample) | at least 70% | 20% | 40 | **MISSED** |
| Reference behaviours covered by suggested scenarios | at least 90% | 25% | 40 | **MISSED** |
| Seeded bugs caught by suggested scenarios alone | none set | 35% | 40 | no target |
| Lab and generated code gave the same verdict | exactly 100% | measured in every cloud run (12 cases x phone and desktop) | 24 | see the Quality page |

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
| 2B explore, scenarios | done, **two targets missed** | better exploring rules and more scenario rules (see "Left over from Stage 2") |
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
