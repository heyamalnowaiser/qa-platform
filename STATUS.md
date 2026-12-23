# STATUS

Live link: https://heyamalnowaiser.github.io/qa-platform/
Repository: https://github.com/heyamalnowaiser/qa-platform
Last updated: 2026-12-23 (end of Stage 1)

## Stages

| # | Stage | State |
|---|-------|-------|
| 1 | Foundation and first live link | DONE (2026-12-23) |
| 2 | Web testing core | NEXT |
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

- New ideas chosen for Stage 9: none yet. Top 3 recommended in `docs/IDEAS.md`: Suite strictness ledger, Must-reach situations, Open benchmark kit.

## Reported by the owner

- Nothing yet.

## Where things are

- The project folder is `qa-platform/` inside the folder the owner opened. The owner's other files next to it are unrelated and must not be touched.
