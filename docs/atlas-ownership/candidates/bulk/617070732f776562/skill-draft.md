# apps/web

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Developers, through the Vite dev server.
  Source: git "apps/web/README.md" @ 5e685ac4857d022624d22f8c8741f6219490cac7 L12–12

- The browser entry and Vite build of the Orchestra interface. It is a thin shell: `src/entry.tsx` builds the web `Platform` (browser draft store, notifications, external links, default server URL kept in `localStorage`), optional Sentry setup and the initial locale, then renders `AppInterface` from `@orchestra/app` (`packages/app-shell`), the same shared UI that Desktop hosts. All UI, contexts, platform contracts and public assets live in `packages/app-shell`.
  Source: git "apps/web/README.md" @ 5e685ac4857d022624d22f8c8741f6219490cac7 L3–6

- The package-local 'typecheck' script maps to 'tsgo -b'. This is the declared recipe, not a recorded pass.
  Source: git "apps/web/package.json" @ e63f6bb31e454f1cae299f551eea1335b89e7592 L8–8

- `orchestra web` and `orchestra serve` in `apps/cli` serve the built output. They look for it in `ORCHESTRA_WEB_UI_DIR`, then a `web` folder beside the executable, then `apps/web/dist`.
  Source: git "apps/web/README.md" @ 5e685ac4857d022624d22f8c8741f6219490cac7 L10–11

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
