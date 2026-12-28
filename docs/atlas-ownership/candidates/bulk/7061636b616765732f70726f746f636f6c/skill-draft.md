# packages/protocol

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Dependencies run Schema -> Core and Protocol -> Server. Protocol depends on `@orchestra/schema` and `effect`.
  Source: git "packages/protocol/README.md" @ 5fb1c3e9af475baad9684d0162b1316466d79bf7 L5–5

- The package-local 'test' script maps to 'bun test ./test --preload ../../script/test-guard.ts --timeout 30000 --only-failures'. This is the declared recipe, not a recorded pass.
  Source: git "packages/protocol/package.json" @ 3cc21997dfb0b33d011af7c7da765363ccd2bd44 L70–70

- The package-local 'typecheck' script maps to 'tsgo --noEmit'. This is the declared recipe, not a recorded pass.
  Source: git "packages/protocol/package.json" @ 3cc21997dfb0b33d011af7c7da765363ccd2bd44 L71–71

- The public Effect `HttpApi` contract for Orchestra's instance routes under `/api`: route schemas, errors, middleware requirements and API composition. It declares routes; it does not implement them.
  Source: git "packages/protocol/README.md" @ 5fb1c3e9af475baad9684d0162b1316466d79bf7 L3–3

- `packages/server` builds the API and implements the handlers. `packages/client` generates typed client code from it. `packages/sdk-next`, `packages/plugin` and `packages/app-shell` import types from it.
  Source: git "packages/protocol/README.md" @ 5fb1c3e9af475baad9684d0162b1316466d79bf7 L9–9

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
