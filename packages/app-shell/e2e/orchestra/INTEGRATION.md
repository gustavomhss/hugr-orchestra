# Integrated Orchestra verification

Run from `packages/app-shell`, holding the shared machine E2E lock when applicable:

```sh
PLAYWRIGHT_PORT=5030 bunx playwright test --config e2e/orchestra/integration.config.ts
```

This builds the production frontend with explicit mocked API binding
`http://127.0.0.1:4096` and previews it on an independent port. Preview environment
variables cannot alter a previously built bundle's API binding. The suite includes
the existing regression, smoke and user-story specs as well as Orchestra features;
performance workloads retain their separate runner.

Three `@development-only` cases operate the real DebugBar direction override to
exercise English with forced RTL. DebugBar is intentionally absent from production.
The normal `playwright.config.ts` runner, used by CI, executes all three; the
production runner executes English LTR and actual Arabic RTL with provider/portal
alignment, keyboard and focus checks, and asserts that no DebugBar direction
control ships. Neither changing only `html.dir` nor adding a debug button to a
production bundle substitutes for those proofs.

Twelve `@source-fixture` cases in `theme-first-paint.spec.ts` and
`startup-branding.spec.ts` import unbundled fixture or renderer modules through
Vite. Run them on the development server; they do not exist in production assets.
All fifteen development/source cases remain in the default CI runner:

```sh
PLAYWRIGHT_PORT=5031 bunx playwright test --grep '@development-only|@source-fixture'
```

The native-frame spec and `governance-lifetime.spec.ts` start isolated component
servers on loopback with an OS-assigned port and run alongside production
verification. Governance keeps the real `DialogProvider`, dialog components and
CSS: its four lifetime scenarios run in both motion preferences, check HTTP and
renderer errors, and retain their assertions about stale owners, hidden roots,
stacked overlays and Escape. The `@component-fixture` tag identifies these eight
source-component executions; they do not exercise the app's production bundle.
The server and temporary Vite cache are cleaned up even when a case fails, and
the fixture entry is never added to the production build.

The supported focused Linux request is:

```sh
bun run test:ci app e2e/orchestra/governance-lifetime.spec.ts \
  --runner playwright --config e2e/playwright.production.config.ts --os linux
```

This uses the existing validated Playwright transport. A successful run qualifies
the real source components under Chromium, not the app bundle, packaged Electron
or OS hit zones. Recorded screenshots and benchmark receipts must name their
tested source/bundle.

## Visual acceptance pack

`e2e/orchestra-screenshots` captures a screenshot matrix for owner review. It is not a
gate: its `.visual.ts` file is outside the default and integration runners. Run it from
`packages/app-shell` with an output directory outside the repository:

```sh
ORCHESTRA_VISUAL_OUT=/tmp/orchestra-visual-pack PLAYWRIGHT_PORT=5121 \
  bunx playwright test --config e2e/orchestra-screenshots/playwright.config.ts
```

It builds and previews the production bundle like the integration runner, but on the
release `prod` channel; set `ORCHESTRA_CHANNEL=dev` to match the integration bundle.
It covers dark and light, English LTR and Arabic RTL, at 1672×941, 1366×768, 1152×720
and 900×700, plus a few 2x shots, using the existing mocked-API fixtures. Without
`ORCHESTRA_VISUAL_OUT`, each test writes to its own Playwright output directory.
`manifest.json` lists every PNG with its source commit and the measured sidebar width,
toolbar height and logo box beside the identity contract values. Never commit the PNGs.
