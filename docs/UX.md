# UX direction

**Idea: a lab notebook, not a dashboard.** Calm paper-and-ink surfaces, one accent (deep teal), one warm mark (saffron) used only to point at what the tester is touching. Verdicts look like a tester's stamp. No charts for decoration, no card grid.

- **Chat-first workspace.** Conversation on one side, the live app on the other, with tabs under it: Scenarios, Steps, Code, Evidence, Issues.
- **First 60 seconds.** The first thing the assistant shows is example chips. One click runs a real test on the demo shop; no sign-up, nothing to configure.
- **Evidence is one click away.** Every expectation in a verdict has "evidence: step N" links that open the recorded snapshot.
- **Honesty in the interface.** A fixed note says the lab tests demo apps only. The engine says "rule-based, no AI". Unbuilt parts live on one "Coming later" page; there are no dead buttons.
- **Result and cause are separate.** The stamp is the result (passed, failed, inconclusive, blocked); the likely cause is its own line.
- **Arabic and English as equals.** Full RTL layout using logical CSS properties; code and addresses stay left-to-right; mixed text uses `dir="auto"`.
- **Accessibility.** Keyboard reachable everywhere, visible focus, a skip link, a title for every page, real tab semantics with arrow keys, live regions for run progress, WCAG 2.2 AA contrast in both themes (checked by machine in `e2e/lab/a11y.spec.ts`; nobody has used a screen reader yet), reduced-motion respected, 40 px minimum targets for main actions.
- **States.** Empty (each tab explains what will appear), running (live step status and a ring on the element in use), not understood (nothing runs; closest wordings offered), error and partial (blocked or inconclusive verdicts explain what was and was not evaluated), loading and empty states on Cloud runs.
- **Brand.** Name, logo and colours live in `apps/web/src/brand.ts` only.
