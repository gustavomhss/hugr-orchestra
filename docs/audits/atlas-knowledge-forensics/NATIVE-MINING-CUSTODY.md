# Native mining custody — separate from the Genesis S1–S5 documentary corpus

Status: **historical candidate material located; publication and current operational authority NOT ESTABLISHED**.

## Original production evidence

[PR 1291](https://github.com/gustavomhss/hugr-orchestra/pull/1291) is OPEN, head `c9b8e54cbf2c6c2c4bb59bbda2dc878430a54085`, branch genesis-run-fix. The PR and its pinned [replay source](https://github.com/gustavomhss/hugr-orchestra/blob/c9b8e54cbf2c6c2c4bb59bbda2dc878430a54085/script/atlas-genesis/checkpoint-replay-source.json) describe the distinct mining workflow.

- [Production run 42012088507](https://github.com/gustavomhss/hugr-orchestra/actions/runs/42012088507) completed **failure**, exact head `15c81581f5e158822f7019d51acb52ebbb9763b4`; historical report 104 dispatches, 103 completed responses, one unresolved, 274 admission events (not unique claims). Earlier failed run 41974029272 reported no artifacts; original missing responses remain unresolved.
- [Exact replay run 42056319550](https://github.com/gustavomhss/hugr-orchestra/actions/runs/42056319550) completed success, head `aa8b55fe75ce9f53045ac2bc8f5f89e0fa012291`; historical report says 103 response files, 104 usage identities and 365 CAS files were byte-compared. Current artifact listings for both runs and 41970192259/42011131936 were empty. Exact replay artifact 13429298842 returned HTTP 404 on direct download. Do not infer destruction from that route.
- Subsequent workflow runs 42081252709 and 42087075694 report success on the same unmerged branch. These statuses alone do not establish additional mining, publication or activation.

## Newly established independent custody

[Checkpoint branch at pinned commit](https://github.com/gustavomhss/hugr-orchestra/tree/d17066d00961c523e5da4d41327168d275183e2c/runs/42012088507-1) contains the production recovery tree `45cce478bf7fa8a0443c9062035be33d4fafe962`: all **295/295** contiguous gzip envelope names, 13,444,587 compressed production bytes, plus four transport files. This is not a project .atlas root; the earlier .atlas search returning unavailable on genesis-checkpoints did not inspect its runs directory. The full tree was nontruncated.

Both endpoint gzip bodies were fetched, independently hashed against the pinned replay receipt, decoded with stored/fixed/dynamic DEFLATE tests and CRC/size validation, then the actual staging head bytes were hashed against the historical digest. A second read independently counted the row claims and reference memberships.

| Metric | Sequence 1 | Sequence 295 |
|---|---:|---:|
| Unique staging places | 7 | 91 |
| Unique (nodeKey, claim) pairs | 9 | 272 |
| Multi-claim places | 2 | 77 |
| Maximum claims per place | 2 | 4 |
| Declared CAS paths | 18 | 365 |
| CAS payloads embedded in endpoint | 18 | 3 |
| Malformed/duplicate rows or missing declared CAS refs | 0 | 0 |

All 9 initial pairs remain; 9/9 have identical fact/answer references and matching declared CAS payload digests. There are 263 new unique pairs. This independently corroborates the historical count without interpreting claim strings as globally unique facts, or granting candidate authority. Only three CAS payloads are physically embedded in the final delta envelope; full recovery requires all prior payload references.

- [Pinned production tree + endpoint verification](inventory/native-mining-checkpoint-custody.json).
- [Independent staging and CAS reference census](inventory/native-mining-staging-census.json).

## Complete independent scratch restoration (2026-12-07 local)

Native restoration **PASS_HISTORICAL_CUSTODY_ONLY** at [CI run 47960900742](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47960900742), job 147122727170, head `fb638ef88e6e82a1ca8cf87c55df52900559ea6a`. It ran the pinned historical kernel and restoreChain in a disposable Linux directory, with an additional independent chain/payload/blob/inventory check. [Second run 47961130951](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47961130951) reproduced the native step PASS. Both workflow conclusions were failure because the separate S5 body test was red.

- All 295/295 gzip envelopes, 88 snapshots, 452 unique embedded payloads (537 embedded occurrences), and 104 dispatches reconciled. 103/103 recorded responses restored, one dispatch remains unresolved with its original identity.
- 272 unique staged node/claim pairs at 91 places; all 9 initial claims and 18 initial CAS entries preserved; 365/365 native CAS addresses verified using the historical canonical implementation and full byte inventory SHA-256 `56708a724e2f232d2bd4ede1653180d733d8970bd2d29e55f81df30ea7c10fe8`. Restored staging SHA-256 matches `886718d6d90f5a583dbab10d9785bed0b18b62763596e12810a8715c9bccc314`.
- All four negative controls refused: missing initial checkpoint, reordered initial checkpoints, corrupt gzip, incorrect run identity. No model calls, governed publication or activation. No original response/CAS bytes were uploaded; sanitized hash/identity receipts only.
- [Durable native summary](inventory/native-mining-restore-proof.json), [reproducible verifier](tools/verify-native-mining.mjs). Artifact 16123921405 (first run) retains detailed sanitized receipts; its expiry is not a loss of the pinned checkpoint source. The verification-only workflow lives on `atlas-knowledge-forensics-custody-ci`, not dev or the main forensic branch.

**Not done:** candidate semantic evaluation, new review/binding, governed publication, independent census of the current installed project/donor stores. The original failed mining run remains failed, the unresolved dispatch and earlier missing-run gap stay explicit. Keep the recovered 272 staged claims quarantined; do not count them as published facts.

## Additional tracked-store search

15 targeted branch roots were read: genesis-run-fix, atlas-knowledge-check, atlas-knowledge-data, atlas-knowledge-diagnostics, atlas-knowledge-run, atlas-knowledge-resume, genesis-knowledge-merge, genesis-knowledge-resume, atlas-own-semantics, mine-ac04, mine-ac05, mine-ac06, mine-ac07, mine-ac0809 and ac03-direct-mine. Each had the same two .atlas subtrees.

- Members tree `7297c0136b0456ea2d2f6d0f3f89311794b20ba2`: recursive, nontruncated; only orch/memory/logbook.jsonl (1,908 bytes).
- Project tree `c7eef0b578036f082b48d8cbdd38dbf858a73cce`: recursive, nontruncated; only board.jsonl (57,364 bytes) and orientation.jsonl (2,592 bytes).

No tracked .atlas knowledge event log, native projection, staging or CAS root was found in these scoped trees. This does not rule out other historical refs, local ignored stores or retained external artifacts. The 272 staged pairs are not the alleged tens of thousands of facts; that broader population remains UNKNOWN.

## Next recovery order

1. Complete scratch custody proof for the known checkpoint chain: DONE; preserve the unresolved request and earlier missing-run gap. Do not treat the successful recovery check as a successful original production run.
2. Independently locate/census actual installed project and donor stores and portable export logs, not just the historical mining or documentary generation.
3. Map documentary, candidate and governed fact identities to explicit consumers/exclusions; requalify against the stable source revision. No blanket regeneration, no production merge/activation or guard enablement before qualification.
