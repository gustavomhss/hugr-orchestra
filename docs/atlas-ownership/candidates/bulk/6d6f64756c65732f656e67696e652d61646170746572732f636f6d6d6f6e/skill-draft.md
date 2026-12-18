# modules/engine-adapters/common

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Shared ACP transport for Plugin Mode: connection negotiation, exact session resume, configuration selection, cancellation and the scoped byte-stream bridge over AppProcess/Omni. Not an ExecutionHost and does not register, install, authenticate or qualify any provider.
  Source: git "modules/engine-adapters/common/README.md" @ c8d1b021b867fd7573e960d0cdd15f319e4f8194 L5–5

- The package-local 'test' script maps to 'bun test --timeout 30000'. This is the declared recipe, not a recorded pass.
  Source: git "modules/engine-adapters/common/package.json" @ 2cd2b1cde88891a1c940755d620af07780e89bca L20–20

- The package-local 'typecheck' script maps to 'tsgo --noEmit'. This is the declared recipe, not a recorded pass.
  Source: git "modules/engine-adapters/common/package.json" @ 2cd2b1cde88891a1c940755d620af07780e89bca L21–21

- `./acp-process`: ACP setup and use over an internal protocol-neutral NDJSON subprocess bridge, with a resolved executable, fixed trusted arguments and caller-owned environment. The bridge enforces a 4 MiB per-line byte budget in each direction, independent of the SDK, and fails the owning scope when the budget or input pipe fails.
  Source: git "modules/engine-adapters/common/README.md" @ c8d1b021b867fd7573e960d0cdd15f319e4f8194 L10–10

- `./acp-session`: one native conversation over caller-owned byte streams; the adapter chooses exact model/thought-level/mode values and receives native notifications. Optional qualified permission decisions are correlated to the raw envelope and the same active native Session.
  Source: git "modules/engine-adapters/common/README.md" @ c8d1b021b867fd7573e960d0cdd15f319e4f8194 L9–9

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
