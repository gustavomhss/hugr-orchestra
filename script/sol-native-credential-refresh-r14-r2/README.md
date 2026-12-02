# Qualified same-ID credential refresh with all thirteen restored sessions — R14 R2

This package adds one explicit credential refresh at the already observed terminal parent head 7596. It never replays the original COLD marker, initializes or restarts Serve, creates a credential ID, posts a Session input, or invokes a model turn. The original COLD receipt and completion gate remain immutable historical proof.

The only native write is the unchanged exported call:

    yield* credentials.update(id, { value })

The target remains cred_2342217a90011cSCOUs58E33uJ, provider xai, label sol-native-tutubom-46773168140, metadata {type:key}. Before inspection/application, all nine rows must be sealed. The target must already decode to a Key; the other eight must still decrypt to the existing empty placeholders. Application requires the candidate key to differ from the currently stored key and the new declared expiry to be strictly later than the actual original COLD expiry. The candidate must retain at least3600 seconds of validity before and after application, and an independent HTTPS model-list probe must return200 with grok-4.7 present.

## Qualified dependencies and current boundary

The new package keeps qualified_credential_r12.py89f9 and credential-native-v10.ts207645 byte-exact under qualified/. The TypeScript refresh source is derived by twelve individually checked exact replacements. The derivation is retained in native-source-derivation.json. It changes the namespace, decoded-target precondition, old-ciphertext binding and readback schema; it retains the sole update statement and original Credential/Layer/Cipher imports.

The installed HandoffR3 manifest5de7 and unchanged COLD manifestc670 are loaded and verified in full. Their existing pre-Task guard checks current runtime source/process/cipher/configuration, physical filesystem, historical view/index epoch, restored native prefixes, current old plan/VALID/pointer, thirteen permissions, absent new arm, current custody and terminal idle parent7596. This refresh generation cannot run after R14 changes the plan or parent boundary.

The database snapshot uses the unchanged qualified q.snapshot and same_id_delta logic. The separately acquired full-boundary readback supplies exact event count/head/id/seal/raw digest for all thirteen restored Session identities. Its raw17953 bytes must have SHA2567ce481db98db3b29f4225ec302f98a109d4ec3f4e37095b728a135e4c0b6780e and identify the original binding592d492c81befabb10343553276b067f7112c5ddb0974d130cefa1f8bf0fce6e. The new full_boundary_r14.py requires the complete ordered original roster/descriptors, rereads all13 SQL event prefixes and current descriptors, and accepts only the exact acquired current boundary. The parent is7596; the three historical dispatches remain20/38/125. The nine restored review sessions are bound to their observed completed heads. No future append or reduced three-session roster is accepted. The original restoration binding is never edited. The old snapshot's hardcoded display labels7447/125/38 are removed from the new projection and replaced by actual verified sessionHeads. Nine complete sealed credential descriptors, all noncredential table/schema/migration hashes and database inode/device/mode/owner identity are compared before and after.

Only the target valueSHA256 and native time_updated may differ. The other eight rows, every noncredential table, old native history, configuration, runtime process and cipher identity must remain unchanged. The before credential projection must exactly equal the actual original COLD receipt's after projection.

## Native source and process visibility

The source inspection establishes that runtime541 Credential.get performs a fresh SELECT by ID. Integration connection/model resolution obtains the current credential during each new turn/vote; this supports subsequent lookup of the refreshed database value without restart. This is source-based reasoning, not a claim that a Serve model turn was executed by qualification.

Inspection, application and verification use separate native helper processes with the same database/cipher paths as Serve. Only sanitized tagged metadata is returned. Untagged native/provider stdout and stderr are never retained or printed. The fresh-process readback proves the stored new key matches the in-memory candidate. It is not labeled as a generated model turn or a separate Serve readback.

## Real Linux qualification

The workflow verifies every source member, transpiles native_refresh_r14.ts with the pinned Bun1.3.14 without executing it, and runs the real unittest methods declared in the frozen source manifest on hosted Linux. Those tests use explicitly synthetic SQLite/native/API data. They verify exact TypeScript derivation, actual SQLite current-boundary projection, nine-row/table delta refusals, canonical receipt linkage, expiry, process/head, source pins and original COLD gate retention. They never open a live credential database, read an owner auth file, call the native Credential API, probe a provider, or claim a live credential refresh.

Artifacts are source-manifest.json, source-roster.json, run-metadata.json, test-results.json, test-outcomes.json, tests.log and native-transpile.log. The ordinary report/outcomes use the existing r13-handoff-results qualification format. The root operator must acquire and verify the actual source/CI before installing or invoking this package.

## Installation and public packet

Install the exact qualified members in the new canonical directory:

    /home/runner/work/_temp/sol-native-recovery/operator/credential-refresh-source-r14-r2

Existing dependency directories remain operator/handoff-source-r13 and operator/credentials-source-r13. Source installation is exclusive and does not execute the package.

A public packet has exactly these fields:

    schema: sol-native-credential-refresh-packet-r14
    phase: inspect or apply
    sourceManifestSHA256: actual frozen package SHA256
    executionHost: actual runID/jobID/attempt/workflowSource/branch tuple
    expectedParentHead: 7596
    priorObserverSHA256: 913da408ebf506890ed55ff76dec50dffee44a8f4c4727ca9e26d9909bd55317
    contextHashes: the exact three qualified transport context hashes
    boundarySHA256: 7ce481db98db3b29f4225ec302f98a109d4ec3f4e37095b728a135e4c0b6780e

The apply packet additionally contains inspectionSHA256, the actual raw canonical inspection receipt SHA. The packet contains no key. Hash the exact packet bytes and carry its base64 as packetB64 in stdin.

Invoke the qualified entrypoint with global arguments:

    python3 SOURCE/credential_refresh_r14.py --source-dir SOURCE \
      --source-manifest-sha256 ACTUAL_FROZEN_SHA \
      --handoff-source-dir /home/runner/work/_temp/sol-native-recovery/operator/handoff-source-r13 \
      --cold-source-dir /home/runner/work/_temp/sol-native-recovery/operator/credentials-source-r13 \
      --packet-sha256 ACTUAL_PUBLIC_PACKET_SHA

Inspection stdin is exactly {packetB64,boundaryB64}. Application stdin is exactly {packetB64,boundaryB64,key,expiresAtEpoch}. boundaryB64 carries the exact privately acquired raw full13 readback; it is separate from the public packet and is not published in this source package. The owner transport must obtain the new key only after actual successful completion of the existing Mac login flow, from the original qualified auth namespace, and keep it solely in memory while sending stdin. This package never reads the Mac auth file. The unchanged qualified owner candidate() reader may be reused; the historical owner's main/apply route must never be invoked.

## Output and no-retry boundary

Inspection creates exactly one new private namespace:

    /home/runner/work/_temp/sol-native-recovery/operator/credential-refresh-r14

It retains the exact raw observed-boundary-readback.json, inspect-attempt.json and inspection-readback.json. The raw boundary is created O_EXCL and fsynced before the inspect API. Application and final checks require the same raw bytes. The source installation is new; this operational directory was observed absent after the first source generation refused its preflight. Apply requires that exact successful inspection and unchanged current boundary, and retains apply-attempt.json before proceeding. The native helper creates native-update-attempt.json exclusively and fsyncs it before the sole Credential.Service.update call. Success creates refresh-readback.json. Any uncertainty retains a sanitized failure and blocks retries; inspect never reuses an existing namespace and application never overwrites an attempt or result.

The native result is schema sol-native-credential-refresh-api-r14. The completed operator receipt is schema sol-native-credential-refresh-r14 with state refreshed-existing-id. Both old and new sealed projections, actual original COLD raw hash, source pins, provider probe, native apply1/fresh verification0, current process/guard and new expiry are retained separately. Each receipt also records boundarySHA256 and observedBoundary. full_boundary_r14.check_receipt binds that projection and all13 before/after heads to the exact raw acquired boundary.

## Pure consumer API

    refresh_receipt_r14.validate_receipt(
        value, original_cold_receipt, expected_manifest_sha,
        expected_host, now, require_valid=True
    )

It accepts dicts for the writer's pre-save gate or exact canonical bytes for the independently qualified consumer. The consumer must additionally qualify the source manifest/CI, compare the raw receipt to the actual installed refresh-readback.json, compare its originalColdGateSHA256 to the unchanged actual COLD gate, and compare the current nine-row projection to the proved after projection.

A new explicitly qualified R14 consumer may then use the proved expiry/projection while retaining the original COLD receipt unchanged. An expiry value by itself, a source qualification PASS, or a new source file cannot replace that actual receipt.

## Preserved first-generation qualification and live refusal

The first source manifest76313c1d55c58cc23c90c970b11c203d93e48e60bd6d7c59ce52ee88c4fa8afd had a real16/16 synthetic qualification and a separate successful Bun transpilation: commit8b2c64253f171abfc05da103408ede089e273db6, run46982089709/job143825686937/attempt1, artifact15658737779,4329 bytes, SHA256bbcb603171a8f253db667257caf8087c0d2f493be54d70dd67925cadc7b205c4. That source then refused the actual inspect preflight at observed_binding before creating the output directory or invoking the native Credential API. Its public inspect packet was f4275d15d87c65ea04842589b0b35c39849e5f932a2f96115dc7af177c10969c; the result was returnCode2 with no automatic retry.

The isolated diagnostic82e741ebbc719b4364a37c6b8639fd861d42da8726088d7d952c39a90c8d90ed identified the failed predicate. The actual restoration binding has13 sessions and a historical parent boundary7574. The initial new wrapper had incorrectly applied a three-session assumption from an older generation. Direct acquisition7ce preserved and compared every original descriptor/prefix and observed the completed current review heads; it found no pending native inputs or enabled scheduled tasks. A separate readonly primitive diagnostic63f7118827d08a3a4b174fb34337a6c6d3346d11761163680274afa055f9cacb checked the unchanged Handoff/COLD/snapshot guards using that full13 input and passed. That diagnostic is not a successful inspect, a credential update, native authority, or evidence that the first producer passed.

R2 corrects only the new observation contract and its exact input/receipt linkage. The TypeScript update program, twelve-anchor derivation, qualified snapshot/helper and pure credential-receipt validator remain byte-exact. Original source, first qualification and preflight refusal remain separate history. The old COLD receipt/gate and original restoration binding are unchanged. R2 requires its own real Linux qualification and actual inspect/apply receipts; source preparation does not claim those results.

## Consumer addition for this generation

The independently qualified consumer must verify the R2 source and its actual Linux qualification, require the exact private full-boundary raw bytes, and call full_boundary_r14.check_receipt(receipt, boundary_raw, expected_host) in addition to the unchanged credential-receipt validator. It must still compare the actual remote receipt, original COLD gate and current nine sealed credential rows. A valid C2 review/Task/return requires its own later native authority; this credential evidence supplies none of those outcomes.
