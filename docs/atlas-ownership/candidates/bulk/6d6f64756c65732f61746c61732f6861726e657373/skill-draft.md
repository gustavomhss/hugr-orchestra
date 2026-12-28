# modules/atlas/harness

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- The `atlas` job in `.github/workflows/test.yml` runs them all on every change under `modules/atlas`, and `atlas-guard.yml` and `atlas-worklist.yml` run `own-snapshot-guard`. `modules/atlas/.github/workflows/ci.yml` is the standalone contract the host job mirrors.
  Source: git "modules/atlas/harness/README.md" @ 245d641672331e9f41b03f6f6d22e4e9e3e10871 L10–12

- The gates, gate libraries and probes that keep Atlas's code, specs and docs honest. It is not part of the Atlas product: it reads the tree from the outside and fails the build when a claim and the code disagree. It lives inside the Orchestra repository with Atlas, and the product depends on the harness only as dev tooling.
  Source: git "modules/atlas/harness/README.md" @ 245d641672331e9f41b03f6f6d22e4e9e3e10871 L3–5

- `modules/atlas/package.json` exposes each gate as an npm script (`npm run layer-guard`, and so on).
  Source: git "modules/atlas/harness/README.md" @ 245d641672331e9f41b03f6f6d22e4e9e3e10871 L9–9

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
