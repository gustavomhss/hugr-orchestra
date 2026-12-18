# native/omni/qa/vite

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- A pinned Vite project that serves as the dev-server workload of the QA harness. It holds a `package.json` (a `dev` script that runs `vite`, with Vite as the only dev dependency) and a `package-lock.json` that fixes the dependency tree. It has no source files of its own.
  Source: git "native/omni/qa/vite/README.md" @ 67b1253c0e3951727f660c6040321a2517694bcd L3–5

- QA-B starts `npm run dev` there (npm, sh, node, esbuild), waits for `ready`, fetches `/@vite/client` and stops it. Runners: `qa/src/rust/suites.rs` and `qa/node/workloads.mjs`.
  Source: git "native/omni/qa/vite/README.md" @ 67b1253c0e3951727f660c6040321a2517694bcd L10–11

- `qa/src/fetch.rs` copies these two files into the per-OS cache (`qa/.cache/<os>-<arch>/vite`) and installs from the lock.
  Source: git "native/omni/qa/vite/README.md" @ 67b1253c0e3951727f660c6040321a2517694bcd L9–9

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
