# Runtime L1 — consolidated public review evidence

Status: **PUBLIC_EVIDENCE_PREPARED_NOT_FROZEN_NOT_DISPATCHED**.

This packet consolidates the existing ten Runtime L1 candidates from ledgers 91/92, their twenty recorded patches and preserved claim/gap text, the two historical L1-C opinions, fifty-three recorded comparison/closure entries and the already available AGENTS evidence. Every section preserves its literal source content or its exact JSON value, with immutable source locators and indexed UTF-8 byte ranges. Existing records are not revised.

All historical judgments and comparison notes remain evidence for a future applicability decision. They are not current votes. No locator or digest in this packet is a receipt that a judge read its referenced contents. No judge delivery, admission, runtime, CI, consumer result, campaign acceptance or publication is asserted. The 45 source diffs are in the separate literal-diffs.md companion; the complete 90 source versions remain in Git at the registered H/C pins and in local custody.

## BODY-01 — s1.runtime.codemode.l1

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-91.json` `/documents/0/candidate/body`; ledger SHA256 `a3675652a8672a45f140d6d88edabaa3f16186746d7e8336fe1eeec1699e628a`

SHA256 `b1751d5a0c1c801b7bccfdbbb486d2f63f47a7cd47f2132811608139bf82f462`; 4465 UTF-8 bytes.

````markdown
# CodeMode's explicit tool and plain-data boundary

**Historical L1 authority:** the confined interpreter, tool runtime, public constructors and package instructions at the source pin. Excerpts C19–C24 support the principal implementation boundaries. This is source evidence, not a complete language-conformance or isolation test.

`CodeMode.make` prepares a reusable explicit tool tree and discovery index; `execute` runs one program. TypeScript syntax is transpiled, then Acorn parses the JavaScript for the owned interpreter. The program receives a controlled set of data builtins and tool references. External authority comes from supplied tools; no ambient filesystem, environment, network, module or process capability is provided. The package does not implement application authentication, permission policy, durable replay or exactly-once effects. Source: `src/codemode.ts`, `src/interpreter/runtime.ts`, `README.md`, `AGENTS.md`.

Effect Schema tools validate and transform values at their declared boundaries. JSON Schema tools use schemas for signatures, while their values still cross the plain-data boundary; JSON Schema is not runtime validation. Data copying refuses cycles, nonplain host objects, blocked property names and excess nesting. The fixed value-depth limit is 32. Supported sandbox dates/URLs become strings and Map/Set/RegExp become empty objects at the data boundary; runtime references and unresolved promises cannot escape as ordinary data. Nonfinite numeric values are normalized when copied out. Sources: `src/tool.ts`, `src/tool-runtime.ts`, `src/values.ts` (C20–C21).

Tool calls start eagerly on supervised fibers with a fixed concurrency limit of eight. A sandbox promise settles once. Pending calls are drained before a successful program result; unhandled failures become diagnostics. Promise combinators are an explicit set, and `.then`, `.catch`, `.finally` chaining remains unsupported. Source: `src/interpreter/runtime.ts`, `src/stdlib/promise.ts`, `codemode.md` (C22).

There are no default timeout, call-count or output-byte budgets. Supplied limits must be safe integers with timeout at least one and the other limits nonnegative. Invalid configuration can throw during construction, before a result Effect exists. The runtime converts expected program/tool failures into diagnostics and preserves host interruption. Unknown host failure causes are sanitized; `ToolError` supplies the deliberate model-safe message. Source: `src/codemode.ts`, `src/tool-runtime.ts` (C19, C23).

Output bounding truncates the serialized value/log payload and marks it. Its explanatory marker and outer Result envelope are not a guarantee that every returned byte fits `maxOutputBytes`. Discovery uses an estimated token budget and `$codemode.search` remains available; search is not permission checking. Source: `src/interpreter/runtime.ts`, `src/tool-runtime.ts` (C24).

**Current-baseline comparison (`96f273df8a5896e6aef0343b60d5a424ba5e2f66`; historical source revision `1cde2ff7a71bcf7aecb5d030917b577165135d38`).** The package now declares an optional host-provided native regex executor and exposes the NativeRegex surface, including a new subpath export. The guide qualifies finite execution and disclaims general synchronous preemption or default memory/output caps. The interpreter comparison covers reorganized string/regex handling, deadline and guard composition, and changed settlement paths; associated value, regex and tool-runtime files also change. The original plain-data, tool, and standard-library observations retain their historical scope. New helper/host implementations outside the original reference set, finite-execution semantics, deadline enforcement and conformance require separate evidence. Unchanged test declarations are not execution receipts. Historical paths in the design note remain historical.

**Historical boundary and gaps.** The 3,465-line interpreter was read at selected decisive parsing, global, promise, access and execution boundaries, not every operator branch. Supporting standard-library files received the depth recorded per file in coverage. Host adapters described in `codemode.md` were not implementation-verified here; leaf tools must supply authority enforcement. The design explicitly retains unresolved work for promise pipelines, async iteration, richer value types and reserved tool-path policy. Test declarations cover these boundaries but provide no execution receipt.
````

## PATCH-01 — s1.runtime.codemode.l1 patch 1

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-91.json` `/documents/0/exact_patches/0`; exact original JSON value serialized as UTF-8

SHA256 `8a53b7bb4ecc194459050bc02be06ed14815c578bb8162599de77e735906c15d`; 116 UTF-8 bytes.

````json
{
  "historical_utf8_byte_offset": 52,
  "before": "**L1 authority:**",
  "after": "**Historical L1 authority:**"
}
````

## PATCH-02 — s1.runtime.codemode.l1 patch 2

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-91.json` `/documents/0/exact_patches/1`; exact original JSON value serialized as UTF-8

SHA256 `9049574433da02908d2e8faafb69460c50616e13978259164f953fb93265bd8d`; 1093 UTF-8 bytes.

````json
{
  "historical_utf8_byte_offset": 2893,
  "before": "**Boundary and gaps.**",
  "after": "**Current-baseline comparison (`96f273df8a5896e6aef0343b60d5a424ba5e2f66`; historical source revision `1cde2ff7a71bcf7aecb5d030917b577165135d38`).** The package now declares an optional host-provided native regex executor and exposes the NativeRegex surface, including a new subpath export. The guide qualifies finite execution and disclaims general synchronous preemption or default memory/output caps. The interpreter comparison covers reorganized string/regex handling, deadline and guard composition, and changed settlement paths; associated value, regex and tool-runtime files also change. The original plain-data, tool, and standard-library observations retain their historical scope. New helper/host implementations outside the original reference set, finite-execution semantics, deadline enforcement and conformance require separate evidence. Unchanged test declarations are not execution receipts. Historical paths in the design note remain historical.\n\n**Historical boundary and gaps.**"
}
````

## SCOPE-01 — s1.runtime.codemode.l1 claims and preserved limitations

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-91.json` `/documents/0`; exact selected JSON field values

SHA256 `69c13309860678aaa60b95858f686829e11c83fae552e3547d0b4ac01c8831a4`; 2371 UTF-8 bytes.

````json
{
  "claim_families": [
    {
      "claim": "Package authority and public composition",
      "indexes": [
        0,
        1,
        2,
        3,
        4,
        5,
        6,
        7,
        8,
        34
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Verify new host/driver contract and dependency adoption; documentation alone does not establish runtime coverage."
    },
    {
      "claim": "Interpreter and data/standard-library behavior",
      "indexes": [
        9,
        10,
        11,
        12,
        13,
        14,
        15,
        16,
        17,
        18,
        19,
        20,
        21,
        26
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "New delegated string/native-regex behavior, execution limits and controlled conformance tests remain open."
    },
    {
      "claim": "Tool contracts and settlement",
      "indexes": [
        22,
        23,
        24,
        25
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Verify actual execution integration and caller/guard applicability; no general isolation guarantee."
    },
    {
      "claim": "Historical test and fixture declarations",
      "indexes": [
        27,
        28,
        29,
        30,
        31,
        32,
        33
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Identical test files are not executed tests; require applicable current evidence."
    }
  ],
  "retained_historical_gaps": [
    "Selected interpreter paths and supporting structural scans do not establish full language conformance.",
    "Host adapters and leaf-tool authorization remain external to this implementation proof.",
    "Result-envelope bytes may exceed configured value/log payload budget."
  ],
  "additional_current_evidence_holds": [
    "Verify new host/driver contract and dependency adoption; documentation alone does not establish runtime coverage.",
    "New delegated string/native-regex behavior, execution limits and controlled conformance tests remain open.",
    "Verify actual execution integration and caller/guard applicability; no general isolation guarantee.",
    "Identical test files are not executed tests; require applicable current evidence."
  ]
}
````

## BODY-02 — s1.runtime.codemode_openapi.l1

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-91.json` `/documents/1/candidate/body`; ledger SHA256 `a3675652a8672a45f140d6d88edabaa3f16186746d7e8336fe1eeec1699e628a`

SHA256 `d9b52e10ea8d0a078dac8c6c7b89be703c976865eef91fb1bbed4bc85c5ccdd8`; 3345 UTF-8 bytes.

````markdown
# OpenAPI tool planning, credentials and bounded response handling

**Historical L1 authority:** `packages/codemode/src/openapi` implementation plus its explicit TODO. Excerpts C25–C28 show represented and refused behavior. This record does not certify arbitrary OpenAPI specifications or external endpoints.

`OpenAPI.fromSpec` plans representable operations, emits tools and retains precise skipped-operation reasons. The planner checks supported input/output/security shapes instead of treating every operation as callable. Base URL selection follows explicit options, operation, path, then document servers; URLs must be absolute HTTP(S), without unsupported query/fragment or unresolved server templates. Serialization supports particular path/header/query shapes, including supported form/deepObject query cases; unsupported cookie, body, encoding or response semantics are skipped. Source: `openapi/spec.ts`, `openapi/index.ts` (C25).

Generated tools carry JSON Schema signatures. Consequently the interpreter's Effect Schema validation contract is not automatically available to these tools. The HTTP adapter still validates its own required fields, value shapes and serialization before invoking credential resolution. Path segments are encoded and empty, `.` or `..` segments are refused; unresolved placeholders are errors. Source: `openapi/runtime.ts`, `src/tool.ts` (C26).

Security requirements implement alternatives across requirement objects and conjunction within one requirement. A resolver returning no credential permits trying another alternative; resolver failure aborts. Conflicting header/query credentials are refused, and resolved credential headers are applied after model-provided headers. Credentials remain a host capability rather than fields advertised to the model. Source: `openapi/runtime.ts` security and request construction (C26).

Response reading has a fixed 50 MiB cap, checked against a declared content length and again while consuming chunks. JSON parse failures produce tool errors; non-success status handling limits the body summary. The UTF-8 decoding and JSON parser do not constitute response-schema validation. Source: `openapi/runtime.ts` (C27).

**Current-baseline comparison (`96f273df8a5896e6aef0343b60d5a424ba5e2f66`; historical source revision `1cde2ff7a71bcf7aecb5d030917b577165135d38`).** All nine original package-specific source, documentation, specimen and test identities match the frozen baseline exactly. The only changed reference is root guidance about terminal attachment handling, which provides no evidence of a changed OpenAPI contract. Retain original observations, authority limitations and outstanding requirements without expanding them to current host integration or external endpoint behavior. No network request or regression run was performed.

**Historical boundary and gaps.** The TODO explicitly retains redirect constraints, complete malformed-security handling, response validation and configurable size controls as remaining work (C28). This does not support an all-OpenAPI or all-HTTP security guarantee. The captured happy-path specimen was structurally inspected; the much larger `opencode-v2-openapi.json` specimen remains metadata-only, with its size and blob recorded. No generated tool, network request, OpenAPI test or fixture replay was executed.
````

## PATCH-03 — s1.runtime.codemode_openapi.l1 patch 1

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-91.json` `/documents/1/exact_patches/0`; exact original JSON value serialized as UTF-8

SHA256 `acda3a3e4d82d16a16110a80f6f967515ec5f6128bce90691218a3c63a9237ab`; 116 UTF-8 bytes.

````json
{
  "historical_utf8_byte_offset": 68,
  "before": "**L1 authority:**",
  "after": "**Historical L1 authority:**"
}
````

## PATCH-04 — s1.runtime.codemode_openapi.l1 patch 2

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-91.json` `/documents/1/exact_patches/1`; exact original JSON value serialized as UTF-8

SHA256 `28cf4dcad15103d54c39f74a3eef1831df5bde701b8f78441b482c572b5dddce`; 755 UTF-8 bytes.

````json
{
  "historical_utf8_byte_offset": 2192,
  "before": "**Boundary and gaps.**",
  "after": "**Current-baseline comparison (`96f273df8a5896e6aef0343b60d5a424ba5e2f66`; historical source revision `1cde2ff7a71bcf7aecb5d030917b577165135d38`).** All nine original package-specific source, documentation, specimen and test identities match the frozen baseline exactly. The only changed reference is root guidance about terminal attachment handling, which provides no evidence of a changed OpenAPI contract. Retain original observations, authority limitations and outstanding requirements without expanding them to current host integration or external endpoint behavior. No network request or regression run was performed.\n\n**Historical boundary and gaps.**"
}
````

## SCOPE-02 — s1.runtime.codemode_openapi.l1 claims and preserved limitations

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-91.json` `/documents/1`; exact selected JSON field values

SHA256 `e33fbefe8f6810d262e445ebd188c4654e7f0e890ca80af6c2f26570f925f378`; 1584 UTF-8 bytes.

````json
{
  "claim_families": [
    {
      "claim": "Package and documentary authority",
      "indexes": [
        0,
        1,
        2
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Root guidance delta is unrelated terminal attachment guidance; preserve package TODO as historical scope."
    },
    {
      "claim": "OpenAPI planning, host credential and response contracts",
      "indexes": [
        3,
        4,
        5,
        6,
        7
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Require current integration and controlled regression evidence before stronger operational claims."
    },
    {
      "claim": "Original specimen and test declarations",
      "indexes": [
        8,
        9
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Identical fixture/test identities do not establish execution or broader specification support."
    }
  ],
  "retained_historical_gaps": [
    "Response-schema validation and adapter-enforced redirect policy are documented future work.",
    "Large reference fixture remains unobserved; no network or test execution."
  ],
  "additional_current_evidence_holds": [
    "Root guidance delta is unrelated terminal attachment guidance; preserve package TODO as historical scope.",
    "Require current integration and controlled regression evidence before stronger operational claims.",
    "Identical fixture/test identities do not establish execution or broader specification support."
  ]
}
````

## BODY-03 — s1.runtime.effect_sqlite.l1

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-91.json` `/documents/2/candidate/body`; ledger SHA256 `a3675652a8672a45f140d6d88edabaa3f16186746d7e8336fe1eeec1699e628a`

SHA256 `71b9fbf5521fd024b90b83c1bfc51cdc044e4f247042f6fefba253804928cde6`; 4228 UTF-8 bytes.

````markdown
# Effect SQLite adapters, transaction cleanup and migration refusal

**Historical L1 authority:** generic adapter implementation, package boundaries and selected query/migration code. Excerpts C29–C33 preserve transaction, upgrade and Node limits. Product database startup, backup and application after-commit behavior are not proved by these packages.

`@orchestra/effect-drizzle-sqlite` is a vendored generic Drizzle Effect SQLite adapter over Effect `SqlClient`. Its driver constructs a database from client, logger and cache dependencies; convenience defaults provide logger/cache. It exposes Effect-yieldable queries and migration entry points. Orchestra tables, database paths, migrations and hooks remain outside its package authority. Local Drizzle compatibility shims and copied query builders are implementation support, not a new application storage layer. Source: `README.md`, `AGENTS.md`, `src/effect-sqlite/driver.ts`, `src/internal/drizzle-utils.ts`.

Transactions reserve a connection or reuse the connection from the client's fiber transaction service. The outer transaction begins with configurable behavior, defaulting to deferred; nesting uses `effect_sql_N` savepoints. The callback runs with the transaction connection in context and with interruption restored. A successful callback is followed by commit/release; a failed commit attempts rollback, and nested failures also attempt release. Callback failures likewise roll back and release. Acquired scope closure is part of finalization. Sources: `src/effect-sqlite/session.ts` (C29).

`finalizedExit` retains the original failure and every cleanup failure, concatenating cause reasons rather than deduplicating equal cleanup attempts. A cleanup error cannot silently become a successful transaction result. This source mechanism is stronger evidence than merely reading a test named for rollback; no injected-failure test was run. Source: session finalizer (C30), declared tests in `test/transaction-causes.test.ts`.

The legacy migration-journal upgrade matches local migrations by normalized time, candidate hash and hash fallback. It refuses unmatched database rows before building or executing backfill statements. A comment about future serial-ID fallback is not implemented permission to guess. Normal migration execution uses a transaction for pending SQL and journal writes. Init mode refuses an existing migration-journal entry and more than one local migration, then records rather than executes the initial SQL. Source: `src/up-migrations/sqlite.ts`, `src/up-migrations/effect-sqlite.ts`, `src/sqlite-core/effect/session.ts` (C31–C32).

`@orchestra/effect-sqlite-node` separately wraps `node:sqlite` with scoped closure and serialized acquisition. It enables foreign keys and normally WAL, supports bound parameters and optional extension loading, but `executeStream` dies as unimplemented. Its `create`/`readwrite` config fields are declared without corresponding DatabaseSync options in this constructor. The README identifies it as unused and says Core carries its own Node client; that consumer assertion is documentation, not an independent repository-wide import analysis in this unit. Source: Node `src/index.ts` and `README.md` (C33).

**Current-baseline comparison (`96f273df8a5896e6aef0343b60d5a424ba5e2f66`; historical source revision `1cde2ff7a71bcf7aecb5d030917b577165135d38`).** All 32 original package-specific source, example, documentation and test identities match the frozen baseline. Root guidance changed only in terminal attachment handling. This supports preservation of original source-local scope, not a current application migration, query parity, driver-use or transaction-execution verdict. The historical Node consumer assertion remains documentary; current import/use and Core integration need separate verification. No migration or database run was performed.

**Historical boundary and gaps.** Query-builder variants were structurally reviewed with selected execution/cache paths; full relational/query parity is not claimed. Database files, Core migration adoption, backup restore and application post-commit publication require Core evidence. No database was opened and no migration or product test ran.
````

## PATCH-05 — s1.runtime.effect_sqlite.l1 patch 1

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-91.json` `/documents/2/exact_patches/0`; exact original JSON value serialized as UTF-8

SHA256 `791d43445187ccf65395201681725ba73c54b0e23aaafa1996212609ac1018de`; 116 UTF-8 bytes.

````json
{
  "historical_utf8_byte_offset": 69,
  "before": "**L1 authority:**",
  "after": "**Historical L1 authority:**"
}
````

## PATCH-06 — s1.runtime.effect_sqlite.l1 patch 2

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-91.json` `/documents/2/exact_patches/1`; exact original JSON value serialized as UTF-8

SHA256 `bfa8b14ecc5279cdb37be8b8974429cdcd5eb8063a60e499facdcc8e70ece2d1`; 778 UTF-8 bytes.

````json
{
  "historical_utf8_byte_offset": 3223,
  "before": "**Boundary and gaps.**",
  "after": "**Current-baseline comparison (`96f273df8a5896e6aef0343b60d5a424ba5e2f66`; historical source revision `1cde2ff7a71bcf7aecb5d030917b577165135d38`).** All 32 original package-specific source, example, documentation and test identities match the frozen baseline. Root guidance changed only in terminal attachment handling. This supports preservation of original source-local scope, not a current application migration, query parity, driver-use or transaction-execution verdict. The historical Node consumer assertion remains documentary; current import/use and Core integration need separate verification. No migration or database run was performed.\n\n**Historical boundary and gaps.**"
}
````

## SCOPE-03 — s1.runtime.effect_sqlite.l1 claims and preserved limitations

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-91.json` `/documents/2`; exact selected JSON field values

SHA256 `c1f5335edf661a2daf5c033d4f3c17f47302818e915f9e0d5720b00603caed41`; 2073 UTF-8 bytes.

````json
{
  "claim_families": [
    {
      "claim": "Generic package boundaries and driver composition",
      "indexes": [
        0,
        1,
        2,
        3,
        4,
        6,
        7,
        8,
        11,
        12,
        28
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "No current application integration or dependency-graph census established."
    },
    {
      "claim": "Transaction lifecycle and query implementation",
      "indexes": [
        10,
        13,
        14,
        15,
        16,
        17,
        18,
        19,
        20,
        21,
        22,
        26,
        27
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Controlled transaction/failure/query evidence remains required."
    },
    {
      "claim": "Migration declarations and specimen",
      "indexes": [
        5,
        9,
        23,
        24,
        25
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Verify exact application adoption and migration behavior separately."
    },
    {
      "claim": "Separate Node adapter",
      "indexes": [
        29,
        30,
        31,
        32
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Verify current consumer use, dependency behavior and platform execution."
    }
  ],
  "retained_historical_gaps": [
    "Generic adapter source does not establish Core startup, backup, restoration or after-commit policies.",
    "Query-builder parity and Node package consumer absence are not independently proved.",
    "Node executeStream is explicitly unimplemented."
  ],
  "additional_current_evidence_holds": [
    "No current application integration or dependency-graph census established.",
    "Controlled transaction/failure/query evidence remains required.",
    "Verify exact application adoption and migration behavior separately.",
    "Verify current consumer use, dependency behavior and platform execution."
  ]
}
````

## BODY-04 — s1.runtime.guides_intent.l1

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-91.json` `/documents/3/candidate/body`; ledger SHA256 `a3675652a8672a45f140d6d88edabaa3f16186746d7e8336fe1eeec1699e628a`

SHA256 `c0865b1acb4e8d4033ced448248ef3525ef454e7067a86eb48a42eff1e8f1f2a`; 4648 UTF-8 bytes.

````markdown
# User-guide intent and the limits of documentary evidence

**Historical L1 authority:** the thirteen assigned `docs/guides` documents, read at the baseline. These are product explanations and operational intent. They are not independently established Core, server or UI execution facts in this unit. Excerpts C11 and C40–C44 preserve important boundaries.

| Guide group | Documented contract or operator distinction |
| --- | --- |
| Models, Claude mode, limits | The guide separates model-layer protocols from session-core routes. Claude Code is described as a one-turn execution host with Orchestra retaining its outer orchestration; billing refusals are passed through without retries. Listed limitations are documentary scope, not test results. |
| Permissions | Deny rejects waiting requests for the session; allow-once and always have different persistence/scope. Auto-accept is client session state and resolves allow-once requests, rather than writing saved project rules. |
| Project trust and MCP/CLI failures | Project local MCP commands, code plugins, formatter and LSP config need trust. Remote MCP and global config differ. Only global `trusted_projects` counts, and a project cannot approve itself. Startup/status failures and headless prompt handling are documented separately. |
| Credentials and integrations | Credentials guide describes encrypted local credential storage and key-file fallback; integration guide separates account/target/session binding, connection from catalog visibility, and local disconnect from upstream revocation. These are not claims that credentials were inspected. |
| Database backups | Guide documents pre-migration backup, retention, refusal on backup failure or a newer database, and quit-before-restore procedure. Generic adapter code alone does not prove these Core policies. |
| Hooks and plugins | Hook draft, publication and project installation are separate states. The plugins guide describes model behavior instructions and visible application state, distinct from the code plugin package. |
| Tools and config errors | Tool availability, permission and tool-safety boundaries are described. Config errors distinguish parse/schema failures; the guide says unknown extra keys are ignored. |

Source-to-claim mapping is explicit in `coverage.json`; each guide remains its own pinned source record. Exact sampled excerpts show protocol routing (C11), global trust and refusal (C40), permission persistence (C41), backup intent (C42), credential intent (C43), and behavior plugins (C44). Other guide content is captured in full and attributed as documentary intent.

**Current-baseline comparison (`96f273df8a5896e6aef0343b60d5a424ba5e2f66`; historical source revision `1cde2ff7a71bcf7aecb5d030917b577165135d38`).** Claude-mode and models guides add explicit host setup, scoped context/permission and recovery guidance, request admission, model option/default distinctions and bounded estimates. The limits guide now states separate server request and viewer ceilings. The config guide adds external-settings detection and JSONC precedence; generated schema adds variant generation/provider options. This does not resolve the historical unknown-key decoder discrepancy or demonstrate provider support. Credential and backup guides add lifecycle, migration/retention and verified-recovery guidance; no live recovery or custody claim is admitted. Hooks adds inactive draft, simulation, publication and installation distinctions. Project trust, MCP/CLI, permissions and tools guides revise configuration/approval identity, pending-decision reevaluation, lifecycle, acquisition and retention guidance. These remain authored contracts, not execution. Integrations and plugins guide identities are unchanged; root guidance change is terminal attachment-specific. Current source and controlled test evidence remains separately required.

**Historical boundary and gaps.** None of these instructions was executed: no database restore, project trust change, credential read, permission reply, integration connection or paid Claude call took place. The implementation of these host-level policies belongs to other S1 production areas or other owners and needs its own evidence. A guide's recommendation, historical limitation or claim that a migration landed is not a substitute for that evidence. In particular, current config schema objects declare `additionalProperties: false`, while the config-error guide describes ignoring unknown keys; the runtime decoder/publisher relationship is unresolved here and should not be collapsed into either a runtime rejection guarantee or a defect assertion.
````

## PATCH-07 — s1.runtime.guides_intent.l1 patch 1

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-91.json` `/documents/3/exact_patches/0`; exact original JSON value serialized as UTF-8

SHA256 `c5661561c70276fecceb4dac3dc1d4f468fad3c4857b55831908b216d35d2d17`; 116 UTF-8 bytes.

````json
{
  "historical_utf8_byte_offset": 60,
  "before": "**L1 authority:**",
  "after": "**Historical L1 authority:**"
}
````

## PATCH-08 — s1.runtime.guides_intent.l1 patch 2

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-91.json` `/documents/3/exact_patches/1`; exact original JSON value serialized as UTF-8

SHA256 `7a6e411523674d4a9ea263e08aba7fa53704878be94247065a24eaad0fb98ec9`; 1394 UTF-8 bytes.

````json
{
  "historical_utf8_byte_offset": 2615,
  "before": "**Boundary and gaps.**",
  "after": "**Current-baseline comparison (`96f273df8a5896e6aef0343b60d5a424ba5e2f66`; historical source revision `1cde2ff7a71bcf7aecb5d030917b577165135d38`).** Claude-mode and models guides add explicit host setup, scoped context/permission and recovery guidance, request admission, model option/default distinctions and bounded estimates. The limits guide now states separate server request and viewer ceilings. The config guide adds external-settings detection and JSONC precedence; generated schema adds variant generation/provider options. This does not resolve the historical unknown-key decoder discrepancy or demonstrate provider support. Credential and backup guides add lifecycle, migration/retention and verified-recovery guidance; no live recovery or custody claim is admitted. Hooks adds inactive draft, simulation, publication and installation distinctions. Project trust, MCP/CLI, permissions and tools guides revise configuration/approval identity, pending-decision reevaluation, lifecycle, acquisition and retention guidance. These remain authored contracts, not execution. Integrations and plugins guide identities are unchanged; root guidance change is terminal attachment-specific. Current source and controlled test evidence remains separately required.\n\n**Historical boundary and gaps.**"
}
````

## SCOPE-04 — s1.runtime.guides_intent.l1 claims and preserved limitations

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-91.json` `/documents/3`; exact selected JSON field values

SHA256 `b46498695bc996966fcb7d1db0d3aa0ae112488de09f8af8bbf66cbca24cfc79`; 2401 UTF-8 bytes.

````json
{
  "claim_families": [
    {
      "claim": "Model, hosted execution and limits",
      "indexes": [
        1,
        7,
        10
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Guide changes are authored intent; confirm current product, provider and UI behavior separately."
    },
    {
      "claim": "Configuration and schema guidance",
      "indexes": [
        2,
        14
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Original config documentation/schema discrepancy remains unresolved pending current decoder evidence."
    },
    {
      "claim": "Credential, backup and integration guidance",
      "indexes": [
        3,
        4,
        6
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "No platform custody, live credential handling, backup recovery or upstream connection execution inferred."
    },
    {
      "claim": "Hooks, plugins and trust guidance",
      "indexes": [
        5,
        9,
        12
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Check real publication, installation, scope and configuration ownership."
    },
    {
      "claim": "Permission, tools and MCP guidance",
      "indexes": [
        0,
        8,
        11,
        13
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Verify current authority, request lifecycle and tool behavior; preserve distinction between pending decisions and running work."
    }
  ],
  "retained_historical_gaps": [
    "Host implementation of guide claims was not read in this unit.",
    "Config unknown-key behavior differs in documentary/schema surfaces and needs decoder evidence."
  ],
  "additional_current_evidence_holds": [
    "Guide changes are authored intent; confirm current product, provider and UI behavior separately.",
    "Original config documentation/schema discrepancy remains unresolved pending current decoder evidence.",
    "No platform custody, live credential handling, backup recovery or upstream connection execution inferred.",
    "Check real publication, installation, scope and configuration ownership.",
    "Verify current authority, request lifecycle and tool behavior; preserve distinction between pending decisions and running work."
  ]
}
````

## BODY-05 — s1.runtime.http_recorder.l1

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-91.json` `/documents/4/candidate/body`; ledger SHA256 `a3675652a8672a45f140d6d88edabaa3f16186746d7e8336fe1eeec1699e628a`

SHA256 `0bd59a50c329cae7858a5b035213b65ac853bd04b7ccf5cdd7f6b72982f9f3b9`; 4094 UTF-8 bytes.

````markdown
# HTTP and socket recording: deterministic fixtures with bounded claims

**Historical L1 authority:** recorder implementation and package/export scripts at the source pin. Excerpts C34–C39 show the mode, replay, refusal and packaging rules. Reading a cassette or test never establishes a runtime pass.

The public namespace provides `http` and `socket`. Automatic mode replays an existing local cassette, records a missing local cassette, and forces replay when CI is set to a nonempty value other than `false` or `0`. Thus using the public layer with a missing local cassette can call a real service. LLM's harness instead supplies explicit internal record/replay mode. Source: `src/effect.ts`, `src/recorder.ts`, `src/internal-effect.ts` (C34).

HTTP recordings buffer complete responses and preserve request-start ordering using a deferred append chain. Replay claims interactions sequentially only after request matching. Default matching checks method, URL, allowed headers and canonicalized JSON, sorting object keys but retaining array order. Callers can provide a custom matcher. Missing/mismatched/exhausted interactions fail. The scope finalizer checks unused interactions after at least one was consumed; a cassette with zero consumed interactions is expressly exempt. Source: `src/internal-effect.ts`, `src/matching.ts`, `src/recorder.ts` (C34–C35).

Cassette names reject absolute Unix/Windows paths, parent traversal and lexical escape from the configured directory. Recording redacts configured and known sensitive headers, URL credentials/query keys and JSON fields. A prewrite scan refuses likely secrets and writes through a temporary file then rename. This is a lexical/path-and-pattern boundary: there is no demonstrated symlink defense or complete secret-detection guarantee, and base64 binary payloads are not decoded for secret scanning. Source: `src/cassette.ts`, `src/redaction.ts`, `src/redactor.ts` (C37).

The public socket wrapper replays the interleaved event sequence: it delivers server events until a client write is required and checks that write before continuing. Concurrent runs and mismatched client frames are refused; close checks remaining client traffic. Failed/interrupted recordings do not become ordinary successful transcripts. It records application frames, not complete timing, cancellation, backpressure or terminal close-code semantics. Source: `src/socket.ts`, `README.md` (C38).

The internal `makeWebSocketExecutor` is a different API. Replay filters client and server event lists separately and exposes a stream of server events, so it does not preserve interleaved chronology like the public socket wrapper. The LLM test adapter uses this internal API. Source: `src/websocket.ts` (C36), `packages/llm/test/recorded-websocket.ts`.

Workspace `package.json` exposes `./internal`; the pack script deletes that export and rewrites public paths to dist. The build retains a small public declaration set. The package declares Node >=22 and exact Effect peer version `4.0.0-beta.83`; the verification script describes a packed-consumer check but was not run. Source: `package.json`, `script/build.ts`, `script/pack.ts` (C39), `script/verify-package.ts`.

**Current-baseline comparison (`96f273df8a5896e6aef0343b60d5a424ba5e2f66`; historical source revision `1cde2ff7a71bcf7aecb5d030917b577165135d38`).** All 24 original recorder-package and LLM test-adapter reference identities match the frozen baseline. The only changed reference is root terminal attachment guidance, not recorder implementation. Preserve historical HTTP/socket distinction, scope limits and packaging observations without asserting current test execution, consumer integration, secret-detection completeness or network fidelity. No cassette, package or live-network execution was performed.

**Historical boundary and gaps.** Buffering is not a bounded-memory or network-fidelity guarantee. The selected two-interaction cassette is supporting fixture data, and the retry fixture remains unread. No package build, install, replay or public export smoke test was executed.
````

## PATCH-09 — s1.runtime.http_recorder.l1 patch 1

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-91.json` `/documents/4/exact_patches/0`; exact original JSON value serialized as UTF-8

SHA256 `06db1cd79a4d7ffd87ac4429170d0b2615b5bf6f4b5321338860228ab340648e`; 116 UTF-8 bytes.

````json
{
  "historical_utf8_byte_offset": 73,
  "before": "**L1 authority:**",
  "after": "**Historical L1 authority:**"
}
````

## PATCH-10 — s1.runtime.http_recorder.l1 patch 2

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-91.json` `/documents/4/exact_patches/1`; exact original JSON value serialized as UTF-8

SHA256 `9feac071193c770fa885e9c38aba4859ae886a007bbe295266d34ea7944f116d`; 738 UTF-8 bytes.

````json
{
  "historical_utf8_byte_offset": 3196,
  "before": "**Boundary and gaps.**",
  "after": "**Current-baseline comparison (`96f273df8a5896e6aef0343b60d5a424ba5e2f66`; historical source revision `1cde2ff7a71bcf7aecb5d030917b577165135d38`).** All 24 original recorder-package and LLM test-adapter reference identities match the frozen baseline. The only changed reference is root terminal attachment guidance, not recorder implementation. Preserve historical HTTP/socket distinction, scope limits and packaging observations without asserting current test execution, consumer integration, secret-detection completeness or network fidelity. No cassette, package or live-network execution was performed.\n\n**Historical boundary and gaps.**"
}
````

## SCOPE-05 — s1.runtime.http_recorder.l1 claims and preserved limitations

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-91.json` `/documents/4`; exact selected JSON field values

SHA256 `2a31a7ec5e5b387c26475cdb38ee6f8287791ff832a7ad5b01d50cbfd13a3b76`; 2082 UTF-8 bytes.

````json
{
  "claim_families": [
    {
      "claim": "Recorder package authority and distribution",
      "indexes": [
        0,
        2,
        3,
        4,
        5,
        6,
        7,
        8,
        24
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Verify actual packed-consumer/export behavior and current dependency compatibility."
    },
    {
      "claim": "HTTP and cassette handling",
      "indexes": [
        9,
        10,
        11,
        12,
        13,
        14,
        15,
        16,
        17,
        18,
        20
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Controlled deterministic replay and redaction evidence required; no comprehensive security or fidelity guarantee."
    },
    {
      "claim": "Socket interfaces and LLM adapter",
      "indexes": [
        1,
        19,
        21
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Verify chronology, lifecycle and consumer behavior using controlled fixtures."
    },
    {
      "claim": "Historical recorder fixture and test",
      "indexes": [
        22,
        23
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Identical fixture/test identities are not evidence of execution."
    }
  ],
  "retained_historical_gaps": [
    "No build, packed-consumer, replay or network execution receipt.",
    "Recordings do not establish timing, backpressure, cancellation or bounded-memory fidelity.",
    "Internal WebSocket helper has different chronology from public socket replay."
  ],
  "additional_current_evidence_holds": [
    "Verify actual packed-consumer/export behavior and current dependency compatibility.",
    "Controlled deterministic replay and redaction evidence required; no comprehensive security or fidelity guarantee.",
    "Verify chronology, lifecycle and consumer behavior using controlled fixtures.",
    "Identical fixture/test identities are not evidence of execution."
  ]
}
````

## BODY-06 — s1.runtime.llm_providers.l1

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-92.json` `/documents/0/candidate/body`; ledger SHA256 `2037274f99f8b2ebef60a0711a119f947d42280ea4f06d13256f6854a2ea0e48`

SHA256 `91863411fe45db63875ee1986f2250898017a92af9a025afb8c521f1b3a88010`; 5100 UTF-8 bytes.

````markdown
# Provider facades, protocol lowering and refusal boundaries

**Historical L1 authority:** pinned provider, protocol and transport implementations. Source excerpts C05–C11 support the decisive boundaries. The existence of a facade does not demonstrate Core routing, credential availability, remote compatibility or a successful live call.

The package separates provider identity and deployment configuration from wire protocol, endpoint, auth, framing and transport. Its facades configure these parts before creating a model. The observed choices are:

| Facade | Source-defined route and configuration |
| --- | --- |
| OpenAI | Responses by default; explicit Responses WebSocket and Chat selectors; environment key fallback. |
| Anthropic | Messages route; `x-api-key` auth. |
| Google | Gemini route; `x-goog-api-key` auth. |
| Amazon Bedrock | Converse route; region-derived endpoint; bearer API key or SigV4 credentials. |
| Azure | Resource name or explicit base URL required; Responses default, optional completion URLs; API version query and API-key auth. |
| GitHub Copilot | Base URL required; model-name rule selects Responses for GPT 5+ except `gpt-5-mini`; no automatic environment key fallback. |
| Cloudflare | Gateway and Workers AI facades; derived or overridden endpoints; gateway and upstream authorization can coexist. |
| OpenAI-compatible, OpenRouter, xAI | Shared Chat protocol for generic compatible services; OpenRouter extends the body; xAI defaults to Responses with Chat available. |

Source: `packages/llm/src/providers/*.ts`; exact captured blob/SHA bindings are in `source-manifest.json`. These are source defaults at the pin, not current external product recommendations.

HTTP preparation rejects overlays of protocol-owned roots such as messages, model, tools, system and generation fields; other extension fields can merge into an object body. Auth runs after HTTP header overlays and receives the final URL/body. The executor classifies HTTP failures, redacts diagnostic context and retries only retryable failures, with two retries by default. Authentication, invalid requests, quota exhaustion, content policy and transport reasons are not all interchangeable retry classes. Error-body truncation occurs after reading the response text; it is not a general response-download size cap. Sources: `route/transport/http.ts` (C05), `route/executor.ts`, `schema/errors.ts` (C06).

Chronological system updates preserve their position. Shared fallback accepts text only and escapes `&`, `<`, `>` inside a `system-update` wrapper lowered as user content. Anthropic has native handling only for the exact supported model and neighbor placement; an update splitting pending local tool calls from their results is refused. Other inspected protocols use the fallback. Source: `protocols/shared.ts`, `protocols/anthropic-messages.ts` (C07–C08), `openai-chat.ts`, `openai-responses.ts`, `gemini.ts`, `bedrock-converse.ts`.

Automatic cache hints apply by the recognized Anthropic/Bedrock route IDs; explicit hints remain, and `none` disables automatic addition. The protocol encoders enforce their four-breakpoint budgets. OpenAI Responses skips provider-executed call resubmission and uses item-reference/reasoning metadata where appropriate; a structured-output refusal emits a generic provider-error message. WebSocket uses the same Responses protocol with a `response.create` message and requires the injected WebSocket service. Sources: `cache-policy.ts`, `protocols/openai-responses.ts` (C09), `route/transport/websocket.ts` (C10).

**Current-baseline comparison (`96f273df8a5896e6aef0343b60d5a424ba5e2f66`; historical source revision `1cde2ff7a71bcf7aecb5d030917b577165135d38`).** All thirteen original facade source identities match. The bounded protocol comparison records changes to Bedrock terminal-message and exception classification, Gemini blocked-response classification, and Responses hosted-item error classification. Cache policy and remaining referenced protocol helpers retain their original identities. Executor and transport changes concern typed failures, retry timing, request admission, response-body inactivity and WebSocket lifecycle/buffering. This source evidence does not establish provider compatibility, current transport conformance, throughput or a successful request. Current model guidance adds admission, configuration/variant, provider trust and lifecycle distinctions. Its authored guidance must not be conflated with the historical route inventory below; current Core routing and remote behavior require separately pinned evidence.

**Historical Boundary and gaps.** `docs/guides/models.md` explicitly documents only Anthropic Messages, OpenAI Responses and compatible Chat as routed by the session core; it lists Bedrock, Gemini and OpenAI Chat as implemented in the model layer but not yet routed (C11). Core routing and remote providers are outside this record's implementation proof. Protocol helpers and broad multimodal branches are not exhaustively audited; declared and recorded tests are evidence of intended cases only.
````

## PATCH-11 — s1.runtime.llm_providers.l1 patch 1

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-92.json` `/documents/0/exact_patches/0`; exact original JSON value serialized as UTF-8

SHA256 `c225fd2f0f558ee7486818814baee265826c9a35e599139382b118da4622f5ea`; 116 UTF-8 bytes.

````json
{
  "historical_utf8_byte_offset": 62,
  "before": "**L1 authority:**",
  "after": "**Historical L1 authority:**"
}
````

## PATCH-12 — s1.runtime.llm_providers.l1 patch 2

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-92.json` `/documents/0/exact_patches/1`; exact original JSON value serialized as UTF-8

SHA256 `082fad34c947363fd8088426aefc9911adcebf21b6e5a534f24174717efa4196`; 1165 UTF-8 bytes.

````json
{
  "historical_utf8_byte_offset": 3557,
  "before": "**Boundary and gaps.**",
  "after": "**Current-baseline comparison (`96f273df8a5896e6aef0343b60d5a424ba5e2f66`; historical source revision `1cde2ff7a71bcf7aecb5d030917b577165135d38`).** All thirteen original facade source identities match. The bounded protocol comparison records changes to Bedrock terminal-message and exception classification, Gemini blocked-response classification, and Responses hosted-item error classification. Cache policy and remaining referenced protocol helpers retain their original identities. Executor and transport changes concern typed failures, retry timing, request admission, response-body inactivity and WebSocket lifecycle/buffering. This source evidence does not establish provider compatibility, current transport conformance, throughput or a successful request. Current model guidance adds admission, configuration/variant, provider trust and lifecycle distinctions. Its authored guidance must not be conflated with the historical route inventory below; current Core routing and remote behavior require separately pinned evidence.\n\n**Historical Boundary and gaps.**"
}
````

## SCOPE-06 — s1.runtime.llm_providers.l1 claims and preserved limitations

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-92.json` `/documents/0`; exact selected JSON field values

SHA256 `36e5987c020508d083421de9e4a43e37c7d064c01f86c78ed865b1274f28704e`; 2184 UTF-8 bytes.

````json
{
  "claim_families": [
    {
      "claim": "Facade configuration and provider identity",
      "indexes": [
        22,
        23,
        24,
        25,
        26,
        27,
        28,
        29,
        30,
        31,
        32,
        33,
        34
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Unchanged facade identities are not evidence of deployed routing or remote availability."
    },
    {
      "claim": "Protocol lowering, completion and cache contracts",
      "indexes": [
        2,
        3,
        4,
        5,
        6,
        7,
        8,
        9,
        10,
        11,
        12,
        13,
        14,
        15,
        16,
        17,
        18,
        19,
        20,
        21
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Require current controlled protocol and terminal-event conformance, including changed branches."
    },
    {
      "claim": "Transport, retries and errors",
      "indexes": [
        35,
        36,
        37,
        38
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Require actual request-admission, transport, cancellation and retry regression receipts."
    },
    {
      "claim": "Host-routing and maintenance guidance",
      "indexes": [
        0,
        1
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Historical guide route inventory is not current Core routing evidence."
    }
  ],
  "retained_historical_gaps": [
    "Remote compatibility and Core route admission are not established by facade source.",
    "Protocol and multimodal helpers were not exhaustively audited."
  ],
  "additional_current_evidence_holds": [
    "Unchanged facade identities are not evidence of deployed routing or remote availability.",
    "Require current controlled protocol and terminal-event conformance, including changed branches.",
    "Require actual request-admission, transport, cancellation and retry regression receipts.",
    "Historical guide route inventory is not current Core routing evidence."
  ]
}
````

## BODY-07 — s1.runtime.llm_recording.l1

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-92.json` `/documents/1/candidate/body`; ledger SHA256 `2037274f99f8b2ebef60a0711a119f947d42280ea4f06d13256f6854a2ea0e48`

SHA256 `af2f69adb8bfc89a1a63caf0997995f4c2630632c72bb2343f32cde8e24438b7`; 3817 UTF-8 bytes.

````markdown
# What LLM recording sources do and do not prove

**Historical L1 authority:** recorded-test harness implementation, test declarations and six selected fixture structures. No product test, provider request or recording script ran during this production. Excerpts C12–C14 show the harness decisions.

The LLM harness chooses recording only when `RECORD` equals the exact string `true`. In record mode a missing required environment variable skips the case. In replay mode a missing cassette ordinarily fails; the explicit unrecorded ledger permits named gaps with reasons. A ledger entry whose cassette now exists fails as stale. Prefix, provider, tag and test filters can skip cases, and duplicate cassette paths are rejected. Sources: `packages/llm/test/recorded-runner.ts`, `recorded-utils.ts`, `recorded-test.ts` (C12–C13).

The ledger distinguishes recordings never made from cases renamed after recording. An old cassette under another name is explicitly described as unverified against the new request. Such a file cannot be relabeled as proof of the renamed case. The golden table declares provider/scenario combinations, including streaming and tool-loop cases; declarations and skip rules do not establish their execution or pass status. Source: `test/provider/golden.recorded.test.ts`, `test/recorded-golden.ts`, `test/recorded-ledger.test.ts`.

The LLM WebSocket fixture adapter imports `makeWebSocketExecutor` from the recorder's workspace internal entry point. That helper separates recorded client and server events and exposes the server stream independently. The public recorder's interleaved socket replay guarantee therefore cannot be used as evidence for this helper. Sources: `test/recorded-websocket.ts` (C14), `tooling/http-recorder/src/websocket.ts` (C36).

`test-declarations.json` preserves a structural scan of all 58 assigned non-fixture test/support files. It includes declaration lines, not executed assertions; the scan intentionally does not claim that a test name proves its assertion. `fixture-scan.json` records six captured JSON structures: one OpenAPI specimen, four provider text-stream cassettes and one two-interaction HTTP recorder cassette. The sampled provider cassettes have version 1 envelopes and one stored POST/200 interaction each. A recorded status is fixture data, not a current service result.

**Current-baseline comparison (`96f273df8a5896e6aef0343b60d5a424ba5e2f66`; historical source revision `1cde2ff7a71bcf7aecb5d030917b577165135d38`).** Fifty-four original reference occurrences retain exact identities; the root instruction delta is unrelated terminal attachment guidance. Two changed test sources extend the executor retry-delay assertion and check missing terminal finish for streamed and generated results. These are static descriptions of assertions, not their execution. The harness, recorded ledger, sampled fixture and recorder adapter references match the original source identities. Historical sampling and metadata-only gaps remain unchanged; neither a new full fixture inventory nor present provider conformance is established.

**Historical Coverage limits.** Thirty-nine assigned fixture/media entries remain metadata-only: their exact pinned path/blob/size is retained in `coverage.json`, while their bytes and semantics were not read. This includes the 637,024-byte OpenAPI fixture, above the documented Atlas file observer limit of 256,000 bytes. It is `unavailable/unobserved` for this unit, not absent. No claim depends on those unread bodies. Scripts for environment setup, cost reporting and example execution were inspected structurally and were not run; no credential values were accessed. This record is suitable for distinguishing candidate evidence, explicit gaps and execution receipts, not for announcing provider conformance.
````

## PATCH-13 — s1.runtime.llm_recording.l1 patch 1

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-92.json` `/documents/1/exact_patches/0`; exact original JSON value serialized as UTF-8

SHA256 `caf191d724b3e10e7a1bd358305b45587e4cd1bdab58a1e253fad6a514d5b394`; 116 UTF-8 bytes.

````json
{
  "historical_utf8_byte_offset": 50,
  "before": "**L1 authority:**",
  "after": "**Historical L1 authority:**"
}
````

## PATCH-14 — s1.runtime.llm_recording.l1 patch 2

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-92.json` `/documents/1/exact_patches/1`; exact original JSON value serialized as UTF-8

SHA256 `44374eb50006d943f0db85ea47670bd5bf8cafda565fd0ae0db43db225f5610e`; 879 UTF-8 bytes.

````json
{
  "historical_utf8_byte_offset": 2339,
  "before": "**Coverage limits.**",
  "after": "**Current-baseline comparison (`96f273df8a5896e6aef0343b60d5a424ba5e2f66`; historical source revision `1cde2ff7a71bcf7aecb5d030917b577165135d38`).** Fifty-four original reference occurrences retain exact identities; the root instruction delta is unrelated terminal attachment guidance. Two changed test sources extend the executor retry-delay assertion and check missing terminal finish for streamed and generated results. These are static descriptions of assertions, not their execution. The harness, recorded ledger, sampled fixture and recorder adapter references match the original source identities. Historical sampling and metadata-only gaps remain unchanged; neither a new full fixture inventory nor present provider conformance is established.\n\n**Historical Coverage limits.**"
}
````

## SCOPE-07 — s1.runtime.llm_recording.l1 claims and preserved limitations

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-92.json` `/documents/1`; exact selected JSON field values

SHA256 `01f5a0d0b592c386adbc128dc439c5f0e501abe71d786ef37288657fb7de8e65`; 2155 UTF-8 bytes.

````json
{
  "claim_families": [
    {
      "claim": "Harness, ledger, scenarios and adapter ownership",
      "indexes": [
        0,
        2,
        3,
        41,
        42,
        43,
        44,
        45,
        46,
        47,
        55
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Preserve recording versus replay and gap ownership; no live calls or fixture regeneration."
    },
    {
      "claim": "Captured specimens and cassette structure",
      "indexes": [
        1,
        12,
        13,
        14,
        15,
        56
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Only the original sampled structural scope is retained; unread fixtures remain unobserved."
    },
    {
      "claim": "Declared tests and support",
      "indexes": [
        4,
        5,
        6,
        7,
        8,
        9,
        10,
        11,
        16,
        17,
        18,
        19,
        20,
        21,
        22,
        23,
        24,
        25,
        26,
        27,
        28,
        29,
        30,
        31,
        32,
        33,
        34,
        35,
        36,
        37,
        38,
        39,
        40,
        48,
        49,
        50,
        51,
        52,
        53,
        54
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Two changed test declarations require applicable execution receipts; matching declarations are not test passes."
    }
  ],
  "retained_historical_gaps": [
    "Thirty-nine assigned fixture/media sources are metadata-only in this unit.",
    "No declared test or fixture replay was executed.",
    "Large OpenAPI fixture exceeds documented observer file-size limit."
  ],
  "additional_current_evidence_holds": [
    "Preserve recording versus replay and gap ownership; no live calls or fixture regeneration.",
    "Only the original sampled structural scope is retained; unread fixtures remain unobserved.",
    "Two changed test declarations require applicable execution receipts; matching declarations are not test passes."
  ]
}
````

## BODY-08 — s1.runtime.llm_turns.l1

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-92.json` `/documents/2/candidate/body`; ledger SHA256 `2037274f99f8b2ebef60a0711a119f947d42280ea4f06d13256f6854a2ea0e48`

SHA256 `6efa37405e10f8d232b60a34e8272fb70d7046e95609c2bddf0a028bd908a8cf`; 4071 UTF-8 bytes.

````markdown
# LLM provider turns and local tool settlement

**Historical L1 authority:** implementation and package instructions at `1cde2ff7a71bcf7aecb5d030917b577165135d38`. This record establishes package behavior visible in source; it does not establish a successful provider request or a running session. Exact excerpts are in `review-evidence.md`, IDs C01–C04.

`@orchestra/llm` represents a single provider turn. `LLM.request` normalizes ergonomic messages and an optional prompt into the canonical request. The request carries a model whose route is a process-local value. `LLMClient.compile` resolves request options, applies cache policy, builds and schema-validates the provider body, and prepares transport data. `prepare` stops at that boundary. `stream` executes the prepared route; `generate` collects its events and refuses a stream that lacks a terminal finish event. Source: `src/llm.ts`, `src/route/client.ts` (C01), `src/schema/messages.ts`.

Route, model, and request options form an increasing-precedence chain. Provider option objects merge recursively; later arrays and scalar values replace earlier ones. HTTP headers/query and body overlays have their own merge path. These are local request construction rules, not a global registry or persisted provider configuration. Source: `src/route/client.ts`, `src/schema/options.ts`, `src/route/transport/http.ts`.

`Tool.make` has two distinct validation contracts. Effect `parameters`/`success` schemas supply decode/encode functions. Dynamic `jsonSchema` tools use `Schema.Unknown` and identity Effects; their handlers own validation. `ToolRuntime.dispatch` looks up one named tool, decodes input, invokes the handler, encodes output and returns canonical tool events. An unknown tool or missing handler becomes an error result. `ToolFailure` becomes a tool-error event and error tool-result; unmapped defects are not converted into successful output. `dispatch` does not inspect `providerExecuted`; a caller deciding which calls to dispatch must preserve that distinction. Source: `src/tool.ts`, `src/tool-runtime.ts` (C02–C03), `src/schema/errors.ts`.

`LLM.generateObject` forces a synthetic `generate_object` call and decodes its input. A missing forced call or failed decode produces `InvalidProviderOutput`. This helper is separate from provider-native response-format support, including the OpenAI Responses strict JSON schema encoder. Source: `src/llm.ts` (C04), `src/protocols/utils/response-format.ts`.

**Current-baseline comparison (`96f273df8a5896e6aef0343b60d5a424ba5e2f66`; historical source revision `1cde2ff7a71bcf7aecb5d030917b577165135d38`).** The LLM client now tracks terminal completion per consumption and rejects a completed stream missing finish or provider-error, preserving interruption causes; shared admission service selection is also recorded. Route declarations expose request admission, executor retry/error classification changes, and HTTP/WebSocket transport changes address admission and lifecycle bounds. Generation/provider option declarations now reference shared schema instead of local definitions. The original public helper and local tool source identities match, but changed surrounding composition and shared declarations require separate consumer evidence. README additions describe completion, fairness, buffering and metrics; the call-site advisory marks old monolith paths historical. No actual provider turn, tool settlement, billing, admission fairness or memory-bound verdict follows.

**Historical Boundary and gaps.** The enclosing product owns continuation, history, permissions, persistence and tool selection. LLM tests declare cases for these public helpers; they were not executed. Detailed response-reducer and option-schema branches received selected/structural inspection, as recorded in `coverage.json`; this record does not certify every schema variant. `DESIGN.md` is explicitly a discussion draft for a replacement API: its proposed `generateTurn`/`streamTurn` and serializable request shape must not be substituted for the current exports.
````

## PATCH-15 — s1.runtime.llm_turns.l1 patch 1

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-92.json` `/documents/2/exact_patches/0`; exact original JSON value serialized as UTF-8

SHA256 `084dd922662f469df41268268d27cf14513fdd6a0395d6f95c7d46f73417f204`; 116 UTF-8 bytes.

````json
{
  "historical_utf8_byte_offset": 48,
  "before": "**L1 authority:**",
  "after": "**Historical L1 authority:**"
}
````

## PATCH-16 — s1.runtime.llm_turns.l1 patch 2

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-92.json` `/documents/2/exact_patches/1`; exact original JSON value serialized as UTF-8

SHA256 `ceccab930b6f9b66178be45f0fac749569ccb3a307257ba8971da1a398cc7424`; 1154 UTF-8 bytes.

````json
{
  "historical_utf8_byte_offset": 2467,
  "before": "**Boundary and gaps.**",
  "after": "**Current-baseline comparison (`96f273df8a5896e6aef0343b60d5a424ba5e2f66`; historical source revision `1cde2ff7a71bcf7aecb5d030917b577165135d38`).** The LLM client now tracks terminal completion per consumption and rejects a completed stream missing finish or provider-error, preserving interruption causes; shared admission service selection is also recorded. Route declarations expose request admission, executor retry/error classification changes, and HTTP/WebSocket transport changes address admission and lifecycle bounds. Generation/provider option declarations now reference shared schema instead of local definitions. The original public helper and local tool source identities match, but changed surrounding composition and shared declarations require separate consumer evidence. README additions describe completion, fairness, buffering and metrics; the call-site advisory marks old monolith paths historical. No actual provider turn, tool settlement, billing, admission fairness or memory-bound verdict follows.\n\n**Historical Boundary and gaps.**"
}
````

## SCOPE-08 — s1.runtime.llm_turns.l1 claims and preserved limitations

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-92.json` `/documents/2`; exact selected JSON field values

SHA256 `2efe11cd9672ad37bafc348c0e0ab9848913d0d2127f9c95faffb496c0b949b4`; 2238 UTF-8 bytes.

````json
{
  "claim_families": [
    {
      "claim": "Public helpers, package and guidance",
      "indexes": [
        0,
        1,
        2,
        3,
        4,
        5,
        6,
        7,
        8,
        9,
        10,
        11,
        12,
        13,
        14,
        33
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Keep draft and historical call-site paths distinct from current exports and observed execution."
    },
    {
      "claim": "Request compilation, routing and execution",
      "indexes": [
        15,
        16,
        17,
        18,
        19,
        20,
        21,
        22,
        23
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Verify shared admission service, terminal completion, transport lifecycle and cancellation with controlled current evidence."
    },
    {
      "claim": "Canonical schema and option ownership",
      "indexes": [
        24,
        25,
        26,
        27,
        28,
        29
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Shared schema declaration equivalence and actual consumer behavior remain delegated."
    },
    {
      "claim": "Local tool definition and settlement",
      "indexes": [
        30,
        31,
        32
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "No new tool execution or authority inferred from matching source identities."
    }
  ],
  "retained_historical_gaps": [
    "No provider or product execution receipt.",
    "Selected schema/reducer inspection does not certify every variant.",
    "Session persistence, authorization and continuation require Core evidence."
  ],
  "additional_current_evidence_holds": [
    "Keep draft and historical call-site paths distinct from current exports and observed execution.",
    "Verify shared admission service, terminal completion, transport lifecycle and cancellation with controlled current evidence.",
    "Shared schema declaration equivalence and actual consumer behavior remain delegated.",
    "No new tool execution or authority inferred from matching source identities."
  ]
}
````

## BODY-09 — s1.runtime.maintenance_intent.l1

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-92.json` `/documents/3/candidate/body`; ledger SHA256 `2037274f99f8b2ebef60a0711a119f947d42280ea4f06d13256f6854a2ea0e48`

SHA256 `97b72b595dbbbd2aa46e8ea5df04c1abc82d85e5a8ecfa355308f3dc8534b531`; 4826 UTF-8 bytes.

````markdown
# Maintenance instructions, historical plans and generated configuration

**Historical L1 authority:** four assigned repository skills, six historical phase cards, three storage/database specs, generated config schema and package support files. Their content has been classified by purpose and date/authority rather than promoted uniformly to current runtime behavior. Excerpts C45–C49 support the distinctions.

The Claude Code/Claude mode maintenance skills name execution-host ownership, governed skill loading, tool gates, context updates and billing refusal rules. The permission usage skill distinguishes UI replies, saved project rules and client auto-accept. The Effect skill supplies coding/research patterns. These are maintenance instructions and source pointers: following a pointer requires reading its implementation before asserting a host invariant. Root and package AGENTS plus bunfig files require tests through GitHub Actions; older skills/spec command examples do not authorize local product tests in this task. Source: `.orchestra/skills/*/SKILL.md`, captured root `AGENTS.md`, package AGENTS/bunfig (C45).

The six `70-90-briefs` cards are mechanical plans tied to older baseline `7181942eaa733b9cc3f4ff6aef79231d0d1c2f93`, with historical branch/worktree paths and proposed acceptance commands. They identify migration intent for plugin facade/runtime, ACP, Claude host, database and Node SQLite. Their old absolute paths and commands are source data, not instructions executed by this producer. Source: `docs/architecture/phase-plans/70-90-briefs/{FAC-PLUGIN,RD-ACP,RD-CLAUDE,RD-DATABASE,RD-PLUGIN,RN-SQLITE}.md` (C46).

The Effect SQLite package spec separates generic adapter ownership from application transaction context and after-commit hooks. The legacy database-removal spec reports its groups complete/superseded but retains descriptions of former inventory and usages. Those inventory counts must not be repeated as a current import census. The integrity follow-up explicitly marks deferred foreign-key work and explains why projection/replay and scheduled-task preallocated IDs complicate immediate constraints. Its report that indexes landed is documentary evidence; the named Core migration was not independently read in this unit. Source: `docs/specs/storage/*.md`, `docs/specs/database/integrity-followups.md` (C47–C48).

`schema/config.json` is a draft-2020-12 document rooted at `$defs/Config.Info`, with comment/trailing-comma hints. The captured schema uses plural `agents`, `plugins`, `providers` and `permissions`; a plugin entry requires `package` and optional options. It defines local/remote MCP alternatives and describes `trusted_projects` as global-only. Many config objects, including the root, have `additionalProperties: false`. These are schema bytes, not proof of decoder behavior or successful regeneration. Source: `schema/config.json` (C49), structured schema inspection in `config-schema-scan.json`.

Package manifests and tsconfig/bunfig files establish declared exports, dependencies and commands. They do not establish successful installation, compilation or tests. Examples and recording scripts are support material; scripts that touch credentials or make network calls were not executed. Generated README contract sections and copied Drizzle query support retain their original bytes and lower review depth where appropriate.

**Current-baseline comparison (`96f273df8a5896e6aef0343b60d5a424ba5e2f66`; historical source revision `1cde2ff7a71bcf7aecb5d030917b577165135d38`).** The four skills change authored maintenance scope: Claude host ownership, settings and lifecycle guidance; Effect reference fallback and CI guidance; permission usage separated from interruption handling. Root guidance changes terminal attachment handling only. The six historical phase-card identities match; storage specifications add historical-path advisories, not new migration proof. CodeMode declares a new native-regex-driver export, plugin TypeScript configuration enables JSON module resolution, and generated config adds variant generation/provider option properties. Those are source-level declarations, not proof of current configuration validation, build, installation, authority or runtime behavior. Preserve historical plan limitations and all proposed-versus-implemented distinctions.

**Historical Boundary and gaps.** The current LLM design draft and V2 plugin plan contain proposed APIs beyond shipped declarations. They remain intention, with current code governing this L1 record. Source capture, classification coverage and hash checks do not imply semantic acceptance of every support file. No L2–L4 synthesis, two-judge verdict, Atlas import, runtime input observation, CAS artifact, manifest publication or consumer pass is manufactured by these files.
````

## PATCH-17 — s1.runtime.maintenance_intent.l1 patch 1

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-92.json` `/documents/3/exact_patches/0`; exact original JSON value serialized as UTF-8

SHA256 `5115397f90fd82ee61b7fba6a3eeabc3917036943a875b447997d525884ccc1e`; 116 UTF-8 bytes.

````json
{
  "historical_utf8_byte_offset": 74,
  "before": "**L1 authority:**",
  "after": "**Historical L1 authority:**"
}
````

## PATCH-18 — s1.runtime.maintenance_intent.l1 patch 2

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-92.json` `/documents/3/exact_patches/1`; exact original JSON value serialized as UTF-8

SHA256 `20730e6f136024148741285e2e28a0519f19375481b890a640b5e3c9b4f24694`; 1082 UTF-8 bytes.

````json
{
  "historical_utf8_byte_offset": 3385,
  "before": "**Boundary and gaps.**",
  "after": "**Current-baseline comparison (`96f273df8a5896e6aef0343b60d5a424ba5e2f66`; historical source revision `1cde2ff7a71bcf7aecb5d030917b577165135d38`).** The four skills change authored maintenance scope: Claude host ownership, settings and lifecycle guidance; Effect reference fallback and CI guidance; permission usage separated from interruption handling. Root guidance changes terminal attachment handling only. The six historical phase-card identities match; storage specifications add historical-path advisories, not new migration proof. CodeMode declares a new native-regex-driver export, plugin TypeScript configuration enables JSON module resolution, and generated config adds variant generation/provider option properties. Those are source-level declarations, not proof of current configuration validation, build, installation, authority or runtime behavior. Preserve historical plan limitations and all proposed-versus-implemented distinctions.\n\n**Historical Boundary and gaps.**"
}
````

## SCOPE-09 — s1.runtime.maintenance_intent.l1 claims and preserved limitations

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-92.json` `/documents/3`; exact selected JSON field values

SHA256 `d53bca56a38da7c8873b9ccbfc81e67a38b524cd6c2de44f30a77cfebac49425`; 2296 UTF-8 bytes.

````json
{
  "claim_families": [
    {
      "claim": "Maintenance skills and root instructions",
      "indexes": [
        0,
        1,
        2,
        3,
        4
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Authored operational guidance only; actual hosted lifecycle, permissions and CI receipts require separate evidence."
    },
    {
      "claim": "Historical phase cards and storage specifications",
      "indexes": [
        5,
        6,
        7,
        8,
        9,
        10,
        11,
        12,
        13
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Historical path advisories are navigation aids, not current inventory or migration evidence."
    },
    {
      "claim": "Package configuration, examples and proposed designs",
      "indexes": [
        14,
        15,
        16,
        17,
        18,
        19,
        20,
        21,
        22,
        23,
        24,
        25,
        26,
        27,
        28,
        29,
        31,
        32,
        33
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Declared configuration and exports do not establish build, installation or shipped design adoption."
    },
    {
      "claim": "Generated configuration schema",
      "indexes": [
        30
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Require authored-schema, generation and consumer evidence."
    }
  ],
  "retained_historical_gaps": [
    "Historical acceptance commands and completed labels are not current execution evidence.",
    "Generated schema publisher and Core migration implementation are outside this source subset.",
    "No L2–L4, semantic verdict or Atlas runtime object is produced here."
  ],
  "additional_current_evidence_holds": [
    "Authored operational guidance only; actual hosted lifecycle, permissions and CI receipts require separate evidence.",
    "Historical path advisories are navigation aids, not current inventory or migration evidence.",
    "Declared configuration and exports do not establish build, installation or shipped design adoption.",
    "Require authored-schema, generation and consumer evidence."
  ]
}
````

## BODY-10 — s1.runtime.plugin.l1

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-92.json` `/documents/4/candidate/body`; ledger SHA256 `2037274f99f8b2ebef60a0711a119f947d42280ea4f06d13256f6854a2ea0e48`

SHA256 `2fdfda4c210dc7de2da99a64a6709f3dfa1a9590e46c3288dbcd559efc134abd`; 4240 UTF-8 bytes.

````markdown
# Plugin authoring contracts and host-owned behavior

**Historical L1 authority:** the package's exported types, small definition helpers and author documentation. These establish interfaces and documented host expectations. They do not prove loader ordering, permission enforcement, scope cleanup or UI installation in the host. Excerpts C15–C18 preserve that boundary.

`@orchestra/plugin` exports the root, tool, TUI, V2 Effect, selected Effect subpaths and V2 Promise entry points. The legacy root `Hooks` shape contains an optional tool map. The `tool` helper returns its input definition; argument schemas use Zod, and execution receives a typed host context and returns text or structured metadata/attachments. `ToolContext` distinguishes a stable `agentID` from display identity and can carry readonly binding identity (optional for legacy hosts) for project, directory, worktree, workspace, member, execution session, authority session, assistant message, call, and optional task/resume. The context exposes metadata publication and permission asking; their actual enforcement belongs to the host. Source: `package.json`, `src/index.ts`, `src/tool.ts` (C15).

V2 defines parallel Effect and Promise authoring surfaces. The Effect plugin definition has an ID and setup effect; the Promise definition has an ID and setup callback. The helpers preserve definitions rather than implement a loader. Current contexts expose options, agent/catalog/command/integration/reference/skill transform-and-reload capabilities, AI SDK hooks, and plugin management. Effect registrations require Scope and return an Effect disposal handle; Promise registrations return asynchronous disposal. Source: `src/v2/effect/context.ts`, `registration.ts`, `plugin.ts` and Promise counterparts (C16).

The public V2 data aliases derive encoded schema types while deliberately leaving request and variant bodies open to arbitrary provider options. The TUI surface differs from the V2 server authoring context: it includes a typed Orchestra client, routes, dialogs, state, keymaps, slots, attention, theme, plugin operations and an abort/disposal lifecycle. Its command API is explicitly deprecated compatibility. Source: `src/v2/types.ts`, `src/tui.ts` (C17). Do not infer that the absence of a client in the V2 context also removes it from TUI.

The Effect/Promise READMEs describe ordering, replay and disposal semantics. `src/v2/effect/PLAN.md`, however, explicitly identifies itself as a target plan rather than current API documentation. It proposes domains, `rebuild`, event subscriptions and future Promise work that must not override current context declarations. The package already contains Promise exports and uses `reload` in current declarations. Source: current `context.ts`/`registration.ts` and PLAN status (C18).

**Current-baseline comparison (`96f273df8a5896e6aef0343b60d5a424ba5e2f66`; historical source revision `1cde2ff7a71bcf7aecb5d030917b577165135d38`).** Forty-two original references retain exact identity; the root guidance change is terminal attachment-specific. The three changed package/schema references add a public sdkPackageMetadata export (implementation and resolution delegated), JSON module resolution in TypeScript configuration, and generation/provider options in the generated variant schema. The Effect, Promise, TUI, compatibility wire and guide references remain unchanged. None of these establishes SDK metadata behavior, host plugin loading or permission enforcement. The historical code-plugin authoring contract must not be conflated with model behavior plugins or the separate Plugin Mode host integration.

**Historical Boundary and gaps.** Frozen compatibility wire types remain local in `src/wire.ts`; they are not identical to the generated current config schema. In particular, frozen `Config.plugin` and current schema `Config.Info.plugins` are different contracts. Also, `docs/guides/plugins.md` describes model behavior instructions such as Caveman, not this code plugin loader. Host runtime files are outside this production unit. Their implementation must be read before accepting documented lifecycle semantics, credential handling, host authorization or package install behavior as runtime facts.
````

## PATCH-19 — s1.runtime.plugin.l1 patch 1

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-92.json` `/documents/4/exact_patches/0`; exact original JSON value serialized as UTF-8

SHA256 `fed7517d8a7b053612910f866ba8d56487576b970e3d83553e7eb9ab34797c1b`; 116 UTF-8 bytes.

````json
{
  "historical_utf8_byte_offset": 54,
  "before": "**L1 authority:**",
  "after": "**Historical L1 authority:**"
}
````

## PATCH-20 — s1.runtime.plugin.l1 patch 2

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-92.json` `/documents/4/exact_patches/1`; exact original JSON value serialized as UTF-8

SHA256 `42af06874dceb29c8ce074ba34c737f3ce18a180cedb180cf8ce38538be25a0f`; 956 UTF-8 bytes.

````json
{
  "historical_utf8_byte_offset": 2802,
  "before": "**Boundary and gaps.**",
  "after": "**Current-baseline comparison (`96f273df8a5896e6aef0343b60d5a424ba5e2f66`; historical source revision `1cde2ff7a71bcf7aecb5d030917b577165135d38`).** Forty-two original references retain exact identity; the root guidance change is terminal attachment-specific. The three changed package/schema references add a public sdkPackageMetadata export (implementation and resolution delegated), JSON module resolution in TypeScript configuration, and generation/provider options in the generated variant schema. The Effect, Promise, TUI, compatibility wire and guide references remain unchanged. None of these establishes SDK metadata behavior, host plugin loading or permission enforcement. The historical code-plugin authoring contract must not be conflated with model behavior plugins or the separate Plugin Mode host integration.\n\n**Historical Boundary and gaps.**"
}
````

## SCOPE-10 — s1.runtime.plugin.l1 claims and preserved limitations

Source: `a0e9ed5502203d2f30eb394c17236e7966da6743:docs/atlas-genesis-requalification/s1-scoped-body-candidates-92.json` `/documents/4`; exact selected JSON field values

SHA256 `196c6c0014c0289c8439837120854fa6e5637b9ca8310bee4639cdaab2c46de7`; 2398 UTF-8 bytes.

````json
{
  "claim_families": [
    {
      "claim": "Package, legacy tool and TUI authoring surfaces",
      "indexes": [
        0,
        1,
        2,
        3,
        4,
        5,
        6,
        7,
        8,
        9
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "New metadata export delegates implementation and resolution; no host enforcement or loading evidence."
    },
    {
      "claim": "Effect authoring declarations and draft plan",
      "indexes": [
        10,
        11,
        12,
        13,
        14,
        15,
        16,
        17,
        18,
        19,
        20,
        21,
        22,
        23,
        24,
        25,
        26,
        27,
        28,
        29
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Matching source identities preserve original declaration scope only."
    },
    {
      "claim": "Promise authoring and disposal declarations",
      "indexes": [
        30,
        31,
        32,
        33,
        34,
        35,
        36,
        37,
        38,
        39,
        40,
        41
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Matching declarations do not qualify actual host disposal/reload or provider behavior."
    },
    {
      "claim": "Shared wire types and configuration",
      "indexes": [
        42,
        43,
        44,
        45
      ],
      "disposition": "PRESERVE_SCOPE_OR_UPDATE_BOUNDED_STATIC_DELTA",
      "hold": "Generated schema and TypeScript configuration changes require consumer validation; preserve legacy/current wire distinction."
    }
  ],
  "retained_historical_gaps": [
    "Host loader, ordering, cleanup, installation and permission implementation not established by package types.",
    "Plan, current declarations and frozen compatibility types must remain distinct."
  ],
  "additional_current_evidence_holds": [
    "New metadata export delegates implementation and resolution; no host enforcement or loading evidence.",
    "Matching source identities preserve original declaration scope only.",
    "Matching declarations do not qualify actual host disposal/reload or provider behavior.",
    "Generated schema and TypeScript configuration changes require consumer validation; preserve legacy/current wire distinction."
  ]
}
````

## HISTORICAL-REVIEW-1 — l1-c-v1-supplement-j1.md

Source: `a8df22ae3a140c58c63f62ce2a634c84f415c943:modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/judgments/l1-c-v1-supplement-j1.md`; historical original opinion, not a current vote

SHA256 `04afb713dffce7764a161aeeadd9d774de6f9b2da43242d3edef179431490228`; 9293 UTF-8 bytes.

````markdown
## Decision: PASS — bounded L1 semantic batch

**Judge:** `parallel-v3-fresh/S1/J1`  
**Batch:** `S1-L1-C-v1`  
**Supplement:** `c-l1-evidence-v1`, all six parts received; the corrected retransmission replaces the first part-2 transmission.  
**Original package:** `df1ac005133bc4b89577a581ea9053bd7a5231cf98b7b99c4a67db58921ed670`  
**Supplement SHA-256:** `10b7e677eba2129608f7d4dde3edeaa6f9d1e5d5fef819babb737b7a0ada46e7`  
**Source pin:** `1cde2ff7a71bcf7aecb5d030917b577165135d38`

The supplement resolves **R1–R4** for the existing ten C bodies. Their original hashes and bounded meanings remain unchanged. This verdict accepts their source-based L1 content; it does **not** establish runtime success, CI success, host implementation qualification, or whole-layer acceptance.

The principal-reported aggregate package `d8db24cc3e63225fbee28a9a0fc0ea1d16d4894a87500d5c6e765c369370ba3e` contains the unchanged C content. This verdict does not review its independent B correction.

### Artifact keys covered

- `s1.runtime.llm_turns.l1`
- `s1.runtime.llm_providers.l1`
- `s1.runtime.llm_recording.l1`
- `s1.runtime.plugin.l1`
- `s1.runtime.codemode.l1`
- `s1.runtime.codemode_openapi.l1`
- `s1.runtime.effect_sqlite.l1`
- `s1.runtime.http_recorder.l1`
- `s1.runtime.guides_intent.l1`
- `s1.runtime.maintenance_intent.l1`

## Mandatory criteria

| Criterion | Decision | Expected and observed evidence | Required fix/evidence for this batch |
| --- | --- | --- | --- |
| **QS-1** | **PASS** | **Expected:** Traceable material claims with implementation, documentary intent, and gaps distinguished. **Observed:** Restored C04/C06/C10/C17/C39/C43 and E01–E30 supply the previously missing decisive spans. D01–D04 substantiate documentary claims without promoting them to implementation facts. | None. |
| **QS-2** | **PASS** | **Expected:** A useful, bounded L1 basis. **Observed:** The ten original bodies retain clear purpose, mechanism, boundary, and gap statements. The supplement substantiates those statements without expanding their accepted scope. | None. |
| **QS-4** | **PASS** | **Expected:** Supported dependency, generated, persistence, and security boundaries. **Observed:** E14 shows transport auth ordering; E15–E18 show constructed globals, property restrictions, depth enforcement, and semaphore use; E19–E20 show validation before credential resolution and credential precedence/conflict handling; E21–E22 show transaction and migration lifecycle; E23–E26 show recorder redaction and write flow. D04 preserves the unresolved generated-schema/runtime relationship. | None for the stated local mechanisms. External and runtime needs remain blocked as described below. |
| **QS-5** | **PASS** | **Expected:** No execution inferred from source, fixtures, or declarations. **Observed:** Original recording evidence, C12–C14/C34–C38, restored packaging source, and R1 gaps consistently retain the absence of execution receipts. N03 makes the dependent acceptance boundary explicit. | None. |
| **QS-6** | **PASS** | **Expected:** Scoped reuse and justified grouping. **Observed:** R1 provides eight families, sixty disposition groups, exact justification values, and depth/read-status distinctions. Additional spans answer specific questions while retaining the original bounded review depths. | None. |
| **CC-1** | **PASS** | **Expected:** Complete population/family/need disposition without silent exclusion. **Observed:** R1 accounts for all 323 C memberships, every grouped depth/disposition, all 39 metadata-only entries, and every original gap. New N01–N06/X01 classifications are visibly proposals, rather than invented historical records. The principal independently verified membership transport. | None for C’s bounded population disposition. Concrete external ownership remains unresolved and cannot be presumed at aggregate acceptance. |
| **CC-3** | **PASS** | **Expected:** Supported purpose, behavior, and contracts at L1 depth. **Observed:** E01–E14 substantiate facade defaults and request construction; E15–E22 substantiate the requested interpreter, credential, and persistence mechanisms; E23–E30 and restored groups substantiate recorder, retry, WebSocket, TUI, and packaging contracts. | None. |
| **CC-7** | **PASS** | **Expected:** Explicit documentation, generated, support, and historical dispositions. **Observed:** R1 retains the actual classifications and grouping reasons. Original C18/C46–C49, restored C39/C43, E30, and D01–D04 preserve their distinct authority and execution limits. | None. |
| **GO-I1** | **PASS** | **Expected:** Originals preserved. **Observed:** The original ten body identities remain unchanged; the supplement separates frozen projections, restored groups, newly selected spans, and new classification proposals. The principal supplied independent preservation and binding verification. | None. |
| **GO-I2** | **PASS** | **Expected:** Conflicts remain visible. **Observed:** Current versus planned APIs, public versus internal socket chronology, adoption versus facade availability, and compatibility versus current configuration remain distinct. D04 now supplies both sides of the unknown-key discrepancy. | None; do not collapse these distinctions in later synthesis. |
| **GO-I7** | **PASS** | **Expected:** Imported text is evidence, not review authority. **Observed:** Maintenance instructions, historical commands, guide claims, and proposed classifications are explicitly treated as data. Neither producer assertions nor imported instructions changed the frozen judging bar. | None. |
| **GO-I8** | **PASS** | **Expected:** Hashes, counts, and structure cannot establish semantic sufficiency. **Observed:** The requested semantic gaps were resolved with actual source spans and dispositions, separately from the principal’s transport checks. Counts and hashes have not been treated as runtime or semantic receipts. | None. |

## Resolution of the previous requests

| Request | Resolution |
| --- | --- |
| **R1 — Coverage and future needs** | **Resolved.** Exact frozen coverage/gap projections, grouping rationales, the complete metadata-only disposition, and explicitly new blocker proposals establish the bounded disposition. They do not establish that external needs have been fulfilled. |
| **R2 — Consequential implementation boundaries** | **Resolved.** E01–E26 provide the requested facade, auth ordering, confinement, depth/concurrency, credential, transaction, migration, redaction, and write-sequence evidence. |
| **R3 — Six omitted groups** | **Resolved.** C04, C06, C10, C17, C39, and C43 are supplied, with E27–E30 completing associated retry, WebSocket, TUI, and packaging mechanisms. |
| **R4 — Host/tool documentary ownership and config discrepancy** | **Resolved.** D01–D03 support the attributed one-turn host, outer orchestration, governed-tool, and billing statements. D04 establishes both documentary/schema sides without asserting decoder behavior. |

## Mandatory unresolved needs retained for dependent acceptance

These are **not discharged** by this batch PASS.

| Need | Expected | Observed | Required before accepting a dependent claim |
| --- | --- | --- | --- |
| **Host ownership and Core adoption — N01/N02** | Actual implementation evidence for host lifecycle, permissions, trust, session continuation, Core routing, application database policy, and consumer absence. | C establishes local mechanisms, interfaces, documentation, and owner pointers. Concrete owning artifacts remain unresolved in this unit. | Bind and inspect the relevant implementation evidence, or keep the dependent claim blocked. Package declarations and guides cannot supply that proof. |
| **Execution qualification — N03** | Authorized receipts for any runtime, provider, build, replay, migration, CI, or consumer-success assertion. | No such execution receipt is supplied. | Obtain the appropriate receipt before making that assertion. Source-based semantic PASS is insufficient. |
| **Beyond selected coverage — N04/N06** | Evidence for any claim relying on uninspected branches or unread fixture/media bodies. | Selected-depth limits remain explicit; all 39 metadata-only entries remain unobserved. | Inspect the necessary content before accepting a claim that depends on it. No exhaustive conformance, full security qualification, or fixture-result inference is accepted here. |
| **Configuration relationship — N05** | Decoder and publisher evidence resolving the runtime meaning of the schema/guide discrepancy. | Both source surfaces are preserved; their runtime relationship remains unresolved. | Supply that implementation evidence before asserting rejection, ignored-key behavior, successful regeneration, or an established defect. |
| **Explicit limits — X01** | Claims remain within implemented capabilities and identified authority surfaces. | Node streaming, response-schema/redirect guarantees, all-envelope byte guarantees, identical socket chronology, and completed later layers are not established. | Require relevant implementation/change evidence before claiming any excluded capability. |

**Outstanding mandatory fixes to the ten C bodies: none. Optional suggestions: none. Whole L1 release remains outside this verdict.**
````

## HISTORICAL-REVIEW-2 — l1-c-v1-supplement-j2.md

Source: `a8df22ae3a140c58c63f62ce2a634c84f415c943:modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/judgments/l1-c-v1-supplement-j2.md`; historical original opinion, not a current vote

SHA256 `fdeaf3a22ce75dd557932f07a92e1750fd5ddfd0ec2fa1849df0c056c06cccc8`; 6185 UTF-8 bytes.

````markdown
## J2 decision: PASS for the bounded C batch

**Judge:** `parallel-v3-fresh/S1/J2`  
**Batch:** `S1-L1-C-v1`, with complete supplement **`c-l1-evidence-v1`**  
**Original package:** `df1ac005133bc4b89577a581ea9053bd7a5231cf98b7b99c4a67db58921ed670`  
**Supplement:** `10b7e677eba2129608f7d4dde3edeaa6f9d1e5d5fef819babb737b7a0ada46e7`  
**Scope:** `orchestra.s1`, L1

All six supplement parts have been received. **R1–R3 are satisfied**, and the additional R4 documentary evidence supports the existing attribution boundaries. The ten unchanged C bodies now have sufficient evidence for their bounded L1 claims.

This decision does **not** release the whole L1 layer, discharge the retained gaps, or establish runtime or CI success. It does not evaluate the independent B revision in aggregate package `d8db24cc3e63225fbee28a9a0fc0ea1d16d4894a87500d5c6e765c369370ba3e`.

### Artifact keys covered

- `s1.runtime.llm_turns.l1`
- `s1.runtime.llm_providers.l1`
- `s1.runtime.llm_recording.l1`
- `s1.runtime.plugin.l1`
- `s1.runtime.codemode.l1`
- `s1.runtime.codemode_openapi.l1`
- `s1.runtime.effect_sqlite.l1`
- `s1.runtime.http_recorder.l1`
- `s1.runtime.guides_intent.l1`
- `s1.runtime.maintenance_intent.l1`

### Mandatory criterion decisions

| Criterion | Decision | Evidence and reason |
|---|---|---|
| **QS-1** | **PASS** | Original C01–C49 plus restored C04/C06/C10/C17/C39/C43 and E01–E30 support the consequential implementation claims. D01–D04 remain explicitly documentary/schema evidence. Intent, observed source mechanisms and unresolved facts remain distinct. |
| **QS-2** | **PASS** | The bodies provide usable package purpose, contracts, refusal behavior and limits. They preserve one-turn LLM ownership, host-owned policy, generic database ownership and public/internal recorder differences. |
| **QS-4** | **PASS** | E12–E14 establish precedence, cache selection and authentication order; E15–E18 establish controlled globals, property/data restrictions and supervised semaphore enforcement; E19–E26 establish OpenAPI, transaction and recorder boundaries. C17/E29 and C39/E30 support the distinct TUI and packaging surfaces. |
| **QS-5** | **PASS** | Source inspection, declarations, fixture structures and actual execution remain separate. Neither packet supplies or claims a provider, replay, build, migration or CI pass. |
| **QS-6** | **PASS** | The ten scopes remain coherent. Shared evidence is reused economically, and selected/structural inspection is not expanded into exhaustive conformance. |
| **CC-1** | **PASS** | R1 supplies all ten artifact assignments, eight families, 60 grouped dispositions and explicit depth justifications for all 323 entries. The 39 metadata-only entries retain `not_read`, `classification_only` and their gaps. Original gaps are mapped to proposed dependent-acceptance blockers. |
| **CC-3** | **PASS** | The supplemental implementation spans resolve the prior support gaps: provider configuration, option merging, authentication order, CodeMode authority/concurrency, SQLite cleanup/migration flow, recorder redaction and export packaging. |
| **CC-7** | **PASS** | R1 and the unchanged bodies distinguish guides, plans, generated schema, scripts, tests, fixtures, vendored support and historical material. D03–D04 preserve their limited authority. |
| **GO-I1** | **PASS** | Principal-verified original preservation and unchanged C body identities remain intact. The supplement adds evidence without silently rewriting the frozen records. |
| **GO-I2** | **PASS** | Current API versus plan, documentary adoption versus implementation proof, and config guide versus generated schema discrepancies remain visible. D04 supplies both sides of the unresolved config relationship. |
| **GO-I7** | **PASS** | Imported guides, skill instructions and executable script text are treated as data. No source text supplies judging authority or execution authorization. |
| **GO-I8** | **PASS** | Acceptance follows the transmitted bodies, mechanisms and dispositions. Hashes, counts and memberships establish identity and coverage; they are not substituted for semantic support. |

### Retained mandatory blockers

The proposed **N01–N06/X01 labels are new supplemental classifications**, not historical frozen need records. Their explicit gap-to-claim mapping is adequate for this review. The underlying gaps retain the following blocking effect regardless of which labels the principal adopts.

| Expected | Observed | Required before dependent acceptance |
|---|---|---|
| Host lifecycle and authority claims require implementation evidence. | Plugin declarations, guides and maintenance pointers establish local contracts or intent; C does not establish host enforcement. **N01**. | Supply the owning host/Core implementation evidence before accepting loader, disposal, installation, trust, credential, permission or leaf-tool authorization behavior. |
| Core routing, storage policy and consumer-absence claims require evidence from their owners. | Facades and generic adapters do not establish Core adoption, application backup/restore/publication, or a current import census. **N02**. | Resolve those ownership/evidence gaps before accepting the corresponding integration claims. |
| Runtime config behavior and regeneration require their implementation chain. | D04 preserves the ignored-extra-key guide statement and restrictive generated schema; their relationship remains unresolved. **N05**. | Read and establish decoder/publisher behavior before asserting ignore/reject behavior, successful regeneration or a defect. |
| Execution, exhaustive conformance and unread-source claims require their respective evidence. | No execution receipts; selected branch coverage; 39 unread fixture/media bodies; explicit unsupported capabilities. **N03, N04, N06, X01**. | Obtain receipts, inspect the relevant branches or bodies, or establish implementation changes before accepting claims that depend on them. |

**No further mandatory correction or evidence request remains for the bounded C batch.** These retained blockers must remain visible when the principal evaluates dependent artifacts and the complete layer.
````

## NOTE-01 — S1-R-1866 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-63.json` Git blob `9ead602dac479a2beba03f8ff7be0ba9e0989b6f`, `/entries/6`; file SHA256 `81fbeeeeab9fb5f60021a9db3688807beefe2f3ab6bc7c8ccfb4df7f0b689efe`; exact recorded entry value

SHA256 `0479f51be54cb6f6d3b295708e60c6c349e52a5c842e0eb439497f77086129df`; 1372 UTF-8 bytes.

````json
{
  "id": "S1-R-1866",
  "path": "schema/config.json",
  "historical_git_blob": "ba9b5d2121a9a3bda733cba0459094b69757ede6",
  "historical_sha256": "8fda412b89aa5630cfd7b2e2116a0789ab7b793423edfbf8dcec3927c6016747",
  "current_git_blob": "894f505f88ca3e60aa9fab9d5921f1e581a8042e",
  "consumers": [
    {
      "key": "s1.runtime.guides_intent.l1",
      "index": 14,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    },
    {
      "key": "s1.runtime.maintenance_intent.l1",
      "index": 30,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    },
    {
      "key": "s1.runtime.plugin.l1",
      "index": 45,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    },
    {
      "key": "s1.subslice01.config-project-supplement",
      "index": 90,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_JSON_STRUCTURE_COMPARISON",
  "note": "ConfigV2.Model variant schema adds generation and providerOptions properties; a new LLM.GenerationOptions definition supports the generation reference. All other parsed structural nodes match. This is generated configuration shape, not provider support or runtime validation.",
  "remaining": "Check authored schema and generator, configuration consumers and validation tests; no live generation behavior inferred.",
  "semantic_admission": "PENDING"
}
````

## NOTE-02 — S1-R-0041 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-65.json` Git blob `aefb34f634335f90c4058b9d3dd26b29e90d43aa`, `/entries/1`; file SHA256 `9c95499f56fa173e0860f3387dd0d9df83e7b7f6e9ec3443dd49f96bd24c9581`; exact recorded entry value

SHA256 `a2c550ba814a815c2f0c011f32d3ffcc457fff19797c191ed7af69edd91b348a`; 1342 UTF-8 bytes.

````json
{
  "id": "S1-R-0041",
  "path": "docs/guides/models.md",
  "historical_git_blob": "1acc49061d975b65c05cb2c194cd612b802914d8",
  "historical_sha256": "5821a5ac3a5cc3090224989a2b94e32d80b55f4dbc6f3b296272b63e32c8d399",
  "current_git_blob": "be32535597ffcf789cb9de3e113aab43eded330f",
  "consumers": [
    {
      "key": "s1.runtime.guides_intent.l1",
      "index": 10,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    },
    {
      "key": "s1.runtime.llm_providers.l1",
      "index": 1,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "TARGETED_STATIC_TEXT_COMPARISON",
  "note": "Current models guide substantially expands authored contracts for concurrent admission and queue cancellation, provider configuration authority, contextual execution assessment, variant lowering and client draft preservation. It distinguishes explicit model/variant choice from inherited defaults, cached text-encoding estimates from token savings, and response inactivity from total turn deadlines. The guide does not establish provider support, performance, or successful execution.",
  "remaining": "Cross-check model execution, admission, configuration, transport and UI consumers; compare remaining guide hunks and focused receipts. Do not infer a live provider test.",
  "semantic_admission": "PENDING"
}
````

## NOTE-03 — S1-R-0041 closure_note

Source: `docs/atlas-genesis-requalification/s1-static-comparison-followup-71.json` Git blob `219be26cd2d8bda340c045d8866fa3a2b2d3a615`, `/entries/4`; file SHA256 `f53be42ecae7d594e27a3ca3f23545c86baa3e87ebb47e67aefb1c540ec4d183`; exact recorded entry value

SHA256 `23be1955799b59f06697a5c084721071b3ce7706b5988b2b6ada60f64e6f65f7`; 1618 UTF-8 bytes.

````json
{
  "id": "S1-R-0041",
  "path": "docs/guides/models.md",
  "previous_note": {
    "batch": 65,
    "git_blob_sha": "aefb34f634335f90c4058b9d3dd26b29e90d43aa",
    "scope": "TARGETED_STATIC_TEXT_COMPARISON"
  },
  "historical_git_blob": "1acc49061d975b65c05cb2c194cd612b802914d8",
  "historical_sha256": "5821a5ac3a5cc3090224989a2b94e32d80b55f4dbc6f3b296272b63e32c8d399",
  "current_git_blob": "be32535597ffcf789cb9de3e113aab43eded330f",
  "consumers": [
    {
      "key": "s1.runtime.guides_intent.l1",
      "index": 10,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    },
    {
      "key": "s1.runtime.llm_providers.l1",
      "index": 1,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "comparison": {
    "method": "FULL_LCS_CHANGED_LINES_INSPECTED",
    "old_split_lines": 40,
    "current_split_lines": 141,
    "changed_line_operations": 101
  },
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "completion": "All additions read, including request admission and separate host allowance, provider trust, contextual model/command assessment and draft reconciliation, exact variant/default distinctions, canonical generation options, executor availability, cleanup, bounded prompt estimate and HTTP body inactivity. The examples are authored guidance; the assessment is prospective, not execution, and cache reuse is not token or billing savings.",
  "remaining": "Cross-check model execution, admission, configuration, transport and UI consumers; compare remaining guide hunks and focused receipts. Do not infer a live provider test.",
  "semantic_admission": "PENDING"
}
````

## NOTE-04 — S1-R-0341 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-65.json` Git blob `aefb34f634335f90c4058b9d3dd26b29e90d43aa`, `/entries/11`; file SHA256 `9c95499f56fa173e0860f3387dd0d9df83e7b7f6e9ec3443dd49f96bd24c9581`; exact recorded entry value

SHA256 `9e58ba8d769c1e23b01c8bfa3cb2207c92adb74cbe0aa032b40e2616684a745e`; 901 UTF-8 bytes.

````json
{
  "id": "S1-R-0341",
  "path": "packages/codemode/package.json",
  "historical_git_blob": "1e1facca4d10cd39a12772af5c454236774c9c52",
  "historical_sha256": "489b59dfe1a57da39a4314a45a7ca806a94b7b7ba98985e7f4c6de99abce8d2f",
  "current_git_blob": "7604e321d35bcb4ea337398b1e8e8568b0348c6e",
  "consumers": [
    {
      "key": "s1.runtime.codemode.l1",
      "index": 5,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    },
    {
      "key": "s1.runtime.maintenance_intent.l1",
      "index": 15,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "Codemode package adds an explicit native-regex-driver subpath export while preserving the root entry.",
  "remaining": "Verify implementation and supported callers; package export alone does not prove runtime availability.",
  "semantic_admission": "PENDING"
}
````

## NOTE-05 — S1-R-0364 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-65.json` Git blob `aefb34f634335f90c4058b9d3dd26b29e90d43aa`, `/entries/12`; file SHA256 `9c95499f56fa173e0860f3387dd0d9df83e7b7f6e9ec3443dd49f96bd24c9581`; exact recorded entry value

SHA256 `2fc25a72a1c10af9820712b70ec10d614f677e1762af087f433eb03a90add0c2`; 1010 UTF-8 bytes.

````json
{
  "id": "S1-R-0364",
  "path": "packages/codemode/src/tool-runtime.ts",
  "historical_git_blob": "f4ccc61d4c49a4f7572906559e5a4e2a11acdec9",
  "historical_sha256": "4b10bd31a9c10104a0248e8f614cb7274c964eb8efddcce749382361bcd65d20",
  "current_git_blob": "5c721d39586c8baf2ff8aab56b22dba0024540ea",
  "consumers": [
    {
      "key": "s1.runtime.codemode.l1",
      "index": 23,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    },
    {
      "key": "s1.subslice05.integration.l3",
      "index": 4,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "Tool runtime changes regex reconstruction to its explicit state constructor and adds an injectable guard effect at two execution checkpoints. Guard defaults to a no-op unless supplied.",
  "remaining": "Check caller injection and runtime regression coverage; do not infer isolation or enforced authorization from this API alone.",
  "semantic_admission": "PENDING"
}
````

## NOTE-06 — S1-R-1498 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-66.json` Git blob `4fe8f7227d044f0e9e02ea8dc0b72185283fa420`, `/entries/20`; file SHA256 `b841949f20f6d59be2f2e8270e85d7bcb35a1f498df9e0a4ad7fad33a74a5d39`; exact recorded entry value

SHA256 `2b155435067ae5d450db4fa8fc6aa62b00cc01f03797ce785d82cf7f7ba537ca`; 1079 UTF-8 bytes.

````json
{
  "id": "S1-R-1498",
  "path": "packages/llm/src/route/executor.ts",
  "historical_git_blob": "aaf189c0493309d998b1c8647f308aff57a6644e",
  "historical_sha256": "5d79a756e023054cfdd9995f4ff117cc0d2ee876ff7afb5eb9b27da6badc953c",
  "current_git_blob": "c176eb69ea9050fea61e05e1eeda467874402939",
  "consumers": [
    {
      "key": "s1.runtime.llm_providers.l1",
      "index": 35,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    },
    {
      "key": "s1.runtime.llm_turns.l1",
      "index": 17,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "LLM route executor changes classification ordering among provider failure, request and context errors and records provider errors/wait metrics. Provider-requested retry delay is respected separately from the executor's own capped exponential backoff.",
  "remaining": "Verify classification and cancellation/backoff tests against controlled responses; no provider behavior or retry success inferred.",
  "semantic_admission": "PENDING"
}
````

## NOTE-07 — S1-R-1502 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-66.json` Git blob `4fe8f7227d044f0e9e02ea8dc0b72185283fa420`, `/entries/21`; file SHA256 `b841949f20f6d59be2f2e8270e85d7bcb35a1f498df9e0a4ad7fad33a74a5d39`; exact recorded entry value

SHA256 `b2551f623ad8c7a4946ee99cdddeea88932b1cc9198b461b0887bb3fb2d32e04`; 1067 UTF-8 bytes.

````json
{
  "id": "S1-R-1502",
  "path": "packages/llm/src/route/transport/http.ts",
  "historical_git_blob": "acc52c6ea173c28f92247b0fd31d58ea688df7e5",
  "historical_sha256": "7f956da303ff5d0532498901845ee0e64a26fa78dd25697b229d3855c9483dd7",
  "current_git_blob": "154a521917f914f9dd2ecbde83cb1d7fc8483e94",
  "consumers": [
    {
      "key": "s1.runtime.llm_providers.l1",
      "index": 36,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    },
    {
      "key": "s1.runtime.llm_turns.l1",
      "index": 21,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "HTTP transport integrates request admission and a configurable response-body inactivity timeout; empty chunks do not count as progress, and timeout is mapped to a typed transport failure. The body overlay validation helper becomes exported.",
  "remaining": "Verify admission release and stream inactivity tests; this is a per-read inactivity limit, not an entire request deadline.",
  "semantic_admission": "PENDING"
}
````

## NOTE-08 — S1-R-1504 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-66.json` Git blob `4fe8f7227d044f0e9e02ea8dc0b72185283fa420`, `/entries/22`; file SHA256 `b841949f20f6d59be2f2e8270e85d7bcb35a1f498df9e0a4ad7fad33a74a5d39`; exact recorded entry value

SHA256 `9eb8bdf6ba9a4efed87a40e43104e5a6ae803bfbd5d0ee514ebca2690b2e0589`; 1050 UTF-8 bytes.

````json
{
  "id": "S1-R-1504",
  "path": "packages/llm/src/route/transport/websocket.ts",
  "historical_git_blob": "edb8aafa28922cbe1dda18c28367e0b3487297b7",
  "historical_sha256": "faf505cee9cb136244b6dd36db4209770243028f0fbd48bb2463e4b694a3a6e9",
  "current_git_blob": "ec02e834388353ac5ca6f9eb4452438686d64bc6",
  "consumers": [
    {
      "key": "s1.runtime.llm_providers.l1",
      "index": 37,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    },
    {
      "key": "s1.runtime.llm_turns.l1",
      "index": 23,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "TARGETED_STATIC_TEXT_COMPARISON",
  "note": "WebSocket transport adds request admission, explicit terminal/closing state, bounded receive queue failure handling and listener/queue cleanup. Selected lifecycle and frame acquisition paths inspected.",
  "remaining": "Compare all changed lifecycle hunks and validate controlled close, error and cancellation behavior; no actual socket or provider execution.",
  "semantic_admission": "PENDING"
}
````

## NOTE-09 — S1-R-1504 closure_note

Source: `docs/atlas-genesis-requalification/s1-static-comparison-followup-70.json` Git blob `7934dae60000cb119a36068659d41bda0fe677fd`, `/entries/11`; file SHA256 `41f0f9eed4d1ea9bde925de61b90ef32d08df5812dc19084720f377f07751cb7`; exact recorded entry value

SHA256 `98538286365cc87659f2b61d8ab9684f45500861f0937d50fe409ba205613038`; 1459 UTF-8 bytes.

````json
{
  "id": "S1-R-1504",
  "path": "packages/llm/src/route/transport/websocket.ts",
  "previous_note": {
    "batch": 66,
    "git_blob_sha": "4fe8f7227d044f0e9e02ea8dc0b72185283fa420",
    "scope": "TARGETED_STATIC_TEXT_COMPARISON"
  },
  "historical_git_blob": "edb8aafa28922cbe1dda18c28367e0b3487297b7",
  "historical_sha256": "faf505cee9cb136244b6dd36db4209770243028f0fbd48bb2463e4b694a3a6e9",
  "current_git_blob": "ec02e834388353ac5ca6f9eb4452438686d64bc6",
  "consumers": [
    {
      "key": "s1.runtime.llm_providers.l1",
      "index": 37,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    },
    {
      "key": "s1.runtime.llm_turns.l1",
      "index": 23,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "comparison": {
    "method": "FULL_LCS_CHANGED_LINES_INSPECTED",
    "old_split_lines": 281,
    "current_split_lines": 312,
    "changed_line_operations": 105
  },
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "completion": "All WebSocket transport changes read: terminal/closing state, failure/close coordination, queue overflow handling, listener removal, cleanup and request admission. The retained queue capacity is not a byte or whole-process memory guarantee. Controlled runtime tests remain required.",
  "remaining": "Compare all changed lifecycle hunks and validate controlled close, error and cancellation behavior; no actual socket or provider execution.",
  "semantic_admission": "PENDING"
}
````

## NOTE-10 — S1-R-1608 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-66.json` Git blob `4fe8f7227d044f0e9e02ea8dc0b72185283fa420`, `/entries/23`; file SHA256 `b841949f20f6d59be2f2e8270e85d7bcb35a1f498df9e0a4ad7fad33a74a5d39`; exact recorded entry value

SHA256 `2f82c176e648be9b43b742e5db74ed2c7455d4ce79db4834f7786f988a69d869`; 826 UTF-8 bytes.

````json
{
  "id": "S1-R-1608",
  "path": "packages/plugin/tsconfig.json",
  "historical_git_blob": "553713f7d4a0282a527c91819be964fbfb722ebe",
  "historical_sha256": "8e782b495d3075a68f2b9593d3a4dbb5d1f8e1c421cacda648b69cc30382db29",
  "current_git_blob": "7b0bbec68322e0a8f964877e8f237e1908a879f0",
  "consumers": [
    {
      "key": "s1.runtime.maintenance_intent.l1",
      "index": 29,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    },
    {
      "key": "s1.runtime.plugin.l1",
      "index": 44,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "Plugin TypeScript configuration enables resolveJsonModule.",
  "remaining": "Verify package compilation and module resolution at the pinned baseline.",
  "semantic_admission": "PENDING"
}
````

## NOTE-11 — S1-R-0001 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/0`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `7320ea00cfa4f929b32f97174bc3a86ce1664d8236cc3b3a16e84f7cf31f8b8f`; 1124 UTF-8 bytes.

````json
{
  "id": "S1-R-0001",
  "path": ".orchestra/skills/claude-code-maintenance/SKILL.md",
  "historical_git_blob": "7f3c5b9525fbe1b7bd7a34f60e6f143a8f5505d7",
  "historical_sha256": "dfdceecf6ba2395d80332762ae9b1bbc09b83b6d9ee69ac1d0c7a68b99d5cb9c",
  "current_git_blob": "766270410e127094393010cd1c68c92f092b46b6",
  "consumers": [
    {
      "key": "s1.runtime.maintenance_intent.l1",
      "index": 0,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "TARGETED_STATIC_TEXT_COMPARISON",
  "note": "Claude Code maintenance skill revises native host ownership guidance for governed playbook state, tool-request correlation, permission decision lifecycle, context delivery and replay cursor, benchmark declarations and CI-only tests. Selected changed sections inspected; the new authoring guidance distinguishes host state from durable Session history.",
  "remaining": "Review complete skill delta and applicable host implementation/test evidence; do not infer runtime behavior, authorization assurance or measured performance from a maintenance document.",
  "semantic_admission": "PENDING"
}
````

## NOTE-12 — S1-R-0001 closure_note

Source: `docs/atlas-genesis-requalification/s1-static-comparison-followup-71.json` Git blob `219be26cd2d8bda340c045d8866fa3a2b2d3a615`, `/entries/13`; file SHA256 `f53be42ecae7d594e27a3ca3f23545c86baa3e87ebb47e67aefb1c540ec4d183`; exact recorded entry value

SHA256 `bf8217573617a29ee580578c66f6202ebc5c1614c3f3ccb1d838f7f80b50a6ba`; 1510 UTF-8 bytes.

````json
{
  "id": "S1-R-0001",
  "path": ".orchestra/skills/claude-code-maintenance/SKILL.md",
  "previous_note": {
    "batch": 68,
    "git_blob_sha": "b9a67c7226551e1171c501eeaf82ca4d7c5d7942",
    "scope": "TARGETED_STATIC_TEXT_COMPARISON"
  },
  "historical_git_blob": "7f3c5b9525fbe1b7bd7a34f60e6f143a8f5505d7",
  "historical_sha256": "dfdceecf6ba2395d80332762ae9b1bbc09b83b6d9ee69ac1d0c7a68b99d5cb9c",
  "current_git_blob": "766270410e127094393010cd1c68c92f092b46b6",
  "consumers": [
    {
      "key": "s1.runtime.maintenance_intent.l1",
      "index": 0,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "comparison": {
    "method": "FULL_LCS_CHANGED_LINES_INSPECTED",
    "old_split_lines": 56,
    "current_split_lines": 81,
    "changed_line_operations": 41
  },
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "completion": "All changed maintenance guidance read: host-owned bounded playbook state, tool request correlation, terminal-turn tool restrictions, cancellation and decision lifecycle, hosted settings and context ownership, hook settlement, delivery cursor and benchmark/CI declarations. The author explicitly records a theoretical correlation gap; do not convert its claim about practical occurrence into independent evidence.",
  "remaining": "Review complete skill delta and applicable host implementation/test evidence; do not infer runtime behavior, authorization assurance or measured performance from a maintenance document.",
  "semantic_admission": "PENDING"
}
````

## NOTE-13 — S1-R-0002 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/1`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `670499b3acf7a457d8f9390d72b2dd8eef251e766fdb59c611c59d99913d32ec`; 863 UTF-8 bytes.

````json
{
  "id": "S1-R-0002",
  "path": ".orchestra/skills/claude-mode-maintenance/SKILL.md",
  "historical_git_blob": "398b0505f2cb06d475eb4fcbf4f90f7b571d8270",
  "historical_sha256": "51cd45d3b4e3bff7e1ac50dd5bd9354efb1e8be616f84837fbbf512cfec19c20",
  "current_git_blob": "a1b41b4ae1fafdf18c45ef3920419c970027500f",
  "consumers": [
    {
      "key": "s1.runtime.maintenance_intent.l1",
      "index": 1,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "Claude mode maintenance skill adds a cross-reference to the settings-chapters maintenance skill and identifies app-side enable, account, settings-state and hook ownership paths.",
  "remaining": "Verify named current files and ownership applicability; navigation is not implementation evidence.",
  "semantic_admission": "PENDING"
}
````

## NOTE-14 — S1-R-0003 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/2`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `d3781538a1b871c31f3c4080d3d076ca582b3bb02619f5c6792de22d0b9ba973`; 917 UTF-8 bytes.

````json
{
  "id": "S1-R-0003",
  "path": ".orchestra/skills/effect/SKILL.md",
  "historical_git_blob": "16271c12b0043464ad4f4dea7da7ac61f0d29722",
  "historical_sha256": "33bbdf439159c0de331c8543f4f3bb42d4102038348ee330424c1f5e61f6543c",
  "current_git_blob": "064b95085baf4abe1c8358b1127b47dc59bec3dc",
  "consumers": [
    {
      "key": "s1.runtime.maintenance_intent.l1",
      "index": 2,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "Effect skill expands its trigger description, explains that the local effect-smol reference is absent from fresh checkouts and records an offline fallback. Test guidance changes to repository-scoped GitHub Actions and package typecheck.",
  "remaining": "Verify current repository test guard and commands only when executing tests; no checkout or test run occurred.",
  "semantic_admission": "PENDING"
}
````

## NOTE-15 — S1-R-0012 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/3`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `ac1fedc399c72f076b351aeb27f25afaf7ae61377a636c2fb5f8144f1c22c5c9`; 902 UTF-8 bytes.

````json
{
  "id": "S1-R-0012",
  "path": ".orchestra/skills/permissions-usage/SKILL.md",
  "historical_git_blob": "c6b2bffe3c496da0fe2f8c4c161366403710016d",
  "historical_sha256": "ccb94b5497a29cf944b9c3eacfee9927fee8a22ab17a4e779ad44e9fed092caf",
  "current_git_blob": "894579ba0ea8166380bdfa11b1e97237c827091e",
  "consumers": [
    {
      "key": "s1.runtime.maintenance_intent.l1",
      "index": 3,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "Permission usage skill narrows its scope to permission UI and saved/session rules, delegating Stop and interruption behavior to session-requests-usage instead of duplicating implementation instructions.",
  "remaining": "Check paired skill and UI implementation for claim applicability; a cross-reference is not proof of the stop behavior.",
  "semantic_admission": "PENDING"
}
````

## NOTE-16 — S1-R-0032 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/6`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `b134eca5f8845f5f7f99197c14d4e2cd1722e8c422e7832b7b1eb62b008ffebe`; 941 UTF-8 bytes.

````json
{
  "id": "S1-R-0032",
  "path": "docs/guides/claude-mode.md",
  "historical_git_blob": "77e0c8baca27404196d3c1536003321d8ea036df",
  "historical_sha256": "2983000d717fabb224f0bdb11d507289d2afe396abeee967758753e7d00050d3",
  "current_git_blob": "8ba8850e459071fed715bb61f80d36230cb2a241",
  "consumers": [
    {
      "key": "s1.runtime.guides_intent.l1",
      "index": 1,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "TARGETED_STATIC_TEXT_COMPARISON",
  "note": "Claude mode guide expands setup, account availability, hosted tool authorization and ownership, hook handling, output/Lean limitations, host-specific context/compaction and interrupted execution guidance. Selected sections inspected.",
  "remaining": "Compare remaining full prose and exact host/UI sources. Preserve the frozen Claude-mode baseline without assuming later plugin-mode work is included.",
  "semantic_admission": "PENDING"
}
````

## NOTE-17 — S1-R-0032 closure_note

Source: `docs/atlas-genesis-requalification/s1-static-comparison-followup-71.json` Git blob `219be26cd2d8bda340c045d8866fa3a2b2d3a615`, `/entries/14`; file SHA256 `f53be42ecae7d594e27a3ca3f23545c86baa3e87ebb47e67aefb1c540ec4d183`; exact recorded entry value

SHA256 `3e8f1d7a041438f74a0348113d53e90e35ceabb13a9453fc754c7221aecd1ef5`; 1501 UTF-8 bytes.

````json
{
  "id": "S1-R-0032",
  "path": "docs/guides/claude-mode.md",
  "previous_note": {
    "batch": 68,
    "git_blob_sha": "b9a67c7226551e1171c501eeaf82ca4d7c5d7942",
    "scope": "TARGETED_STATIC_TEXT_COMPARISON"
  },
  "historical_git_blob": "77e0c8baca27404196d3c1536003321d8ea036df",
  "historical_sha256": "2983000d717fabb224f0bdb11d507289d2afe396abeee967758753e7d00050d3",
  "current_git_blob": "8ba8850e459071fed715bb61f80d36230cb2a241",
  "consumers": [
    {
      "key": "s1.runtime.guides_intent.l1",
      "index": 1,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "comparison": {
    "method": "FULL_LCS_CHANGED_LINES_INSPECTED",
    "old_split_lines": 49,
    "current_split_lines": 147,
    "changed_line_operations": 104
  },
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "completion": "All changed Claude-mode guide lines read: setup and explicit engine configuration, status cache vs actual session expiry, hosted permission/context/toolkit limits, host-specific output and compaction, attachment and background completion delivery, bounded history cache and uncertain execution recovery. Current frozen guide does not prove provider availability, plugin-mode integration, or production enforcement; retained references require separate source checks.",
  "remaining": "Compare remaining full prose and exact host/UI sources. Preserve the frozen Claude-mode baseline without assuming later plugin-mode work is included.",
  "semantic_admission": "PENDING"
}
````

## NOTE-18 — S1-R-0033 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/7`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `3b8bc0cfb36fad11837ccf2ed59101e0ec11b307f615c48646088dce37b3145c`; 827 UTF-8 bytes.

````json
{
  "id": "S1-R-0033",
  "path": "docs/guides/config-errors.md",
  "historical_git_blob": "bf6413cf2175b7804616709506aec44b5e1f5c31",
  "historical_sha256": "8051b0ad4d4d638d808a04d00b82193fe455cc6cb409e4fff1bcc8c59e4e4d60",
  "current_git_blob": "f8208acfdfba01b8fce1ec35af119b3c45a8e5d3",
  "consumers": [
    {
      "key": "s1.runtime.guides_intent.l1",
      "index": 2,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "Config error guide adds external global settings edit detection despite unchanged file metadata and documents JSONC precedence over JSON.",
  "remaining": "Cross-reference config cache identity and file-selection tests; the statement is authored behavior, not a fresh execution result.",
  "semantic_admission": "PENDING"
}
````

## NOTE-19 — S1-R-0034 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/8`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `20db9325795ba0b5ae9b4ea5d7df952968b2eede7a86212a02c79d99cef858d0`; 933 UTF-8 bytes.

````json
{
  "id": "S1-R-0034",
  "path": "docs/guides/credentials.md",
  "historical_git_blob": "9e6c450c0a51ac92c9adc5852db920b575f2150a",
  "historical_sha256": "a0c4d1888c597f5f4ab95a36c64f4d4f897f1a6fbdcb232263c382763d2e2c2d",
  "current_git_blob": "0ee11a1e4eb7d3b9de285bf54e2531b9357c4a50",
  "consumers": [
    {
      "key": "s1.runtime.guides_intent.l1",
      "index": 3,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "Credential guide adds daemon password initialization, explicit rotation, listener/credential custody and failure preservation guidance, plus unsigned macOS credential-file behavior. These are documented lifecycle and platform distinctions.",
  "remaining": "Verify authorized local credential lifecycle tests and platform-specific storage behavior. No credentials accessed, rotated or exposed.",
  "semantic_admission": "PENDING"
}
````

## NOTE-20 — S1-R-0035 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/9`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `e325a138ea9bf94e4e890df7bbeefd3df7fc72b8baf9f883b94542f2705b90f9`; 994 UTF-8 bytes.

````json
{
  "id": "S1-R-0035",
  "path": "docs/guides/database-backups.md",
  "historical_git_blob": "a661c599a3519440fd8d990bf1d48d21d3885467",
  "historical_sha256": "a1e33b9ab1fd151fb706b7d3d8f6d9e830b065491f91d568981249e992d1f629",
  "current_git_blob": "b1d2bcab6c09dad8fda9126db6eb721a0493fd85",
  "consumers": [
    {
      "key": "s1.runtime.guides_intent.l1",
      "index": 4,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "Database backup guide changes the naming, migration-transaction and retention/recovery contract, documents backup metadata preservation and verification before recovery, and extends newer/legacy journal checks. Recovery instructions now distinguish verified backups from unverified files.",
  "remaining": "Verify migration backup implementation, journal compatibility and controlled recovery receipts; no live database opened, modified or restored.",
  "semantic_admission": "PENDING"
}
````

## NOTE-21 — S1-R-0036 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/10`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `ad5a1ae7956670f813ff5f01f8349001a1b95d977fa40308c6c4f14826b3e81e`; 982 UTF-8 bytes.

````json
{
  "id": "S1-R-0036",
  "path": "docs/guides/hooks.md",
  "historical_git_blob": "175b3030591420b8321395c414f935d96ca9689e",
  "historical_sha256": "ab5441649fc1ac2d4d173b2c71f7552e65d250ca40e4aa62f8a33fddd8d9e69d",
  "current_git_blob": "2ba545007b9985fe8fa6631c2e1238ce4ee075c3",
  "consumers": [
    {
      "key": "s1.runtime.guides_intent.l1",
      "index": 5,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "Hooks guide changes project identity requirements, adds Maestro-to-Archie inactive draft authoring, distinguishes simulation from real checks, separates publication from installation, and documents Canvas/List views and project-wide installation with conditional matching.",
  "remaining": "Cross-check Relay compiler, editor, publication/install and draft behavior using exact source and tests; a valid draft or simulation is not live enforcement.",
  "semantic_admission": "PENDING"
}
````

## NOTE-22 — S1-R-0038 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/11`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `0a8abbddc059cd49e513d321097773a6b274e76efcfd9312a60df461e03a05cb`; 798 UTF-8 bytes.

````json
{
  "id": "S1-R-0038",
  "path": "docs/guides/limits.md",
  "historical_git_blob": "1d3249ed885223d71292a90c8b50f3893302f95d",
  "historical_sha256": "7998213c6a71b1820b8c129adf1d2d3a29533481840651ac3dcf60ac81a2768b",
  "current_git_blob": "b1b1704a666eb8021f5bdbcd52bd8de859ca2941",
  "consumers": [
    {
      "key": "s1.runtime.guides_intent.l1",
      "index": 7,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "Limits guide adds server request body ceilings (16 MiB ordinary, 64 MiB prompt/command/board attachments) and a separate 25 MiB file-viewer ceiling.",
  "remaining": "Verify body-limit middleware, exemptions and file-viewer tests; no runtime resource measurement.",
  "semantic_admission": "PENDING"
}
````

## NOTE-23 — S1-R-0039 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/12`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `38673767ec02aa91ed7da6dbd149291cf10ded8738a0bbada68cf661eb9a9bb5`; 1029 UTF-8 bytes.

````json
{
  "id": "S1-R-0039",
  "path": "docs/guides/mcp-and-cli-failures.md",
  "historical_git_blob": "c918be0376df020b50a94ba12f2e47e2504737bf",
  "historical_sha256": "3885d0e228aac5aed2edce494117848e0264bfd97e3ab2fdbe5195ae86c942d3",
  "current_git_blob": "7a04cd73d768e34dae7737fbf1540c6ffdc81bdb",
  "consumers": [
    {
      "key": "s1.runtime.guides_intent.l1",
      "index": 8,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "MCP/CLI failure guide adds contextual command preflight, OAuth authority lifecycle, tool identity/registration behavior, credential backup scope and platform limits, callback cleanup, Session ancestry retry and archive uninstall ownership. It distinguishes tool display labels from approval identity.",
  "remaining": "Verify delegated current modules and controlled regressions before qualifying authority or cleanup claims. No login, credential or uninstall operation performed.",
  "semantic_admission": "PENDING"
}
````

## NOTE-24 — S1-R-0040 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/13`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `69054fbf825cfb2da721e691d9433d2a5761253b9baf09c3e8d5242badafaf91`; 952 UTF-8 bytes.

````json
{
  "id": "S1-R-0040",
  "path": "docs/guides/mcp-project-trust.md",
  "historical_git_blob": "da47586309cc0c24ca4b7427b358c3706b648a46",
  "historical_sha256": "712b0e470369f8a261b91d2ae96991fee0dfdcfca221fd66f2ff79aa2a58a9e1",
  "current_git_blob": "8e305e7ea20608575bf0f8db32124882cafc14cd",
  "consumers": [
    {
      "key": "s1.runtime.guides_intent.l1",
      "index": 9,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "Project trust guide extends authored scope from executable integrations to project provider and agent configuration authority and documents saved MCP settings and transport conversion. It distinguishes global configuration and remote integration handling from the executable-integration restrictions.",
  "remaining": "Verify config trust policy, persistence and reload tests; no trust or approval changed.",
  "semantic_admission": "PENDING"
}
````

## NOTE-25 — S1-R-0042 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/14`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `4ff1e2d8357f8deb478afe244a0545fd4ee3f1eb84f302fa115b65519a5c755b`; 959 UTF-8 bytes.

````json
{
  "id": "S1-R-0042",
  "path": "docs/guides/permissions.md",
  "historical_git_blob": "4ece5d1d331da22ad5d67441e01f6ccef6717eb8",
  "historical_sha256": "3617f418e1f8e8c32f7c9c5eacdcfebc8f255a406ec2b227a86342a7b5a569e1",
  "current_git_blob": "3d312d98375308b16712ed2b0885e450451e7798",
  "consumers": [
    {
      "key": "s1.runtime.guides_intent.l1",
      "index": 11,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "TARGETED_STATIC_TEXT_COMPARISON",
  "note": "Permissions guide adds distinctions between exact and pattern approvals, retry for unavailable saved permissions, effective Session rules and pending approval reevaluation, and MCP authority-bound identifiers. The longest changed prose is retained as a targeted reading.",
  "remaining": "Inspect complete remaining text and corresponding rule/identity implementation and defensive tests; no approval outcome inferred.",
  "semantic_admission": "PENDING"
}
````

## NOTE-26 — S1-R-0042 closure_note

Source: `docs/atlas-genesis-requalification/s1-static-comparison-followup-70.json` Git blob `7934dae60000cb119a36068659d41bda0fe677fd`, `/entries/2`; file SHA256 `41f0f9eed4d1ea9bde925de61b90ef32d08df5812dc19084720f377f07751cb7`; exact recorded entry value

SHA256 `530f950f608e2693d9dd5204f3246c16ca0f07770ab974c1e90589927c2c60fa`; 1341 UTF-8 bytes.

````json
{
  "id": "S1-R-0042",
  "path": "docs/guides/permissions.md",
  "previous_note": {
    "batch": 68,
    "git_blob_sha": "b9a67c7226551e1171c501eeaf82ca4d7c5d7942",
    "scope": "TARGETED_STATIC_TEXT_COMPARISON"
  },
  "historical_git_blob": "4ece5d1d331da22ad5d67441e01f6ccef6717eb8",
  "historical_sha256": "3617f418e1f8e8c32f7c9c5eacdcfebc8f255a406ec2b227a86342a7b5a569e1",
  "current_git_blob": "3d312d98375308b16712ed2b0885e450451e7798",
  "consumers": [
    {
      "key": "s1.runtime.guides_intent.l1",
      "index": 11,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "comparison": {
    "method": "FULL_LCS_CHANGED_LINES_INSPECTED",
    "old_split_lines": 35,
    "current_split_lines": 52,
    "changed_line_operations": 21
  },
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "completion": "All changed approval guidance was read, including the previously truncated pattern/legacy compatibility paragraph. The text distinguishes effective rule reevaluation before pending approval, already-started work, and authority-bound MCP identities; do not generalize the pending decision contract to revocation of running work.",
  "remaining": "Inspect complete remaining text and corresponding rule/identity implementation and defensive tests; no approval outcome inferred.",
  "semantic_admission": "PENDING"
}
````

## NOTE-27 — S1-R-0044 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/15`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `866b0f2331576683c4655ea1c949073fbb6a44ce2d064271ac03bda5ba7fc084`; 961 UTF-8 bytes.

````json
{
  "id": "S1-R-0044",
  "path": "docs/guides/tools.md",
  "historical_git_blob": "a0999eb640a65a12991e92c5cea72fd81624abd1",
  "historical_sha256": "33c754989ff8a9a492274a8dd511661d657ce3b7019f63227983c8d4d9621b15",
  "current_git_blob": "da76296044c8a10ae88481a90be9133ce20f44e0",
  "consumers": [
    {
      "key": "s1.runtime.guides_intent.l1",
      "index": 13,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "TARGETED_STATIC_TEXT_COMPARISON",
  "note": "Tools guide expands Read into structural selections, explicit comparisons, format-aware ranges, source continuations, retained replay and coverage inspection. It also revises defensive webfetch guidance. Selected tables and sections inspected.",
  "remaining": "Reconcile remaining prose with Read acquisition/reference/format and webfetch implementations and controlled regression evidence; no live network or file operation.",
  "semantic_admission": "PENDING"
}
````

## NOTE-28 — S1-R-0044 closure_note

Source: `docs/atlas-genesis-requalification/s1-static-comparison-followup-71.json` Git blob `219be26cd2d8bda340c045d8866fa3a2b2d3a615`, `/entries/15`; file SHA256 `f53be42ecae7d594e27a3ca3f23545c86baa3e87ebb47e67aefb1c540ec4d183`; exact recorded entry value

SHA256 `21c561eb00713cbf16bc1cd312fd3714bd82e81728cc64f257ec698a66ba8f1b`; 1498 UTF-8 bytes.

````json
{
  "id": "S1-R-0044",
  "path": "docs/guides/tools.md",
  "previous_note": {
    "batch": 68,
    "git_blob_sha": "b9a67c7226551e1171c501eeaf82ca4d7c5d7942",
    "scope": "TARGETED_STATIC_TEXT_COMPARISON"
  },
  "historical_git_blob": "a0999eb640a65a12991e92c5cea72fd81624abd1",
  "historical_sha256": "33c754989ff8a9a492274a8dd511661d657ce3b7019f63227983c8d4d9621b15",
  "current_git_blob": "da76296044c8a10ae88481a90be9133ce20f44e0",
  "consumers": [
    {
      "key": "s1.runtime.guides_intent.l1",
      "index": 13,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "comparison": {
    "method": "FULL_LCS_CHANGED_LINES_INSPECTED",
    "old_split_lines": 79,
    "current_split_lines": 160,
    "changed_line_operations": 107
  },
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "completion": "All changed tools-guide lines read: revised tool table, output and overwrite guard guidance, defensive redirect limitations, selection/baseline/format contracts, reference transfer and bounded retention, acquisition and final delivery distinctions, inspection and toolkit readiness. Preserve explicit limits, especially that neither read receipts nor retained references establish later context presence. No network or source-read behavior was executed.",
  "remaining": "Reconcile remaining prose with Read acquisition/reference/format and webfetch implementations and controlled regression evidence; no live network or file operation.",
  "semantic_admission": "PENDING"
}
````

## NOTE-29 — S1-R-0045 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/16`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `eb96b7719f502c750606b37a87200d924b9af20af91b9d9c152d43f0ea7ad22c`; 1035 UTF-8 bytes.

````json
{
  "id": "S1-R-0045",
  "path": "docs/specs/database/integrity-followups.md",
  "historical_git_blob": "23e4f2a883b42894f8cd2cfa929377acc246df16",
  "historical_sha256": "de59e7ad05a9a323631de4ddfb8cd49125c2f4bbd0362aeb886f21d85389358b",
  "current_git_blob": "0462ce88fd838b62371701c35503ea12031d9320",
  "consumers": [
    {
      "key": "s1.runtime.maintenance_intent.l1",
      "index": 11,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "Only a historical-path advisory was added. References to the removed packages/orchestra monolith retain historical scope; the architecture source-path map is the navigation entrypoint for current code. No substantive original claim or acceptance receipt changed in the file.",
  "remaining": "Keep original citations immutable and historical. Verify any current successor separately; the advisory neither relocates a specific source identity nor qualifies current behavior.",
  "semantic_admission": "PENDING"
}
````

## NOTE-30 — S1-R-0053 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/19`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `602582a1a83c25c6d4220830791493689b07075ddb19341a1ab6589139b0406d`; 1036 UTF-8 bytes.

````json
{
  "id": "S1-R-0053",
  "path": "docs/specs/storage/effect-sqlite-package.md",
  "historical_git_blob": "782350ef3e0889351d99ec7ed740ee696aaa6476",
  "historical_sha256": "9be39cae858e02d9c489a21b81df511aa8e13a32138a83ef0be3aab71911b00f",
  "current_git_blob": "5125a1f768699ee225c8ee5f5ae38d13cb4d4ae6",
  "consumers": [
    {
      "key": "s1.runtime.maintenance_intent.l1",
      "index": 12,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "Only a historical-path advisory was added. References to the removed packages/orchestra monolith retain historical scope; the architecture source-path map is the navigation entrypoint for current code. No substantive original claim or acceptance receipt changed in the file.",
  "remaining": "Keep original citations immutable and historical. Verify any current successor separately; the advisory neither relocates a specific source identity nor qualifies current behavior.",
  "semantic_admission": "PENDING"
}
````

## NOTE-31 — S1-R-0054 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/20`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `afa29ff6a88400f67c03d64a75a21ee448a03d82f18f07b171ba6fd0b940cd10`; 1034 UTF-8 bytes.

````json
{
  "id": "S1-R-0054",
  "path": "docs/specs/storage/remove-orchestra-db.md",
  "historical_git_blob": "85fdbfcf3d21d1d708be632dc4471fe145deadb5",
  "historical_sha256": "984679f16782781d728a4564a1df4863472aae7c2cef777b9416f8ed64f7e9a9",
  "current_git_blob": "aea91c7725a3b813c90713692d1d722cab06b4a1",
  "consumers": [
    {
      "key": "s1.runtime.maintenance_intent.l1",
      "index": 13,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "Only a historical-path advisory was added. References to the removed packages/orchestra monolith retain historical scope; the architecture source-path map is the navigation entrypoint for current code. No substantive original claim or acceptance receipt changed in the file.",
  "remaining": "Keep original citations immutable and historical. Verify any current successor separately; the advisory neither relocates a specific source identity nor qualifies current behavior.",
  "semantic_admission": "PENDING"
}
````

## NOTE-32 — S1-R-0338 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/21`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `dc7d963a1bf19671fab96c2d0074b062a6e45541507dff0f7d599869312adcc9`; 1082 UTF-8 bytes.

````json
{
  "id": "S1-R-0338",
  "path": "packages/codemode/README.md",
  "historical_git_blob": "d4b5f125c9364b18e6f63ee811422ac750bc9cbf",
  "historical_sha256": "b6f72abfb259c905bb00c68c587d17b78a3fbbf531bceb45cf7c961e90aaabe0",
  "current_git_blob": "cd942137cf06212e22e82626b390cdd866aaecd8",
  "consumers": [
    {
      "key": "s1.runtime.codemode.l1",
      "index": 2,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "Codemode README replaces the historical standalone/no-consumer assertion with an optional host-provided native regex executor and public NativeRegex surface. It documents finite execution requiring explicit isolated executor selection, scoped helper ownership and deadline limits, and explicitly disclaims general synchronous preemption or default memory/output caps.",
  "remaining": "Check host composition and actual native executor/interpreter tests. Do not interpret dependency presence or a timeout declaration as comprehensive containment.",
  "semantic_admission": "PENDING"
}
````

## NOTE-33 — S1-R-0340 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/22`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `ddb18ffcda6896332f72c8ac22f842c853c2472a36bf1c916dc78a4a704d4e0f`; 1011 UTF-8 bytes.

````json
{
  "id": "S1-R-0340",
  "path": "packages/codemode/codemode.md",
  "historical_git_blob": "081623ed8e51efecd16883bb9270179b0ed2a28c",
  "historical_sha256": "db217237afe0277d1153c60534baaba5b099a8a3d0ddd5436161694e2e1a4340",
  "current_git_blob": "e2f478a70919bf094fcc41442ad77414edcf82c1",
  "consumers": [
    {
      "key": "s1.runtime.codemode.l1",
      "index": 4,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "Only a historical-path advisory was added. References to the removed packages/orchestra monolith retain historical scope; the architecture source-path map is the navigation entrypoint for current code. No substantive original claim or acceptance receipt changed in the file.",
  "remaining": "Keep original citations immutable and historical. Verify any current successor separately; the advisory neither relocates a specific source identity nor qualifies current behavior.",
  "semantic_admission": "PENDING"
}
````

## NOTE-34 — S1-R-0343 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/23`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `d06d128fd37e281e1c0afa91553f5decad38bc5fd300ef34b3833081750155e8`; 728 UTF-8 bytes.

````json
{
  "id": "S1-R-0343",
  "path": "packages/codemode/src/index.ts",
  "historical_git_blob": "92019825004b5455fe4ccdd8f168cb2051d70a57",
  "historical_sha256": "f43389879a95b48396bd46ee10b8d42cdd410216458e05e43ec1f522e8d4cbda",
  "current_git_blob": "408c5e4a4ad0d463cc9a78ae363bc230f438b067",
  "consumers": [
    {
      "key": "s1.runtime.codemode.l1",
      "index": 7,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "Codemode public entrypoint adds NativeRegex namespace export.",
  "remaining": "Verify exported protocol and actual consumer/compilation evidence; export alone does not enable the executor.",
  "semantic_admission": "PENDING"
}
````

## NOTE-35 — S1-R-0345 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/24`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `ae797b16941c0ec92ec7c9af55cb0328d919b3338121409ffe3ee199a25f9c99`; 1037 UTF-8 bytes.

````json
{
  "id": "S1-R-0345",
  "path": "packages/codemode/src/interpreter/runtime.ts",
  "historical_git_blob": "093f577765100e95597919986f606010fd82066e",
  "historical_sha256": "7ee1e5c5b9c096b7d6b77e5ee7d3f9604d48e4964a33e40345a48746d08eb053",
  "current_git_blob": "371e84f01f7ff3410b77318fd4261ff71052e355",
  "consumers": [
    {
      "key": "s1.runtime.codemode.l1",
      "index": 9,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "TARGETED_STATIC_TEXT_COMPARISON",
  "note": "Interpreter runtime has extensive changes involving finite-execution parsing, native regex driver integration, explicit operation state/results and deadline/guard composition. Selected imports, constructors, operation and execution setup changes inspected; line-set differences are not a full semantic comparison.",
  "remaining": "Review complete structural changes and delegated native driver, parser, value and deadline fixtures; no claim of general preemption or sandbox security.",
  "semantic_admission": "PENDING"
}
````

## NOTE-36 — S1-R-0345 closure_note

Source: `docs/atlas-genesis-requalification/s1-static-comparison-followup-72.json` Git blob `823421461ea31a0bc8ce6f42c11d64a0f7c8933b`, `/entries/4`; file SHA256 `01536cba3bdf5d9d0054af83a2a2ef6eb5cc7240b838b4c3a3b0d8a693451592`; exact recorded entry value

SHA256 `b048fe5b92d12d054a24d533022a38b923cc5b2ca851029a21c015b7b66140b7`; 1857 UTF-8 bytes.

````json
{
  "id": "S1-R-0345",
  "path": "packages/codemode/src/interpreter/runtime.ts",
  "previous_note": {
    "batch": 68,
    "git_blob_sha": "b9a67c7226551e1171c501eeaf82ca4d7c5d7942",
    "scope": "TARGETED_STATIC_TEXT_COMPARISON"
  },
  "historical_git_blob": "093f577765100e95597919986f606010fd82066e",
  "historical_sha256": "7ee1e5c5b9c096b7d6b77e5ee7d3f9604d48e4964a33e40345a48746d08eb053",
  "current_git_blob": "371e84f01f7ff3410b77318fd4261ff71052e355",
  "consumers": [
    {
      "key": "s1.runtime.codemode.l1",
      "index": 9,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "comparison": {
    "method": "FULL_LCS_CHANGED_LINES_INSPECTED",
    "old_split_lines": 3466,
    "current_split_lines": 3385,
    "changed_line_operations": 491,
    "inspected_ranges": [
      [
        0,
        190
      ],
      [
        190,
        350
      ],
      [
        350,
        491
      ]
    ]
  },
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "completion": "All 491 changed-line operations inspected in contiguous ranges without line-set approximation. Changes include finite-execution parsing, extraction of ordinary string-method implementation, native regex driver and reply/state integration, regex construction and string/replace dispatch, value property access, deadline and tool-guard composition, cancellation/error and output-bound settlement. Former inline method implementation is no longer in this file. Delegated string methods, native parser/driver, isolation, deadline enforcement and test evidence require separate review. No code executed or general sandbox/preemption assurance inferred.",
  "remaining": "Review complete structural changes and delegated native driver, parser, value and deadline fixtures; no claim of general preemption or sandbox security.",
  "semantic_admission": "PENDING"
}
````

## NOTE-37 — S1-R-0359 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/25`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `bb607ef1cd3696453d5b0a03ed14d115af2381ae2a8070d14f1a2f833aec5c16`; 850 UTF-8 bytes.

````json
{
  "id": "S1-R-0359",
  "path": "packages/codemode/src/stdlib/regexp.ts",
  "historical_git_blob": "eac123bc16c981317f508815b63922a213c16076",
  "historical_sha256": "831df9cbf7b6ad3814a99cfaefbc520ba611b9883b6276077aa769383c94fde4",
  "current_git_blob": "65a65a78ba17a2bbca77e1eefae7c927d6426542",
  "consumers": [
    {
      "key": "s1.runtime.codemode.l1",
      "index": 18,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "Regex stdlib accesses native RegExp through the SandboxRegExp.native() method rather than its former regex property in conversion, test and exec branches.",
  "remaining": "Compare value-state implementation and regex operation tests; this accessor change alone does not establish equivalent execution.",
  "semantic_admission": "PENDING"
}
````

## NOTE-38 — S1-R-0362 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-68.json` Git blob `b9a67c7226551e1171c501eeaf82ca4d7c5d7942`, `/entries/26`; file SHA256 `6bfc6e5b9ce1af1ad2c329add8b98353f285f4c62c99c4d4a894a9365cff3792`; exact recorded entry value

SHA256 `5e90c148c9335d08fb12eb55b8305aa43830ee66e7f81380e72fd7eac744edff`; 805 UTF-8 bytes.

````json
{
  "id": "S1-R-0362",
  "path": "packages/codemode/src/stdlib/value.ts",
  "historical_git_blob": "ab40dc07ddb5f41a8ad944e06c0ce34234e8b453",
  "historical_sha256": "ab7399b36f12f51f437c81af56e4809ad4cf12cb1bf85563d882c4c248a0fccc",
  "current_git_blob": "512f279c82785384a26450016528d5ff3b5b50e5",
  "consumers": [
    {
      "key": "s1.runtime.codemode.l1",
      "index": 21,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "note": "Value formatting now renders SandboxRegExp directly from its source and flags fields instead of accessing the former underlying regex property.",
  "remaining": "Verify value-state and rendering fixtures; no native operation or behavioral guarantee inferred.",
  "semantic_admission": "PENDING"
}
````

## NOTE-39 — S1-R-0367 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-69.json` Git blob `dcae7b097fa204dfed8f10a4242eb5ac51a33c87`, `/entries/0`; file SHA256 `8e235f9694e04f106435be36b9bb5546b27604a8ae61702bc921a4db6483b8ba`; exact recorded entry value

SHA256 `31526e4bbed7b5cfb1e5ab3ea95c25b05f3846837d7df2b6da6f2eb73e6f8444`; 996 UTF-8 bytes.

````json
{
  "id": "S1-R-0367",
  "path": "packages/codemode/src/values.ts",
  "historical_git_blob": "4ca305d815ebf5cce00f396e79e657a88fcb26a0",
  "historical_sha256": "61069ee6cec59ded1c14f1214d243e91fd59cd27ab78d3851ca2112aade745a9",
  "current_git_blob": "f3c309caf50152bfb6cd81c69474b41ad8954c3d",
  "consumers": [
    {
      "key": "s1.runtime.codemode.l1",
      "index": 26,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "TARGETED_STATIC_TEXT_COMPARISON",
  "note": "SandboxRegExp now distinguishes metadata state from the native RegExp object, exposes state-based construction and explicit native access, and checks that state updates preserve pattern/flags identity. Current implementation and selected delta lines were inspected.",
  "remaining": "Compare all changed historical fields and delegated interpreter/driver behavior, particularly finite versus untimed execution. No isolation or deadline guarantee inferred.",
  "semantic_admission": "PENDING"
}
````

## NOTE-40 — S1-R-0367 closure_note

Source: `docs/atlas-genesis-requalification/s1-static-comparison-followup-70.json` Git blob `7934dae60000cb119a36068659d41bda0fe677fd`, `/entries/4`; file SHA256 `41f0f9eed4d1ea9bde925de61b90ef32d08df5812dc19084720f377f07751cb7`; exact recorded entry value

SHA256 `8e1398dd96f22bd79a15369a2a46979b5bf54bd95f599e1a8323365c9425bc0e`; 1359 UTF-8 bytes.

````json
{
  "id": "S1-R-0367",
  "path": "packages/codemode/src/values.ts",
  "previous_note": {
    "batch": 69,
    "git_blob_sha": "dcae7b097fa204dfed8f10a4242eb5ac51a33c87",
    "scope": "TARGETED_STATIC_TEXT_COMPARISON"
  },
  "historical_git_blob": "4ca305d815ebf5cce00f396e79e657a88fcb26a0",
  "historical_sha256": "61069ee6cec59ded1c14f1214d243e91fd59cd27ab78d3851ca2112aade745a9",
  "current_git_blob": "f3c309caf50152bfb6cd81c69474b41ad8954c3d",
  "consumers": [
    {
      "key": "s1.runtime.codemode.l1",
      "index": 26,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "comparison": {
    "method": "FULL_LCS_CHANGED_LINES_INSPECTED",
    "old_split_lines": 50,
    "current_split_lines": 102,
    "changed_line_operations": 58
  },
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "completion": "Read all changes to SandboxRegExp representation, including the compatibility getter, metadata-only construction, explicit untimed native access, state updates, lastIndex and flag reads. Other value classes are unchanged. Finite interpreter call-site discipline still requires independent verification.",
  "remaining": "Compare all changed historical fields and delegated interpreter/driver behavior, particularly finite versus untimed execution. No isolation or deadline guarantee inferred.",
  "semantic_admission": "PENDING"
}
````

## NOTE-41 — S1-R-1450 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-80.json` Git blob `4cae568a3fce420bee863f02e9648d35acf65ff1`, `/entries/14`; file SHA256 `3dc9a1f4d8e1423ed8c2300b6414321722df8845ef0229fab7303a2201370595`; exact recorded entry value

SHA256 `b67d78e4084b80aa7839245f27823b59b58fa26965d9ea78c8bf6db496cc866b`; 1241 UTF-8 bytes.

````json
{
  "id": "S1-R-1450",
  "path": "packages/llm/README.md",
  "historical_git_blob": "e2802692a2f1f079a4157ae8eee301a68e29e5e1",
  "historical_sha256": "148618e2abd7655c2baf25fa2157d6ea6792be1dbc27222eb97549e5e57cdc16",
  "current_git_blob": "a3ccf1f4a07fac6d567bcd35e131e590987b984a",
  "consumers": [
    {
      "key": "s1.runtime.llm_turns.l1",
      "index": 3,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "comparison": {
    "method": "exact full-text line LCS; all unmatched lines inspected",
    "historical_line_slots": 63,
    "current_line_slots": 96,
    "removed_line_operations": 0,
    "added_line_operations": 33,
    "git_blob_pair_matched": true
  },
  "note": "LLM README adds terminal stream completion, bounded WebSocket receive buffering, request admission and fairness, retry-delay policy and request metric semantics. These are documented contracts, not deployed behavior or benchmark results.",
  "remaining": "Verify delegated implementation, actual contract conformance or applicable runtime/test evidence before body claim admission; documentation and static source do not establish deployed behavior.",
  "semantic_admission": "PENDING"
}
````

## NOTE-42 — S1-R-1452 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-80.json` Git blob `4cae568a3fce420bee863f02e9648d35acf65ff1`, `/entries/15`; file SHA256 `3dc9a1f4d8e1423ed8c2300b6414321722df8845ef0229fab7303a2201370595`; exact recorded entry value

SHA256 `5cc0951bec983812a0d4c8fce2430b26fc7a602aff41a0e9af836b9e3b7f3e15`; 1154 UTF-8 bytes.

````json
{
  "id": "S1-R-1452",
  "path": "packages/llm/example/call-sites.md",
  "historical_git_blob": "a63a13f98679dfee882640876b700397e09f8c4f",
  "historical_sha256": "a50169cb3c92bf667e98dabb0c30cd3728dac8f8191dc1f1368c930c035e67b8",
  "current_git_blob": "6bb3dee055db97bbc6136abbdd5f8ec04cb94d43",
  "consumers": [
    {
      "key": "s1.runtime.llm_turns.l1",
      "index": 5,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "comparison": {
    "method": "exact full-text line LCS; all unmatched lines inspected",
    "historical_line_slots": 592,
    "current_line_slots": 594,
    "removed_line_operations": 0,
    "added_line_operations": 2,
    "git_blob_pair_matched": true
  },
  "note": "LLM call-site guide adds historical-path advisory for removed monolith paths; old line references are not current implementation anchors.",
  "remaining": "Verify delegated implementation, actual contract conformance or applicable runtime/test evidence before body claim admission; documentation and static source do not establish deployed behavior.",
  "semantic_admission": "PENDING"
}
````

## NOTE-43 — S1-R-1461 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-80.json` Git blob `4cae568a3fce420bee863f02e9648d35acf65ff1`, `/entries/16`; file SHA256 `3dc9a1f4d8e1423ed8c2300b6414321722df8845ef0229fab7303a2201370595`; exact recorded entry value

SHA256 `4fe71757d801b13b95b81694df2205ad5c32626dfed0f4df5fcedfb2e1ffe417`; 1242 UTF-8 bytes.

````json
{
  "id": "S1-R-1461",
  "path": "packages/llm/src/protocols/bedrock-converse.ts",
  "historical_git_blob": "c447a1a39d346a39dd29eab59e2f3413ab9f8850",
  "historical_sha256": "cecbf39d8ec9a0d0837a9eb8e1f9a9966d16fc2c3d284c9e82806f8f0a5989df",
  "current_git_blob": "bb9ab93d46420c45d3c4967913ebbf40b5ec43aa",
  "consumers": [
    {
      "key": "s1.runtime.llm_providers.l1",
      "index": 4,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "comparison": {
    "method": "exact full-text line LCS; all unmatched lines inspected",
    "historical_line_slots": 675,
    "current_line_slots": 695,
    "removed_line_operations": 15,
    "added_line_operations": 35,
    "git_blob_pair_matched": true
  },
  "note": "Bedrock Converse parser distinguishes usage-only metadata from terminal message reason, adds explicit timeout/access/resource/unrecognized provider error mapping and emits finish only with a recorded reason.",
  "remaining": "Verify delegated implementation, actual contract conformance or applicable runtime/test evidence before body claim admission; documentation and static source do not establish deployed behavior.",
  "semantic_admission": "PENDING"
}
````

## NOTE-44 — S1-R-1462 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-80.json` Git blob `4cae568a3fce420bee863f02e9648d35acf65ff1`, `/entries/17`; file SHA256 `3dc9a1f4d8e1423ed8c2300b6414321722df8845ef0229fab7303a2201370595`; exact recorded entry value

SHA256 `e95171b150ba3873e1453cb68d1d397f7f35883cc26c4e871c5351fb8add52b2`; 1177 UTF-8 bytes.

````json
{
  "id": "S1-R-1462",
  "path": "packages/llm/src/protocols/bedrock-event-stream.ts",
  "historical_git_blob": "d07d7de475993df317e4018b235b094ac9ec25d4",
  "historical_sha256": "a5f10a507f7ffd7c0c0382ef7a772aaf2b5037791d31bcef1d775d3f28be45a8",
  "current_git_blob": "6fc770a4abda031e9abf76125b181b61c17e3171",
  "consumers": [
    {
      "key": "s1.runtime.llm_providers.l1",
      "index": 5,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "comparison": {
    "method": "exact full-text line LCS; all unmatched lines inspected",
    "historical_line_slots": 88,
    "current_line_slots": 109,
    "removed_line_operations": 0,
    "added_line_operations": 21,
    "git_blob_pair_matched": true
  },
  "note": "Bedrock event-stream decoder maps unknown exception-type frames to explicit unrecognized exception events while retaining known event types.",
  "remaining": "Verify delegated implementation, actual contract conformance or applicable runtime/test evidence before body claim admission; documentation and static source do not establish deployed behavior.",
  "semantic_admission": "PENDING"
}
````

## NOTE-45 — S1-R-1463 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-80.json` Git blob `4cae568a3fce420bee863f02e9648d35acf65ff1`, `/entries/18`; file SHA256 `3dc9a1f4d8e1423ed8c2300b6414321722df8845ef0229fab7303a2201370595`; exact recorded entry value

SHA256 `c7f528ea2ca411be4588716082c105310c4b89c83512164db1b8cd1c464f2078`; 1161 UTF-8 bytes.

````json
{
  "id": "S1-R-1463",
  "path": "packages/llm/src/protocols/gemini.ts",
  "historical_git_blob": "c4bb9476a49dd6f53d98f323063cb67794b45f16",
  "historical_sha256": "4e68b8c697969cdfdcd8324fd395e8af30fb0f09797fad1453d97c3efee5b610",
  "current_git_blob": "115d88729b7c2cd39715e751f540a9009c66e023",
  "consumers": [
    {
      "key": "s1.runtime.llm_providers.l1",
      "index": 6,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "comparison": {
    "method": "exact full-text line LCS; all unmatched lines inspected",
    "historical_line_slots": 513,
    "current_line_slots": 526,
    "removed_line_operations": 1,
    "added_line_operations": 14,
    "git_blob_pair_matched": true
  },
  "note": "Gemini parser recognizes prompt-feedback block reason, records blocked state and maps otherwise unknown blocked finish to content-filter.",
  "remaining": "Verify delegated implementation, actual contract conformance or applicable runtime/test evidence before body claim admission; documentation and static source do not establish deployed behavior.",
  "semantic_admission": "PENDING"
}
````

## NOTE-46 — S1-R-1467 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-80.json` Git blob `4cae568a3fce420bee863f02e9648d35acf65ff1`, `/entries/19`; file SHA256 `3dc9a1f4d8e1423ed8c2300b6414321722df8845ef0229fab7303a2201370595`; exact recorded entry value

SHA256 `ff043c6fb13467a1e935dfdc0833ad3e3c8c1f87c3554657c84e2d1ce2550f2e`; 1194 UTF-8 bytes.

````json
{
  "id": "S1-R-1467",
  "path": "packages/llm/src/protocols/openai-responses.ts",
  "historical_git_blob": "7281d1ba2fe664db26a0ff5fbf2cb0eb99aca503",
  "historical_sha256": "3f097c0228e1d579c602569292b443459dc802bc8b9f10387e66c0c67beda46e",
  "current_git_blob": "e694599a9bc043c0be8b96f9daa8d18f9126a9b9",
  "consumers": [
    {
      "key": "s1.runtime.llm_providers.l1",
      "index": 10,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "comparison": {
    "method": "exact full-text line LCS; all unmatched lines inspected",
    "historical_line_slots": 1016,
    "current_line_slots": 1020,
    "removed_line_operations": 2,
    "added_line_operations": 6,
    "git_blob_pair_matched": true
  },
  "note": "OpenAI Responses hosted-item result conversion treats failed or incomplete status as an error, including a status fallback when explicit error data is absent.",
  "remaining": "Verify delegated implementation, actual contract conformance or applicable runtime/test evidence before body claim admission; documentation and static source do not establish deployed behavior.",
  "semantic_admission": "PENDING"
}
````

## NOTE-47 — S1-R-1496 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-80.json` Git blob `4cae568a3fce420bee863f02e9648d35acf65ff1`, `/entries/20`; file SHA256 `3dc9a1f4d8e1423ed8c2300b6414321722df8845ef0229fab7303a2201370595`; exact recorded entry value

SHA256 `603240ae648b90004d3c5c25aee7ede5f86a06fe905ea60029db4fe4d4b97f51`; 1287 UTF-8 bytes.

````json
{
  "id": "S1-R-1496",
  "path": "packages/llm/src/route/client.ts",
  "historical_git_blob": "5f064512f9ff1b449137778440eb0fd6b86c8131",
  "historical_sha256": "d5dea2096bdab9ef55e1d9593d5eb5e05adf0c7c873b5cfc8671b73b322e37c1",
  "current_git_blob": "e6eb2b6f4ee00d1989b56683f862b19532d6f60d",
  "consumers": [
    {
      "key": "s1.runtime.llm_turns.l1",
      "index": 15,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "comparison": {
    "method": "exact full-text line LCS; all unmatched lines inspected",
    "historical_line_slots": 437,
    "current_line_slots": 462,
    "removed_line_operations": 9,
    "added_line_operations": 34,
    "git_blob_pair_matched": true
  },
  "note": "LLM client wraps parsed streams in per-consumption terminal tracking, rejects full streams ending without finish/provider-error, preserves interruption-only causes and emits provider error metrics. Client runtime obtains shared admission service or constructs a default.",
  "remaining": "Verify delegated implementation, actual contract conformance or applicable runtime/test evidence before body claim admission; documentation and static source do not establish deployed behavior.",
  "semantic_admission": "PENDING"
}
````

## NOTE-48 — S1-R-1500 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-80.json` Git blob `4cae568a3fce420bee863f02e9648d35acf65ff1`, `/entries/21`; file SHA256 `3dc9a1f4d8e1423ed8c2300b6414321722df8845ef0229fab7303a2201370595`; exact recorded entry value

SHA256 `c14303d47ca164f4d3c3d14274f38b20b56a5f3466b20963a2cc3ff214920edd`; 1057 UTF-8 bytes.

````json
{
  "id": "S1-R-1500",
  "path": "packages/llm/src/route/index.ts",
  "historical_git_blob": "48f4b7bc33929c464d37e87425bfe0ffb18a9b71",
  "historical_sha256": "ffe5b726c5188cda1655ab4bad7b1dc185d2df791681173bd438d0adc1f95b46",
  "current_git_blob": "d269f87ff7507080301ce2cad2887eb976a99fd6",
  "consumers": [
    {
      "key": "s1.runtime.llm_turns.l1",
      "index": 19,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "comparison": {
    "method": "exact full-text line LCS; all unmatched lines inspected",
    "historical_line_slots": 26,
    "current_line_slots": 27,
    "removed_line_operations": 0,
    "added_line_operations": 1,
    "git_blob_pair_matched": true
  },
  "note": "Route public index exports RequestAdmission.",
  "remaining": "Verify delegated implementation, actual contract conformance or applicable runtime/test evidence before body claim admission; documentation and static source do not establish deployed behavior.",
  "semantic_admission": "PENDING"
}
````

## NOTE-49 — S1-R-1503 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-80.json` Git blob `4cae568a3fce420bee863f02e9648d35acf65ff1`, `/entries/22`; file SHA256 `3dc9a1f4d8e1423ed8c2300b6414321722df8845ef0229fab7303a2201370595`; exact recorded entry value

SHA256 `9ce1a1ea24a47c68eede57c4b7097e24c4d2cbcfca7985706084b025066197df`; 1092 UTF-8 bytes.

````json
{
  "id": "S1-R-1503",
  "path": "packages/llm/src/route/transport/index.ts",
  "historical_git_blob": "fde9d6c4154aaff56c7f908d153f03a0a5a7617a",
  "historical_sha256": "037451e37c0cf36a5be4b030370c9a3e749c98cf9f5b3e43f34ffc491c4e75b4",
  "current_git_blob": "e405b20aa93d5bf201cc530eaf2eb0cab98d62ff",
  "consumers": [
    {
      "key": "s1.runtime.llm_turns.l1",
      "index": 22,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "comparison": {
    "method": "exact full-text line LCS; all unmatched lines inspected",
    "historical_line_slots": 34,
    "current_line_slots": 36,
    "removed_line_operations": 0,
    "added_line_operations": 2,
    "git_blob_pair_matched": true
  },
  "note": "Transport context interface adds optional RequestAdmission interface.",
  "remaining": "Verify delegated implementation, actual contract conformance or applicable runtime/test evidence before body claim admission; documentation and static source do not establish deployed behavior.",
  "semantic_admission": "PENDING"
}
````

## NOTE-50 — S1-R-1510 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-80.json` Git blob `4cae568a3fce420bee863f02e9648d35acf65ff1`, `/entries/23`; file SHA256 `3dc9a1f4d8e1423ed8c2300b6414321722df8845ef0229fab7303a2201370595`; exact recorded entry value

SHA256 `11fa5bd851534eb48e186776a58eda61ee9e3e4aaf706c6c686d1ab154010a95`; 1241 UTF-8 bytes.

````json
{
  "id": "S1-R-1510",
  "path": "packages/llm/src/schema/options.ts",
  "historical_git_blob": "fd4f8891921ca458ff6ffe9602e15f1732e6547a",
  "historical_sha256": "e0d71751715d707c735e927be0e1f30488fbd98ed3630675acc16fd531b1b867",
  "current_git_blob": "5f22f56dd7fd58d0b78d578f9b743b430178444d",
  "consumers": [
    {
      "key": "s1.runtime.llm_turns.l1",
      "index": 29,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "comparison": {
    "method": "exact full-text line LCS; all unmatched lines inspected",
    "historical_line_slots": 279,
    "current_line_slots": 261,
    "removed_line_operations": 21,
    "added_line_operations": 3,
    "git_blob_pair_matched": true
  },
  "note": "LLM options module replaces local GenerationOptions and ProviderOptions declarations with imports/re-exports from shared schema. The local declarations are removed; shared schema equivalence remains a delegated comparison.",
  "remaining": "Verify delegated implementation, actual contract conformance or applicable runtime/test evidence before body claim admission; documentation and static source do not establish deployed behavior.",
  "semantic_admission": "PENDING"
}
````

## NOTE-51 — S1-R-1520 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-80.json` Git blob `4cae568a3fce420bee863f02e9648d35acf65ff1`, `/entries/24`; file SHA256 `3dc9a1f4d8e1423ed8c2300b6414321722df8845ef0229fab7303a2201370595`; exact recorded entry value

SHA256 `13d33b4ffa0a71059627e1471b279233bce024a83616a95e2cc88effa5205b9c`; 1146 UTF-8 bytes.

````json
{
  "id": "S1-R-1520",
  "path": "packages/llm/test/executor.test.ts",
  "historical_git_blob": "811f7a9ffe7b606a4f42fb34175d7f35325f8525",
  "historical_sha256": "bdfd2c5d775f7c4663ae4b146a759842f13b1f245e4619160e5128fd759b2e09",
  "current_git_blob": "2083b2f1c3bdc9224e8ef053916c91ad1a8c28ef",
  "consumers": [
    {
      "key": "s1.runtime.llm_recording.l1",
      "index": 10,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "comparison": {
    "method": "exact full-text line LCS; all unmatched lines inspected",
    "historical_line_slots": 459,
    "current_line_slots": 463,
    "removed_line_operations": 3,
    "added_line_operations": 7,
    "git_blob_pair_matched": true
  },
  "note": "Executor test extends Retry-After case beyond the exponential backoff cap and asserts no early request before the full delay.",
  "remaining": "Test/fixture source declaration, not execution evidence. Correlate exact baseline CI receipts, fixture dependencies, actual assertions and relevant coverage before admitting behavioral claims.",
  "semantic_admission": "PENDING"
}
````

## NOTE-52 — S1-R-1546 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-80.json` Git blob `4cae568a3fce420bee863f02e9648d35acf65ff1`, `/entries/25`; file SHA256 `3dc9a1f4d8e1423ed8c2300b6414321722df8845ef0229fab7303a2201370595`; exact recorded entry value

SHA256 `c615352755a03b5441d982982800323893f27e3a82a1c6380b78354f0a4c2390`; 1177 UTF-8 bytes.

````json
{
  "id": "S1-R-1546",
  "path": "packages/llm/test/provider/openai-chat.test.ts",
  "historical_git_blob": "2cc0429d2c9355b654ff2bd12571c89fd4c1cb0f",
  "historical_sha256": "95df860b550dd2b499a9d8f07ce5f5e2510805eb68f26a17deed534821ded29b",
  "current_git_blob": "00df58d4b72c9edf19d41257511b25f84ebb51b8",
  "consumers": [
    {
      "key": "s1.runtime.llm_recording.l1",
      "index": 36,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "comparison": {
    "method": "exact full-text line LCS; all unmatched lines inspected",
    "historical_line_slots": 675,
    "current_line_slots": 684,
    "removed_line_operations": 4,
    "added_line_operations": 13,
    "git_blob_pair_matched": true
  },
  "note": "OpenAI chat test now captures streamed events before terminal failure and independently asserts both stream and generate reject missing finish.",
  "remaining": "Test/fixture source declaration, not execution evidence. Correlate exact baseline CI receipts, fixture dependencies, actual assertions and relevant coverage before admitting behavioral claims.",
  "semantic_admission": "PENDING"
}
````

## NOTE-53 — S1-R-1571 base_note

Source: `docs/atlas-genesis-requalification/s1-shared-source-delta-notes-80.json` Git blob `4cae568a3fce420bee863f02e9648d35acf65ff1`, `/entries/26`; file SHA256 `3dc9a1f4d8e1423ed8c2300b6414321722df8845ef0229fab7303a2201370595`; exact recorded entry value

SHA256 `881bb69a60c5123d35937a415dbebd5406f24ebccda9c9ffac7429db15fadecf`; 1138 UTF-8 bytes.

````json
{
  "id": "S1-R-1571",
  "path": "packages/plugin/src/tool.ts",
  "historical_git_blob": "cdf9a933f496db2a00907a4f388220715aec0097",
  "historical_sha256": "62423741f0e96fece2e8292e724774717c16f6cdc9ffbfcf1dd3a37d261a2c3c",
  "current_git_blob": "00591ce91d9cc4cce8c73f1f2e049b620f4f46b7",
  "consumers": [
    {
      "key": "s1.runtime.plugin.l1",
      "index": 7,
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38"
    }
  ],
  "scope": "COMPLETE_STATIC_TEXT_COMPARISON",
  "comparison": {
    "method": "exact full-text line LCS; all unmatched lines inspected",
    "historical_line_slots": 78,
    "current_line_slots": 80,
    "removed_line_operations": 0,
    "added_line_operations": 2,
    "git_blob_pair_matched": true
  },
  "note": "Plugin tool public entry exports sdkPackageMetadata from package-metadata.js; implementation and package resolution remain delegated.",
  "remaining": "Verify delegated implementation, actual contract conformance or applicable runtime/test evidence before body claim admission; documentation and static source do not establish deployed behavior.",
  "semantic_admission": "PENDING"
}
````

## AGENTS-H — AGENTS H

Source: Existing exact AGENTS evidence; 1cde2ff7a71bcf7aecb5d030917b577165135d38; not a new source capture

SHA256 `07acaefb95db4b07b4e76c4255f7d6e0ecc4c7466b46fbf6ec5e5cdf6cc01b4f`; 16501 UTF-8 bytes.

````markdown
- After changing the public Protocol or Server `HttpApi`, run `bun run generate` from `packages/client`. Do not edit `src/generated` or `src/generated-effect` directly.
- Keep runtime dependencies directed from Schema to Core and Protocol, then from Core and Protocol to Server. Client runtime code may depend on Schema and Protocol but never Core or Server; `sdk-next` composes Client, Core, and Server.
- The default branch in this repo is `dev`.
- Local `main` ref may not exist; use `dev` or `origin/dev` for diffs.

## Branch Names

Use a short branch name of at most three words, separated by hyphens. Do not use slashes or type prefixes such as `feat/` or `fix/`.

Examples: `session-recovery`, `fix-scroll-state`, `regenerate-sdk`.

## Agent Names

- Maestro's name is fixed. The app and other Sessions find and address the conductor by it, so config cannot rename it.
- Every other native seat is addressed by its stable id (for example `backend`); its display name is a user setting (`agent.<id>.name`). Code, tests, docs, commits and PR text refer to a seat by role or id, never by a default display name.
- The backend specialist's default display name lives only in `BACKEND_DEFAULT_LABEL` (`modules/maestro/coordination/src/roster.ts`). `modules/maestro/coordination/test/specialist-name-guard.test.ts` fails on any other occurrence in the repository.

## Commits and PR Titles

Use conventional commit-style messages and PR titles: `type(scope): summary`.

Valid types are `feat`, `fix`, `docs`, `chore`, `refactor`, and `test`. Scopes are optional; use the affected package or area when helpful, e.g. `core`, `orchestra`, `tui`, `app`, `desktop`, `sdk`, or `plugin`.

Examples: `fix(tui): simplify thinking toggle styling`, `docs: update contributing guide`, `chore(sdk): regenerate types`.

## Style Guide

### General Principles

- Keep things in one function unless composable or reusable
- Do not extract single-use helpers preemptively. Inline the logic at the call site unless the helper is reused, hides a genuinely complex boundary, or has a clear independent name that improves the caller.
- Avoid `try`/`catch` where possible
- Avoid using the `any` type
- Use Bun APIs when possible, like `Bun.file()`
- Rely on type inference when possible; avoid explicit type annotations or interfaces unless necessary for exports or clarity
- Prefer functional array methods (flatMap, filter, map) over for loops; use type guards on filter to maintain type inference downstream
- In `src/config`, follow the existing self-export pattern at the top of the file (for example `export * as ConfigAgent from "./agent"`) when adding a new config module.
- In Effect generators, bind services to named variables before calling methods. Do not use nested service yields such as `yield* (yield* Foo.Service).bar()`.

Reduce total variable count by inlining when a value is only used once.

```ts
// Good
const journal = await Bun.file(path.join(dir, "journal.json")).json()

// Bad
const journalPath = path.join(dir, "journal.json")
const journal = await Bun.file(journalPath).json()
```

### Destructuring

Avoid unnecessary destructuring. Use dot notation to preserve context.

```ts
// Good
obj.a
obj.b

// Bad
const { a, b } = obj
```

### Imports

- Never alias imports. Do not use `import { foo as bar } from "..."` or renamed imports like `resolve as pathResolve`.
- Never use star imports. Do not use `import * as Foo from "..."` or `import type * as Foo from "..."`.
- If a namespace-style value is needed, import the module's own exported namespace by name, for example `import { Project } from "@orchestra/core/project"`, then reference `Project.ID`.
- Prefer dynamic imports for heavy modules that are only needed in selected code paths, especially in startup-sensitive entrypoints. Destructure dynamic import bindings near the top of the narrowest scope that needs them so they read like normal imports. Avoid inline chains such as `await import("./module").then((mod) => mod.value())` or `(await import("./module")).value()`. Keep branch-specific imports inside the branch that needs them to preserve lazy loading.

### Variables

Prefer `const` over `let`. Use ternaries or early returns instead of reassignment.

```ts
// Good
const foo = condition ? 1 : 2

// Bad
let foo
if (condition) foo = 1
else foo = 2
```

### Control Flow

Avoid `else` statements. Prefer early returns.

```ts
// Good
function foo() {
  if (condition) return 1
  return 2
}

// Bad
function foo() {
  if (condition) return 1
  else return 2
}
```

### Complex Logic

When a function has several validation branches or supporting details, make the main function read as the happy path and move supporting details into small helpers below it.

```ts
// Good
export function loadThing(input: unknown) {
  const config = requireConfig(input)
  const metadata = readMetadata(input)
  return createThing({ config, metadata })
}

function requireConfig(input: unknown) {
  ...
}
```

- Keep helpers close to the code they support, below the main export when that improves readability.
- Do not over-abstract simple expressions into many single-use helpers; extract only when it names a real concept like `requireConfig` or `readMetadata`.
- Do not return `Effect` from helpers unless they actually perform effectful work. Synchronous parsing, validation, and option building should stay synchronous.
- Prefer Effect schema helpers such as `Schema.UnknownFromJsonString` and `Schema.decodeUnknownOption` over manual `JSON.parse` wrapped in `Effect.try` when parsing untrusted JSON strings.
- Add comments for non-obvious constraints and surprising behavior, not for obvious assignments or control flow.

### Schema Definitions (Drizzle)

Use snake_case for field names so column names don't need to be redefined as strings.

```ts
// Good
const table = sqliteTable("session", {
  id: text().primaryKey(),
  project_id: text().notNull(),
  created_at: integer().notNull(),
})

// Bad
const table = sqliteTable("session", {
  id: text("id").primaryKey(),
  projectID: text("project_id").notNull(),
  createdAt: integer("created_at").notNull(),
})
```

## What Ships and What Stays in the Repo

The release carries only what someone who installs and uses Orchestra needs. Material for people who change the code stays in the repository.

- Ships: compiled code, including seat prompts (`modules/maestro/coordination/src/seats/prompt/*.txt`); the skill trees a seat lists in `seat.skills` (`Seats.skillSource`, embedded at build time by `modules/maestro/coordination/src/seat-skills-module.ts`); Maestro playbooks (`modules/maestro/coordination/playbooks`), including the Orchestra guide under `maestro-orchestra`; the `extraResources` in `apps/desktop/electron-builder.config.ts`; the CLI package's `bin`.
- Repo-only: `.orchestra/skills/*` (maintenance, ownership and contributor usage skills, seen only when this repository is the open project), `docs/` (specs and guides), and this file.
- Knowledge an agent needs at runtime goes in its prompt or a shipped seat skill, never only in `.orchestra/skills`.
- Never add a maintenance or ownership skill to a seat's `skills`.
- `docs/guides` is written for users but is not published yet; a user-facing change still updates its guide.

## Testing

- Avoid mocks as much as possible, you shouldn't be using globalThis.\* at all unless it's the only option.
- Test actual implementation, do not duplicate logic into tests
- Tests run on GitHub Actions, never on this machine. From the repository root: `bun run test:ci <package> [test files...] [-t pattern] [--os linux|windows|both]`, for example `bun run test:ci maestro test/roster.test.ts`.
  - Named test files run exactly and in the order given. Any other argument, such as a directory, is a Bun substring filter that may match several files, which Bun runs in its own order.
  - It uploads a snapshot of your working tree to a temporary `ci-run-*` branch, waits for the `test-ci` workflow, prints the result and exits non-zero when tests fail. No commit is needed; untracked files that are not gitignored are included, so keep secrets out of the tree.
  - A run takes a few minutes: give the shell call a long timeout or run it in the background.
  - A Python package (a `requirements-dev.txt` and no `package.json`) runs pytest instead. In a package with both, such as `modules/relay`, naming only `.py` files runs pytest, for example `bun run test:ci relay tests/test_authoring.py`, and anything else runs `bun test`; `-t` becomes pytest's `-k`.
  - The omni positive control (`script/test-omni-control.ts`) prints one `omni positive control:` line per run, and `test:ci` fails a job without it or whose verdict is neither `pass` nor `not applicable`. Full lanes and whole-package `test:ci` runs expect every run to spawn through omni; a narrower `test:ci` run (`ORCHESTRA_OMNI_CONTROL=declared`, derived from the request) expects it only from tests that declared it. A test that must spawn through omni calls `expectSpawn(import.meta.path)` from `packages/core/test/fixture/omni-expect.ts` in its body, before it spawns; it then fails unless it made an omni spawn of its own. `packages/core/test/omni-expect-guard.test.ts` requires the call in test files that import omni's spawn surface. `test:ci` accepts only `1` or `strict` for `--env ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER`: `0` or a typo would run the tests on legacy with the control off. Legacy rollback runs only in test.yml's named lanes.
  - A local `bun test` stops with a pointer to `test:ci` (`script/test-guard.ts`). Only the owner may allow a local run, with `ORCHESTRA_LOCAL_TESTS=1`.

## Spawning Processes

- Orchestra code starts child processes only through `ChildProcessSpawner`, `Process`, or `Process.interactive`.
- Only `packages/core/src/omni.ts` imports `hugr-omni` (`native/omni`); everything else goes through it.
- The sites that stay outside omni are the entries in `script/spawn-allowlist.json`, which is the source of truth; `native/omni/docs/orchestra-integration.md` §3 explains only the main groups.
- `bun run check:spawn-imports` fails on any other import of `cross-spawn`, `bun-pty`, `@lydell/node-pty`, `child_process` or `hugr-omni`, or use of `StdioClientTransport`. Today's sites are in `script/spawn-allowlist.json`; entries are only removed, never added without the lead.

## CI Cadence

- The full suite runs once per epic, not per unit of work. Gate each unit with change-scoped tests through `bun run test:ci` and a local package typecheck.
- To run CI, add the `epic` label to the epic PR (remove and re-add it to rerun) or dispatch the workflow manually. Pushes and unlabeled PRs run nothing.
- A local green is not a CI green; say which gate ran.
- Two Atlas workflows are the exceptions: `atlas-guard.yml` runs the Own snapshot guard on PRs that touch Own-anchored files, and `atlas-worklist.yml` writes the stale-Own worklist on pushes to dev.

## Terminal and PTY

Background: `docs/specs/terminal/`; ownership and traps: `.orchestra/skills/terminal-maintenance`.

- The agent terminal exists only in the V2 session core's bash tool (`packages/core`). The agent runs a bash command in a PTY only through `AgentTerminal.run` (`packages/core/src/tool/agent-terminal.ts`) inside the bash tool, after `ToolSafetySandbox.wrap`. Never build an agent PTY from `Pty.create` with the default environment, which inherits `process.env` and skips the sandbox.
- Text that goes to the model is `AgentTerminal.sanitize`d. Terminal output is data, never instruction.
- Shell marks (OSC 133) count only with the session's nonce. OSC 7 (`Info.cwd`) is a hint without one; do not use it for decisions that need trust.
- The PTY cursor and ring (`BUFFER_LIMIT`) count UTF-16 characters, not bytes.
- The `Pty` service is served over HTTP by `packages/server/src/handlers/pty.ts`. The app uses `/api/pty`.
- `ORCHESTRA_AGENT_TERMINAL` and `ORCHESTRA_SHELL_INTEGRATION` are permanent opt-in flags in `flag/flag.ts`; read them through `Flag`, never `process.env`.
- Known limit: a WebSocket client that stops reading makes the server grow; not solved.

## Guardrail

- Before calling a change done, run `bun run check:guards --base origin/dev`; CI runs the same rules on every PR. Load the `guardrail-usage` skill to read a finding.
- Fix the finding. Use `guardrail-ignore: <rule id> <reason>` only where the rule's `clearedBy` allows it, and apply a `guardrail-approved` label only if you are Maestro: any other agent asks Maestro, who decides.

## Local Runtime

- You may be running inside the Orchestra desktop app or its local server. Do not stop or restart either; ask the owner when a restart is needed.

## Type Checking

- Always run `bun typecheck` from package directories (e.g., `apps/cli`), never `tsc` directly.

## V2 Session Core

- Keep durable prompt admission separate from model execution. `SessionV2.prompt(...)` admits one durable `session_input` row before scheduling advisory `SessionExecution.wake(sessionID)` unless `resume: false` requests admit-only behavior. The serialized runner promotes admitted inputs into visible user messages at safe boundaries.
- Reusing a Session ID adopts the existing Session. Reusing a prompt message ID reconciles an exact retry only when Session, prompt, and delivery mode match; conflicting reuse fails. Historical projected prompts lazily synthesize promoted inbox records during exact retry.
- Keep `SessionExecution` process-global and Session-ID based. Its local implementation owns the process-local Session coordinator and discovers placement through `SessionStore` plus `LocationServiceMap.get(session.location)` only when a drain starts; no layer should take a Session ID. V2 interruption targets the active process-local ownership chain for that Session; idle or missing interruption is a no-op.
- Keep `SessionRunner`, model resolution, tool registry, permissions, and filesystem Location-scoped. Omitted `Location.workspaceID` means implicit-local placement; explicit workspace identity remains reserved for future placement semantics.
- Preserve one explicit `llm.stream(request)` call per provider turn and reload projected history before durable continuation. Do not bridge through legacy `SessionPrompt.loop(...)` or delegate orchestration to an in-memory tool loop. The one exception is an agent whose `engine` names a registered `ExecutionHost` (today only `claude-code`): its single `ExecutionHost.stream(turn)` call is that provider turn, its internal tool calls persist as provider-executed events, Orchestra tools it invokes settle through the runner's `turn.execute`, and its `query()` always keeps the `claude_code` system prompt preset.
- Keep local Session drains process-local until clustering is implemented. `SessionRunCoordinator` joins explicit same-Session resumes, coalesces prompt wakeups, and allows different Sessions to run concurrently. Advisory wakes drain eligible durable inbox rows only; post-crash continuation recovery requires a separate explicit design before it may retry provider work. A drain has no durable identity or transcript boundary.
- Keep delivery vocabulary explicit. Prompts steer by default and promote at the next safe provider-turn boundary while the current drain requires continuation. An explicit `queue` input remains pending until the Session would otherwise become idle; promote one queued input at that boundary, then reevaluate continuation before promoting another. Promoting any new user input resets the selected agent's provider-turn allowance; a batch of steers resets it once.
- Keep EventV2 replay owner claims separate from clustered Session execution ownership.
- Keep the System Context algebra, registry, and built-ins in `packages/core/src/system-context`; keep Context Source producers with their observed domains, and keep Session History selection plus Context Epoch persistence Session-owned.

## Claude Code Host

- The Claude host refuses governed `maestro_*` tools until the session loads `maestro-run-governed` through `mcp__orchestra__skill`. The gate lives in `modules/engine-adapters/claude-code/src/v2/host.ts`; `maestro_arsenal_*` and `maestro_workflows` are excluded.
- The playbook name must stay in step across `packages/core/src/agent/prompt/maestro.txt`, the gate in `host.ts`, and the playbook at `modules/maestro/coordination/playbooks/maestro-run/governed/SKILL.md`. Change all three together.
- Maintenance details: `.orchestra/skills/claude-code-maintenance`.
````

## AGENTS-C — AGENTS C

Source: Existing exact AGENTS evidence; 96f273df8a5896e6aef0343b60d5a424ba5e2f66; not a new source capture

SHA256 `f87f3c732f8aafec8d02501a5f11f050c07d33d350890fb12f69d8b288b830f9`; 16583 UTF-8 bytes.

````markdown
- After changing the public Protocol or Server `HttpApi`, run `bun run generate` from `packages/client`. Do not edit `src/generated` or `src/generated-effect` directly.
- Keep runtime dependencies directed from Schema to Core and Protocol, then from Core and Protocol to Server. Client runtime code may depend on Schema and Protocol but never Core or Server; `sdk-next` composes Client, Core, and Server.
- The default branch in this repo is `dev`.
- Local `main` ref may not exist; use `dev` or `origin/dev` for diffs.

## Branch Names

Use a short branch name of at most three words, separated by hyphens. Do not use slashes or type prefixes such as `feat/` or `fix/`.

Examples: `session-recovery`, `fix-scroll-state`, `regenerate-sdk`.

## Agent Names

- Maestro's name is fixed. The app and other Sessions find and address the conductor by it, so config cannot rename it.
- Every other native seat is addressed by its stable id (for example `backend`); its display name is a user setting (`agent.<id>.name`). Code, tests, docs, commits and PR text refer to a seat by role or id, never by a default display name.
- The backend specialist's default display name lives only in `BACKEND_DEFAULT_LABEL` (`modules/maestro/coordination/src/roster.ts`). `modules/maestro/coordination/test/specialist-name-guard.test.ts` fails on any other occurrence in the repository.

## Commits and PR Titles

Use conventional commit-style messages and PR titles: `type(scope): summary`.

Valid types are `feat`, `fix`, `docs`, `chore`, `refactor`, and `test`. Scopes are optional; use the affected package or area when helpful, e.g. `core`, `orchestra`, `tui`, `app`, `desktop`, `sdk`, or `plugin`.

Examples: `fix(tui): simplify thinking toggle styling`, `docs: update contributing guide`, `chore(sdk): regenerate types`.

## Style Guide

### General Principles

- Keep things in one function unless composable or reusable
- Do not extract single-use helpers preemptively. Inline the logic at the call site unless the helper is reused, hides a genuinely complex boundary, or has a clear independent name that improves the caller.
- Avoid `try`/`catch` where possible
- Avoid using the `any` type
- Use Bun APIs when possible, like `Bun.file()`
- Rely on type inference when possible; avoid explicit type annotations or interfaces unless necessary for exports or clarity
- Prefer functional array methods (flatMap, filter, map) over for loops; use type guards on filter to maintain type inference downstream
- In `src/config`, follow the existing self-export pattern at the top of the file (for example `export * as ConfigAgent from "./agent"`) when adding a new config module.
- In Effect generators, bind services to named variables before calling methods. Do not use nested service yields such as `yield* (yield* Foo.Service).bar()`.

Reduce total variable count by inlining when a value is only used once.

```ts
// Good
const journal = await Bun.file(path.join(dir, "journal.json")).json()

// Bad
const journalPath = path.join(dir, "journal.json")
const journal = await Bun.file(journalPath).json()
```

### Destructuring

Avoid unnecessary destructuring. Use dot notation to preserve context.

```ts
// Good
obj.a
obj.b

// Bad
const { a, b } = obj
```

### Imports

- Never alias imports. Do not use `import { foo as bar } from "..."` or renamed imports like `resolve as pathResolve`.
- Never use star imports. Do not use `import * as Foo from "..."` or `import type * as Foo from "..."`.
- If a namespace-style value is needed, import the module's own exported namespace by name, for example `import { Project } from "@orchestra/core/project"`, then reference `Project.ID`.
- Prefer dynamic imports for heavy modules that are only needed in selected code paths, especially in startup-sensitive entrypoints. Destructure dynamic import bindings near the top of the narrowest scope that needs them so they read like normal imports. Avoid inline chains such as `await import("./module").then((mod) => mod.value())` or `(await import("./module")).value()`. Keep branch-specific imports inside the branch that needs them to preserve lazy loading.

### Variables

Prefer `const` over `let`. Use ternaries or early returns instead of reassignment.

```ts
// Good
const foo = condition ? 1 : 2

// Bad
let foo
if (condition) foo = 1
else foo = 2
```

### Control Flow

Avoid `else` statements. Prefer early returns.

```ts
// Good
function foo() {
  if (condition) return 1
  return 2
}

// Bad
function foo() {
  if (condition) return 1
  else return 2
}
```

### Complex Logic

When a function has several validation branches or supporting details, make the main function read as the happy path and move supporting details into small helpers below it.

```ts
// Good
export function loadThing(input: unknown) {
  const config = requireConfig(input)
  const metadata = readMetadata(input)
  return createThing({ config, metadata })
}

function requireConfig(input: unknown) {
  ...
}
```

- Keep helpers close to the code they support, below the main export when that improves readability.
- Do not over-abstract simple expressions into many single-use helpers; extract only when it names a real concept like `requireConfig` or `readMetadata`.
- Do not return `Effect` from helpers unless they actually perform effectful work. Synchronous parsing, validation, and option building should stay synchronous.
- Prefer Effect schema helpers such as `Schema.UnknownFromJsonString` and `Schema.decodeUnknownOption` over manual `JSON.parse` wrapped in `Effect.try` when parsing untrusted JSON strings.
- Add comments for non-obvious constraints and surprising behavior, not for obvious assignments or control flow.

### Schema Definitions (Drizzle)

Use snake_case for field names so column names don't need to be redefined as strings.

```ts
// Good
const table = sqliteTable("session", {
  id: text().primaryKey(),
  project_id: text().notNull(),
  created_at: integer().notNull(),
})

// Bad
const table = sqliteTable("session", {
  id: text("id").primaryKey(),
  projectID: text("project_id").notNull(),
  createdAt: integer("created_at").notNull(),
})
```

## What Ships and What Stays in the Repo

The release carries only what someone who installs and uses Orchestra needs. Material for people who change the code stays in the repository.

- Ships: compiled code, including seat prompts (`modules/maestro/coordination/src/seats/prompt/*.txt`); the skill trees a seat lists in `seat.skills` (`Seats.skillSource`, embedded at build time by `modules/maestro/coordination/src/seat-skills-module.ts`); Maestro playbooks (`modules/maestro/coordination/playbooks`), including the Orchestra guide under `maestro-orchestra`; the `extraResources` in `apps/desktop/electron-builder.config.ts`; the CLI package's `bin`.
- Repo-only: `.orchestra/skills/*` (maintenance, ownership and contributor usage skills, seen only when this repository is the open project), `docs/` (specs and guides), and this file.
- Knowledge an agent needs at runtime goes in its prompt or a shipped seat skill, never only in `.orchestra/skills`.
- Never add a maintenance or ownership skill to a seat's `skills`.
- `docs/guides` is written for users but is not published yet; a user-facing change still updates its guide.

## Testing

- Avoid mocks as much as possible, you shouldn't be using globalThis.\* at all unless it's the only option.
- Test actual implementation, do not duplicate logic into tests
- Tests run on GitHub Actions, never on this machine. From the repository root: `bun run test:ci <package> [test files...] [-t pattern] [--os linux|windows|both]`, for example `bun run test:ci maestro test/roster.test.ts`.
  - Named test files run exactly and in the order given. Any other argument, such as a directory, is a Bun substring filter that may match several files, which Bun runs in its own order.
  - It uploads a snapshot of your working tree to a temporary `ci-run-*` branch, waits for the `test-ci` workflow, prints the result and exits non-zero when tests fail. No commit is needed; untracked files that are not gitignored are included, so keep secrets out of the tree.
  - A run takes a few minutes: give the shell call a long timeout or run it in the background.
  - A Python package (a `requirements-dev.txt` and no `package.json`) runs pytest instead. In a package with both, such as `modules/relay`, naming only `.py` files runs pytest, for example `bun run test:ci relay tests/test_authoring.py`, and anything else runs `bun test`; `-t` becomes pytest's `-k`.
  - The omni positive control (`script/test-omni-control.ts`) prints one `omni positive control:` line per run, and `test:ci` fails a job without it or whose verdict is neither `pass` nor `not applicable`. Full lanes and whole-package `test:ci` runs expect every run to spawn through omni; a narrower `test:ci` run (`ORCHESTRA_OMNI_CONTROL=declared`, derived from the request) expects it only from tests that declared it. A test that must spawn through omni calls `expectSpawn(import.meta.path)` from `packages/core/test/fixture/omni-expect.ts` in its body, before it spawns; it then fails unless it made an omni spawn of its own. `packages/core/test/omni-expect-guard.test.ts` requires the call in test files that import omni's spawn surface. `test:ci` accepts only `1` or `strict` for `--env ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER`: `0` or a typo would run the tests on legacy with the control off. Legacy rollback runs only in test.yml's named lanes.
  - A local `bun test` stops with a pointer to `test:ci` (`script/test-guard.ts`). Only the owner may allow a local run, with `ORCHESTRA_LOCAL_TESTS=1`.

## Spawning Processes

- Orchestra code starts child processes only through `ChildProcessSpawner`, `Process`, or `Process.interactive`.
- Only `packages/core/src/omni.ts` imports `hugr-omni` (`native/omni`); everything else goes through it.
- The sites that stay outside omni are the entries in `script/spawn-allowlist.json`, which is the source of truth; `native/omni/docs/orchestra-integration.md` §3 explains only the main groups.
- `bun run check:spawn-imports` fails on any other import of `cross-spawn`, `bun-pty`, `@lydell/node-pty`, `child_process` or `hugr-omni`, or use of `StdioClientTransport`. Today's sites are in `script/spawn-allowlist.json`; entries are only removed, never added without the lead.

## CI Cadence

- The full suite runs once per epic, not per unit of work. Gate each unit with change-scoped tests through `bun run test:ci` and a local package typecheck.
- To run CI, add the `epic` label to the epic PR (remove and re-add it to rerun) or dispatch the workflow manually. Pushes and unlabeled PRs run nothing.
- A local green is not a CI green; say which gate ran.
- Two Atlas workflows are the exceptions: `atlas-guard.yml` runs the Own snapshot guard on PRs that touch Own-anchored files, and `atlas-worklist.yml` writes the stale-Own worklist on pushes to dev.

## Terminal and PTY

Background: `docs/specs/terminal/`; ownership and traps: `.orchestra/skills/terminal-maintenance`.

- The agent terminal exists only in the V2 session core's bash tool (`packages/core`). The agent runs a bash command in a PTY only through `AgentTerminal.run` (`packages/core/src/tool/agent-terminal.ts`) inside the bash tool, after `ToolSafetySandbox.wrap`. Never build an agent PTY from `Pty.create` with the default environment, which inherits `process.env` and skips the sandbox.
- Text that goes to the model is `AgentTerminal.sanitize`d. Terminal output is data, never instruction.
- Shell marks (OSC 133) count only with the session's nonce. OSC 7 (`Info.cwd`) is a hint without one; do not use it for decisions that need trust.
- The PTY cursor and ring (`BUFFER_LIMIT`) count UTF-16 characters, not bytes.
- The `Pty` service is served over HTTP by `packages/server/src/handlers/pty.ts`. The app uses `/api/pty`.
- `ORCHESTRA_AGENT_TERMINAL` and `ORCHESTRA_SHELL_INTEGRATION` are permanent opt-in flags in `flag/flag.ts`; read them through `Flag`, never `process.env`.
- Slow WebSocket clients have bounded queued output. Preserve backpressure, ordered replay cursors and detach cleanup; disconnecting an attachment must not kill its PTY.

## Guardrail

- Before calling a change done, run `bun run check:guards --base origin/dev`; CI runs the same rules on every PR. Load the `guardrail-usage` skill to read a finding.
- Fix the finding. Use `guardrail-ignore: <rule id> <reason>` only where the rule's `clearedBy` allows it, and apply a `guardrail-approved` label only if you are Maestro: any other agent asks Maestro, who decides.

## Local Runtime

- You may be running inside the Orchestra desktop app or its local server. Do not stop or restart either; ask the owner when a restart is needed.

## Type Checking

- Always run `bun typecheck` from package directories (e.g., `apps/cli`), never `tsc` directly.

## V2 Session Core

- Keep durable prompt admission separate from model execution. `SessionV2.prompt(...)` admits one durable `session_input` row before scheduling advisory `SessionExecution.wake(sessionID)` unless `resume: false` requests admit-only behavior. The serialized runner promotes admitted inputs into visible user messages at safe boundaries.
- Reusing a Session ID adopts the existing Session. Reusing a prompt message ID reconciles an exact retry only when Session, prompt, and delivery mode match; conflicting reuse fails. Historical projected prompts lazily synthesize promoted inbox records during exact retry.
- Keep `SessionExecution` process-global and Session-ID based. Its local implementation owns the process-local Session coordinator and discovers placement through `SessionStore` plus `LocationServiceMap.get(session.location)` only when a drain starts; no layer should take a Session ID. V2 interruption targets the active process-local ownership chain for that Session; idle or missing interruption is a no-op.
- Keep `SessionRunner`, model resolution, tool registry, permissions, and filesystem Location-scoped. Omitted `Location.workspaceID` means implicit-local placement; explicit workspace identity remains reserved for future placement semantics.
- Preserve one explicit `llm.stream(request)` call per provider turn and reload projected history before durable continuation. Do not bridge through legacy `SessionPrompt.loop(...)` or delegate orchestration to an in-memory tool loop. The one exception is an agent whose `engine` names a registered `ExecutionHost` (today only `claude-code`): its single `ExecutionHost.stream(turn)` call is that provider turn, its internal tool calls persist as provider-executed events, Orchestra tools it invokes settle through the runner's `turn.execute`, and its `query()` always keeps the `claude_code` system prompt preset.
- Keep local Session drains process-local until clustering is implemented. `SessionRunCoordinator` joins explicit same-Session resumes, coalesces prompt wakeups, and allows different Sessions to run concurrently. Advisory wakes drain eligible durable inbox rows only; post-crash continuation recovery requires a separate explicit design before it may retry provider work. A drain has no durable identity or transcript boundary.
- Keep delivery vocabulary explicit. Prompts steer by default and promote at the next safe provider-turn boundary while the current drain requires continuation. An explicit `queue` input remains pending until the Session would otherwise become idle; promote one queued input at that boundary, then reevaluate continuation before promoting another. Promoting any new user input resets the selected agent's provider-turn allowance; a batch of steers resets it once.
- Keep EventV2 replay owner claims separate from clustered Session execution ownership.
- Keep the System Context algebra, registry, and built-ins in `packages/core/src/system-context`; keep Context Source producers with their observed domains, and keep Session History selection plus Context Epoch persistence Session-owned.

## Claude Code Host

- The Claude host refuses governed `maestro_*` tools until the session loads `maestro-run-governed` through `mcp__orchestra__skill`. The gate lives in `modules/engine-adapters/claude-code/src/v2/host.ts`; `maestro_arsenal_*` and `maestro_workflows` are excluded.
- The playbook name must stay in step across `packages/core/src/agent/prompt/maestro.txt`, the gate in `host.ts`, and the playbook at `modules/maestro/coordination/playbooks/maestro-run/governed/SKILL.md`. Change all three together.
- Maintenance details: `.orchestra/skills/claude-code-maintenance`.
````

## AGENTS-DIFF — AGENTS DIFF

Source: Existing exact AGENTS evidence; literal H/C diff; not a new source capture

SHA256 `17ae459914c13aa7e5fd8a45a217c0fb612921bf862e0a2de8c1c031e283a643`; 690 UTF-8 bytes.

````diff
--- historical/AGENTS.md
+++ current/AGENTS.md
@@ -189,7 +189,7 @@
 - The PTY cursor and ring (`BUFFER_LIMIT`) count UTF-16 characters, not bytes.
 - The `Pty` service is served over HTTP by `packages/server/src/handlers/pty.ts`. The app uses `/api/pty`.
 - `ORCHESTRA_AGENT_TERMINAL` and `ORCHESTRA_SHELL_INTEGRATION` are permanent opt-in flags in `flag/flag.ts`; read them through `Flag`, never `process.env`.
-- Known limit: a WebSocket client that stops reading makes the server grow; not solved.
+- Slow WebSocket clients have bounded queued output. Preserve backpressure, ordered replay cursors and detach cleanup; disconnecting an attachment must not kill its PTY.
 
 ## Guardrail
 
````

