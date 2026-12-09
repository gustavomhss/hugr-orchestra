# Genesis requalification — batch 03: Nix control evidence and narrow tooling verifiers

Review baseline: `96f273df8a5896e6aef0343b60d5a424ba5e2f66` (dev confirmed at start of review). Historical source baseline: `1cde2ff7a71bcf7aecb5d030917b577165135d38`. Original bodies remain immutable in artifact 16217123512 (run 48164631227).

These are targeted replacement instructions with exact source identities, not completed semantic reviews. Unchanged Git identity is evidence of custody, not J1/J2 acceptance. No tests or network probes were executed.

## platform200:a-06

Historical body SHA-256: `da137d618577bc50764ce6a168bf9c05ae03f5bfbcd3836b90acaa3d3db1f079`.

Eight original direct source references reconciled: seven identical (P027, P113, P115, P117, P121, P122, P126); P116 changed.

### Replacement for P116

The assigned historical path `nix/scripts/control-ledger.ts` now consists of a re-export of the canonical parser in `packages/script/src/control-ledger.ts`. The canonical implementation has exactly the same Git blob as the historical P116 parser. Keep the description of parser behavior and scope in the original section; amend ownership and evidence to cite the current wrapper (line 1) and canonical implementation (lines 1–20). Do not describe the wrapper as implementing parsing itself.

| Role | Path | Current blob |
|---|---|---|
| Compatibility entrypoint | nix/scripts/control-ledger.ts | 15e8f99ae0c664025c900f5724b793bb2b790381 |
| Canonical implementation | packages/script/src/control-ledger.ts | 57270aa933470c3fd7786cce40af1cd8b1e41e69 |
| Supporting test | packages/script/test/control-ledger.test.ts | 4f6e2a1492470ca4b05699b0db27418251eb08f5 |

The new implementation path is an additional binding dependency, not a new historical P200 assignment. The test imports the canonical implementation directly. Fresh byte binding and semantic validation of the complete revised body are pending.

## platform200:b-05

Historical body SHA-256: `b64091ecd3f1a90507a46ebb3d6597d6a7f88695ca42ea8b69b3f171cc9b1246`.

Eleven original references reconciled: six identical (P134, P139, P140, P141, P143, P180); four changed (P142, P151, P179, P197); one relocated (P150). All five affected IDs have now received targeted source-delta inspection.

### P142 — control-ledger test

Current blob `4f6e2a1492470ca4b05699b0db27418251eb08f5`, path unchanged. Complete historical/current text comparison: only line 2 changes, importing the canonical script-package parser instead of the Nix wrapper. Original assertion descriptions and line ranges remain unchanged. Update the identity and add the new canonical dependency P116 as described above. Do not claim new test execution.

### P150 — resource-paths test

Historical path `packages/script/test/resource-paths.test.ts`, historical blob `414e49fddad99a401f4d703957dfb364b780368f`. Proposed successor `apps/desktop/scripts/resource-paths.test.ts`, current blob `ff823ff548259531c708a2c3737eec4890b88023`. Batch 02 compared both complete sources and established equality after the relative import change alone. Change the current ownership and source path; retain the original P150 assignment in the historical manifest. The original assertions remain the same. The successor is not a new P200 entry.

### P151 — workspace-config test

Current blob `ad9355c242a74869afea15e0f6b699d1b81bde96`, path unchanged. Complete historical/current text comparison: only line 6 changes, importing the script-package implementation directly rather than the Nix compatibility wrapper. All assertion descriptions and line ranges remain unchanged. Include `packages/script/src/workspace-config.ts` (blob `2d29d2ffa66c73b2cfc2695dc17a9c82b3d5260b`) in the fresh source binding. Test execution is not established by the comparison.

### P179 — ripgrep pin verifier

Current blob `2e0fbb6cb5b455b5f813007bb96bb49808916670`. The direct source change adds optional GitHub API authentication to the request helper (lines 44–48) to address shared-runner rate limits. The existing comparison of canonical version and upstream published archive checksum text (lines 14–41), timeout and retry behavior (lines 43–57) and fail behavior (lines 59–62) remain. This remains a remote metadata/checksum-pin verifier, not an archive download or installed-binary validation. Do not claim the upstream pins match today or that a request was performed during this review.

### P197 — spawn exception inventory

Current blob `1425bc822c0a8094f659c933a68a7ed8fb55d7b4`. Parsed old and current maps: 66 paths in both; one removed, one added, zero category-array changes among retained paths. Amend the inventory identity and record the membership change; no increase in total count does not prove unchanged policy or authorization. The current map and its governing policy must be assessed together by the independent reviewers. No scanner or runtime execution was performed, and this review does not authorize any new exception.

## Queue handoff

A-06: P116 delta addressed in this proposal. B-05: P142, P150, P151, P179 and P197 deltas addressed in this proposal. These two bodies add six targeted document/source review edges to the previous batch. Of the 150 archived affected document/source edges in the Platform200 impact worklist, eight were previously recorded as focused corrections, and six more are recorded here; 136 remain without such a correction. This metric is not semantic review completion. All 190 J1/J2 decisions, fresh bindings and production activation remain pending. The review branch has documentation-only changes; no modification to product code or production corpus.
