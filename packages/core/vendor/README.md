# Pinned Lean backend dependency

Native integration consumes the published HuGR-Lean 0.6.0 package (Lean 2.0
summarize mode plus the lossless profile engine and the local raw store). This is an
ordinary bundled dependency, not a parser fork or release.

- Package: `hugr-lean@0.6.0`; backend imports only `hugr-lean/core` and `hugr-lean/raw`.
- Donor repository: https://github.com/gustavomhss/HuGR-Lean.
- Source commit: `aa1535d9d9252cf19b90f9cbe98af98431987ef9` (tag `v0.6.0`, release PR #173).
- Source tree: `14f3a1fed9cdfdfce9a9c370b3d0b242a9317ad6`.
- Artifact: `hugr-lean-0.6.0-aa1535d9d925.tgz`, 223399 bytes, the exact npm registry tarball
  `https://registry.npmjs.org/hugr-lean/-/hugr-lean-0.6.0.tgz`.
- SHA-256: `72b237195ec3fc2f57a391dfcadceb448bb6b3e97ee8904600f9d92f3f43f477`
  (equals the GitHub release asset `hugr-lean-0.6.0.tgz.sha256` of release `v0.6.0`;
  the release `.tgz` asset is byte-identical to the npm tarball).
- SHA-512 (npm `dist.integrity`): `sha512-z9RepgeFAhSJOXKKopDNVHeMGlViweEA0+hLVX9FXNH6nIXxMPJkmqSD4iNTazv7XjJvU2pkjoR/XQt8wEK9Mw==`;
  npm `dist.shasum` `f5c1c286a3073554e400cd460928aa9c37514fb6`.
- Provenance: npm SLSA v1 attestation (`https://registry.npmjs.org/-/npm/v1/attestations/hugr-lean@0.6.0`)
  binds the same SHA-512 subject to `refs/tags/v0.6.0` at commit `aa1535d9…` built by
  `.github/workflows/release.yml`, run https://github.com/gustavomhss/HuGR-Lean/actions/runs/47038222336.
- License: MIT, copyright 2026 gmhelmold. The package includes its complete
  LICENSE, NOTICE and donor license materials (52 notice files: LICENSE, NOTICE,
  `licenses/TRS-MIT.txt` and every shipped `SOURCES.md`).
- Modification record: archive bytes unchanged; filename gains the immutable source suffix.
  No implementation/profile material copied into Orchestra source. Packaging copies
  complete LICENSE, NOTICE, licenses/** and all shipped SOURCES.md byte-for-byte.

Verification performed when vendoring (reproducible):

```sh
npm view hugr-lean@0.6.0 dist --json          # integrity, shasum, attestations URL
curl -sSfLO https://registry.npmjs.org/hugr-lean/-/hugr-lean-0.6.0.tgz
openssl dgst -sha512 -binary hugr-lean-0.6.0.tgz | base64   # == dist.integrity
gh release download v0.6.0 -R gustavomhss/HuGR-Lean -p '*'   # .tgz identical, .sha256 matches
```

`getProfiles()`, `tokenizeCommand()`, `filter()`, `summarize()`, `recoveryLine()` and
`RawStore`/`recallLines()` come from this actual archive. Classifier prefix evidence
lives at `fixtures/profiles/*/cases.json` in the pinned MIT source; identification is
attribution, not proof that every command grammar reduces. Playwright's witnessed Node
CLI path contains `@`, rejected by the frozen tokenizer: those invocations remain
unattributed. Previous engine stamps (`hugr-lean@0.2.0:*` and the pinned 0.4.0, 0.4.1 and 0.5.0 builds) stay decodable
so saved profile history keeps counting after the upgrade.
