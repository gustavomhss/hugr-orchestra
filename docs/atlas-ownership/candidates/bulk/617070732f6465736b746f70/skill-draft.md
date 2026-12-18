# apps/desktop

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- It runs the compiled `apps/cli` binary (staged in `resources/cli`) as its server, and bundles Omni and Claude Code resources. Startup failures and what the user sees are described in desktop startup.
  Source: git "apps/desktop/README.md" @ e924f35cebc03a3733f7a0ee495cc3c7f59bdd41 L12–14

- The Electron host for the shared Solid application in `@orchestra/app` (`packages/app-shell`). It owns the Electron main, preload and renderer processes, platform adapters, desktop drafts and settings, bundled resources, and packaging.
  Source: git "apps/desktop/README.md" @ e924f35cebc03a3733f7a0ee495cc3c7f59bdd41 L3–4

- The main process owns native lifecycle and privileged services. The preload exposes the narrow `window.api` bridge; the renderer calls only that bridge and composes the shared app package rather than importing main-process modules. The renderer also owns desktop-specific navigation, initialization and styles.
  Source: git "apps/desktop/README.md" @ e924f35cebc03a3733f7a0ee495cc3c7f59bdd41 L6–8

- The package-local 'test' script maps to 'bun run test:bun && bun run test:node && bun run test:browser'. This is the declared recipe, not a recorded pass.
  Source: git "apps/desktop/package.json" @ 54ab5af31203ac5fbed3ab9adc031f8d79cabd20 L15–15

- The package-local 'typecheck' script maps to 'tsgo -b'. This is the declared recipe, not a recorded pass.
  Source: git "apps/desktop/package.json" @ 54ab5af31203ac5fbed3ab9adc031f8d79cabd20 L14–14

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
