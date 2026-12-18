# modules/maestro/arsenal

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- The package-local 'test' script maps to 'bun test --timeout 30000'. This is the declared recipe, not a recorded pass.
  Source: git "modules/maestro/arsenal/package.json" @ a50f9b80bcd1b29248857274d2a277141404156c L12–12

- The package-local 'typecheck' script maps to 'tsgo --noEmit'. This is the declared recipe, not a recorded pass.
  Source: git "modules/maestro/arsenal/package.json" @ a50f9b80bcd1b29248857274d2a277141404156c L13–13

- The tool catalog Maestro uses to plan and govern work: decomposition, conflict maps, contract freezing, wave scheduling, repository onboarding, and governance checks (acceptance, usage and cost, repository hygiene, completion contracts). Each tool is a bounded, schema-validated operation with declared effects (`read`, `write`, `process`). Results are advice: the host owns permissions, process execution and completion evaluation.
  Source: git "modules/maestro/arsenal/README.md" @ 681342baea6566dc438f3ba1393f593cbfbdd8c2 L3–6

- `modules/maestro/coordination` supplies the host observations and native bindings (`modules/maestro/coordination/src/arsenal-native.ts` and `arsenal-observations.ts`). How Maestro uses the tools is in the Maestro guide.
  Source: git "modules/maestro/arsenal/README.md" @ 681342baea6566dc438f3ba1393f593cbfbdd8c2 L13–14

- `packages/core/src/tool/maestro-arsenal.ts` exposes it to the native Maestro seat as `maestro_arsenal_catalog`, `maestro_arsenal_describe` and `maestro_arsenal_execute`, loading the package lazily (`maestro-arsenal-omni.ts`). It binds the context, authorization and process runner.
  Source: git "modules/maestro/arsenal/README.md" @ 681342baea6566dc438f3ba1393f593cbfbdd8c2 L10–12

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
