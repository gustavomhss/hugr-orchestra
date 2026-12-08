# Atlas / Genesis knowledge forensics

Status: **OPEN — production corpus qualification not granted.**  
Audit baseline: `6fd538bb559c0bbb832065f6e5af94dd8026b09c` (dev, 2026-12-07).  
Scope: historical Genesis ROOT, the native fact store, Own materialization, Library, agent consumption, freshness, portability and evidence. This is an audit-only branch, not an authorization to alter, re-mine, publish or activate historical knowledge. Reproducible audit verifiers are permitted; isolated scratch restoration is not production replay.

## Executive determination

The evidence supports a separation between **historical approved ownership documents**, **native project facts**, and **static Own skills**. These are not interchangeable counts and do not presently have a demonstrated end-to-end reconciliation contract. The 190-document historical corpus is not established as lost. The complete native fact population, its current state on the owner's machine, and its consumption by shipped agents are NOT VERIFIED. Absence from the Git tree is not proof of deletion from a device. Do not conflate an observation, file, input binding, CAS object, selector row, fact, document or skill.

## Custody register

| Object | Evidence | Disposition |
| --- | --- | --- |
| Genesis S1–S5 documents | ROOT isolated successor receipt: 69/13/11/15/82, 190 exact result identities; 8,895 input keys; zero binding conflicts at that generation | HISTORICAL_ACCEPTED; not current-source certification |
| Native Mac historical carrier + five donors | December 1 inventory: six separate stores, one ownership selector row each | HISTORICAL_LOCATED; do not count six selector rows as individual facts |
| Derived Genesis document index | December 1 inventory: 190 documents; previous Desktop evidence: 2,178 decoded observations | HISTORICAL_LOCATED; observation count is parser-dependent |
| Canonical Orchestra native fact projection | December 1 inventory did not locate native projection or knowledge directory | NOT_LOCATED_IN_SCOPED_SEARCH; current device not inspected |
| Legacy Atlas native projection | 596 rows, another repo, builtAt does not match HEAD | FOREIGN_HISTORICAL; do not import indiscriminately |
| Root Own files | no OWN-SNAPSHOT.json, TERRITORY-CATALOG.json or .orchestra/skills/own in pinned dev tree; root path history search returned no commits | NOT_VERSIONED_ON_AUDITED_DEV |
| Atlas-internal Own files | one 1,213-byte SKILL.md and corresponding coverage/snapshot; 1 invariant, 3 source blobs, no relations/advisory/drill | PRESENT_MINIMAL; not global coverage |
| Historical readback ZIP 13444687733 | artifact download returned HTTP 404 during audit | NOT_RETRIEVABLE_VIA_THIS_ROUTE; not proof of destruction |
| Claimed tens of thousands of native facts | no enumerated authoritative fact manifest/projection for this volume observed | UNKNOWN; do not manufacture a count |

Sources pinned at baseline:
- [ROOT isolated readback](../../../modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/integration/delta-results-20261129/isolated-root-readback.json).
- [Owner acceptance](../../../modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/integration/owner-global-acceptance-20261129.json) (explicitly did not authorize production activation).
- [Mac inventory](../../specs/atlas-2/execution/evidence/mac-store-source-search.json).
- [UX-FIND historical findings, sections 10–11](../../specs/atlas-2/execution/UX-FIND.md).
- [Own snapshot](../../../modules/atlas/OWN-SNAPSHOT.json).
- [PR 1774](https://github.com/gustavomhss/hugr-orchestra/pull/1774) historical installed readback; [PR 1779](https://github.com/gustavomhss/hugr-orchestra/pull/1779) historical navigation issue (do not infer dev state from the open PR alone).

## Read contracts (not a proposed redesign)

1. Documentary Genesis: isolated native companion with pinned runtime and five donor mounts; active carrier -> manifest -> artifact -> result/body -> receipt/reviews -> dedicated Genesis endpoint -> Library.
2. Project native Knowledge: project's .atlas store -> authoritative numbered projection and staging -> inspection snapshot reads compatibility mirrors -> Facts/Map/queries.
3. Own: project store + graph -> bounded live Own pack -> static snapshot, coverage and SKILL.md -> host checks configured project, catalog, bytes, source anchors and completeness -> atlas_context catalog/unit/anchor.
4. These pathways have independent identities and failure modes. No observed adapter imports all historical documentary observations into the project's governed fact store or materializes them as complete static Own coverage. Separation can be intentional; the missing requirement is a demonstrable cross-surface lineage and explicit mapping, not necessarily one physical database.

## Initial dispositions and safety

- Preserve exact historical accepted bodies, requests, decisions, failed attempts, CAS roots, input revisions and receipt identities. Never modify an original to make it appear current.
- Freeze inventories before maintenance; use source diff and dependent closure to decide requalification, not blanket regeneration.
- No production mutation, no Desktop Commander, no model resubmission, no new approval/ratification, no merge, no local test run. GitHub-only access, with an isolated Linux read-only verification workflow on a separate audit CI branch.
- Distinguish static findings, historical executed evidence, and newly executed witnesses. No tests have been run against the current production corpus.
- The complete file-level semantic review and live census remain OPEN. Inventory alone is not review.

## Audit package — 2026-12-07

- [Findings register](FINDINGS.md): 20 findings with pinned code locations, evidence status and falsification/acceptance witnesses (13 proposed P0, 7 P1).
- [Recovery and qualification contract](QUALIFICATION.md): custody, incremental baseline synchronization, reader coherence, quality and merge-driven maintenance. Owner clarified that churn is expected; activate integrity gates only after synchronization.
- [Complete Atlas module file inventory](inventory/atlas-tree.json): 2,662 tracked files, including 370 TS/JS files under package source trees (3,553,808 bytes). Inventory is not semantic review.
- [S1/S2 body inventory](inventory/body-paths-s1-s2.json) and [S3/S4 body inventory](inventory/body-paths-s3-s4.json): all 108 selected paths and byte lengths accounted for; use manifest-relative paths where revisions differ.
- S1–S4 full exact-byte verification: **108/108** selected bodies (1,315,429 bytes) match historical SHA-256, byte length and pinned Git blob; zero missing/duplicate receipt identities. See [custody verification](CUSTODY-VERIFICATION.md) and the ten `inventory/verification-*.json` receipts. The earlier sample receipts remain historical.
- [S5 archive inventory](inventory/s5-archive.json) and [full archive verification](inventory/s5-archive-verified-through-112.json): **112/112** wrappers and decoded parts match, ordered 2,679,664-byte archive SHA-256 matches historical digest, 300/300 local headers, inflated member bytes and CRC verified. [Full S5 custody proof](inventory/s5-full-custody-proof.json): **82/82** selected bodies and **608/608** reference occurrences at exact paths, by combining the final archive, three predecessor archives, partial preparations and pinned donors. Across all four ZIPs: 225 parts and 776 member occurrences. All 82 selected bodies match the restoration lock; [Final lock closure](inventory/s5-complete-restoration-lock-proof.json) proves **1,279/1,279** exact paths and bytes, including historical transport protocol. All 608 reference occurrences are declared payload paths (not commit refs); original approval bindings remain unverified.
- [Source drift and same-package build closure](inventory/source-drift-s1-s4.json): 2,582 path references counted by domain, 712 diverged, 71 directly affected and 104 potentially affected artifacts after dependency propagation. 388 excluded reference identities remain outside this comparison. [S5 source partition drift](inventory/source-drift-s5-partition.json) separately covers 927 paths (including 33 documentary exclusions): 669 unchanged, 258 changed, zero missing/unknown. [Full 190-artifact frozen-tree worklist](REQUALIFICATION-WORKLIST.md) supersedes the narrower comparison for impact triage: 145 direct, 169 with declared build closure, 190 uncertainty closure; 60 shared baseline paths, 39 drifted. Actual donor input versions, semantic/cross-scope dependency closure and installed currentness remain open. Drift is a worklist, not a quality verdict.
- [Additional historical store search](inventory/historical-store-search.json): seven historical branch roots read with matching operational trees, one unavailable at the .atlas path. [Native mining custody](NATIVE-MINING-CUSTODY.md) now locates that branch's separate checkpoint tree, confirms 295/295 sequence names and exact initial/final bytes, independently counts 272 staged node/claim pairs and 365 declared CAS paths, and extends the scoped tracked-store search to 15 additional refs. This does not establish publication. The [full native restore proof](inventory/native-mining-restore-proof.json) now independently verifies the entire 295-envelope chain, 103 completed responses, all 365 CAS identities and historical byte inventory, 272 staged claims and four negative controls. One dispatch remains unresolved.

**Decision:** retain the original corpus. Current production qualification remains HOLD pending live census, original approval provenance and donor input versions, synchronization and native end-to-end witnesses. Historical selected-body custody is established for 190/190 documents; no production authority or currentness is inferred. No production code, production workflows, stores or dev ref changed by the audit. Native scratch custody tests executed on the separate verification branch; no independent model reviews executed.
