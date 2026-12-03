# Read evolution: capabilities with a small model interface

Status: **WP01–WP06 implemented; final integration and actual-model qualification in progress**. Scope approved by the owner on 2026-12-03. The five-field contract is frozen for the finite evaluation in [model-evaluation.md](model-evaluation.md); qualification results are recorded separately.

## Goal

Provide precise, version-aware, recoverable access to files and document structures while preserving the ordinary call `read({ path })`. Make sophisticated capabilities available without requiring every model invocation to learn every format or choose an execution strategy.

Model usability is a release condition. Count decisions, invalid attempts, calls and total task tokens alongside schema size. Five top-level properties with a complicated nested language are not automatically simpler than six clear properties.

## Reviewed baseline

All observations refer to commit `dadb67fa30c18a2cff1c6a7ac50ee1713aa50a33` on dev. These are static code findings, not claims of reproduced runtime failures.

| Finding | Relevant source | Required result |
|---|---|---|
| Read tracking happens before the reader succeeds. | [read.ts](https://github.com/gustavomhss/hugr-orchestra/blob/dadb67fa30c18a2cff1c6a7ac50ee1713aa50a33/packages/core/src/tool/read.ts#L89-L94), [file-reads.ts](https://github.com/gustavomhss/hugr-orchestra/blob/dadb67fa30c18a2cff1c6a7ac50ee1713aa50a33/packages/core/src/tool/file-reads.ts) | A failed read must not advance the baseline used for full-file overwrite. |
| A line can be clipped while the page reports no further page. | [read-filesystem.ts](https://github.com/gustavomhss/hugr-orchestra/blob/dadb67fa30c18a2cff1c6a7ac50ee1713aa50a33/packages/core/src/tool/read-filesystem.ts) | Every omitted span has accurate incompleteness and a usable recovery route, including within a line. |
| Raw text is bounded before generic structured-output serialization can expand and bound it again. | [read.ts](https://github.com/gustavomhss/hugr-orchestra/blob/dadb67fa30c18a2cff1c6a7ac50ee1713aa50a33/packages/core/src/tool/read.ts), [tool-output-store.ts](https://github.com/gustavomhss/hugr-orchestra/blob/dadb67fa30c18a2cff1c6a7ac50ee1713aa50a33/packages/core/src/tool-output-store.ts) | Final model representation and recovery agree; escaping cannot create an unrecoverable result. |
| Specific reader errors are collapsed into a generic failure. | [read.ts](https://github.com/gustavomhss/hugr-orchestra/blob/dadb67fa30c18a2cff1c6a7ac50ee1713aa50a33/packages/core/src/tool/read.ts#L104-L114) | Preserve actionable offset, encoding and path-kind failures. |

Acquisition also needs a running cap when a small file grows after stat. A separately computed hash is not proof that the content delivered came from that same version. These checks belong with corrective work, before advanced interfaces.

## Requirements

| ID | Requirement |
|---|---|
| R01 | Preserve path reads and existing offset/limit behavior, with no new required field or preliminary discovery. |
| R02 | Failed reads cannot advance observed overwrite baselines; confirmed baselines correspond to the acquired source bytes. |
| R03 | No omission is presented as a complete requested read; recovery includes clipped lines. |
| R04 | Coverage and budget account for the final model-visible representation. |
| R05 | Recoverable failures remain typed and actionable. |
| R06 | Direct code symbol, Markdown section and JSON Pointer selection; explicit ambiguity. |
| R07 | Distinguish source identity, revision guarantee, requested coverage and final delivery. |
| R08 | A continuation never silently switches source revision or representation. |
| R09 | Explicit changes use an actual retained baseline and a declared comparison scope. |
| R10 | Automatic reuse depends on proof of baseline presence in the final active model request. |
| R11 | Add CSV, spreadsheet, PDF, log and immutable Git reading through adapters with reachable bounded workflows. |
| R12 | Share exact evidence between authorized agents without transferring access or assuming context presence. |
| R13 | Provide inspectable source/range/version/diff UI without forwarding its entire metadata to the model. |
| R14 | Measure ordinary and advanced model workflows; exposed complexity must earn its cost. |
| R15 | Reuse canonical Tool/Tools/registry settlement, permissions, LSP, search and storage boundaries. |
| R16 | Related-source navigation remains bounded and explicit; read does not recursively expand a dependency graph. |

## Implemented foundation

The current runtime exposes `read({ path, offset?, limit?, select? })` and `read({ ref })`, with exactly one source form. A ref is used alone, and select cannot combine with offset. Select is a closed choice of symbol, heading, JSON Pointer, outline, retained comparison, CSV rows, XLSX cells, PDF pages, log tail or immutable Git path. Ordinary text remains content-first; a retained comparison ID is added only when available within budget. Structural parsers and language-server work run only after an explicit structural request. Ordinary paging, prepared continuations, retained replay and final coverage continue to use WP02's canonical settlement.

WP03 connects literal structural spans and generated outline navigation to those receipts. `scope` identifies the entire selected UTF-16 source span; `delivered.complete` identifies completeness of this invocation's rendered page, so `more:true` can still require continuation. Generated outline/candidate labels do not claim literal source bytes. Ready candidate refs identify their actual selector when known and always retain exact source bounds.

WP04 adds explicit scoped baselines and comparisons, WP05 adds all five bounded format adapters, and WP06 adds deliberate Task reference handoff plus lazy inspection cards. Automatic context-dependent reuse remains disabled. The model evaluation must establish the public surface's actual task benefit and provider-token cost. Pinned implementation and CI receipts are recorded in the increment evidence files.

## Public interface

Compare a corrected current surface, a reference-led surface and a surface with direct structural selection. The implemented C2 candidate has five top-level fields:

| Field | Role |
|---|---|
| `path` | Existing source path, resolved using existing workspace and permission rules. |
| `offset` | Existing text/directory starting position; no new page/cell/time meaning. |
| `limit` | Existing line/entry limit. With textual selections it caps rendered text lines; it never denotes pages, cells or model tokens. |
| `select` | One explicit selection or inspection/comparison request. |
| `ref` | A prepared read operation supplied by the runtime; copy the supplied call. |

Two invocation forms:

```ts
read({ path, offset?, limit?, select? })
read({ ref })
```

Exactly one of path/ref is allowed. A ref is used alone and fixes the requested operation, expected source revision, representation, position and maximum requested budget. Current permission and output limits still apply and may reduce the effective budget. Any reduction must be reflected in final emitted coverage and, when data remains, in a prepared continuation. Offset cannot be combined with select. Limit may cap a textual selected response without changing selection units. Unsupported combinations fail with a short valid example; there is no hidden precedence.

The selector is a closed union with exactly one variant:

```ts
{ symbol: string }
| { heading: string }
| { pointer: string }   // JSON Pointer only
| { outline: true }
| { since: string }     // actual supplied readbase_… ID
| { rows: { from: number, to?: number } }
| { cells: { sheet: string, range: string } } // bounded A1 rectangle
| { pages: { from: number, to?: number } }
| { log: { tail: number } }
| { git: { revision: string, path?: string } }
```

Outline and changes are explicit entry points; omitting them would make the reference-only design incomplete. The pointer string is not a language for page, sheet, symbol, query or command expressions. Do not move an unbounded option set into select merely to keep the top-level count at five.

### Complete core examples

```json
{ "path": "src/tool/read.ts" }
```

```json
{ "path": "src/tool/read.ts", "offset": 120, "limit": 80 }
```

```json
{ "path": "src/tool/read.ts", "select": { "symbol": "ReadTool" } }
```

```json
{ "path": "README.md", "select": { "heading": "Configuration" } }
```

```json
{ "path": "package.json", "select": { "pointer": "/scripts" } }
```

```json
{ "path": "src/tool/read.ts", "select": { "outline": true } }
```

```json
{ "path": "src/tool/read.ts", "select": { "since": "readbase_…" } }
```

```json
{ "ref": "readref_…" }
```

Identifiers above are illustrative. Models use actual supplied identifiers, never construct them. A read receipt identifies the observed baseline; a prepared reference identifies a ready operation. Keep these roles explicit in schema and output.

A since request must match the receipt's source and inherit its scope. A receipt for one symbol or range does not establish a whole-file baseline. Do not combine since with another selection and guess which scope was intended.

### Discovery and output

Known selections require no preliminary outline call. Ambiguous symbol/heading requests return a short candidate list with source ranges or ready references. Ordinary small text does not automatically run parsing, wait for LSP, show a menu, return a summary or replace content with a map.

Every successful read with a retained baseline usable for comparison supplies a compact model-visible read ID; requesting an outline or inspecting UI metadata is not a prerequisite. The model-facing result includes decision-relevant completeness. Rich receipt structure stays in machine/UI data. Partial output contains the necessary continuation call. Offer at most two optional actions only when they help the actual response; no fixed action catalogue.

Explicit outlines are paginated. A long file does not automatically receive its entire symbol graph. Related definitions, callers and dependencies can be supplied as bounded navigation using existing LSP/search; loading them recursively remains an orchestration decision.

### Advanced range entry points

Prepared refs handle continuation and common navigation without growing the global schema. They do not by themselves solve known page/cell/time ranges. Every adapter must have a complete, efficient selection path before claiming support.

The adapter selectors above are implemented. Pages and CSV data rows use one-based inclusive ranges. Cells carry an explicitly named sheet and bounded A1 rectangle. Logs use an explicit tail count; timestamp interpretation is not guessed. Git uses a repository-root path, a commit-resolvable revision and an optional committed child path.

XLSX/PDF defaults return a labeled preview or initial extracted page. Explicit outlines provide discovery; direct known ranges need no prior enumeration. Prepared operations handle pagination and navigation. Child Git source digests are unverified until the immutable child bytes are actually acquired; the parent tree digest is never mislabeled as the child's digest.

These paths are documented in the shipped tool description and [tools guide](../../guides/tools.md), with component and canonical-leaf regression coverage. The format-specific model tasks complement the common 180-episode surface pilot.
An extra clear field or selector is allowed when evidence favors it. A new format does not automatically earn a new global option, tool alias or syntax branch.

## Correctness and representation

### A baseline must identify the bytes used

Moving an existing full-file hash to after the read does not solve version mismatch. A pre-read candidate confirmed after success fixes failed-read advancement, but two separate acquisitions can still observe different bytes, including an ABA change.

For files within the existing tracking cap, a bounded ephemeral acquisition shared by hashing and rendering is the preferred corrective direction. Acquisition creates an inert, invocation-scoped candidate; it does not update committed overwrite state or activate receipts/replay references. Confirm only after successful canonical tool settlement, including the required validation, media normalization, presentation, bounding and output retention. Any failure before that point preserves the prior baseline. Apply the cap during acquisition, not only to the earlier stat.

Leaf success alone is insufficient: registry/output-store failure after an early confirmation would recreate failed-read advancement at a later boundary. An intermediate leaf-only fix may be documented as partial, but does not close R02. Define and test the commit point in the existing settlement lifecycle without adding a second executor or an arbitrary registry callback. Confirmation and reference activation are idempotent, tied to the invocation identity, and complete before exposing the settled result; do not promote a candidate asynchronously later. Failed or interrupted settlement discards only its own candidate, activates no candidate reference and must not restore old state over a newer confirmed read. This is a settled-result guarantee, not a claim that a later model request necessarily includes the content.

This proves a narrower property than an atomic filesystem snapshot: the digest identifies the exact byte sequence used to produce the response. It does not prove that a concurrently written file existed in that whole state at a single instant. Larger files need an explicit policy; do not imply they acquired a stronger write guard.

The overwrite guard's source fingerprint and the comparison baseline have different scopes. A whole-source fingerprint can protect a partial read against stale overwrite without asserting that the whole source was emitted or understood. A delta baseline covers only the declared retained scope and representation; a source fingerprint alone is insufficient evidence for a whole-file comparison.

Full-file overwrite and localized patch conflict rules remain distinct. Explicit expected revisions cannot be silently replaced by newer implicit state. A read receipt does not authorize a write or guarantee that the agent understood an entire source.

### Separate three layers of coverage

1. **Acquired:** bytes or source objects obtained by the reader.
2. **Emitted:** spans present in the final settled tool response, after all model-output transformations and generic bounding.
3. **Present in context:** spans actually included by the final next model-request assembler after history selection and compaction.

The receipt records source/representation and final emitted coverage. When UI labels this as delivered, that means delivery in the tool result; it does not certify presence in every later model request or comprehension.

Requested, acquired and emitted ranges can differ. Generic head/tail bounding creates disjoint emitted ranges; never fill their missing middle in a receipt. A selection can be complete while the entire file remains unread. State the scope of completeness.

The model needs compact content, relevant source identity, extraction labels and incompleteness/recovery. Detailed range maps, hashes and storage bookkeeping belong in structured inspection data unless the model needs them to decide.

### Revision and retention guarantees

Distinguish:

- Retained immutable bytes: exact replay of the retained scope until expiry.
- Optimistic continuation of a mutable source: verify the expected revision; changed or unverifiable input fails explicitly.
- Immutable Git blob/tree/commit: identity tied to the repository object, subject to access and availability.

A reference is not a promise to retain unseen pages indefinitely. Never return current bytes under an unavailable older revision. File descriptors and multi-file batches do not create a project snapshot. A project-wide immutable view requires a pinned source with that guarantee.

Keep reference storage bounded with expiry, size accounting and cleanup. Prefer existing output/storage infrastructure over a separate global evidence ledger. Reauthorize cached content and every cross-agent replay. Opaque IDs convey no permission.

### Final settlement

Keep Tool.make, Tools registration and registry settlement as the canonical runtime path. The leaf owns source resolution, permission ordering and execution. The registry remains the sole generic output bound.

Integrate coverage as attested data through that path; do not add a second executable representation, registry authorization callback or legacy normalization route. Finalize emitted coverage after the actual model output is known. A raw producer success cannot certify content later removed by bounding or another transformation.

Use source spans when selection is literal. Label normalized JSON, CSV rendering, PDF extraction/OCR and spreadsheet values with their representation and source anchors. Never present extraction as byte-identical source.

## Incremental reading

First ship explicit baseline comparison. A receipt must retain enough exact baseline data for the claimed delta. The source path must match; the comparison inherits the receipt scope. Missing/expired/unsupported baselines produce an explicit limitation and a normal-read recovery option, not an empty diff.

Range identity across insertions or deletions needs defined behavior. Structural selectors can be resolved again with ambiguity handling; raw source ranges need a specified mapping policy or a reported inability to compare. Do not infer that the same line numbers still identify the same logical region.

Ordinary path reads keep normal content semantics. Automatic delta or omission is opt-in at the orchestration/context layer and remains disabled until final request assembly proves the required baseline is present. Session history, a cache hit or another agent's read is insufficient.

Re-evaluate proof after compaction, context selection, transfer and any request rewrite. If proof is absent, emit the needed content within budget or rehydrate it. Measure disk/cache savings separately from model-token savings.

## Adapters and reuse

Use private format adapters with bounded inspection, reading, continuation and source anchors. A format adapter does not own an alternative permission path or tool-output bound.

| Capability | Reuse direction | Model-facing discipline |
|---|---|---|
| Code symbols | Existing LSP and search; parser fallback where justified. | Known symbol in one call; ambiguity candidates; normal reads never wait for cold LSP. |
| Markdown/JSON | Format-aware structural spans. | Heading/Pointer selection with explicit duplicate/missing/null outcomes. |
| CSV/spreadsheets | Bounded tabular adapters. | Preserve headers and cell/row anchors; distinguish formulas and values. |
| PDF | Page extraction/render/OCR adapters as available. | Label representation and page; no empty-document claim from failed text extraction. |
| Logs | Bounded windows with defined rotation semantics. | Position/time identity explicit; no silent restart after rotation. |
| Git sources | Existing repository access and immutable objects. | Commit/path provenance, no checkout mutation. |
| Shared evidence | Existing agent and permission boundaries. | Authorized replay does not imply receiver context presence. |
| Related code | Existing definitions/references/call hierarchy and search. | Useful bounded navigation, no recursive automatic loading. |

Resolve actual dependency availability and supported formats during each adapter increment. Do not promise extraction support from an aspirational interface alone.

## UI and runtime guidance

The inspection UI can show source version, requested/emitted coverage, omissions, representation, diff and replay. Use existing UI architecture, theme/accessibility/localization conventions. Loading, expiry, failure and conflict states are part of acceptance.

The complete inspection object must not become boilerplate in the model result. Conversely, UI-only warnings cannot hide model-relevant incompleteness or revision conflicts.

Runtime instructions must ship in the tool description and relevant runtime surfaces, as repository instructions require. These design documents are not a substitute. Keep the basic description concise and advanced details discoverable in concrete outputs; never require a long auxiliary prompt to use the advertised contract.

## Acceptance

Corrective features ship independently before all adapters are ready. [Work packages](work-packages.md) retain the full approved scope and explicit status.

Qualification requires deterministic integrity checks, real scoped GitHub Actions evidence, and the bounded paired model evaluation. Treat a 180-word description and 1.5× definition token size as provisional concision targets, not proof of model usability. Review excess once, then require demonstrated task benefit.

The common path must retain its low effort. If a capability requires more syntax than its observed benefit justifies, revise its exposure or leave that increment explicitly incomplete. Do not remove an approved capability silently, claim an unrun evaluation passed, or mistake a smaller schema for a successful design.
