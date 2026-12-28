# packages/tui

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Explicit `exports` keys: `.` (`run`), `./config`, `./builtins`, `./runtime`, `./keymap`, the `./context/*` providers and `./plugin/*`.
  Source: git "packages/tui/README.md" @ 783e4d37a488a7c0455eebfadeeb6175fdde7853 L12–12

- The package-local 'test' script maps to 'bun test --timeout 30000 --only-failures'. This is the declared recipe, not a recorded pass.
  Source: git "packages/tui/package.json" @ ee9779beac7326bd2a018fff2a11221d2490b9b1 L9–9

- The package-local 'typecheck' script maps to 'tsgo --noEmit'. This is the declared recipe, not a recorded pass.
  Source: git "packages/tui/package.json" @ ee9779beac7326bd2a018fff2a11221d2490b9b1 L10–10

- The terminal app (OpenTUI and Solid): `packages/tui/src/app.tsx`, routes, prompt, dialogs, keymap, themes, and the feature plugins and plugin slots under `packages/tui/src/feature-plugins` and `packages/tui/src/plugin`.
  Source: git "packages/tui/README.md" @ 783e4d37a488a7c0455eebfadeeb6175fdde7853 L7–7

- `apps/cli` starts it with `run` from `@orchestra/tui`.
  Source: git "packages/tui/README.md" @ 783e4d37a488a7c0455eebfadeeb6175fdde7853 L8–8

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
