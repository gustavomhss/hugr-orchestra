# WP03: structural read evidence

Status: **IMPLEMENTED AND DETERMINISTICALLY QUALIFIED** for the scope below. Actual-model evaluation is **NOT_RUN**; T03.5 is not complete.

## Sources and scope

- Repository: gustavomhss/hugr-orchestra.
- PR: [#1845](https://github.com/gustavomhss/hugr-orchestra/pull/1845), branch read-selection.
- Starting dev: `528d34c0873a1286f9d7b18ca2bebe6dd16982bb`, one unrelated Lean pin after WP02.
- Integrated dev: `8533f2e3454d6e99819af9c451b574c87e6f1c81`, native Bash PATH resolution; no overlapping changed paths.
- Initial integrated implementation: `026ec7a7c6520472b9ace0850468f7a94e7008ed`.
- First gate candidate (failed at typecheck): `af5015122b24dd4ca34f72847431ec7322164c24`.
- Structural review closure: `48e4c9096cecab688b9ecb99dcb93b711706128d`.
- LSP review closure: `7b167174560fff1145d84039e9984b57de409f48`.
- Final qualified source: `08b01a3708c4fc7ccee848638586f6235a880208`.

WP03 delivers symbol, Markdown-heading and JSON-Pointer selection; explicit bounded outlines; exact candidate/span continuations; and source anchors integrated with WP02 final output coverage. T03.5 remains incomplete until the paired model evaluation and provider-token accounting run. WP04–WP07 remain separate work.

## Public contract

```ts
read({ path, offset?, limit?, select? })
read({ ref })
```

Select is exactly one of `{symbol:string}`, `{heading:string}`, `{pointer:string}` or `{outline:true}`. It cannot combine with offset. Ref is used alone. The canonical Tool.make decoder opts into excess-property rejection for read, so conflicting selector variants and unknown fields cannot disappear during decoding. Other canonical tools retain their previous decoder behavior.

There are five top-level input fields and a 172-word English runtime description, counted from the shipped strings by whitespace. This is a source-size check, not normalized provider-token measurement or proof of model usability. Ordinary small text still returns its native content without a fixed action menu or structural discovery.

## Implemented behavior and limits

### Literal selection and navigation

- A known unambiguous target is selected directly in one invocation.
- Markdown uses existing Marked 18.0.7 block parsing: ATX/Setext, literal inline title text, document-level headings only; child sections remain inside their parent's span. Code, HTML, quote and list-contained headings are excluded.
- Strict JSON uses existing jsonc-parser 3.3.1 lexical nodes. RFC 6901 escapes, array indexes, the empty root pointer, empty keys, null/missing distinctions and duplicate members have explicit outcomes. Values preserve source spelling and whitespace within their node.
- Duplicate headings/symbols or JSON members produce bounded ready references. Duplicate JSON ancestors expose exact ancestor spans without pretending the remaining pointer has already been resolved.
- Explicit outlines paginate Markdown headings, immediate JSON root entries, or code symbols. Generated labels and references have no literal source-byte coverage.
- Candidate refs preserve the original requested line limit, identify their actual selector where available and retain an exact source span.
- Source continuation verifies the same acquired SHA256 revision before interpreting offsets or selectors. It stays inside the selected span and does not re-run an index against changed content.
- CR/LF/CRLF and Unicode remain literal. CRLF is kept together; source fragments can advance inside long lines. Two-line budgets use a labeled JSON text transport.

### Symbol evidence

Normal reads do not request symbol indexing. Explicit symbol/outline requests only consider already-running matching LSP clients; they never discover or start a language server. Up to four active clients are queried with a three-second per-client result budget.

Captured-text synchronization must be advertised as Full/Incremental, including open/close support for options-form capabilities. A per-file queue serializes captured requests with ordinary diagnostic opens. Cached document state commits after successful notification; uncertain synchronization failure permanently disables snapshot attestation for that document within the client.

Initialization requests hierarchical document symbols. Range validation checks captured text, source coordinates, literal name anchors, nesting and surrogate boundaries. Flat SymbolInformation locations are not definition-range evidence and trigger fallback. The [LSP 3.17 contract](https://github.com/microsoft/language-server-protocol/blob/gh-pages/_specifications/lsp/3.17/language/documentSymbol.md) distinguishes these representations.

Fallback lazily reuses existing Tree-sitter grammars for TypeScript/TSX/JavaScript, Python, Go and Rust. It emits exact declaration spans without changing the persisted index extractor's closed-line format. Partial or unavailable indexes do not prove an unambiguous direct symbol; they produce a labeled outline or actionable refusal. No dependency was added.

### Bounds and receipts

| Boundary | Limit / guarantee |
|---|---|
| Structural source capture | 4 MiB UTF-8; rendering and hash share one acquisition |
| Parser fallback for code | Existing 2 MiB cap |
| Markdown | 128 nested blocks, 100,000 lines, 1,000 headings, 1,024-character heading labels |
| JSON | 128 nesting levels, 100,000 scanner tokens, 1,000 immediate outline entries |
| Symbols | 4,096 candidates, depth 64; over-limit results are incomplete |
| Outline page | At most 20 entries and the current/original output limits |
| Recoverable output | At least two lines and 512 bytes |
| References and retention | Existing WP02 TTL, scope, quotas, pinning and final activation |

The receipt's `scope` is the entire selected UTF-16 source span. `delivered.ranges` proves only source bytes present after final bounding/nudge. `delivered.complete` means the current rendered page was wholly emitted; it can be true with `more:true`. It does not prove whole-selection delivery or later model-context presence.

Retained recovery stores this page's rendering, then resumes its original source continuation without duplication. Retained bytes remain recoverable after a live source edit; the original source continuation still rejects that edit. Old retained replay does not advance the overwrite guard. Permission checks remain in the leaf before source parsing/indexing or retained access.

## Review

Independent reviews addressed: outline candidate limit drift; candidate requested scope; CR-only line counting; advertised LSP synchronization; failed-notification state; and flat location ranges. Focused structural closure passed at 48e4c909; focused LSP closure passed at 7b167174. The final regression patch and execution receipts below qualify their integration.

## CI receipts

### CI1 — failed gate, runtime tests passed

- Product: `af5015122b24dd4ca34f72847431ec7322164c24`.
- Snapshot: `2b4e57e4d5006e409516f41abbeda9dde4a3ad71`.
- [Run 47118295232](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47118295232), test-ci #9613.
- [Linux job 144295167210](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47118295232/job/144295167210).
- 234 passed, zero failed; 1,861 assertions; 24 files; 11.18 seconds of test execution.
- Full core typecheck: failed with eight diagnostics, two ambient const-enum imports in read-selection.ts and six test typing diagnostics.
- One matching Omni verdict: nonce `e93d4045ab298c75dfc79ff4e7266942`, pass; seven declaring tests, 19 Omni spawns, zero delegated.
- Cleanup job 144296319287: success.
- Product-to-snapshot comparison contained only .ci-run.json and a five-line workflow typecheck step; no product source override.

The typecheck corrections preserve the strict compiler options and assertions. The runtime enum values are now named private scanner codes matching the pinned parser's published API. This run is not counted as a successful qualification gate.

### CI2 — broad runtime gate passed, test fixture typing failed

- Product: `dc594f9be6f2eb7b04bc235c6dc5a0b8a7120610`; snapshot: `25edfc71836d4d312821630632fa7337f5d30bf1`.
- [Run 47122262121](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47122262121), test-ci #9618; [Linux job 144309095253](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47122262121/job/144309095253).
- **241 passed, zero failed**, 1,884 assertions, 24 files, 11.72 seconds of test execution.
- Full core typecheck failed on four diagnostics in the newly added RPC failure-injection test callbacks: implicit rest parameter and non-tuple spread. No runtime-source diagnostic remained.
- Omni nonce `9948ba30d6253355debc4f42ca766ce3`: pass, 12 declaring tests, 24 spawns, zero delegated.
- Cleanup 144310333467: success.

### CI3 and CI4 — focused runtime gates passed, fixture typing remained

| Gate | Product / snapshot | Runtime result | Typecheck / cleanup |
|---|---|---|---|
| [CI3, run 47122584704](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47122584704) | `59e2ed79e6a1fc44ed119f7199eebf01e92bc98b` / `83e8545b7372aad397990bf2dd0abbac8dbc3402` | 14 passed, zero failed, 340 assertions, one structural test file, 1.467 seconds | The same four RPC fixture diagnostics; cleanup 144311714028 success |
| [CI4, run 47123942595](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47123942595) | `9682cce46925cf47559c408eebfa7f00df9e278b` / `df056ea3134c160549ceaf89bb0867b72e49396e` | 25 passed, zero failed, 370 assertions, two files, 4.86 seconds | Two RPC overload-assignability diagnostics; cleanup 144316215649 success |

CI3's [Linux job 144310233051](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47122584704/job/144310233051) had one Omni verdict with nonce `5c2da9cc54f56412b557b7c223ae419f`: not applicable, no declaring test or spawn; it provides no Omni proof. CI4's [Linux job 144315072928](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47123942595/job/144315072928) had nonce `bd7bd41f511fbf17ecae2f63095c531a`: pass, ten declaring tests and ten spawns.

The intermediate Parameters<typeof send> annotation represented only the RPC method's string overload. The final fixture uses an explicit unknown-argument async forwarding function returning Promise<void>, forwarding the unchanged arguments through Reflect.apply. This implements all notification overloads without casts, any annotations, compiler-option changes or removed assertions.

### CI5 — final gate passed

- Final product: **`08b01a3708c4fc7ccee848638586f6235a880208`**.
- Snapshot: `a9a17410bc0ac40d78c37d89c4f32607b3c94c23`.
- [Run 47124534100](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47124534100), test-ci #9622.
- [Linux job 144317178246](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47124534100/job/144317178246): **SUCCESS**.
- **25 passed, zero failed**, 370 assertions, two changed test files, 4.82 seconds of test execution.
- Full package `bun run typecheck` / `tsgo --noEmit`: **SUCCESS, zero diagnostics**.
- Exactly one matching Omni verdict, nonce `83a7455650d219be99623341b47f4b91`: **pass**, ten declaring tests, ten actual Omni spawns, zero delegated.
- Cleanup job 144318086952: **SUCCESS**.

The broad CI2 run and final CI5 run qualify the same runtime. Comparing `dc594f9be6f2eb7b04bc235c6dc5a0b8a7120610` to `08b01a3708c4fc7ccee848638586f6235a880208` changes **only** tool-read-structure.test.ts and lsp-read-symbols.test.ts. The final gate exercises both changed files, including the two new low-budget/recovery cases, and typechecks the whole Core package. Runtime blob hashes below establish the immutable source identity. These are scoped gates, not the full repository suite.

Each temporary snapshot differs from its product only in .ci-run.json and the five-line explicit typecheck step in test-ci.yml. Product code, request validation, Omni control and cleanup are not replaced.

## Runtime source identity

The following blob hashes are unchanged from the broad runtime gate through the final qualified source:

| Path under packages/core/src | Blob SHA |
|---|---|
| tool/tool.ts | `76449eded478349fcaf62b197b7a3d593b4ec7d2` |
| tool/read-filesystem.ts | `e38e5958aa1eb3491dab6efa904318fc12a96334` |
| tool/read-select.ts | `0d953258e53f0537be5354f72832c7fd44fcab59` |
| tool/read-references.ts | `635f88b1f1351bb58f5524a54387ef3444ea3add` |
| tool/read-evidence.ts | `c24722143d56559df8e22ef899617ae037ae8c5b` |
| tool/read-structure.ts | `fdb1da31560537b437c8dcec2e28144fa1e870ea` |
| tool/read.ts | `47b346ff7fcc8f0ab1dd8ca1eb04f1556101cc23` |
| tool/read-selection.ts | `adfe689d887d8781296f47b83067940f06533480` |
| tool/read-symbols.ts | `e7e758d9db7bea8d8d35ddc48ea8b80986a59bdc` |
| lsp/client.ts | `5af6a1fdd832ee1282ce563201e54452a5a2eab6` |
| lsp/lsp.ts | `c29a2454b50383362d30e0caadb609434956de50` |
| research-toolkit/code-index/tree-sitter.ts | `129e591b5dcd1573ce99f6d0272705a0234f11a9` |

The final evidence commit changes only six specification documents; the user guide was already part of the qualified product.

## Test request

The broad request runs these 24 files on Linux, followed by the package's `bun run typecheck` (`tsgo --noEmit`):

```text
./test/tool-read.test.ts
./test/tool-read-filesystem.test.ts
./test/tool-read-observation.test.ts
./test/tool-read-output.test.ts
./test/tool-read-acquisition.test.ts
./test/tool-read-reference-store.test.ts
./test/tool-read-references.test.ts
./test/tool-text-projection.test.ts
./test/tool-write.test.ts
./test/tool-edit.test.ts
./test/tool-apply-patch.test.ts
./test/tool-output-store.test.ts
./test/application-tools.test.ts
./test/session-runner-tool-registry.test.ts
./test/tool-safety-binding.test.ts
./test/tool-error-output.test.ts
./test/tool-read-selection.test.ts
./test/tool-read-structure.test.ts
./test/tool-read-symbols.test.ts
./test/lsp-read-symbols.test.ts
./test/lsp-stdio.test.ts
./test/lsp-read-diagnostics.test.ts
./test/research-toolkit/code-index-tree-sitter.test.ts
./test/research-toolkit/code-index-structural.test.ts
```

The final focused request runs `./test/tool-read-structure.test.ts` and `./test/lsp-read-symbols.test.ts`, followed by the same whole-package typecheck. Both requests end in `--timeout 120000` and set `ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER=1`. CI source snapshots use the repository's ci-run-* workflow, with its ordinary request validation, Omni positive control and branch cleanup. Tests were not run locally.

## Remaining limitations

- Actual-model comparison, provider payload/token accounting and final interface choice: NOT_RUN.
- Dedicated cold/warm parser and language-server timing benchmark: NOT_RUN. Test durations are not task latency measurements.
- Full repository integration suite, other operating systems and inspection UI: NOT_RUN in this increment.
- New comparison baselines/deltas, format adapters and cross-session transfers: not implemented by WP03.
- No automatic context reuse, claim of model comprehension or production deployment.
