# Atlas catalog ancestor reuse — prepared candidate

Status at initial preparation: PREPARED_NOT_EXECUTED. The later quality, official producer and installed-consumer results are recorded in review.json; no speedup is established by this equivalence argument.
Product base: 1391ebfa7da4ca2955155f164ada6999f3f69228.
Profile snapshot: 3c49bfd0ffa27e88153e605279a42db67be55ac1, run 47101549099.

## Observed reason

The three warm reads contained 620 raw stacks. structuralCatalog occurred in 99 (15.97%). Its parents helper occurred in 30 (4.84% of all stacks, 30.30% within structuralCatalog), while nodeHashOfPath occurred in 18. The remaining 51 structuralCatalog stacks are other work. These inclusive figures must not be added to their parent groups.

Static source inspection shows repeated ancestor construction over Git files, index files, conflict checks and the final union. The candidate reuses only that deterministic path decomposition within one invocation.

This is a measured hotspot and an inferred opportunity, not a demonstrated speedup. Even eliminating all sampled parents work would affect only its observed portion; the map lookup/retention cost can offset some of the reduction.

## Equivalence argument

- The private Map starts empty for every structuralCatalog call and is not returned or retained.
- Keys are the exact path strings; there is no normalization, basename key, repository metadata key or cross-call admission.
- The first use of a path invokes the unchanged parents function and stores its unchanged ordered array.
- Later uses of exactly the same string read that same deterministic array.
- The four callers only flatMap or some over the arrays; none mutates them or exposes them to the returned catalog.
- Existing Set insertion, sorted file/directory lists, conflict filtering, node/edge order, nodeHashOfPath, identity, coverage counts and reason order remain unchanged.
- Every caller still captures fresh Git/index/store values through the existing upstream read path.
- Map plus ancestor arrays live until the function returns. Total retained entries are bounded by distinct file-path strings encountered in that call; there is no persistent cache or retained SCIP data.

The unsafe HTTP guard/equality fusion remains discarded and is not part of this patch.

## Qualification using existing paths

Run the two ready requests on Linux test-ci snapshots. No workflow, allowlist, lock or test selection helper is changed.

1. request-quality.json selects the existing closed Atlas quality lane: standalone typecheck, 13 guards and the existing native Vitest suite.
2. request-producer.json selects the exact official producer predicate, generates twice, checks byte equality, publishes the 24-file manifest and exercises installed Memory.

After success, adopt only verified producer outputs whose bytes changed; preserve the source/lock/generator identities and both failed and successful evidence if a failure occurs. Generated files are not edited locally.

Existing source suites cover the changed outputs:

- surface-read-manifest.test.ts: sorted tracked-file identities and coverage; changing Git state; equal-size/mtime index replacement; Unicode path distinction; territory specificity/declaration order.
- surface-read-index.test.ts: graph folding; repository isolation; ordered dump membership; changes, corruption and repair.
- The full native quality lane retains the remaining catalog and surface cases.

No new regression test is added: there is no identified behavioral coverage gap in the pure, call-local reuse change. A test counting private helper calls would mirror the implementation rather than validate output semantics.

A later native benchmark must measure the installed generated candidate before any performance conclusion. Source-only quality and producer reproducibility do not establish a speedup.

