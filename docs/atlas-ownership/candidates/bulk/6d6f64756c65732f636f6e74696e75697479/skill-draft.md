# modules/continuity

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Engine-neutral continuity helpers: transcript aliases, archive search, dry transport, raw payloads, request sources and masking.
  Source: git "modules/continuity/README.md" @ b88849de23124fe819fd63d73325856eae5f3bfe L3–3

- The package-local 'test' script maps to 'bun test --timeout 30000'. This is the declared recipe, not a recorded pass.
  Source: git "modules/continuity/package.json" @ bb466f5945a5cbe08473925bbf9f2eb351abe8e3 L15–15

- The package-local 'typecheck' script maps to 'tsgo --noEmit'. This is the declared recipe, not a recorded pass.
  Source: git "modules/continuity/package.json" @ bb466f5945a5cbe08473925bbf9f2eb351abe8e3 L14–14

- `src/archive-search.ts` ranks archived chunks by lexical match; `src/masking-rules.ts` holds the rules for which tool output stays verbatim.
  Source: git "modules/continuity/README.md" @ b88849de23124fe819fd63d73325856eae5f3bfe L8–8

- `src/v2` holds the V2 strategy: it replaces core Session compaction (`ContinuityStrategy`) and adds the `context_recall` and `context_compact` tools (`ContinuityTools`). `alias.ts`, `archive.ts` and `masking.ts` support them.
  Source: git "modules/continuity/README.md" @ b88849de23124fe819fd63d73325856eae5f3bfe L7–7

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
