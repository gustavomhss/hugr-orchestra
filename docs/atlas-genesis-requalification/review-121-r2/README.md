# S1-121-R2: complete review after conversation recovery

This is a new independent documentary review of `s1.api.schema-contracts`,
`s1.api.session-contract`, and `s1.api.surface-disposition`. The old S1-121
handles were unavailable in this conversation; no continuity of their contexts,
acknowledgements, or votes is claimed. The six earlier S1-118/S1-119 documentary
decisions remain preserved under their own identities.

## Fixed input

The repository recovery snapshot is `bdde4d70f96972b28283684604f73546004b3306`.
The product comparison baseline remains `96f273df8a5896e6aef0343b60d5a424ba5e2f66`.
The three bodies and the 21 documentary criteria are unchanged from the frozen
S1-121 packet. This round changes neither the original 50-criterion campaign
contract nor the remaining runtime, reader, consumer, preservation, and integration
obligations.

Both reviewers receive the same 21 original blocks (592,370 UTF-8 bytes), plus
16 reconstruction blocks (465,874 bytes) containing all 207 previously delivered
evidence records. Their literal evidence payloads total 292,645 bytes and match
every recorded size and SHA-256. The reconstruction contains no transferred
semantic vote. The custodian alone handles the preserved reserved cases.

`input/reconstruction.json` records the exact sources, ranges, hashes and block
partition. `input/reconstructed-reuse.md` preserves the additional input actually
read. The original packet remains at `../review-121/dispatch-packet.md`.
Original public blocks can be reconstructed from its byte boundaries without
rewriting the original evidence.

## Independent executions and actual delivery

- Custodian: `/root/gene10_custodian`.
- J1: `/root/gene10_custodian/review121_j1`.
- J2: `/root/gene10_custodian/review121_j2`.

The two reviewers were created with `fork_turns: none` and no model override.
These are actual conversation-scoped handles, not globally unique provider
execution IDs. Model diversity, provider token usage, monetary cost, and hidden
physical attempts are not exposed and are not inferred.

The fixed finite round consists of these three bodies, both complete reviews,
and any mandatory localized corrections returned to the same two identities.
Both cover every one of the 21 documentary criteria. There is no third vote or
replacement of a veto. New revisions, if required, receive their own hashes and
delta review records; input files for this round remain immutable.

The dispatch and custody receipts distinguish delivery from actual reading.
Reviewers record their own complete reads and any recovered output truncation.
The receipts are operator records, not host-exported or host-hashed transcripts.
The shared filesystem supplies instructional separation, not technical isolation.

## Qualification of the review process

The historical `execute-genesis` skill at
`ee2521a5b966bd505cc95bd1c733e09e12f33531` specifies reviewers without tools.
This round actually transported the frozen bytes through local file-read tools,
with identity checks and private output artifacts. It did not reproduce that
literal no-tool mode. This difference remains an explicit process limitation;
it is not silently waived or presented as a semantic, runtime, or integration
approval. Reviewers were limited to the frozen input, without external discovery,
product execution, source changes, or consultation of each other's decisions.

The resulting public judgments and their scopes must be read verbatim. A
documentary verdict never supplies native binding, full campaign acceptance,
production activation, or merge authority. Historical records, candidate results,
and prior blocked native outputs remain immutable.

## Reproduce the public transport

From the repository root, use Python only for deterministic document assembly:

```bash
python3 docs/atlas-genesis-requalification/review-121-r2/reconstruct-public.py \
  --source-directory docs/atlas-genesis-requalification \
  --output-directory /tmp/genesis-review121-r2-input
```

The helper verifies exact hashes and returns a non-complete reconstruction if
any prior evidence payload is missing. It does not execute product code, review
the bodies, issue model requests, create approvals, or publish knowledge.
