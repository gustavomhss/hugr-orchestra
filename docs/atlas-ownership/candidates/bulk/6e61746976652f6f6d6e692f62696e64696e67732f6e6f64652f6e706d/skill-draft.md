# native/omni/bindings/node/npm

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- 0.1.0 was published on 2026-12-04. Preserve those archives and hashes. For a new version follow RELEASING.md and collect native GitHub Actions evidence for each row below.
  Source: git "native/omni/bindings/node/npm/README.md" @ 593144915a5121a32909fcf4bcdb594dbf75040e L17–19

- Nine packages, one version. `hugr-omni` carries `index.js`, `index.d.ts`, and the `omni` CLI, with no native file or lifecycle scripts. Its eight `optionalDependencies` carry `hugr-omni.node`, `hugr-omni-supervisor`, and `hugr-omni-service` (`.exe` on Windows). Both executables are static musl builds on Linux. The platform packages declare `os`/`cpu`/`libc`. Installation resolves packaged files without compiling or starting a background service; `omni install` explicitly activates the service. The CLI tests remain in the repository. Nothing here publishes.
  Source: git "native/omni/bindings/node/npm/README.md" @ 593144915a5121a32909fcf4bcdb594dbf75040e L3–7

- The checkout package at `bindings/node/package.json` is private and uses native binaries built from this source; installing its workspace does not download published platform packages. Its public distribution manifest is `bindings/node/npm/package.json`. `pack.mjs` checks that all metadata agrees except the checkout's `private` field and the public manifest's eight optional dependencies, which it independently checks against the build matrix. Keep both manifests coherent when changing metadata or the version. Payload paths still start at `bindings/node`. Create public tarballs with `pack.mjs` as below. A raw `npm pack` from `bindings/node` produces a private source archive, not the public distribution; it still requires the owned Cargo artifacts or explicit native paths.
  Source: git "native/omni/bindings/node/npm/README.md" @ 593144915a5121a32909fcf4bcdb594dbf75040e L9–15

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
