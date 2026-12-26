# Later: things that are switched off or out of this release

Nothing here is needed for the product to work today. Each item sits behind an interface so it can be added without a rewrite.

| Item | Why it is off | Where it plugs in |
|------|---------------|-------------------|
| Real AI models | The owner has no AI account; nothing asks for one | `ModelProvider` in `packages/core/src/provider.ts`, completed for OpenRouter in `packages/provider-openrouter` (Stage 2X, switched off, tested only against a fake server). See "Switching real AI on" below |
| Testing real sites from the hosted site | GitHub Pages serves static files only: no server and no remote browser | Works today from the local app on your own computer (Stage 2X, `docs/USER-GUIDE.md`). The CLI and the MCP server on the same engine are Stage 6 |
| Real mobile devices | Needs a device farm (paid) | `Driver` implementations for Android and iOS; an emulator is used for Android (Stage 4) and a simulator for iOS (Stage 5) |
| Testing the user's own Android or iOS app, and writing phone tests in the chat | It needs an emulator on the user's computer (for iOS a Mac) or a cloud run they start, and a map of the app for the language rules | `AndroidDriver` and `IosDriver` in `packages/runner-mobile` already take any app id; missing are a way to hand over an app, exploring through `survey()`, and healing |
| Two-finger gestures, permission questions, web pages inside an app | Not needed by the demo app, so not proven | New `DeviceStep` kinds in `packages/core/src/model.ts` and methods on `Phone` |
| Page checks on Android and iOS | Other tools and new phone rounds are needed | `packages/checks` judges what a new collector in `packages/runner-mobile` would hand it |
| Visual change on the public site | A page cannot take a true picture of itself | The local app has it |
| Push notifications on mobile | Needs signing and store accounts | Mobile driver |
| Sharing manual work between people, assigning a session to someone | There is no server and no sign-in; work is on one device and travels as an export file | The server database below |
| Server database, sign-in, teams, billing | Not in this release | `KeyValueStore` in `packages/workspace/src/storage.ts`; see "Adding a server later" in `docs/ARCHITECTURE.md` |
| A dedicated secret scanner in CI (for example gitleaks) | The built-in pattern scan plus GitHub secret scanning cover this release | `scripts/scan-secrets.mjs` and the CI workflow |
| Self-hosted fonts for Arabic | System fonts are used to keep the site free of third-party requests | `--font` in `apps/web/src/styles.css` |

## Switching real AI on (future; nothing below is done today)

Today: no AI is used anywhere, nothing asks for a key, and Settings shows one "coming later" card with no control. The pieces exist and are tested without any account:

- `packages/provider-openrouter`: `OpenRouterProvider` (implements `ModelProvider`), PKCE helpers, `RunBudget`, model names in `src/models.ts`. Tested only against `fake-server.ts` on this computer.
- `apps/local/src/vault.ts`: `WindowsVault`, which keeps a key in the Windows credential store. Nothing constructs it.

The model names and prices in `src/models.ts` were recorded by the adapter's author on 2026-12-24 from OpenRouter's public model list. They have not been checked since and no real request has ever been made, so treat them as unverified until step 1.

When the owner decides she wants it, and only then, these are the steps, in order:

1. **Check the facts again.** Open `https://openrouter.ai/api/v1/models` and confirm the two names in `packages/provider-openrouter/src/models.ts` still exist, still support structured answers, and what they cost. Correct that one file if not. No other file names a model.
2. **The owner creates her own OpenRouter account and adds credit herself.** Nobody else does this for her and no key is ever pasted into a chat, a file or the repository.
3. **Add the sign-in to the local server** (`apps/local/src/server.ts`): a route that makes a verifier and a state (`createVerifier`, `createState`), opens `authorizeUrl({ callbackUrl: 'http://127.0.0.1:<port>/api/ai/callback', challenge: await challengeFor(verifier), state, limitUsd, expiration })` in the user's browser, and a callback route that checks the state, calls `exchangeCode({ code, verifier })` and puts the answer straight into `new WindowsVault().set(key)`. The key goes nowhere else: not to the page, not to a log, not to disk.
4. **Build the provider per run**: `new OpenRouterProvider({ vault: new WindowsVault(), budget: new RunBudget(capUsd), secrets })` and hand it to `selectProvider` in `packages/core/src/provider.ts`. `capUsd` is the spending limit for one run; choose a small default (for example 0.25 USD) and show it. A run that reaches the cap continues with rules only.
5. **Replace the "coming later" card in Settings** (`apps/web/src/settings.ts`) with: a "Sign in to OpenRouter" button, the cap, the model in use, how much the last run spent, and a "Delete the key from this computer" button (`WindowsVault.delete()`).
6. **Label it.** Anything a model produced is marked "AI" in the interface; anything from rules keeps saying "rule-based". The engine still decides every verdict from evidence; a model's steps pass `validateModelSteps` first, and page text stays data.
7. **One real smoke test with the owner's own account**, started by her, with the smallest cap. Record the result in `STATUS.md`. Until that test has run, nothing may say that AI works.
8. Update the "Coming later" page (`LATER` in `apps/web/src/i18n.ts`), `STATUS.md` and this file.

