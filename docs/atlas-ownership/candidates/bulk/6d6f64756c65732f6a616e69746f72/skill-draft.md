# modules/janitor

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Janitor scans the data directory for growth, keeps the latest report and hands each report to a host-supplied sink.
  Source: git "modules/janitor/README.md" @ 98c7e605b2bc954f39eef51a97a18fa077ee7a3f L3–3

- The package-local 'test' script maps to 'bun test --timeout 30000'. This is the declared recipe, not a recorded pass.
  Source: git "modules/janitor/package.json" @ 2ceb95ef74f2ef9ac716b48c472cac0d15575b16 L13–13

- The package-local 'typecheck' script maps to 'tsgo --noEmit'. This is the declared recipe, not a recorded pass.
  Source: git "modules/janitor/package.json" @ 2ceb95ef74f2ef9ac716b48c472cac0d15575b16 L14–14

- The scan (`src/scan.ts`) reads only: it runs an allowlist of read-only commands (`ps`, `df`, `du`, `lsof`, `docker`, `git`, and a few platform ones) and never deletes or kills anything.
  Source: git "modules/janitor/README.md" @ 98c7e605b2bc954f39eef51a97a18fa077ee7a3f L7–7

- `src/scheduler.ts` and `src/thresholds.ts` decide when to scan and how severe a finding is; `src/report-state.ts` keeps the latest report; `src/bootstrap.ts` starts the loop.
  Source: git "modules/janitor/README.md" @ 98c7e605b2bc954f39eef51a97a18fa077ee7a3f L8–8

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
