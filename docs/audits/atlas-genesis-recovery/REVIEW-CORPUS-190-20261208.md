# Genesis review corpus — 2026-12-08

State: **190/190 PACKAGE_BODY recovered; PENDING_FRESH_REVIEW; NOT PUBLISHED**.

The recovery investigation is closed. Do not reconstruct historical candidate IDs or CAS stores.
This receipt records a bounded review-material collection, not an approval or a new production generation.

- Current source revision under mechanical review: `40f57470e8e11c831d47afe42ebfbfceb477e501`
- Reproducible collector: `script/atlas-genesis-review-corpus.py`
- Green CI: https://github.com/gustavomhss/hugr-orchestra/actions/runs/48165688764
- Artifact: https://github.com/gustavomhss/hugr-orchestra/actions/runs/48165688764/artifacts/16219673792
- Downloaded ZIP SHA-256: `942a8ffb940032cb2ba69b96d153b6784a3e521b9ef6ac1f78862ba656d2d904`
- 190 distinct scope/key pairs; all 190 package body hashes and lengths independently rechecked after artifact download; 3,807,453 body bytes.
- Collection gate: PASS; zero recorded conflicts/errors; five review packets.

| Slice | Recovered / expected | All checked refs unchanged | Changed/missing refs require review |
| --- | ---: | ---: | ---: |
| S1 | 69 / 69 | 0 | 69 |
| S2 | 13 / 13 | 0 | 13 |
| S3 | 11 / 11 | 0 | 11 |
| S4 | 15 / 15 | 3 | 12 |
| S5 | 82 / 82 | 18 | 64 |
| Total | 190 / 190 | 21 | 169 |

Mechanical comparison: 7,246 reference occurrences, 3,786 distinct paths; 4,501 unchanged, 1,989 changed, 756 absent at the checked revision. Missing paths include historical review artifacts, not only runtime code. These are triage results, not proof of semantic invalidity or correctness.

Next gate: J1/J2 independently review the five emitted packets, verify changed source references, and rebind approved current content. No fresh approvals have been issued and no generation has been published or activated.
