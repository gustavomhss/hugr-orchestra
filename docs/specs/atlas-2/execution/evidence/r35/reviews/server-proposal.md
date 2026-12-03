# Frozen leaf proof candidate for the Atlas snapshot response

Status: prepared for independent review and Linux qualification. No product, test, build, typecheck or generator ran locally. Nothing was published by this subtask.

Base: `1dd9750e2698020ba2c7b4c49f14a02303f8d4a0`. Only `packages/server/src/atlas-snapshot-response.ts` and its existing test file change. Public APIs, schema, native digests, generated outputs and producer are unchanged.

## Measured opportunity and source binding

The existing native R33 diagnostic contains 620 raw sampled stacks: 75 in input eligibility and 97 in full input equality. This identifies repeated traversal, not an elapsed-time share or a predicted speedup. Those profiles precede the catalog ancestor memo; this candidate has not been measured.

The native compact index already keeps one immutable summary and consumes freshly captured artifact fingerprints before reusing it. Its `freezeRead` recursively freezes dependency edge objects, `dependents` arrays and `dependentCount`. `structuralCatalog` copies the outer edge array while reusing the individual dependency edge records. Core calls the generated native surface in-process; Server's `response` adds the Location envelope without cloning the data. These same frozen records therefore reach `makeAtlasSnapshotResponse`.

The preserved native JSON contains 49,280 dependency edge records, 4,892 primitive arrays under `dependents`, and one primitive record under `dependentCount`: 54,173 candidate leaves from those three sources. Their full logical own-member charge is 248,638, including the length property of each array. This excludes other small frozen manifest leaves. Shape counts come from the original response JSON and the source that freezes those shapes; they are not a runtime heap measurement or a recorded hit count.

## What changes

Each retained response owns a WeakMap with at most 65,536 proofs. A proof is created only after the existing complete eligibility traversal succeeds and the object is a frozen ordinary record or dense array containing only primitive values. A frozen container containing another object is not a leaf and gets no proof.

The proof stores the exact logical weight and own-member cost deducted by that first traversal, plus depth zero for an empty leaf or one for a nonempty leaf. Later occurrences deduct the same cost again and check the leaf at its current depth. Shared DAG references do not get a budget discount.

Equality is still performed after the caller's context callback. The first equality comparison of a proven leaf checks the original prototype, ordered keys and Object.is semantics against the independent captured value. Only after equality succeeds does that proof remember the exact captured object. A later comparison can skip the leaf only when the same immutable input object is compared with that exact captured object.

## Invariants and limits

- Every request still performs the native read. Nothing relies on unchanged HEAD, manifest, mtime or size.
- Eligibility remains before context resolution; full mutable-input equality remains after it. Context mutations of mutable neighboring fields are observed.
- The cached proof is checked only after the prototype, proxy and parent-cycle checks. A proof cannot license using a Location object as an ordinary nested record.
- Shallow freezing is insufficient. Getters, proxies, symbols, sparse arrays, unsupported values and custom prototypes retain canonical fallback behavior.
- Record key order, explicit undefined, negative zero and full omitted-field equality are unchanged.
- Logical costs are replayed for every occurrence. Leaf depth includes primitive children; moving a previously admitted leaf deeper can reject it.
- The retained input remains an independent structured clone, frozen before any effectful encoding can yield. Reader objects are never frozen by the server.
- Entry replacement starts a new memo. Eligibility/identity failure, read/encode failure and interruption keep the existing entry invalidation behavior. A memo cannot retain the captured leaves of an older entry after replacement.
- Weak keys do not retain native objects. Proof values retain only scalar costs and, after comparison, a primitive leaf already owned by the current captured entry. No SCIP Buffer, decoded occurrence document, source capture or second response is retained.
- The proof count is bounded independently of weak-key collection. Reaching the cap only disables new shortcuts. It does not change eligibility or equality. The count is not a heap-byte promise.
- First-time proof construction and mutable objects add bookkeeping. Frequently replaced snapshots may see little benefit or regress. Functional correctness does not establish useful latency reduction; keep this candidate only if the applicable collection supports it.

## Qualification prepared

The existing suite grows from 11 to 16 tests. Five additions cover frozen native leaves plus context mutation, shallow frozen arrays/records, property order and negative zero, depth 128 versus 129, and repeated shared leaves exceeding member or weight budgets. The existing fallback test gains frozen getter and frozen proxy variants. Existing independent-body, failure, identity isolation and out-of-order effectful encoding cases remain intact.

Run the existing server test file and server typecheck through Linux test-ci. No native producer is needed. The parent may combine the independently reviewed UI change with this candidate for the next representative collection; the collection must retain its existing corpus/protocol, report all observations and keep cold Ownership separate.

The exact candidate file hashes are in `manifest.json`; `candidate.patch` contains only the two repository paths. Baseline copies are reference material and must not be uploaded as product files.
