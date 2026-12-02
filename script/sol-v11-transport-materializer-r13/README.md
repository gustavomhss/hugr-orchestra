# V11 private materialization for transport r13

This source package prepares an additional private filesystem archive from retained evidence after the source host stopped during Standard review. It creates no native input, starts no provider or service, opens no native database, executes no product test, and grants no authority.

## Actual source boundary

The source is Actions run 46870857460, job 143434617692, attempt 2, running runtime 541ca9da4779a96a11eb6e0df36ec3c9aaf14127 with case 3c199f8ba92a808da542b387ef869dacf73cf9a2. The final checkpoint c4221d44f7fd45a3b5ee14e44f1acdb2 retains the interrupted parent Tool.Call at sequence 7572 and parent frontier 7574. No Standard receipt or current call outcome was observed. An older Step.End is preserved as history and is not treated as completion.

The final ZIP, readonly observation, and complete database inventory are separately pinned in source-oracles.json. The inventory includes all 75 noncredential tables, 486 Sessions and 487 aggregate heads. The materializer copies the complete inventory; it does not reduce preservation to the 13 directly relevant Sessions. Actual paired database bytes are identified by their observed hashes. It does not invent an internal encrypted checkpoint manifest digest.

The three host attributions stay separate:

- Historical runtime delta: source run 46811122274, job 143221740085, attempt 1.
- V11 preparation, C6, native plan, CURRENT context and VALID: source run 46870857460, job 143434617692, attempt 2.
- Future execution host: absent from this archive and required as a separate actual observation in the later transport binding.

## Inputs and byte oracles

The CLI requires an explicitly pinned private source map and an explicitly supplied captured-files directory. The source map has schema sol-v11-materialization-sources-r13 and maps every named oracle to an absolute retained file, plus nativeInputs, nativeRevision, capturedFiles, additionalFiles and publicBootstrap directories and the permissionPreparation file. It contains no defaults for missing private sources.

The current Git index must be the captured 2,149,336-byte file whose SHA256 is 8172d4007c780cdce979334ff866d826cd723a8d2e3c08d45d6a7c0f9ae47992. The older bootstrap index is refused. All three captured TUI files and the retained V10 arm/completion files are copied against their observed capture descriptors.

The native card and intent are exact retained bytes. Validation bindings retain all five native Tool.Success fields, including reviewBaseSHA, and compare that base to the actual VALID. Original admission inputs, prompts and requests are retained unchanged; this package does not author or submit the future recovery prompt.

The two maps in preparation.v11HistoricalMaps are decoded exactly and checked against their original independent hashes before being placed in operator/native-v11-historical. Original r11 maps and restoration/binding documents remain at their historical paths. The active V11 pointer and the old V10 pointer backup are both retained.

The old fixed credential namespace and volatile host markers are preserved under operator/history-r13/source-46870857460 with the complete original relative path. In particular, an old operator/credential-rehydration-v10 marker is not installed in the fresh active credential namespace. No credential secret or ledger key is read by this materializer.

## C6 documentary reconstruction

The actual V11 C6 readback and actual attempt object are recovered against the already observed stage hashes. The four runtime fixture sources are byte-exact qualified copies. The already qualified C6 serializer and readable derivative function recover the original manifest/readable files and must meet their actual byte/hash oracles. Their CLI/staging/test paths are never called. This is preservation of the source-host evidence, not a new C6 run or a fresh host verdict.

Qualified imports compile the already checked source bytes in memory. They do not reopen a pathname for execution after checking a different byte buffer.

## Output and refusal behavior

The output is a fresh private directory containing attempt.json, manifest.private.json, supplement.private.zip and materialization-readback.json. Files are exclusive, checked after writing, and read-only. The ZIP is deterministic and uncompressed, with exact member names and modes. The output is plaintext private staging and must remain private. Existing approved encryption and custody are separate steps.

The archive is only a supplement. The retained legacy base cohort, paired checkpoint and private Git objects remain required for restoration. This package does not restore or mutate a worktree, common Git directory, runtime, native history, source file or host.

Reads reject symlinks, hardlinks, group/world-writable or unowned files, noncanonical paths, changes during a read, invalid hashes, duplicate JSON keys and unsafe destinations. A refused or partial output is preserved for reconciliation; automatic retry or overwrite is not provided. Current index, historical credential markers, all native records, immutable intent and the original C6 attribution cannot be replaced by an inferred or regenerated equivalent.

## Qualified invocation

Only after the exact source manifest passes actual Actions Linux qualification, the sole operator may invoke the materializer with:

```text
python3 materialize_v11_r13.py
  --source-manifest-sha256 <qualified-source-manifest-sha256>
  --sources <absolute-private-source-map.json>
  --sources-sha256 <observed-private-source-map-sha256>
  --captured-files-directory <actual-retained-capture-directory>
  --out <new-private-directory>
```

The private source map and all resulting archives/readbacks are excluded from public CI publication. Missing paths must be resolved to already retained files before invocation.

## Linux qualification

The 29 synthetic tests exercise the real materializer and exact imported C6 functions with synthetic private data: end-to-end archive preservation, whole database inventory, original host attribution, native bindings and review base, current index, historical maps, credential-marker remapping, prompt/intent integrity, path safety, C6 oracles, and refusal of repeated output.

No tests were run on the authoring machine. The workflow verifies every source member and records actual Actions source/run/attempt and actual step outcomes. Source qualification is not a native Standard APPROVE, C6 result, recovery admission, or mission completion.
