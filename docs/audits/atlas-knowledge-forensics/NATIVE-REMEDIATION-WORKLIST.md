# Native Atlas / Genesis remediation worklist

Status: proposed handoff, **not implementation or approval**. Owner scope clarification: the product under qualification uses the native Orchestra runtime; Claude Code is excluded. F23's historical adapter experiment is retained for traceability only (OUT_OF_PRODUCT_SCOPE); do not spend more campaign effort on it or count it as a product launch blocker.

Frozen evidence pin `df35be4d8466db9eca2dec566b91456891145d2f`. Comparison with dev `7a75643cb3ff364ba846c73a0eff9ffd9237243b`: four commits, 16 changed paths (Atlas visual CSS, visual test and guide); no audited native runtime files changed in this comparison. A fresh release pin and renewed impact calculation remain mandatory before activation.

## Invariants

Preserve historical selected bodies, approval identities, input/CAS evidence and recovery receipts. Unknown is not zero. Never treat inspection output, T2 or stale content as current governing authority. No new mining as a substitute for recovery; no blanket regeneration. No release, production-store writes, merges or required CI activation from this audit branch. Fix branches must be separate and rebase/compare against actual target; each requires exact-head independent review and deterministic regressions.

## Work packages and acceptance

| WP | Findings | Dependencies | Required completion witness |
|---|---|---|---|
| N0 Custody and independent expected topology | F01 F02 F17 F20 | none | 190 exact historical bodies retained, original input and approval identities accounted or explicitly unresolved; native installed read-only census by generation, tier, node, claim, CAS and Own units; independent manifest/graph ownership coverage oracle. No production changes. |
| N1 Authoritative read path | F06 F07 F08 F09 F10 F10a F11 | N0 evidence contracts | Recovered 91-node/272-claim staging witness returns all claim/revision identities; no cross-revision reasoning; stale mirror and tampered CAS fail closed for governing reads; missing/deleted/renamed/dirty/unknown anchors explicit; live freshness consistent for role/gotcha/invariant; snapshot identities and query/briefing semantics coherent. |
| N2 Ownership projection and bounded retrieval | F02 F05 F12 F13 F14 F21 | N0, N1 interfaces | Independent expected scope coverage against package/file/symbol topology; complete graph vs scoped/partial distinguished; valid dependency and reverse dependency evidence; all supported fact families render meaningfully or explicitly refuse; 12/13/17/64-child and dense fact controls enumerate every omitted item with exact paginated retrieval; identical authority/limitation labels in host and desktop context delivery; actual prompt budget measured. |
| N3 Native delivery and continuity | F20 F22 | N1/N2 contracts | Actual native authorized delegation + native Relay global/step-local units + tool delivery + direct UI/session path; capture exact source/claim/unit hashes and request bytes at runner LLM boundary before and after compaction/restart, validate changed source refusal and foreign context isolation. Restore only required active units from typed bindings; explicitly hold if unavailable. Preserve existing header/resume and Relay revalidation. No unsupported adapter work. |
| N4 Genesis/native publication & reconciliation | F01 F03 F17 | N0/N1/N2 | Stable release-tree requalification of all 190 documents (169 direct/dependency-affected, 21 provenance uncertainty at previous pin), immutable old approval history, native source and review binding; reconcile typed documents, observations, governed facts and Own units/exclusions. Portable native export/import readback on clean clone/restart. No authority laundering. |
| N5 Library discovery and read performance | F15 F16 F18 | N0/N4 candidate | Full format/record accounting; explicit configuration absent vs invalid/missing donor; search recall/precision against known queries, source links and abstention; cold/warm and concurrent real-corpus latency/size measurements; identity-bound caching/lazy read preserves full validation. |
| N6 Semantic quality and usefulness | F19 F20 | N3/N4/N5 | Exhaustive artifact/claim census, all critical governing claims independently reviewed, held-out native-seat tasks with/without Atlas under matched budgets, exact retrieval/delivery receipts, no known false current governing claim. |
| N7 Merge-driven incremental maintenance | F04 | N0–N6 | Independently verify affected expected ownership units and source closure on prospective merge trees and actual merge identities; adds/deletes/renames, index gaps, failed/unknown states, restart and superseding commits; qualified generation activation atomic with fail-closed stale reads. Only after synchronized baseline activate required root and module CI. |

All F01–F22 and F10a have a named owner work package; F23 excluded by owner scope. Work packages may overlap in scope, not overwrite each other's evidence. A successful defect-reproduction test is evidence of a defect, not evidence of a fix.

## Next native verification slice

Start with N1 and N3 as independently scoped regression designs. For N3, build on the existing native runner captured-request fixture and actual Maestro authorization/session admission; use a real verified scratch Own artifact and a deliberately lossy compaction. Unlike the prior synthetic-format prompt probe, prove the exact bodies were selected by the real authorization path. Repeat with a changed anchor after compaction (must hold/revalidate, not inject stale authority) and with a native Relay step whose own context must stay bound after compaction. Scripted provider captures are deterministic integration evidence, not real-model consumption. The latter remains N6. Preserve the scope of the user's product.

## Evidence index

- [Custody and recovery](RECOVERED-CONSUMER-WITNESS.md)
- [Historical requalification](REQUALIFICATION-WORKLIST.md)
- [Authority controls](inventory/authority-negative-controls.json)
- [Ownership census and density](inventory/ownership-census-and-density.json)
- [Native delivery evidence](inventory/provider-delivery-witness.json)
- [Qualification gates](QUALIFICATION.md)
- [Findings](FINDINGS.md)
