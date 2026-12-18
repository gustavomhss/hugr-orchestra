# packages/app-shell

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Host behavior sits behind the `Platform` contract and providers. `apps/web` supplies browser storage, notifications, navigation and server URL; `apps/desktop` supplies native integrations through its preload API.
  Source: git "packages/app-shell/README.md" @ 040a5b1389951c4e25791f9021d73f446b3fae36 L11–11

- The package-local 'test' script maps to 'bun run test:unit && bun run test:benchmark-transport && bun run test:browser'. This is the declared recipe, not a recorded pass.
  Source: git "packages/app-shell/package.json" @ b5266fb977d601b2b89615cb9023677be544ad6a L30–30

- The package-local 'typecheck' script maps to 'bun run typecheck:e2e && tsgo -b'. This is the declared recipe, not a recorded pass.
  Source: git "packages/app-shell/package.json" @ b5266fb977d601b2b89615cb9023677be544ad6a L28–28

- The shared Solid application library behind Orchestra's UI: routing, providers, server state, settings, commands, localization and platform-neutral behavior. The desktop renderer and the browser bootstrap both import it, so the UI is written once. The package directory is `packages/app-shell`; the package name is `@orchestra/app`. For the product picture see architecture.
  Source: git "packages/app-shell/README.md" @ 040a5b1389951c4e25791f9021d73f446b3fae36 L3–3

- `apps/desktop` (renderer) and `apps/web` (browser bootstrap and web build).
  Source: git "packages/app-shell/README.md" @ 040a5b1389951c4e25791f9021d73f446b3fae36 L7–7

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
