# QA Platform: instructions for every AI agent

When the user writes 'كمل' or 'continue', read docs/SPEC.md, STATUS.md and AGENTS.md, then do the next unfinished stage only, then stop and report.

## Session routine

1. Read `docs/SPEC.md` (the full build order; never edit it), `STATUS.md` and this file.
2. First fix anything the owner reported as broken (listed in `STATUS.md` under "Reported by the owner").
3. Do the next unfinished stage only. If it is too big, finish a complete part, record exactly what is left in `STATUS.md`, and tell the owner to write "كمل" again.
4. Before every merge: `npm run check` and `npm run e2e` must be green.
5. After publishing: confirm the workflow run is green, including the `live` job that tests the real link in Arabic and English, on phone and desktop sizes, with no console errors.
6. Update `STATUS.md`, then report to the owner in the format of SPEC section 13.

## Working with the owner

- The owner is not involved in anything technical. Never ask them to choose tools, run commands, review code or fix errors. Decide, record the reason in `docs/DECISIONS.md`, continue.
- Never ask for tokens, keys, passwords, paid services or new accounts. Anything that would need one goes behind an adapter, stays off, and is listed in `docs/LATER.md`.
- Spend no money.
- Talk to the owner in simple Saudi Arabic: result first, short, no technical terms. Code, commits and docs are in English.

## GitHub rules (strict)

- Use ONLY the personal account `heyamalnowaiser`. Set `GH_CONFIG_DIR=C:/Users/HEAMA/.gh-personal` for every `gh` command and every git command that contacts GitHub. This repo's local git config already uses `gh auth git-credential` as its only credential helper.
- The computer's default GitHub login is a different account. Never use it, change it or sign out of it.
- Before the first push of every session, and whenever auth changes, run `gh api user --jq .login` and confirm it prints exactly `heyamalnowaiser`. If not, do not push.
- Never print, copy or store a token. Never change global git settings. The commit identity is set in this repo only.
- No force-push. No deleting repos. Never touch the owner's other repos.
- The repo is public: no secrets, private personal data, work data or employer names in code, commits, screenshots or evidence.

## Clean-room rule

Do not open, copy or reuse code, prompts, data or branding from any other project on this computer. This project folder sits inside a personal folder that holds unrelated files: never read, move or commit anything outside `qa-platform/`.

## Held-out benchmark rule (SPEC section 10)

The held-out part of the benchmark is written only in Stage 3, in its own folder (`benchmark/held-out/`), based on the spec and the demo apps' intended behaviour, not on how the engine detects bugs. The Stage 3 session must not change or tune the engine. All other sessions may run it and record the totals, but must never read it, edit it or tune against it. Every scored run needs a name the owner allowed, and each name is scored once (decisions 66 and 206). **All allowed runs are used.** Another score needs the owner's yes, and to be fresh evidence it needs new cases.

## Honesty rules

- Never claim something works unless you ran it and saw the result.
- Never show invented results as real. Never label rule-based output as AI.
- Never lower a target, edit the benchmark or skip a test to look green. A missed target is reported as missed.
- A feature that is not connected appears only on the "Coming later" page (`LATER` in `apps/web/src/i18n.ts`), never as a dead button.

## Engineering rules

- Strict TypeScript. Module boundaries are enforced by `scripts/check-boundaries.mjs`; add a module only when its stage needs it and register it there.
- The local app (Stage 2X) is the only thing allowed to write outside this folder, and only in two places the owner asked for: its data folder `%USERPROFILE%\.qa-platform-local` and one desktop shortcut made by `npm run desktop-icon`. Tests and trials use their own folder through `QA_LOCAL_HOME`, never the owner's real one. Real websites are only opened read-only, and only ones the owner named or asked to be chosen for a proof.
- Test-first for core logic. Everything app-specific is configuration (`apps/web/src/profiles/`), never engine code.
- One shared test model (`packages/core/src/model.ts`) and one `Driver` interface for every platform.
- Define each function once and reuse it in the UI, CLI and MCP.
- Workflows: minimal permissions, timeouts, actions pinned to a commit SHA, no schedules unless needed.
- Seeded demo bugs are listed in `docs/DEMO-APPS.md`; they are intentional. Do not "fix" them.
