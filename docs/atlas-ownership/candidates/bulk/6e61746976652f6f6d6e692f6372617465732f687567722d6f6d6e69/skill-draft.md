# native/omni/crates/hugr-omni

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- The Rust core of Omni: it runs processes and terminals with the same behavior on Windows, macOS and Linux. Callers build a `Command` (timeout, grace, cancel, pty and the rest) and call `run` or `spawn`. The crate never creates a child itself: it asks the supervisor process to, so stopping a child ends its whole process tree.
  Source: git "native/omni/crates/hugr-omni/README.md" @ 945f24792c30a37d3d445a28c029a5ec905793cc L3–5

- `src/api`: the public `Command` builder and the functions that start a child.
  Source: git "native/omni/crates/hugr-omni/README.md" @ 945f24792c30a37d3d445a28c029a5ec905793cc L9–9

- `src/client`: starts the supervisor lazily and talks to it over `omni-proto` messages.
  Source: git "native/omni/crates/hugr-omni/README.md" @ 945f24792c30a37d3d445a28c029a5ec905793cc L10–10

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
