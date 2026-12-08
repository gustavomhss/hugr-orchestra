# Full frozen-tree Genesis requalification worklist

Evidence: [CI 47964672122](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47964672122), job 147135465333, success; exact verifier commit `9ac67c9fdaf65b9962290423978018fe305a4820`; sanitized detailed artifact 16126095002. Source baseline `1cde2ff7a71bcf7aecb5d030917b577165135d38`, comparison dev pin `df35be4d8466db9eca2dec566b91456891145d2f`. No product activation, no model calls, no semantic qualification.

## Scope and results

All 190 selected documents, 3,807,453 historical body bytes; 7,246 source reference occurrences / 3,801 unique (commit, path, Git blob, SHA-256) identities; 12,549 input occurrences; 268 declared build dependency edges; 503 navigation occurrences not treated as build edges. Independently SHA-256 checked 3,491 distinct original-baseline Git blobs and 11 protocol blobs. All original-baseline source identities checked without a mismatch; 530 historical nonbaseline reference occurrences (288 distinct identities) remain unverified by this witness. 888 input occurrences lack a regular original-baseline file; their actual historical overlay/version must be reconciled, not interpreted as deleted. 57 membership occurrences changed; 4 membership observations unavailable under this clean tracked-tree proxy.

| Domain | Documents | Direct drift | Drift after declared dependency closure | Uncertainty closure |
|---|---:|---:|---:|---:|
| S1 | 69 | 55 | 69 | 69 |
| S2 | 13 | 13 | 13 | 13 |
| S3 | 11 | 11 | 11 | 11 |
| S4 | 15 | 8 | 15 | 15 |
| S5 | 82 | 58 | 61 | 82 |
| **Total** | **190** | **145** | **169** | **190** |

169 documents require source/input requalification; 21 S5 documents have no measured direct/build-closure drift but still have unresolved inputs/provenance. This is not a verdict that 169 are false or 190 must be rewritten. Code is changing; re-run against a stable release pin. Do not copy old approvals to modified payloads. Exact same-blob paths, if any, are rename candidates only.

## Cross-domain evidence

No explicit cross-domain build dependency edges and no unresolved declared build edges were found. There are 60 shared baseline source paths, of which 39 drifted, and 61 shared tracked input keys. Therefore independently requalifying the five scopes without reconciling shared paths would risk contradictory claims; these overlaps are not proof of undeclared semantic dependency edges. Pair matrix:

| Scopes | Shared source paths | Drifted shared paths | Shared tracked input keys |
|---|---:|---:|---:|
| S1 / S2 | 17 | 11 | 17 |
| S1 / S3 | 15 | 8 | 16 |
| S1 / S4 | 14 | 14 | 14 |
| S1 / S5 | 3 | 2 | 3 |
| S2 / S3 | 2 | 1 | 2 |
| S2 / S4 | 1 | 1 | 1 |
| S2 / S5 | 13 | 6 | 13 |
| S3 / S4 | 1 | 1 | 1 |
| S3 / S5 | 5 | 4 | 5 |
| S4 / S5 | 2 | 2 | 2 |

## Recovery correction

S5 restoration lock 1,279/1,279 exact paths and bytes, 608/608 referenced payload occurrences and 82/82 selected bodies. Last file was the historical Genesis transport instruction pinned at `ee2521a5b966bd505cc95bd1c733e09e12f33531`, exact SHA-256 and Git blob validated. All 608 references are declared payload paths, none commit references; the prior zero verified-commit count is not 608 missing commit declarations. Original approval/runtime binding authenticity remains a separate check.

## Evidence and next gate

- [Per-artifact receipt](inventory/genesis-full-impact-worklist.json) includes all 190 rows and aggregate classifications; full per-reference and per-input details retained in CI artifact. Reproducible [impact verifier](tools/audit-genesis-impact.py) and [S5 archive verifier](tools/verify-s5-archive.py).
- [Complete S5 restoration lock proof](inventory/s5-complete-restoration-lock-proof.json).
- Next: reconcile historical nonbaseline reference identities and captured input versions against actual donor overlays, identify actual product-native facts and ownership skills, and measure consumption by shipped agents. Source drift alone does not certify truth, usefulness or runtime freshness. No merge, no production mutation.
