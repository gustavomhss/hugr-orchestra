# Read WP02: source, coverage and prepared-reference evidence

Date: 2026-12-03. Status: **text/directory foundation implemented and qualified**.

[PR #1842](https://github.com/gustavomhss/hugr-orchestra/pull/1842) is the canonical integration record. This increment builds on the corrective behavior in [WP01](wp01-evidence.md). It supplies source-bound continuations, exact retained-rendering replay and final coverage for the current text/directory readers. Structural selectors, comparisons, new format adapters, cross-session sharing, inspection UI and the actual-model evaluation remain later work.

## Source identity

| Revision | Role |
|---|---|
| `38ea5b85143e318f1a8009f2d178190070989a00` | dev baseline for this increment |
| `a5db30d0d26d94b88254bfd280ecd452b7a6217b` | First integrated implementation |
| `6e04e3d73c94572c2345ae59405ad290c73fc858` | Reviewed lifecycle, source-resolution and early-revision corrections |
| **`300245fad4ec10a6b07588e7b3ab47f7ef2c4517`** | **Qualified runtime, including the presentation-codec correction** |

The evidence commit changes only documentation after qualification. Runtime blob identities at the qualified source are:

| Runtime path | Git blob SHA |
|---|---|
| `packages/core/src/tool/read.ts` | `f3e949dfd56c72057adbdaf544f5df1990148c4e` |
| `packages/core/src/tool/read-filesystem.ts` | `dba766155fa70f90ac871e54626404287b00fd60` |
| `packages/core/src/tool/read-evidence.ts` | `5524d3114a2869b752ccf3c925d8a42a6f4f5407` |
| `packages/core/src/tool/read-references.ts` | `c8b9e6c1cfe8feaf2a484bf614719e4b85fdd598` |
| `packages/core/src/tool/registry.ts` | `114c78c674792cfca6ce06ddc3528015afc9f19a` |
| `packages/core/src/tool-output-store.ts` | `3f0d500388c57fa4f091d9cc2fb6f0b22fe78681` |
| `packages/core/src/tool-safety-output.ts` | `4f5b53939e9bcc621260e8025ad71cdd79dbdf91` |
| `packages/core/src/tool/text-projection.ts` | `0148b002616e8351263238d9be4f04344314c7c6` |
| `packages/core/src/tool/file-reads.ts` | `1d95fe519988bfaa31afbcc329d78d37346e7ba5` |

The overwrite guard module is unchanged from WP01; its behavior is re-exercised by this increment. Product changes also include the [tools guide](../../guides/tools.md), four new test files and updates to two existing read test files. No package dependency or generated client changes are required.

## Implemented public contract

```ts
read({ path, offset?, limit? })
read({ ref })
```

There are four top-level input fields. Exactly one source form is accepted; ref is used alone. Conflicting forms fail before source authorization. The runtime supplies opaque references; the model copies them rather than constructing IDs, positions or revision tokens. No selector, mode, format, retention or budget argument is exposed.

Complete ordinary text remains native text with no fixed action menu. A source continuation supplies a compact ready call. If generic output bounding omits selected content, the final nudge supplies a retained-recovery call even under a two-line budget. The ordinary managed output path remains in outputPaths for existing consumers.

The shipped description is approximately 177 words. These are measured source properties and deterministic behavior checks, not proof that models find the interface easier. Provider-token measurement and the paired model pilot remain **NOT_RUN**.

## Source and replay guarantees

### Optimistic source continuation

Text files up to 4 MiB use the same bounded acquisition for hashing and rendering. A continuation binds the source resource, canonical identity, kind, expected digest, representation, position, requested line limit and maximum output budget.

The next invocation resolves the original permission resource, reauthorizes it, and verifies canonical identity. This preserves internal-resource handling even when the Location root is an alias/symlink. The expected digest is compared with the actual captured bytes before binary, UTF-8 or offset interpretation, so a source that shrinks cannot masquerade as an ordinary offset error.

A changed or unavailable source produces an explicit failure and fresh-read guidance. No newer implicit observation replaces the expected revision. Directory continuations verify the digest of the complete sorted visible listing; this does not pin the contents of the files named in that listing.

Above the file tracking cap, the reader records an explicitly unverified streaming acquisition. It supplies no verified source-continuation ref for unseen pages. Legacy path continuation remains available and explicitly says that it reads current bytes.

The acquisition digest identifies the bytes obtained, not an atomic filesystem snapshot or a project-wide point in time.

### Exact retained-rendering replay

When final bounding omits source content, the existing output-store infrastructure retains the read body for reference recovery. The replay binds its source, acquired revision, original representation and immutable cursor. This retained body is distinct from the generic full-response artifact, which also includes presentation metadata and remains available for compatibility.

Replay reauthorizes the original source, including external-directory permission, before loading the retained content. Loading enforces a running size cap and checks the acquired bytes against the retained digest. Altered, missing or oversized artifacts are refused.

A retained rendering can be recovered after the live source changes. Replay does not update the full-file overwrite guard. At the end of retained recovery, any source-next operation still verifies its original expected revision.

Each replay transports one JSON object with a text field. Decode that field and concatenate it with the preceding fragments. This preserves newlines, CRLF, Unicode, BOM and escaped representation content while leaving a line for continuation under a two-line output budget. The structured retained-page object records the decoded content and half-open UTF-16 position/end/total values. Those cursor values are internal prepared-operation coordinates; public offset/limit retain their source-line or directory-entry meaning.

Exact rendering replay is not always a claim of byte-identical source extraction. Whole UTF-8 is literal; ordinary text pages normalize line separators; line-chunks reconstruct their source through complete decoded records. Receipts distinguish these representations.

## Final delivery receipts

The acquisition attestation travels as invocation-scoped inert data through the existing Tool.make, registration and settlement path. No executable representation, authorization callback or alternative executor is added.

The receipt separates:

- Source resource, canonical identity and kind.
- Revision guarantee.
- Requested offset/limit.
- Actual acquired coverage.
- Representation.
- Proven final delivered ranges and completeness.
- Current retained fragment and prepared continuation/replay.

Source-byte and directory-entry ranges are zero-based and half-open. Requested source offsets remain one-based. Internal rendered-text and replay coordinates use UTF-16; they are not substituted for public line offsets.

Generic bounding records authoritative literal-copy spans. The context-pressure nudge composes its own further cuts through that map. Headers, omission markers and joins without source provenance remain unanchored. Repeated text is never located by substring guessing. An unknown later transformation declines proved coverage rather than inventing spans.

A complete surviving JSONL record can prove its decoded source fragment. A partial record cannot. JSON replay transport is similarly treated atomically before its retained-representation scope is mapped back to source anchors.

Delivered completeness concerns the selected rendering in this settled result; it does not certify that all acquired source bytes were emitted. It does not accumulate proof across earlier calls or assert that the content remains in a later model request after history selection or compaction. Detailed receipts stay in structured data rather than being repeated as model-visible boilerplate.

Images retain their existing acquisition/normalization behavior and do not receive these text/directory receipts. New structure/adapter producers must supply their own anchors and qualification in WP03/WP05.

## Reference ownership and bounds

| Limit or policy | Implemented value |
|---|---|
| Reference scope | Current Location and Session |
| Another agent in the same Session | Reauthorized with its current invocation identity |
| Cross-session transfer | Not implemented |
| Validity | 15 minutes from successful activation |
| Reference count | At most 256 per Location |
| Reference-owned retained bytes | At most 32 MiB per Location, including pending acquisitions and failed cleanup |
| One retained artifact | At most 16 MiB |
| One operation's metadata | At most 4 MiB |
| Total operation metadata | At most 8 MiB, sharing immutable evidence where applicable |
| Output allowance | Minimum of the prepared maximum and current configured limits |

Candidates are inaccessible until the complete canonical result succeeds. Errors, defects and interruption discard their own candidates without rolling back another invocation. The final confirmation ends synchronously, with no asynchronous cleanup after reference activation. The overwrite guard is confirmed in the same final hook.

An inert retention cell records ownership immediately after exclusive file creation and before interruptible writing. A partial write whose cleanup fails stays charged until removal succeeds. Pins protect an artifact used by a live invocation; deletion keeps its claim until indexes are removed.

Logical discard and pin release happen at finalization. Physical collection occurs on later admission or explicit cleanup, with the pre-existing output-store cleanup as fallback. An unremoved artifact cannot finance another retention reservation. The 32 MiB figure applies to the reference-owned cache, not all generic tool-output files in the application.

## Independent review

Three tracks examined source/coverage provenance, reference lifecycle and complete invocation behavior. The material findings and their corrections were:

| Finding | Correction and closure |
|---|---|
| Cleanup could fail after refs became active | Final synchronous activation; no post-commit filesystem work |
| Failed write plus failed cleanup could lose its byte charge | Ownership handoff via inert retention data; retained charge until confirmed removal |
| Aliased Location root changed permission resource on replay | Resolve the bound resource, then verify canonical/resource identity |
| Source interpretation could fail before revision comparison | Verify the same bounded capture before format/offset parsing |

Retention closure was independently checked at `63a13276f77394e09a821ce97171c47a06afbd5e`. Source and authorization closure were checked at integrated revision `6e04e3d73c94572c2345ae59405ad290c73fc858`. The merged retention helpers and final hook were also checked in the integration branch.

The first CI exposed a further codec integration defect. Its two-line correction at the qualified source restores decoded domain classes before structured encoding and accepts the encoded presentation shape in model projection. No tests were weakened.

## GitHub Actions evidence

All qualification ran on Ubuntu 24.04. No local tests, cross-platform qualification, full-repository suite or actual-model pilot is claimed.

| Run | Product / execution snapshot | Result |
|---|---|---|
| [#9588 / 47105473038](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47105473038) | Product `6e04e3d73c94572c2345ae59405ad290c73fc858`; snapshot `f0199ef2d7a44722ed69d622c893a653ea595b25` | 163 pass / 15 fail; two core type diagnostics |
| [#9590 / 47106814269](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47106814269) | Product **`300245fad4ec10a6b07588e7b3ab47f7ef2c4517`**; snapshot **`642e2c0657ed8d08865f121d4376ea72826117e1`** | **178 pass / 0 fail**, **1,541 assertions**, **16 files**; full core typecheck **SUCCESS** |

The first run failed because the presentation wrapper passed encoded TextPage/ListPage objects to a schema requiring decoded class instances. Fifteen paged/listing or downstream reference cases failed; both type diagnostics identified the same boundary in read.ts. This was a runtime integration defect, not a fixture-only failure or a red reproduction on an old baseline.

The [passing Linux job](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47106814269/job/144254700281) ran the selected tests in 9.10 seconds, followed by `bun run typecheck` / `tsgo --noEmit` with zero diagnostics. This is test execution time, not whole-job duration or model latency. Cleanup succeeded, job `144255682662`.

### Selected files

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
```

New coverage includes 8 acquisition cases, 15 reference-store cases, 11 complete invocation cases and 4 projection cases. The selected existing tests also exercise whole-file overwrite protection, edit/apply-patch behavior, generic storage, registry safety and error bounding.

Notable complete paths include changed-source rejection; exact retained replay after live-source mutation; a reduced two-line/768-byte budget with forward progress; alias-root authorization; current permission denial; disjoint head/tail delivery over repeated lines; and late failure/interruption without candidate activation.

### Execution snapshot

The passing execution snapshot was compared with its product source. Only `.ci-run.json` and `.github/workflows/test-ci.yml` differ. The request selects the 16 files above with `--timeout 120000`, core/Bun and the existing experimental Omni flag. The temporary workflow adds a separate core typecheck step. No product source override or gate bypass is present; those harness changes are absent from the product branch.

Omni recorded exactly one matching nonce/verdict: `not applicable (focused: no declaring test ran)`, nonce `f4fb699603cbb867f83428d5817542b1`. This run does not prove an Omni spawn.

## Remaining campaign work

- WP03: direct structural selection and bounded outlines, including producer-specific source anchors.
- WP04: explicit comparisons and context-valid reuse; no automatic delta is enabled here.
- WP05: CSV, spreadsheet, PDF, log and immutable-Git adapters with their own reachable workflows.
- WP06: authorized cross-session evidence transfer and inspection UI.
- WP00/WP07: actual supported-model comparison, final interface choice, complete integration qualification and remaining runtime guidance.

The next implementation increment is WP03. This evidence closes the text/directory foundation in WP02; it does not turn unimplemented producers, UI or an unrun model experiment into delivered capabilities. PR #1842 records integration, and no production release is claimed.
