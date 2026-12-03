# Same-ID credential renewal on the active R15 executor

The operation requires the original R15 COLD gate, physical Store and cipher,
terminal parent sequence 7799, exact no-receipt review export, and original
review-recorder refusal on Actions 47108146458 / 144259511930 / attempt 1.
It preserves the earlier plan, CURRENT, C6, VALID, and review records.
The one permitted write uses the unchanged R14 native Credential update.
The successor's existing Serve process, credential ID, metadata, and Store
stay in place. The credential's new validity is accounted for by a separate
renewal receipt.

The hosted qualification verifies the manifest roster and frozen native source,
transpiles the native source without executing it, and runs nine synthetic
tests. An actual Linux test pass provides source qualification only.

Install the qualified members in
`/home/runner/work/_temp/sol-native-recovery/operator/credential-renew-source-r15`.
Stage the following six retained private files at mode 0600 under its `inputs`
directory. The operator validates their exact bytes before a phase.

| Installed name | Input |
| --- | --- |
| `authority.json` | Actual R15 Standard review authority export with terminal-without-review-receipt |
| `observation.json` | Exact first review observation through terminal 7799 |
| `refusal.json` | Original P1 recorder refusal readback |
| `cold.json` | Exact active R15 COLD bundle |
| `restoration.json` | Exact active successor restoration bundle |
| `qualification.json` | Linux renewal job qualification packet with jobID and the six usual raw evidence assets |

Create a private canonical JSON `inspect` packet containing `schema` set to
`sol-credential-renew-r15`, `phase`, `sourceManifestSHA256`, `executionHost`,
and `qualificationSHA256`. Use sorted keys, two-space indentation and final
LF. The actual runner only receives the base64 of this public packet on
inspect. Use the owner entrypoint with explicit packet and manifest digests,
`--owner-source` pointing to the exact pinned Mac COLD package, the actual
`--qualification` file, and a new `--operation-dir`. Apply requires a new
packet with `phase` set to `apply`, `inspectionSHA256` set to the actual
inspection receipt hash, and a new local operation directory. Only owner
apply resolves the candidate via the qualified Mac helper and transmits it
through stdin. The runner tests provider/model access against the exact
candidate and checks advancing validity before updating.

The remote artifacts are exclusive under
`/home/runner/work/_temp/sol-native-recovery/operator/credential-refresh-r14`.
Retain `inspect-attempt.json`, `inspection-readback.json`,
`apply-attempt.json`, `native-update-attempt.json`, and
`refresh-readback.json` alongside the original COLD receipts. An
uncertain operation requires readback of that original attempt.

The native consumer verifies the qualified source package and real hosted
qualification, reads the physical unchanged COLD receipts and exact installed
renewal receipt, and matches the captured live rows/cipher/process to the
receipt with `renewal_evidence.verify_current`. It retains the original COLD
gate identity and applies the minimum validity window to the newly proved
expiry. The updated credential does not admit native input or supply review
or execution authority.
