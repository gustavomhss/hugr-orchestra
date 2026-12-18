# modules/engine-adapters/claude-code

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- The Claude Code engine adapter: SDK process lifetime, executable lookup, transcripts and host options.
  Source: git "modules/engine-adapters/claude-code/README.md" @ 111123be6912dd354673f00a9cd3a54cd9e69643 L3–3

- The package-local 'test' script maps to 'bun test --timeout 30000'. This is the declared recipe, not a recorded pass.
  Source: git "modules/engine-adapters/claude-code/package.json" @ 6d01691f6d9879e3eaaede46293cffa91b56012a L18–18

- The package-local 'typecheck' script maps to 'tsgo --noEmit'. This is the declared recipe, not a recorded pass.
  Source: git "modules/engine-adapters/claude-code/package.json" @ 6d01691f6d9879e3eaaede46293cffa91b56012a L19–19

- `src/sdk.ts` is the single spawn seam (`processLifetime`) and keeps the `claude_code` preset. `src/executable.ts` finds the executable and reads the SDK pin from this manifest. `src/transcript.ts` and `src/host/options.ts` cover transcripts and host options.
  Source: git "modules/engine-adapters/claude-code/README.md" @ 111123be6912dd354673f00a9cd3a54cd9e69643 L7–7

- `src/v2/host.ts` is the V2 `ExecutionHost`: Orchestra runs on Claude Code as a meta-harness (short preset append, context through the `UserPromptSubmit` hook, seats dispatched through Orchestra's `task` as child Sessions, as in normal mode). `src/v2/account.ts` and `src/v2/login.ts` handle the account and login.
  Source: git "modules/engine-adapters/claude-code/README.md" @ 111123be6912dd354673f00a9cd3a54cd9e69643 L8–8

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
