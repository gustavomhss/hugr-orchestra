# Qualified same-ID credential refresh — R14

This package adds one explicit credential refresh at the already observed terminal parent head 7596. It never replays the original COLD marker, initializes or restarts Serve, creates a credential ID, posts a Session input, or invokes a model turn. The original COLD receipt and completion gate remain immutable historical proof.

The only native write is the unchanged exported call:

    yield* credentials.update(id, { value })

The target remains cred_2342217a90011cSCOUs58E33uJ, provider xai, label sol-native-tutubom-46773168140, metadata {type:key}. Before inspection/application, all nine rows must be sealed. The target must already decode to a Key; the other eight must still decrypt to the existing empty placeholders. Application requires the candidate key to differ from the currently stored key and the new declared expiry to be strictly later than the actual original COLD expiry. The candidate must retain at least3600 seconds of validity before and after application, and an independent HTTPS model-list probe must return200 with grok-4.7 present.

## Qualified dependencies and current boundary

The new package keeps qualified_credential_r12.py89f9 and credential-native-v10.ts207645 byte-exact under qualified/. The TypeScript refresh source is derived by twelve individually checked exact replacements. The derivation is retained in native-source-derivation.json. It changes the namespace, decoded-target precondition, old-ciphertext binding and readback schema; it retains the sole update statement and original Credential/Layer/Cipher imports.

The installed HandoffR3 manifest5de7 and unchanged COLD manifestc670 are loaded and verified in full. Their existing pre-Task guard checks current runtime source/process/cipher/configuration, physical filesystem, historical view/index epoch, restored native prefixes, current old plan/VALID/pointer, thirteen permissions, absent new arm, current custody and terminal idle parent7596. This refresh generation cannot run after R14 changes the plan or parent boundary.

The database snapshot uses the unchanged qualified q.snapshot and same_id_delta logic. A fresh read-only current binding supplies exact event count/head/id/seal/raw digest for the same three historical Session identities. The original restoration binding is never edited. The old snapshot's hardcoded display labels7447/125/38 are removed from the new projection and replaced by actual verified sessionHeads. Nine complete sealed credential descriptors, all noncredential table/schema/migration hashes and database inode/device/mode/owner identity are compared before and after.

Only the target valueSHA256 and native time_updated may differ. The other eight rows, every noncredential table, old native history, configuration, runtime process and cipher identity must remain unchanged. The before credential projection must exactly equal the actual original COLD receipt's after projection.

## Native source and process visibility

The source inspection establishes that runtime541 Credential.get performs a fresh SELECT by ID. Integration connection/model resolution obtains the current credential during each new turn/vote; this supports subsequent lookup of the refreshed database value without restart. This is source-based reasoning, not a claim that a Serve model turn was executed by qualification.

Inspection, application and verification use separate native helper processes with the same database/cipher paths as Serve. Only sanitized tagged metadata is returned. Untagged native/provider stdout and stderr are never retained or printed. The fresh-process readback proves the stored new key matches the in-memory candidate. It is not labeled as a generated model turn or a separate Serve readback.

## Real Linux qualification

The workflow verifies every source member, transpiles native_refresh_r14.ts with the pinned Bun1.3.14 without executing it, and runs sixteen real unittest methods on hosted Linux. Those tests use explicitly synthetic SQLite/native/API data. They verify exact TypeScript derivation, actual SQLite current-boundary projection, nine-row/table delta refusals, canonical receipt linkage, expiry, process/head, source pins and original COLD gate retention. They never open a live credential database, read an owner auth file, call the native Credential API, probe a provider, or claim a live credential refresh.

Artifacts are source-manifest.json, source-roster.json, run-metadata.json, test-results.json, test-outcomes.json, tests.log and native-transpile.log. The ordinary report/outcomes use the existing r13-handoff-results qualification format. The root operator must acquire and verify the actual source/CI before installing or invoking this package.

## Installation and public packet

Install the exact qualified members in the new canonical directory:

    /home/runner/work/_temp/sol-native-recovery/operator/credential-refresh-source-r14

Existing dependency directories remain operator/handoff-source-r13 and operator/credentials-source-r13. Source installation is exclusive and does not execute the package.

A public packet has exactly these fields:

    schema: sol-native-credential-refresh-packet-r14
    phase: inspect or apply
    sourceManifestSHA256: actual frozen package SHA256
    executionHost: actual runID/jobID/attempt/workflowSource/branch tuple
    expectedParentHead: 7596
    priorObserverSHA256: 913da408ebf506890ed55ff76dec50dffee44a8f4c4727ca9e26d9909bd55317
    contextHashes: the exact three qualified transport context hashes

The apply packet additionally contains inspectionSHA256, the actual raw canonical inspection receipt SHA. The packet contains no key. Hash the exact packet bytes and carry its base64 as packetB64 in stdin.

Invoke the qualified entrypoint with global arguments:

    python3 SOURCE/credential_refresh_r14.py --source-dir SOURCE \
      --source-manifest-sha256 ACTUAL_FROZEN_SHA \
      --handoff-source-dir /home/runner/work/_temp/sol-native-recovery/operator/handoff-source-r13 \
      --cold-source-dir /home/runner/work/_temp/sol-native-recovery/operator/credentials-source-r13 \
      --packet-sha256 ACTUAL_PUBLIC_PACKET_SHA

Inspection stdin is exactly {packetB64}. Application stdin is exactly {packetB64,key,expiresAtEpoch}. The owner transport must obtain the new key only after actual successful completion of the existing Mac login flow, from the original qualified auth namespace, and keep it solely in memory while sending stdin. This package never reads the Mac auth file. The unchanged qualified owner candidate() reader may be reused; the historical owner's main/apply route must never be invoked.

## Output and no-retry boundary

Inspection creates exactly one new private namespace:

    /home/runner/work/_temp/sol-native-recovery/operator/credential-refresh-r14

It retains inspect-attempt.json and inspection-readback.json. Apply requires that exact successful inspection and unchanged current boundary, and retains apply-attempt.json before proceeding. The native helper creates native-update-attempt.json exclusively and fsyncs it before the sole Credential.Service.update call. Success creates refresh-readback.json. Any uncertainty retains a sanitized failure and blocks retries; inspect never reuses an existing namespace and application never overwrites an attempt or result.

The native result is schema sol-native-credential-refresh-api-r14. The completed operator receipt is schema sol-native-credential-refresh-r14 with state refreshed-existing-id. Both old and new sealed projections, actual original COLD raw hash, source pins, provider probe, native apply1/fresh verification0, current process/guard and new expiry are retained separately.

## Pure consumer API

    refresh_receipt_r14.validate_receipt(
        value, original_cold_receipt, expected_manifest_sha,
        expected_host, now, require_valid=True
    )

It accepts dicts for the writer's pre-save gate or exact canonical bytes for the independently qualified consumer. The consumer must additionally qualify the source manifest/CI, compare the raw receipt to the actual installed refresh-readback.json, compare its originalColdGateSHA256 to the unchanged actual COLD gate, and compare the current nine-row projection to the proved after projection.

A new explicitly qualified R14 consumer may then use the proved expiry/projection while retaining the original COLD receipt unchanged. An expiry value by itself, a source qualification PASS, or a new source file cannot replace that actual receipt.
