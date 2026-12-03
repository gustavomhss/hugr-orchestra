# Pinned Lean backend dependency

Native integration consumes the published HuGR-Lean 0.5.0 package (Lean 2.0
summarize mode plus the lossless profile engine and the local raw store). This is an
ordinary bundled dependency, not a parser fork or release.

- Package: `hugr-lean@0.5.0`; backend imports only `hugr-lean/core` and `hugr-lean/raw`.
- Donor repository: https://github.com/gustavomhss/HuGR-Lean.
- Source commit: `401b0d2e76badd5a3a2d96891bd50e1cb9ca14e6` (tag `v0.5.0`, release PR #167).
- Source tree: `7f4e23589aa1bb512c6eeeab547ad18fb73c0f03`.
- Artifact: `hugr-lean-0.5.0-401b0d2e76ba.tgz`, 214402 bytes, the exact npm registry tarball
  `https://registry.npmjs.org/hugr-lean/-/hugr-lean-0.5.0.tgz`.
- SHA-256: `0fef86eb7c39edcdf8e794625824d6efd9792c8cce8f55d617ce015c2a8d3482`
  (equals the GitHub release asset `hugr-lean-0.5.0.tgz.sha256` of release `v0.5.0`;
  the release `.tgz` asset is byte-identical to the npm tarball).
- SHA-512 (npm `dist.integrity`): `sha512-tYh3TWov001vQnqHYVIeONkaWyhctzeG0GWEkfnBD+kc7hAdAu/xbRryqDKDoyeOxh5zliaxwsporpq2tcNGcA==`;
  npm `dist.shasum` `c14741c4db8242fd4e737358017deb99d05cf620`.
- Provenance: npm SLSA v1 attestation (`https://registry.npmjs.org/-/npm/v1/attestations/hugr-lean@0.5.0`)
  binds the same SHA-512 subject to `refs/tags/v0.5.0` at commit `401b0d2e…` built by
  `.github/workflows/release.yml`, run https://github.com/gustavomhss/HuGR-Lean/actions/runs/46999377348.
- License: MIT, copyright 2026 gmhelmold. The package includes its complete
  LICENSE, NOTICE and donor license materials (52 notice files: LICENSE, NOTICE,
  `licenses/TRS-MIT.txt` and every shipped `SOURCES.md`).
- Modification record: archive bytes unchanged; filename gains the immutable source suffix.
  No implementation/profile material copied into Orchestra source. Packaging copies
  complete LICENSE, NOTICE, licenses/** and all shipped SOURCES.md byte-for-byte.

Verification performed when vendoring (reproducible):

```sh
npm view hugr-lean@0.5.0 dist --json          # integrity, shasum, attestations URL
curl -sSfLO https://registry.npmjs.org/hugr-lean/-/hugr-lean-0.5.0.tgz
openssl dgst -sha512 -binary hugr-lean-0.5.0.tgz | base64   # == dist.integrity
gh release download v0.5.0 -R gustavomhss/HuGR-Lean -p '*'   # .tgz identical, .sha256 matches
```

`getProfiles()`, `tokenizeCommand()`, `filter()`, `summarize()`, `recoveryLine()` and
`RawStore`/`recallLines()` come from this actual archive. Classifier prefix evidence
lives at `fixtures/profiles/*/cases.json` in the pinned MIT source; identification is
attribution, not proof that every command grammar reduces. Playwright's witnessed Node
CLI path contains `@`, rejected by the frozen tokenizer: those invocations remain
unattributed. Previous engine stamps (`hugr-lean@0.2.0:*` and the pinned 0.4.0 and 0.4.1 builds) stay decodable
so saved profile history keeps counting after the upgrade.
