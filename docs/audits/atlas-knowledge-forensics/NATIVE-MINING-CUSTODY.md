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

**Not done:** full independent 295-envelope chain restore and hash/semantic address validation; full individual CAS byte verification; evaluation or binding publication. No external model calls, data export, or activation. No native production-store access. Keep this material quarantined as historical candidate evidence and use the original governed recovery path; do not promote blindly.

## Additional tracked-store search

15 targeted branch roots were read: genesis-run-fix, atlas-knowledge-check, atlas-knowledge-data, atlas-knowledge-diagnostics, atlas-knowledge-run, atlas-knowledge-resume, genesis-knowledge-merge, genesis-knowledge-resume, atlas-own-semantics, mine-ac04, mine-ac05, mine-ac06, mine-ac07, mine-ac0809 and ac03-direct-mine. Each had the same two .atlas subtrees.

- Members tree `7297c0136b0456ea2d2f6d0f3f89311794b20ba2`: recursive, nontruncated; only orch/memory/logbook.jsonl (1,908 bytes).
- Project tree `c7eef0b578036f082b48d8cbdd38dbf858a73cce`: recursive, nontruncated; only board.jsonl (57,364 bytes) and orientation.jsonl (2,592 bytes).

No tracked .atlas knowledge event log, native projection, staging or CAS root was found in these scoped trees. This does not rule out other historical refs, local ignored stores or retained external artifacts. The 272 staged pairs are not the alleged tens of thousands of facts; that broader population remains UNKNOWN.

## Next recovery order

1. Verify the entire checkpoint chain in an authorized isolated scratch environment using the pinned recovery contract; account for every original response, staging row and CAS object, preserve unresolved request and prior missing-run gap.
2. Independently locate/census actual installed project and donor stores and portable export logs, not just the historical mining or documentary generation.
3. Map documentary, candidate and governed fact identities to explicit consumers/exclusions; requalify against the stable source revision. No blanket regeneration, no production merge/activation or guard enablement before qualification.
