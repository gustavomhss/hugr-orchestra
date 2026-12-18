# script/guards

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- A rule is one TOML file in `rules/`; the file name is its id. A rule without positive and negative samples does not load, and the test runs every rule against its own samples.
  Source: git "script/guards/README.md" @ 976ef08a11156cb9ac18d3d1a717e02737886b8a L5–5

- Small declarative CI rules over the lines and paths a change adds. Run with `bun run check:guards [--base origin/dev]`.
  Source: git "script/guards/README.md" @ 976ef08a11156cb9ac18d3d1a717e02737886b8a L3–3

- `on = "added-lines"` rules read only lines the change adds, so old code never fails. `on = "changed-paths"` rules fire on a changed path.
  Source: git "script/guards/README.md" @ 976ef08a11156cb9ac18d3d1a717e02737886b8a L6–6

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
