# packages/codemode

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Confined code execution over explicit, schema-described tools. A model writes a small JavaScript program that can call only the tools the host supplies; it can sequence calls, branch, loop and run calls in parallel, with no ambient filesystem, process, network or module access. It interprets a bounded JavaScript subset without `eval`.
  Source: git "packages/codemode/README.md" @ cd942137cf06212e22e82626b390cdd866aaecd8 L3–3

- Core supplies an optional isolated native regular-expression executor through `@orchestra/core/codemode-native-regex`. Hosts select it explicitly; adding the dependency does not automatically enable it for a production caller.
  Source: git "packages/codemode/README.md" @ cd942137cf06212e22e82626b390cdd866aaecd8 L7–7

- The package-local 'test' script maps to 'bun test'. This is the declared recipe, not a recorded pass.
  Source: git "packages/codemode/package.json" @ 7604e321d35bcb4ea337398b1e8e8568b0348c6e L15–15

- The package-local 'typecheck' script maps to 'tsgo --noEmit'. This is the declared recipe, not a recorded pass.
  Source: git "packages/codemode/package.json" @ 7604e321d35bcb4ea337398b1e8e8568b0348c6e L14–14

- `CodeMode.execute({ tools, code, limits })` runs once; `CodeMode.make(options)` returns a reusable runtime with `execute(code)`, `catalog()` and `instructions()` (the model-facing syntax and tool guide).
  Source: git "packages/codemode/README.md" @ cd942137cf06212e22e82626b390cdd866aaecd8 L28–28

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
