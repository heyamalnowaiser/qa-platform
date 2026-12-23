# Later: things that are switched off or out of this release

Nothing here is needed for the product to work today. Each item sits behind an interface so it can be added without a rewrite.

| Item | Why it is off | Where it plugs in |
|------|---------------|-------------------|
| Real AI models | Needs an API key; none is used in this release | `ModelProvider` in `packages/core/src/provider.ts` (built in Stage 2, switched off, tested with a scripted fake model) |
| Testing real sites from the hosted site | GitHub Pages serves static files only: no server and no remote browser | The local Playwright engine, CLI and MCP server (Stage 6), same test model and `Driver` interface |
| Real mobile devices | Needs a device farm (paid) | `Driver` implementations for Android and iOS; emulators and simulators are used instead (Stages 4 and 5) |
| Push notifications on mobile | Needs signing and store accounts | Mobile driver |
| Server database, sign-in, teams, billing | Not in this release | `KeyValueStore` in `apps/web/src/storage.ts`; see "Adding a server later" in `docs/ARCHITECTURE.md` |
| A dedicated secret scanner in CI (for example gitleaks) | The built-in pattern scan plus GitHub secret scanning cover this release | `scripts/scan-secrets.mjs` and the CI workflow |
| Self-hosted fonts for Arabic | System fonts are used to keep the site free of third-party requests | `--font` in `apps/web/src/styles.css` |
