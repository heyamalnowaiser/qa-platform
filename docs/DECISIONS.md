# Decisions

Short records of technical choices and their reasons. Newest last.

1. **Project folder.** The folder the owner opened already held unrelated personal files, so the project lives in a new `qa-platform/` subfolder. Reason: a public repo must never be able to pick up those files.
2. **npm workspaces, no build step for packages.** Packages export their TypeScript source; Vite, Vitest and tsc read it directly. Reason: fewer moving parts and fewer dependencies.
3. **No UI framework.** The site is plain TypeScript with a small DOM helper. Reason: small bundle, no third-party runtime code on the page, and text can only enter the DOM as text.
4. **Custom boundary and secret checks** (`scripts/`). Reason: two short scripts do the job without adding dependencies; GitHub secret scanning is also enabled on the repo.
5. **The in-page runner finds elements by meaning** (role, accessible name, label, visible text) and records how it found them; code generation reuses those records. Reason: generated Playwright code uses the same stable, user-facing locators, and the generated suite in CI proves the two agree.
6. **Code is generated only from a passing run.** Reason: spec principle 5 and feature 4; a failing run has no trustworthy locators for the steps it never reached.
7. **The parser never guesses.** Vague checks such as "the error is clear" are rejected with the closest supported wording. Reason: spec section 4; a rule engine cannot judge "clear", and pretending would be a silent misread.
8. **Macros are plain-language sentences in the app profile.** "Log in" expands to sentences the same parser reads. Reason: transparent, app-specific knowledge stays in configuration, and it works in both languages.
9. **Evidence in the browser is a script-free page snapshot** shown in a fully sandboxed frame. Reason: a static site cannot take real screenshots of another frame; screenshots come from cloud runs. Password fields are masked in the snapshot and in notes.
10. **CI publishes only when everything is green**, and the published results come from that same run. Reason: the live site must keep working and must never show invented results.
11. **First commit goes straight to `main`** (an empty repo has nothing to open a pull request against). Later stages use a branch and a pull request, merged only when green.
12. **System fonts only.** Reason: no third-party requests from the site; revisit with self-hosted Arabic fonts if the owner wants a stronger visual identity.
