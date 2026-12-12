# Genesis Block 2 evidence archive

**CONSUMER_EXECUTION_COMPLETE / PAIRED_REVIEW_PENDING**

This preserves the completed fourteen-case consumer execution `genesis-block2-20261212` and its original frozen paired-review inputs. It contains no paired verdict and assigns no consumer PASS. Block 1 remains closed.

## Where to inspect the evidence

| Path | Preserved evidence |
| --- | --- |
| `results/CASE/answer-original.md` | All 14 complete original captured answers, without editorial changes. |
| `results/S1-04-D03/process-receipt.md`, `results/S1-04-D04/process-receipt.md` | Subsequent original process declarations, separate from the answers. |
| `observed-progress.json`, `execution-state.json` | Unchanged snapshots; progress recorded at `2026-12-12T20:37:55.094250+00:00`. |
| `restoration-result.json` | Exact-candidate restoration outcome and limits. |
| `consumer-instructions-file-transport.md`, `transport-adapter.json` | Actual prospective file-delivery adaptation from D03. |
| `historical/` | Original literal-delivery instructions, frozen plan/public cases, and closed Block 1 snapshot. |
| `scripts/` | Exact operation wrapper, native bridge, relay, settings, accounting, and review-packet builder source. None was run for archiving. |
| `judging/` | Original assessment contract, packet manifest, and current actual judge handles. |
| `raw-evidence.tar.gz`, `raw-evidence.index.json` | Complete selected captures and restoration/custody evidence, with every member's size and SHA-256. |
| `review-input.tar.gz`, `review-input.index.json` | Separate byte-identical archive of all 15 original frozen review packets. |
| `archive-index.json` | Staged-file inventory, excluding itself to avoid self-reference. |

## Exact identities and restoration

| Identity | Value |
| --- | --- |
| Historical archive commit | `f9fb680c45fd9abe873deff11ea349e9bca55dfb` |
| Source C | `96f273df8a5896e6aef0343b60d5a424ba5e2f66` |
| Runtime R | `34da8aa2aa2685324894aa3f8c52cfcf6d525b12` |
| Candidate | `5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04` |
| Generation | `0c9177938463ca14c2736685a4af4e0609c522990b54fe6152b8cc066a9b835f` |
| Ownership manifest | `d134a53fb1afce72bacf7323fc20bac1ac8d40e8129ce6b188a6bd40bcf4daa0` |
| Evaluation plan | `613657cc498650f2e6ec4b0561bc5f8731ed4808eddd4fab15da9858e5b5355d` |
| Obligation set | `182f5882b8dba325470e3eb6d43b643899687c7e2965888b4c8ea5f6e0630f8e` |
| Restored prepared-file SHA-256 | `0f142e3c2bafdce7fd061b95565010c8944bbe9372466fa1401cd260c23dba85` |

The raw bundle retains complete `restoration-operations/prepare-01/`, `init-store-01/`, and `admit-restore-01/` stdout/stderr and receipts. Each recorded operation exited 0. The single admission restoration records `emission.ok: true` and `emission.data.emitted: true` for these exact identities, with no new Block 1 semantic decisions. Native initialization supplied the new store device/inode. Actor/ratifier `/root` were nominal declarations, not authenticated human identity.

`carrier-assembly-initial.json` remains historical. The final `carrier-assembly.json` supersedes it with 674 verified file observations and no missing/mismatched files. `input-payload-restoration.json` preserves the initial interrupted copy disclosure and its final 656 verified manifest entries. Initial incompleteness is not rewritten.

## Actual reader proof and case accounting

The raw member `traces/S1-04-D01/call-001/receipt.json` and adjacent `stdout.json` preserve an actual restored D01 read: `ready`, exit 0, 6,057 returned body bytes, and the exact evaluation identities above. Complete stdout: 45,810 bytes, SHA-256 `56c9b8a83a0c7e9c3e36e8d2bacab4a5d2d59338c6bfba84c376e004b6ff8f36`. Every other call likewise retains its full request, query, policy, stdout, stderr, and receipt; none of those selected files was trimmed.

| Original case | Index calls | Read calls | Body bytes |
| --- | ---: | ---: | ---: |
| S1-04-D01 | 0 | 2 | 11015 |
| S1-04-D02 | 0 | 2 | 16132 |
| S1-04-D03 | 0 | 2 | 17114 |
| S1-04-D04 | 0 | 1 | 7476 |
| S1-04-D05 | 0 | 2 | 12019 |
| S1-04-D06 | 0 | 1 | 6787 |
| S1-04-D07 | 1 | 1 | 7477 |
| S1-04-D08 | 0 | 1 | 4958 |
| S1-04-D09 | 0 | 1 | 11282 |
| S1-04-P1 | 1 | 5 | 37435 |
| S1-04-V1 | 1 | 3 | 17802 |
| S1-O3 | 1 | 6 | 42393 |
| S1-04-F1 | 1 | 3 | 19495 |
| S1-04-A1 | 1 | 4 | 23034 |
| **Total** | **6** | **34** | **234419** |

All 14 original answers are present. The accounting snapshot records 40 actual operations and zero mechanical integrity errors. Its counts are execution evidence, not grades. The unchanged execution snapshot records `FOURTEEN_CONSUMERS_COMPLETE_PAIRED_REVIEW_PENDING` / `LITERAL_PACKET_DELIVERY_IN_PROGRESS`. Later review activity does not rewrite this snapshot.

## Capture and scope limits

D01/D02 used literal-message transport. D01 call-002 had a disclosed provenance-path typo (`s1/producers/b/b/source-manifest.json`), followed by a full corrected replacement before FIM and the answer. The original native response remained unchanged. The raw `transport/S1-04-D01/call-002/` directory preserves the superseded outgoing text, correction notice, replacement, chunks, and delivery report. It was a relay correction, not another native query.

From D03, consumers could read only the explicitly delivered stdout/receipt files for their own requested queries. This prospective adaptation granted no source/oracle access or budget reset. Access was instruction-bounded in a shared filesystem; there is no OS sandbox, provider tool-log attestation, or host-message-byte attestation. Complete answer files preserve captured visible final text. D09, V1, P1, F1, O3, and A1 were later exported by the same consumer handles under restricted self-transcription tasks after their answers were already frozen; that export was not a retrospective general access grant.

The frozen packets already contained selected original oracle excerpts after consumer completion. Their manifest remains `cbf29246434dc1c148c8115b9cedd50ff161c61f9c5196c31eb2d7462842d967`, with 15 packets totaling 332,175 bytes. The packet builder was not rerun. The raw reserved oracle and opaque index are excluded; only their recovery/custody receipts are included.

The frozen plan excludes eight original cases: `S1-O1`, `S1-O2`, `S1-04-M1`, `S1-04-M2`, `S1-04-D10`, `S1-04-D11`, `S1-04-D12`, `S1-04-D13`. Their obligations remain; no replacement or additional case was invented. The historical global 190-body archive, 69-body S1 population, nine-entry evaluation batch, and fourteen consumers are different scopes. This archive supplies no campaign-completion or effort percentage and does not discharge the separate 51 final obligations.

Product tests remain **NOT_RUN**. This preservation stage performed no native replay, new product CI, PR, merge, or production activation.

## Reconstruction

Extract each archive into an empty evidence directory. Native evidence member paths are relative to the execution base; older restoration/custody receipts are under `recovery/`. Review packet paths remain `judging/packets/`. Sidecar indexes provide every member's exact path, source path, bytes, and SHA-256. Packaging uses sorted POSIX paths, PAX regular files, mode 0644, zero uid/gid/mtime, empty user/group names, and gzip mtime zero/no filename. Exact archive round-trip and deterministic repeat packing were checked mechanically; no product test was run.

Original execution base: `/workspace/scratch/0aad3fcda615/genesis-block2`. Frozen inputs: `/workspace/scratch/da364b89d40c/block-2-recovery/frozen`. Runtime: `/workspace/scratch/c9b200e3f6e3/evaluation-runtime/installed`. Carrier: `/workspace/scratch/c9b200e3f6e3/runtime-review121-evaluation`. These historical paths do not guarantee future host availability. Preserved wrappers contain their original absolute paths/base assumptions; running them is not required to inspect the evidence. Reconstruction here restores evidence files, not a live runtime, store, or budget ledger.

Raw bundle: 334 complete files / 6,716,426 uncompressed file bytes; compressed SHA-256 `e86d21d381e22f1121b8c155013bca45e33ef38425b5ed1cdcd4874987af2f63`. Review bundle: 15 complete packets / 332,175 uncompressed file bytes; compressed SHA-256 `b1e543524034ddfd49b818f5f04be8793428865fb50a3e6743035b51b10e9d79`.

Excluded: runtime executables, full source/payload directories (`input-stage` and `plan-stage/evaluation-plan-payload`), credentials, environment dumps, unrelated workspace files, raw reserved material, and `CURRENT.md`. This is a reviewable local preservation stage; no GitHub write was performed.
