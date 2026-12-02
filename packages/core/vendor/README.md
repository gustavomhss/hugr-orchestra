# Pinned Lean backend dependency

Native integration consumes the published HuGR-Lean 0.4.1 package (Lean 2.0
summarize mode plus the lossless profile engine and the local raw store). This is an
ordinary bundled dependency, not a parser fork or release.

- Package: `hugr-lean@0.4.1`; backend imports only `hugr-lean/core` and `hugr-lean/raw`.
- Donor repository: https://github.com/gustavomhss/HuGR-Lean.
- Source commit: `7d889730bed555e94a7189eb2a2d0de39bcc1e95` (tag `v0.4.1`, release PR #165).
- Source tree: `6f15d9eb142c90ed45921234d55925c8520e1e2a`.
- Artifact: `hugr-lean-0.4.1-7d889730bed5.tgz`, 210730 bytes, the exact npm registry tarball
  `https://registry.npmjs.org/hugr-lean/-/hugr-lean-0.4.1.tgz`.
- SHA-256: `c950d03e77a8619061abf5285935c34fc70b22198066db51140b0a54fb174f1a`
  (equals the GitHub release asset `hugr-lean-0.4.1.tgz.sha256` of release `v0.4.1`;
  the release `.tgz` asset is byte-identical to the npm tarball).
- SHA-512 (npm `dist.integrity`): `sha512-NHgyhcTjaoYUlcXIFS7V9GMmJmDOk+CTpJpsraFGKDQv8smHTS9MkH7XgtSrXHSEK25JKXPP8VPEGhIFLmUa7Q==`;
  npm `dist.shasum` `7566a369aca61bcf719491b3346e6a850a93d4dd`.
- Provenance: npm SLSA v1 attestation (`https://registry.npmjs.org/-/npm/v1/attestations/hugr-lean@0.4.1`)
  binds the same SHA-512 subject to `refs/tags/v0.4.1` at commit `7d889730…` built by
  `.github/workflows/release.yml`, run https://github.com/gustavomhss/HuGR-Lean/actions/runs/46981660812.
- License: MIT, copyright 2026 gmhelmold. The package includes its complete
  LICENSE, NOTICE and donor license materials (52 notice files: LICENSE, NOTICE,
  `licenses/TRS-MIT.txt` and every shipped `SOURCES.md`).
- Modification record: archive bytes unchanged; filename gains the immutable source suffix.
  No implementation/profile material copied into Orchestra source. Packaging copies
  complete LICENSE, NOTICE, licenses/** and all shipped SOURCES.md byte-for-byte.

Verification performed when vendoring (reproducible):

```sh
npm view hugr-lean@0.4.1 dist --json          # integrity, shasum, attestations URL
curl -sSfLO https://registry.npmjs.org/hugr-lean/-/hugr-lean-0.4.1.tgz
openssl dgst -sha512 -binary hugr-lean-0.4.1.tgz | base64   # == dist.integrity
gh release download v0.4.1 -R gustavomhss/HuGR-Lean -p '*'   # .tgz identical, .sha256 matches
```

`getProfiles()`, `tokenizeCommand()`, `filter()`, `summarize()`, `recoveryLine()` and
`RawStore`/`recallLines()` come from this actual archive. Classifier prefix evidence
lives at `fixtures/profiles/*/cases.json` in the pinned MIT source; identification is
attribution, not proof that every command grammar reduces. Playwright's witnessed Node
CLI path contains `@`, rejected by the frozen tokenizer: those invocations remain
unattributed. Previous engine stamps (`hugr-lean@0.2.0:*` and the pinned 0.4.0 build) stay decodable so saved
profile history keeps counting after the upgrade.
