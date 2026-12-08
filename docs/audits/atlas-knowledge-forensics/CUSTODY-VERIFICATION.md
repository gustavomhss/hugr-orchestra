# Historical corpus custody — independent byte verification

Audit baseline: `6fd538bb559c0bbb832065f6e5af94dd8026b09c`. This verification ran through the GitHub connector against pinned historical refs. It did not activate a generation, alter a corpus, use a local production store, or certify semantic/current-source validity.

| Domain | Selected bodies | Exact independently verified bytes |
|---|---:|---:|
| S1 | 69/69 | 741,701 |
| S2 | 13/13 | 257,359 |
| S3 | 11/11 | 137,221 |
| S4 | 15/15 | 179,148 |
| Total | **108/108** | **1,315,429** |

Each row is tied to the selected manifest key, historical ref, exact path, SHA-256, byte length and Git blob. All ten body receipt files were re-read and reconciled against both pinned inventory files: 108 expected, 108 observed, zero missing/duplicate/mismatched identities. The independently computed SHA-256 implementation passed the empty string, abc and million-a standard test vectors.

## Body evidence

- [S1 rows 1–16](inventory/verification-s1-000-015.json), [17–32](inventory/verification-s1-016-031.json), [33–48](inventory/verification-s1-032-047.json), [49–64](inventory/verification-s1-048-063.json), [65–69](inventory/verification-s1-064-068.json).
- [S2 all 13](inventory/verification-s2-full.json).
- [S3/S4 rows 1–8](inventory/verification-s3-s4-000-007.json), [9–16](inventory/verification-s3-s4-008-015.json), [17–24](inventory/verification-s3-s4-016-023.json), [25–26](inventory/verification-s3-s4-024-025.json).

## S5 exact archive

- Historical ref: `b9a94e462fe89d312be6c0a60cb444e922ae9745`.
- All 112 wrapper byte hashes, Git blobs, base64 canonical encoding, decoded sizes and decoded hashes verified in declared order. A streaming SHA-256 compression state links seven batches (split-stream and base64 tests passed); all seven receipts re-read and chain, ordinal, bytes, inventory blob, hashes and identities reconciled without discrepancies.
- Total: 2,679,664 bytes. Expected and observed archive SHA-256: `6a394df46b925197ecc1f48f5da71f313ffd8a90d2f3b1782bb313074984373b`.
- Central directory: exactly 300 entries, 46,167 directory bytes, 9,517,376 declared uncompressed member bytes; no unsafe or duplicate names, case-fold collisions, encrypted or symlink entries detected; central-directory method and local-offset lower-bound checks passed. Full local-header validation, member inflation and CRC are **not executed**. No files extracted. This is exact historical archive custody, not a fresh individual 82-body native readback.
- [Parts 1–16](inventory/s5-archive-verified-through-016.json), [17–32](inventory/s5-archive-verified-through-032.json), [33–48](inventory/s5-archive-verified-through-048.json), [49–64](inventory/s5-archive-verified-through-064.json), [65–80](inventory/s5-archive-verified-through-080.json), [81–96](inventory/s5-archive-verified-through-096.json), [97–112 + full digest/member directory](inventory/s5-archive-verified-through-112.json).

## Decision and open work

The selected S1–S4 documents are byte-preserved and the complete S5 transport is byte-preserved in Git history. The 190 historical document corpus therefore has recoverable material; do not equate this with proof that all project-native facts, Own skills, current stores or agent consumption are present. Native census, individual S5 member verification, S5 source drift, semantic requalification, actual production delivery, and merge-driven maintenance remain OPEN. No current authority granted. Keep Q0 PARTIAL until its remaining custody and native census conditions are satisfied.
