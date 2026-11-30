# Native qualification recovery and checkpoint contract

This operational contract preserves the existing work card. It does not change its bytes, approve a plan, authorize a worker, or mark the campaign complete. It applies to the isolated native qualification host; it does not restart or modify the owner's Orchestra.

## Three different facts

| Fact | Authoritative source | Meaning |
| --- | --- | --- |
| Execution state | Checkpoint's encrypted `technicalState` | `running`, `interrupted`, `failed`, `held`, or `waiting-owner`; never a qualification verdict |
| Native review verdict | Existing native review event, validated by Orchestra against its validation and context | `APPROVE`, `FIX_FIRST`, or `REJECT` |
| Qualification completion | The return contract and its required evidence chain | Only the complete chain permits `COMPLETE_NATIVE_QUALIFICATION` |

A successful checkpoint or Actions job is not an approval. An interrupted execution does not close the campaign. A native negative verdict ends that review phase and is reported with its findings. `APPROVE` permits the native presentation; execution still requires the owner's actual authorization. A question from the owner is not authorization.

The pinned runtime's `recordReview` accepts only those three native verdicts and requires a confirmed blocking finding for a negative verdict. `HOLD` from an operator handoff belongs to the operational/campaign state; it is not a supported `maestro_record_review` verdict. Do not invent a finding or expand the review schema to force an infrastructure interruption into a native judgment.

## Custody before another provider turn

`script/sol-native-checkpoint.py` requires Python 3.11 or later and the existing `age` encryption tool. It uses SQLite's online backup API, including committed WAL pages, for both `orchestra.sqlite` and the companion Relay `authoring.sqlite3`. It reads the source databases without modifying them, prepares the copies in memory, and encrypts them together before writing anything to the destination. There is no plaintext-export mode.

Before hashing a serialized copy, the operator sets its file-format header bytes 18 and 19 to rollback mode, following [SQLite's documented deserialize requirement](https://sqlite.org/c3ref/deserialize.html). The online backup has already captured committed WAL pages; this conversion affects the copied image's storage format and leaves SQL rows, event payloads, and the source databases unchanged.

The save command requires an explicitly supplied, existing destination directory and an authorized native `age` public recipient. It creates no destination, key, integration, or secret. Do not generate a production identity on an ephemeral runner. The private identity belongs in the already authorized recovery environment; save needs only the public recipient.

```sh
python3 script/sol-native-checkpoint.py save \
  --database "$SOL_NATIVE_DATABASE" \
  --authoring-database "$SOL_AUTHORING_DATABASE" \
  --destination "$SOL_CHECKPOINT_DIRECTORY" \
  --recipient "$SOL_CHECKPOINT_RECIPIENT" \
  --session-id "$SOL_NATIVE_SESSION" \
  --technical-state running
```

The two outputs are an opaque `checkpoint-<id>.age` and its `checkpoint-<id>.receipt.json`. The public receipt contains only format, opaque identifier, ciphertext filename, ciphertext hash/length, and readback flags. Session identifiers, sequence numbers, technical state, transcript, work card, and database are inside the encrypted payload.

The save command proves ciphertext readback at the supplied destination. It does **not** prove that a runner-local directory survives runner disposal. The host workflow must finish transferring both files to its authorized durable destination and verify transfer success before accepting the checkpoint. Upload only the two explicit encrypted-checkpoint outputs. Never upload the source database, runtime configuration, identity file, general temporary directories, or decrypted manifest.

Wire saves at accepted stage boundaries and periodically during long review work. The operator monitors each connection's SQLite `data_version` throughout both acquisitions and refuses a pair if either source receives a committed change during that interval. It never claims that two independent SQLite backup calls are an atomic cross-database transaction. At a busy boundary, arrange a quiet capture without terminating the owner or withholding review tools, then retry the checkpoint. Preserve earlier immutable checkpoints. Save again before orderly shutdown. A final cleanup upload alone cannot protect work lost during abrupt termination. If encrypted transfer fails, keep the last accepted checkpoint and report a technical custody failure; do not print private payloads or manufacture a native verdict.

## Credential exclusion and preserved evidence

For the runtime schema at `cd9a06ce3aa7c568109cd57e5ce3b7ee39d47207`, the exporter replaces `credential.value` with `{}`, clears the access/refresh tokens and expiry of `account` and `control_account`, and clears `session_share.secret`. It preserves identity rows, labels, account selection, foreign-key associations, and all other metadata. `{}` is deliberately not a valid native `Credential.Value`; the credential decoder ignores it until an authorized native reconnection replaces the unusable credential. Existing sharing secrets are also unusable and must be renewed through the native sharing flow before sharing. The source databases are untouched.

The exporter checks structural and foreign-key integrity and compares hashes of the native event, sequence, session, message, input, and context-epoch tables before and after exclusion. It preserves every Relay authoring table and records their hashes. Event payloads and seals are preserved; the exporter does not redact or rewrite transcripts. Consequently, encrypted payloads remain private even after known credential values are removed. This is not a claim that arbitrary historic text or a workflow body is free of secrets. Other runtime schemas require a review of their credential storage before using this operator.

The encrypted manifest's `nativeVerdict: null` means that this operator does not evaluate native authority. Existing review events remain in the database. The checkpoint receipt never replaces `maestro_record_review` or the native validation of that record.

## Readback and restoration

On the authorized recovery host, the private identity file must have owner-only permissions. No key value is passed in argv or printed.

```sh
python3 script/sol-native-checkpoint.py verify \
  --checkpoint "$SOL_CHECKPOINT_FILE" \
  --receipt "$SOL_CHECKPOINT_RECEIPT" \
  --identity-file "$SOL_CHECKPOINT_IDENTITY_FILE"

python3 script/sol-native-checkpoint.py restore \
  --checkpoint "$SOL_CHECKPOINT_FILE" \
  --receipt "$SOL_CHECKPOINT_RECEIPT" \
  --identity-file "$SOL_CHECKPOINT_IDENTITY_FILE" \
  --output "$SOL_NEW_DATABASE" \
  --authoring-output "$SOL_NEW_AUTHORING_DATABASE"
```

Verification authenticates age decryption, checks the outer ciphertext hash, checks both inner database hashes, runs SQLite integrity checks, and reads back native history, the session sequence, and all Relay authoring tables. It prints only the public receipt and verification flags. Restoration requires two distinct new database paths inside existing owner-only directories outside a Git working tree. Both must restore successfully before starting the isolated host. The operator never replaces an existing database, creates an event, clears an ownership claim, starts a provider, or grants permission. Reconnect provider credentials through the native authorized flow after restoration. Preserving a historical event or identity does not grant fresh runtime execution authority.

The implementation uses memory for the database copies and encrypted bundle and supports each database snapshot up to 1 GiB. This is an explicit operator capacity limit, not a review tool-call budget.

## Recovering this campaign

The former host restored an earlier checkpoint around sequence 5310. If that checkpoint still exists, it may preserve the original session identity; the original ID must not be declared irrecoverable before inspecting it. It does not, by itself, prove that the current validation around sequence 5688 or later review events survived.

After authenticated restoration, inspect the actual native records. Reuse only events present in the recovered database and accepted by Orchestra. If the current work card's validation/context is missing, revalidate the exact preserved card through the native API and record new events with their own real identifiers. Keep a recovery link to the earlier attempt. Never insert handoff event IDs into SQL to simulate missing evidence, claim the older snapshot contains newer records, or overwrite the card to avoid its hash check.

Existing child scopes are write-once. The repaired runtime explicitly creates governed review scopes with `toolCalls: null`; it does not migrate a restored child's earlier numeric scope or erase historical instructions. If a surviving child already has the earlier scope, preserve it and use a supported, explicitly linked new review attempt/validation where required. Do not overwrite the old grant or reuse an identifier with different content to force adoption. Preserve the original card bytes; if its fixed runtime binding is incompatible, record the necessary contract revision openly before execution.

The reusable `.github/actions/sol-native-checkpoint` action performs capture and durable encrypted artifact upload at a quiet boundary. Its artifact ID and digest identify the accepted transfer. The `sol-recovery-check.yml` workflow verifies an actual upload, download, and paired-database restore using synthetic data. Applying this mechanism to the live host still requires its private databases and an authorized public encryption recipient; fixture success is not evidence that the expired live Session was recovered.

The current Mac and its private source material may be unavailable. In that situation, implementation and fixture CI can qualify the recovery mechanism, but they cannot complete the native review or emit its approval. Record the concrete missing custody input; retain the campaign as open.

## Review closure

The plan review covers the seven existing controls C1, C6, C7, C10, C12, C20, and C32. C22 remains deferred. Every control needs its evidence and disposition; each blocking finding must identify the violated control and the correction or missing evidence. After that finite coverage is complete, consolidate and call the native recorder. Keep its tool available during the review. Do not turn a transport failure, tool budget, or checkpoint into a verdict.

The native record must be read back and included in an accepted encrypted checkpoint before relying on it beyond this executor. A negative verdict is communicable and ends the review phase. An approval can proceed to the native owner presentation. Later gates and the final return contract remain in force; this recovery contract does not waive them.

## Verification gate

Run the fixture tests on Linux GitHub Actions only:

```sh
python3 script/test-sol-native-checkpoint.py
```

The fixture creates ephemeral age identities only inside the test job and uses the repository's actual native schema for the relevant identity, account, credential, and event tables. It exercises committed WAL and an uncommitted writer, full encrypt/verify/restore of both databases, credential exclusion without identity or history loss, preserved non-null credential references, ciphertext tampering even with a recomputed public hash, the wrong identity, unavailable custody inputs, missing session or authoring database, existing restore destinations, public plaintext destinations, and safe error output. It never uses a real user database or provider credential.
