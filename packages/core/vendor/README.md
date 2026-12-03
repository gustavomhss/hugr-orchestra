# Pinned Lean backend and shell dependency

The CLI activation candidate uses the HuGR Lean 0.5.1 CI package. The backend imports `hugr-lean/core`
and `hugr-lean/raw`. The POSIX CLI stages the package runtime under `bin/lean` and uses its capture-only
mode for opted-in foreground shell calls. Orchestra owns model-output reduction, savings and recovery.

- Package: `hugr-lean@0.5.1` candidate, source PR https://github.com/gustavomhss/HuGR-Lean/pull/168.
- Donor repository: https://github.com/gustavomhss/HuGR-Lean.
- Source commit: `d35cea6f27f4cbd6327080c930bdb17a810bdc16`; source tree `abac288506938c87f2a908de8ceed2e192e51a24`.
- Artifact: `hugr-lean-0.5.1-d35cea6f27f4.tgz`, 214579 bytes.
- SHA-256: `9d4c77f97db1f5672bdfdf4d5dd241288a7c2fd4249ea07543986d6ae4526df4`.
- SHA-512 integrity: `sha512-C97z3AB918SlxwzSBfogOSHDljgbj7tba08aS4oMuThNdwYAowF6zrGrCO/7kh0ccR8t0PxHONWllvi5UOdsoQ==`.
- SHA-1: `e31d51ead9074e0f00a196729da7debd85987e03`.
- Producer: exact-source candidate workflow https://github.com/gustavomhss/HuGR-Lean/actions/runs/47010966501.
- License: MIT, copyright 2026 gmhelmold. Packaging copies `LICENSE`, `NOTICE`, `licenses/**` and shipped `SOURCES.md` byte-for-byte.
- Modification record: the archive is stored byte-for-byte with an immutable source suffix. The packaged POSIX CLI copies the package manifest and `dist/**` byte-for-byte.

Verification:

```sh
gh run download 47010966501 -R gustavomhss/HuGR-Lean -n lean-package-d35cea6f27f4cbd6327080c930bdb17a810bdc16
cmp hugr-lean-0.5.1.tgz packages/core/vendor/hugr-lean-0.5.1-d35cea6f27f4.tgz
openssl dgst -sha256 hugr-lean-0.5.1.tgz
```

`getProfiles()`, `tokenizeCommand()`, `filter()`, `summarize()`, `recoveryLine()` and
`RawStore`/`recallLines()` come from this actual archive. Classifier prefix evidence
lives at `fixtures/profiles/*/cases.json` in the pinned MIT source; identification is
attribution, not proof that every command grammar reduces. Playwright's witnessed Node
CLI path contains `@`, rejected by the frozen tokenizer: those invocations remain
unattributed. Previous engine stamps (`hugr-lean@0.2.0:*` and the pinned 0.4.0, 0.4.1 and 0.5.0 builds) stay decodable
so saved profile history keeps counting after the upgrade.
