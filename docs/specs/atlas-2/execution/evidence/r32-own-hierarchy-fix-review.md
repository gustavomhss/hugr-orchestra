# Own native profile and narrowly scoped hierarchy fix

## Measured evidence

Native diagnostic run [47023001124](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47023001124) passed both main job 143969066494 and cleanup job 143973194582. Snapshot `03b11c772287c63a12ead4a4812274f37dadf2fa` differs from source `7a0c00f6aa12ce8059bc4876e9130c68b26e9a02` only by its `.ci-run.json`. Product code is unchanged from the 913672c source; the intervening files are diagnostic tests and evidence documentation.

The real Own HTTP request returned status 200 and 7,322 bytes with SHA256 `0708eb60aa32f445639b30c979ae1c6f783573a20bf625b3ee8a59651301db16`, identical to all three earlier unprofiled observations. Handler elapsed time was 27,904.937 ms; client wall time was 28,461.252 ms. The sampler window was 28,378.677 ms and process CPU deltas were 31,536,134 user microseconds plus 2,157,373 system microseconds. These are different measurements; process CPU is not exclusive handler CPU, and this opt-in profile is not a latency budget or p95 verdict.

The raw `stackTraces.traces` contains 5,357 samples at a 5,000-microsecond sampling interval. Bun's separate textual `functions` report says 5,356; all tabulated fractions below use the actual 5,357 stack records and do not silently replace either original count.

| Observed stack | Inclusive samples | Fraction of all stack samples |
| --- | ---: | ---: |
| `composeRuntime` | 5,352 | 99.91% |
| `deriveGroundingAxes` | 2,915 | 54.41% |
| `foldNodeHash`, both hierarchy passes | 2,521 | 47.06% |
| `foldNodeHash`, spatial call site | 1,285 | 23.99% |
| `foldNodeHash`, territory call site | 1,236 | 23.07% |
| `decodeScipCached` | 1,553 | 28.99% |
| `walkFileTree` | 321 | 5.99% |
| `createSymbolReverse`, both calls | 512 | 9.56% |

These inclusive groups overlap and must not be summed as exclusive stage time. The generated bundle's `build` call sites at line 2, columns 214754 and 214807 map directly to its spatial and territory calls. The profile observes both successively. This connects the duplicated source work to sampled execution; it does not convert samples into exact milliseconds saved.

The native index had 10,679 documents, 23,231 catalog objects, 84,591 catalog edges, and 463,671,145 bytes. Native exit was zero with no signal and no stdio cutoff. Both original-store and tracked-source preservation were recorded; only the generated index and new evaluation projection were removed. This was a new empty evaluation store, not recovered historical knowledge or human evaluation.

Raw archive and profile remain exact under `native-profile.zip` and `native/atlas-own-profile.json`. The extraction manifest, HTTP receipt, cleanup receipts, complete workflow log, raw response, inclusive analysis and call-site analysis remain beside them. `native-profile-review.json` records their hashes.

## Demonstrated repeated work and change

Pinned `modules/atlas/packages/index/src/build.ts` lines 108–115 builds one hierarchy by minting each key, recursively building children and calling `foldNodeHash`. Lines 286–294 call this over the same complete `FileTree` twice, once for spatial and once for territory.

`rollup.ts` accepts only each node's key, own content and child key/hash pairs as fold material. Its preimage is the existing `atlas.index.node.v2` domain, sorted relative child names and hashes, plus own content. Axis and level are absent from this material. Existing identity goldens explicitly pin the equal spatial/territory root to `b19fc1798a6a1671eddbdfb8838def4f935d10c173e137b87ce16c7c842cfde2`.

The patch builds spatial exactly as before and constructs the territory view from those just-built keys and hashes. Territory still allocates independent node, children and objects containers and retains its own depth vocabulary, capped at region. Child presentation order stays the same. Hashing, escaping, child-name sorting, dependency canonicalization, data reads and producer identity are unchanged. There is no new cache: no key, content, tree or hash survives from one `build` invocation to the next.

Equivalence follows from the current fold input. At each leaf both old calls use the same minted key and content. At each parent they use that same key, content, and corresponding equal child keys/hashes, in the same order before the fold's existing sort. Reusing the spatial value therefore preserves the territory digest at every node. Independent view allocation preserves the original object and array identity separation.

Only `index/src/build.ts` and the new `index/test/build-hierarchies.test.ts` change. Source base Git blob is `b39412f769f79a18f15b800c280c26f978ed4d84`; the candidate is `0d6312f5dc90b4220c62fae2525c4c6d681a1b17`. Patch SHA256 is `40a686d90027517199515ae781607b63fa9fa7df261968df6d4235da26421695`.

## Validation prepared, not claimed executed

The three new semantic tests check complete paired views across escaped paths and sub-file refinements; depth labels and ordering; independent node/children/objects containers; existing absolute root/interior/leaf identity pins; edits to the same input object; fresh ancestor hashes; unchanged sibling hashes; preservation of the previous result; edit reversion; rename sensitivity; and order-independent digests with retained presentation order. Existing pinned identity tests are unchanged.

No product, test, typecheck, build or generator has run locally. Python was used only for exact source, diff, hash, archive and profiler-record processing. All runtime validation remains for the parent to dispatch on Linux.

`fix-ci-requests.json` supplies existing allowed requests, with individual compact `.ci-run.json` files:

1. `unitTypesAndGuards`: existing exact Core-hosted standalone Atlas quality lane, including Atlas typecheck, guards and all Vitest projects. It includes the three new tests plus the existing identity, key-escape, Merkle and freshness tests. No unregistered Atlas selector or new runner is introduced.
2. `officialBoundaryProducer`: existing official Atlas generator/evidence producer. Publish only its reviewed generated bytes; do not hand-edit bundles.
3. After those exact generated bytes are adopted, `boundaryGeneratedConsumer`: existing real generator mismatch/absence checks plus public generated-surface consumer tests.
4. `combinedConsumerTypes`: existing combined downstream type gate.
5. `nativeOwnProfileAfter`: the same already validated opt-in HTTP profile spec, unchanged budgets, retries, scope and cleanup. Compare exact response digest/status and the disappearance of territory hash samples; assess measured improvement only after the new result.

The convention's required mutation probes remain to run in disposable hosted snapshots. Concrete defects for the new tests to reject are aliasing territory directly to spatial, replacing its digest with the key, and carrying spatial across build invocations. These are not included in the product patch and must never be adopted or passed to the producer.

## Remaining measured cost and limits

The second `createSymbolReverse` call is also observed: 258 samples from direct composition and 254 from the `createVerifyFactLeg` composition path. Reusing that read-only feed would be a separate small opportunity, but it is excluded here to keep the first correction confined to the largest demonstrated repeated pass and its identity contract.

SCIP decode remains a measured cost. This profile does not establish repeated raw decoding inside the Own request: the existing weak cache and freshness checks remain untouched. Avoiding the territory fold will not eliminate the whole cold request, and no exact speedup or budget compliance is claimed before hosted remeasurement.

Repository module/package `AGENTS.md` candidates were checked and absent (404); the already-read root instructions, Atlas `CONVENTIONS.md`, `atlas-maintenance` and `atlas-ownership` skills apply. No protocol, trust, projection, authorization, provenance, runtime budget, deadline or UI acceptance rule changes.
