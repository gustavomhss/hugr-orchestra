# Code intelligence verification

## Source and scope

- Base: `b2437db1424a31351863ceda6c2920119cd4ab83` (`dev`).
- Integration PR: [#1850](https://github.com/gustavomhss/hugr-orchestra/pull/1850).
- Feature qualification: `6a54d5dd73ad6d55129933951867bb25613de214`.
- Core regression corrections: `3cef9ab730fc293bb30494cc31c010a581c2b05d`.
- Canonical Atlas output: `96074f2dcc8a75a243925d30a338d880375556ff`.
- `dev` release-check corrections from [#1848](https://github.com/gustavomhss/hugr-orchestra/pull/1848), commit `61a56041875745087d48853ac7b409d4b9397c87`, are incorporated. The reconciled tree is identical to the canonical-output tree: `77d565bae0521d99b0b69e31368ea1b0ea90eb29`. The conflicting long-line fixture retains the already qualified reconstruction, bounded-record, continuation and scanner assertions.
- All product tests and Core typechecks ran in GitHub Actions on Linux. Local work used source inspection, diffs and static configuration parsing only.

The ephemeral CI commits are children of the source being qualified. Their extra changes are the CI request/workflow harness, not product behavior or relaxed assertions. The integration branch does not retain those workflow overrides.

## Directed qualification

| Run | Source / CI snapshot | Observed result |
|---|---|---|
| [First directed run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47138269093) | Source `6478e4acc8665731402603f178eb1cea4a43c157`; CI `b49c2954b0943f2926529b0759b4485bc8d8b9ac` | 197 passed, 3 failed. Guardrails passed. Typecheck found two test inference errors. This was a failing iteration, not qualification. |
| [Directed regression run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47140730028) | Source `f5a67869f02df03b7384efb822781c9aaf692f2a`; CI `91e4a7f6098dece6943da91916c9c003df2f68e0` | 214 passed, 0 failed across 27 files. Guardrails passed. Omni positive control passed with 41 spawns. Typecheck still required explicit types for fixture RPC responses. |
| [Final fixture/typecheck run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47141823988) | Source `6a54d5dd73ad6d55129933951867bb25613de214`; CI `9009449716abe8e54f9c38fedb36726ccf89d91c` | 9 real-client LSP tests passed, 0 failed; Core typecheck passed; 78 guardrails passed with no findings or errors. Omni positive control passed with 11 spawns. |
| [Core correction qualification](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47148727305) | Source `3cef9ab730fc293bb30494cc31c010a581c2b05d`; CI `39baa52a352d67edb1c920437727a5c4c157c40d` | 52 passed, 0 failed across 5 files; Core typecheck passed; 78 guardrails, 0 gate or warning findings, 0 errors. This covers the four Core failures found by the broad run and the Atlas artifact request contract. |

The fixture/typecheck source differs from the 214-test source only by explicit `string | null` response types on four fixture RPC calls. Product implementation and assertions are unchanged by that correction. The later correction source adds the narrowly scoped changes listed below; it is not represented as another complete 214-test run.

## What the regressions establish

### Structural read

The real grammars cover literal TypeScript/TSX signatures, inline return types, exported arrows, nesting, overload ambiguity, Unicode, BOM and CRLF, Python decorators, Rust attributes and Go source. Expansion preserves the captured source span and associated documentation. File banners and separated comments are not attached indiscriminately.

Renderer tests exercise the actual reference store, small output budgets, explicit UTF-8 signature truncation, continuation and exact expansion. A valid local parse is also exercised with an LSP provider that fails if invoked: supported complete outlines do not perform a redundant server RPC. Partial/empty local results retain the synchronized LSP fallback.

### Symbol editing

Tests exercise the registered `edit` tool and real filesystem/parser, including ordinary exact-text compatibility, source observations scoped to one Session, stale reads, a concurrent write during indexing, permission denial before source discovery, duplicate names, multi-binding declarations and malformed source. A synchronized LSP identifier-only range is explicitly insufficient for mutation.

The tests confirm that one binding in a shared statement can change without replacing its neighbour, and that attached documentation, BOM and CRLF follow the documented exact-span contract. These tests do not claim semantic rename or safe-delete behavior.

### Live LSP

Tool tests exercise permission and profile checks, hidden/denied destinations, malicious URIs, malformed source and positions, bounded location projection and explicit response states. A missing native registry binding is required to fail before acquisition or server startup; the native composition succeeds without relaxing the policy.

Transport tests run a real stdio JSON-RPC fixture through the existing Omni-backed LSP launch path. They check configured server startup, source synchronization, all five operations, unavailable capabilities versus successful empty responses, UTF-16 requirements, shared document locking, request errors, cancellation, timeout recovery and call-hierarchy target validation.

ToolSafety tests establish that an LSP result limit cannot be reused as proof of a bounded corpus read, and that source-acquiring symbol edits enforce both read and write policy.

## Broad Linux qualification

[Epic Linux run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47141707334), CI `effca71b4971a460368914975312a0ccf6103279`, uses the same qualified source. The temporary `qualify-code-symbols` branch adapts only `test.yml` dispatch/matrix selection and adds the explicit Core typecheck/guardrails steps. It keeps the existing package lanes, process isolation, test assertions, timeouts and parallelism limits.

The completed plan contains 52 jobs: **42 passed and 10 failed**. It includes 17 Core shards, other Linux package/gate lanes, 9 e2e shards, Atlas and the normal planning/native-binary jobs. Windows jobs are excluded. The broad gate is not green, and the PR remains unmerged.

| Failed lane | Observed failure | Follow-up status |
|---|---|---|
| Core 5 | Omni workflow mutation test assumed `permissions:` appeared only once. The workflow and test were unchanged from the base. | Anchored the mutations to the root YAML key. The rejection controls remain intact; directed correction run passed. |
| Core 10 | Legacy ToolSafety assertion expected a 70,000-character line to be cropped below 3,000 characters; the existing reader returns lossless line chunks. Reader and test were unchanged from the base. | Assert exact reconstruction, bounded record sizes, continuation and both secret boundaries. Directed correction run passed. |
| Core 13 | Legacy projection fixture expected `lean recall`, while the pinned executable emits `hugr-lean recall`. | Updated the exact command expectation; raw-store and metrics checks remain. Directed correction run passed. |
| Core 15 | Two exact native-tool catalog assertions needed the new `lsp` entry. | Added the entry without relaxing catalog equality; directed correction run passed. |
| Atlas | Existing `matching[0].root` access failed strict undefined checking in `genesis-knowledge.ts`. | Added explicit mount narrowing and regenerated the canonical boundary; see Atlas evidence below. |
| App browser 2/3 | Two workflow-authoring cases expected old graph positions and relay-brief shape. The test was unchanged from the base. | Open. No workflow UI or assertions were changed in this PR. |
| Gates + Relay | Three App browser test imports cross into CLI internals, violating module boundary R5. The file was unchanged from the base. | Open. No new ledger entries, waivers or dependency aliases were added. |
| E2E 3/9 | Three agent-picker responsive cases expected one column and received two; workflow review then timed out. | Open. These symptoms have not been reproduced against the base in a separate run. |
| E2E 7/9 | Workflow-unsaved case could not find the Instructions field after reload and node activation. | Open. No claim that the symptom is proven to predate this branch. |
| E2E 9/9 | Workflow-lifetime cases could not find node details; review-state persistence could not find the expected heading. | Open. No claim that the symptoms are proven to predate this branch. |

The full run's immutable result remains failed even where a subsequent directed run qualifies a correction. Successful directed runs do not replace a green full integration gate.

## Canonical Atlas generation

[Hosted producer run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47148737469) passed on CI snapshot `0440535a1a17045ada10674adb7c2cdf4b0db30e`, a child of source `3cef9ab730fc293bb30494cc31c010a581c2b05d`.

The existing opt-in artifact harness ran the canonical producer twice, required equal output manifests, ran `check:generated`, and exercised the installed native-memory import, retry and scanner-refusal path. Its qualified artifact contains 20 generated files. The harness manifest now includes `genesis-knowledge`, which the producer already generated but the artifact list previously omitted.

Before importing the output, static byte verification checked all 359 recorded source/lock inputs against the pinned source, all 20 artifact hashes, successful producer stages, matching first/second manifests and completed cleanup. Only `src/generated/genesis-knowledge.js` changed. Its bytes were copied from the artifact, without manual edits.

- Artifact ID: `15748712249`.
- Artifact ZIP SHA-256: `78840050e4eabeb2b950907324d5a1ea12077a0c57be58bf7671c5e2501f9e74`.
- Generated `genesis-knowledge.js` SHA-256: `bcc59e2a2d0b5e9ce00728f80fda64c71d64c4cdfc71d0530aa4062867f58585`.
- Output commit: `96074f2dcc8a75a243925d30a338d880375556ff`.
- [Atlas quality run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47150406799), CI `d3c27225ad57024925a9e956561adc0909a4d166`: **failed** on `reference-model-guard`. The committed generated-output check, Atlas typecheck, 12 other architectural guards and Vitest passed. Vitest reported 591 passed / 2 skipped files; 4,552 passed / 17 skipped / 3 todo tests. Omni positive control passed with 21 spawns.

The remaining Atlas guard reports two exported values in `packages/adapter-io/src/genesis-knowledge.ts` with no production callers in its `packages/*/src` analysis: `readGenesisJSON` and `readGenesisKnowledge`. Its declared-count header also differs by one module and two dead exports. The source fix only narrows an existing mount lookup; it does not introduce those exports. This failure is recorded as open, without a waiver or ledger change. Passing Vitest and typecheck do not qualify the failed architectural gate, and platform-dependent skipped cases remain unqualified.

## Limits of the evidence

These runs qualify implementation contracts and integration behavior. They do not measure actual-model task success, end-to-end token savings, production latency, memory use, or all external language servers and IDE providers. No runtime deployment or new collapsible UI was performed. The [upstream inventory](upstream-inventory.md) records remaining semantic-refactor and provider-specific gaps separately.
