# Modularity preservation contracts

This is the execution contract for the next internal-modularity work in the [existing restructure plan](restructure-plan.md), authorized on 6 December 2026. It does not replace historical receipts or introduce a second architecture registry.

Baseline: `96433910c3c3ba1f72f336e830d6576e1971f79a`, tree `26ed29abb89d4e08a550d07bfb0c35ef3c8a0a86`. The immutable baseline defines original source, public entries, consumers and verification bodies. Each implementation and qualification must identify its candidate commit and tree.

## Release state

| Workstream | Contract state | Implementation release |
| --- | --- | --- |
| Core K1–K4 | Frozen; source draft SHA-256 `e90359bdb78f5a98ccf67273684412d1c353ce331111083282625e384429fbf7` | K1 may begin after this contract is committed; subsequent cuts remain separate reviewable commits. |
| Frontend/Desktop F1–F5 | Frozen; source draft SHA-256 `f3754034b8389736b9928e471a45530114a59feb883bb773bbc5c78585597120` | F1–F3 may begin after this contract is committed. F4/F5 require the completed production baselines described below. |
| Scaffolding/admission | Pending frozen amendment | No production implementation before its contract is recorded. |

The lead orchestrates independent authors in isolated worktrees, reviews their contracts and changes, and publishes through GitHub MCP. Tests, builds, typechecks and repository gates execute on Linux CI. Existing installed app/server instances are untouched. Author review, static graph analysis and source equality are not execution passes. Protected-path approval remains a distinct review of the concrete change.

Order: freeze → implement independent cuts → independent review → change-scoped CI → qualify the composed tree → merge green. A failure must be fixed or explained with its original evidence; no test suppression, policy relaxation or new waiver is part of this work.

## Core contract

### Outcome and limits

Remove the eight demonstrated **static value-import/reexport** SCCs inside Core (41, 13 and six pairs of two files) by separating shared contracts from their composition/implementation, preserve runtime behavior and public entrypoints, retarget the five existing-facade R7 readers, and prevent those value edges from returning through the existing checker. This is not a claim that dynamic imports never form a cycle: the existing lazy hook→Relay lookup is preserved. No new package, lifecycle, runtime registration, global service, schema definition or public export key is introduced.

The 34-package runtime/declaration graph is already acyclic. Do not re-extract Maestro/Continuity/engines, change Schema/Protocol/Client layering, or relabel all 31 Core domains to manufacture a new architectural invariant.

### FR ↔ DP and order

| FR | Design parameter | Independence |
| --- | --- | --- |
| FR1. Declare a plugin without loading the boot assembler. | DP1. `plugin/definition.ts`, with the original identity `define` and `Plugin<R>` contract; existing assembler and providers preserve behavior. | on-diagonal |
| FR2. Use domain data/errors without loading the implementation that consumes them. | DP2. Canonical Schema values and four small internal leaves; six paired return value edges disappear. | on-diagonal |
| FR3. Apply exactly the same safety policy without adapter→orchestrator value returns. | DP3. Canonical safety contract and inspection leaves; unchanged policy, adapters and state ownership. | on-diagonal |
| FR4. Keep these directions enforceable and public consumers on existing entries. | DP4. Existing checker descriptors/negative controls plus exact reader retargets; no added ledger waiver. | decoupled-after FR1–FR3 |

Matrix (rows FR1…FR4, columns DP1…DP4):

```text
X O O O
O X O O
O O X O
X X X X
```

Order: freeze → independent K1/K2/K3 implementation commits → composed checker/reader closure K4 → cold review and Linux qualification → lead landing. Each production commit remains separately reversible; public compatibility is retained throughout.

### Global preservation invariants

I1. All existing public value/type names, package exports keys, error `_tag`/message/remediation text, schemas/brands, event and SQL formats stay unchanged. Facades reexport the **same** canonical constructors, symbols, Context keys and functions; never redefine equivalent-looking copies.

I2. No new layer, Service, Reference, registry, memo map, acquisition, cache, WeakSet, scope or background task. Existing nodes, dependency arrays, lock/queue semantics, provider/plugin order, finalizers and error/interrupt behavior stay unchanged. Existing source bodies move exactly; only imports, reexports and qualified symbol references change, except focused regression assertions and owner-document locators.

I3. This Core workstream preserves manifests, lockfiles, dependency versions, flags, shipped skill payloads, prompts, native code, database/migrations, Schema/Protocol source, Client generated code, HttpApi/API/codegen outputs, and the current Core/Server export surfaces. No codegen is needed because this workstream changes no HttpApi/Protocol contract. The independent scaffolding workstream may change its checker/registry and Schema/Protocol manifests only under its separately frozen contract; those changes are not authorization for this author. No test removal, skip widening, mock replacement, waiver, approval environment, or new allowlist entry.

I4. Security decisions and all their boundaries remain exact: host-bound roots/authority, approvals before parent creation, credentials/environment handling, download URLs/digests/cache keys, acquisition/fallback rules, network/domain/socket policy, output inspection bounds, negative outcomes, receipts, bounded memory and interruption.

I5. Old source entrypoint APIs stay compatible, including namespace properties. New leaves are internal and are not added to `packages/core/package.json`. Explicit type-only imports may still refer to a public facade when it owns the type; that is not a value-load cycle. No value import may be disguised with a cast or dynamic lookup to escape the new rules.

### K1 — plugin declaration / boot

**Write-set:** new `packages/core/src/plugin/definition.ts`; `plugin/internal.ts`; the **39 baseline files** under `packages/core/src/{plugin,config/plugin}/**` that import the value `define` from `plugin/internal.ts`. This set is reconstructible by the baseline AST, is fully inside the 41-file SCC, and excludes `location-services.ts`, the legitimate fortieth reader of the assembler. `plugin/provider.ts` may retarget its `Plugin` type to the new leaf; its `Requirements` type reference may remain type-only. No provider/config/variant effect body changes.

**Symbols:** move `Plugin<R>` and `define<R>` literally. `define` returns the original input. Keep `Requirements`, `layer`, `node` and the list/order of loaded plugins in `internal.ts`; reexport `Plugin`/`define` there for existing consumers. The leaf may import only external type contracts (`PluginContext`, `Effect`, `Scope`), never a Core assembler/provider/service.

**Lifetime contract:** boot is awaited before a Location is available; materialize agents/commands/catalog once after the same ordered list; retain current per-plugin rollback and reload settling (no stronger outer-batch atomicity claim). Keep activation child scopes, locks, loading ancestry and conservative dependency-blocked behavior.

**CI witnesses:** existing `test/plugin-boot.test.ts`, `plugin.test.ts`, `plugin-ensure.test.ts`, `config/plugin.test.ts`, `config/plugin-file.test.ts`, and the baseline `test/plugin/*.test.ts` set. No new toy test that merely repeats `return plugin`; the existing real host/boot cases and the structural no-return gate provide the proof.

### K2 — six contract/facade pairs and existing public readers

| Exact production pair | Frozen cut | Preserved consumers/contracts |
| --- | --- | --- |
| `src/filesystem.ts`, `src/filesystem/search.ts` | Search imports canonical `Entry`/`Match` values from `@orchestra/schema/filesystem`; its facade-only annotation uses become explicit type-only imports. No new schema. | Find/glob/grep/read types and values, search backend selection, timing/index behavior, paths/limits unchanged. |
| `src/plugin.ts`, `src/plugin/host.ts` | Host obtains the existing canonical `Plugin.ID` from Schema; `PluginV2.Interface` remains type-only. | Runtime host callbacks, activation ownership, node deps and IDs identical. |
| `src/system-context/index.ts`, `src/system-context/registry.ts` | Move the algebra body literally into new `src/system-context/algebra.ts`; index remains the compatibility facade, reexporting algebra plus registry. Registry uses the algebra leaf. | Same `SystemContext` public namespace, Key/Source/snapshots, `Symbol.for`, errors, empty singleton, functions; registry Service/Turn/layer remain in registry. No change to source producers, Session epoch or persistence. |
| `src/atlas.ts`, `src/atlas-impact.ts` | New `src/atlas-error.ts` owns only the original `Unavailable`; facade reexports it and impact imports it directly. | Same class identity, `AtlasSurface.Unavailable`, message, execution/error mapping and caller-facing namespace. |
| `src/project/copy.ts`, `src/project/copy-strategies.ts` | New `src/project/copy-error.ts` owns only the original `DirectoryUnavailableError`; strategies use canonical Schema `ProjectCopy.StrategyID` and explicit type-only facade contracts. | Same branded IDs, error constructor, strategies/order, Git behavior, events and scopes; no duplicated schema. |
| `src/review-toolkit/analyze.ts`, `src/review-toolkit/oxlint-analyze.ts` | New `src/review-toolkit/analyze-error.ts` owns only original `Failed`; Oxlint consumes it plus explicit type-only `ReviewAnalyze` contracts. | Same `ReviewAnalyze.Failed`, pipeline/status/output, authority, scratch, caches, cleanup and all other analyzers. |

The table paths are relative to `packages/core` except explicit `@orchestra` specifiers. Existing namespace values must keep their old properties; extraction must not accidentally replace public `SystemContext` with an internal namespace lacking `SystemContextRegistry`.

**R7 exact reader delta (five edges, four files):**

- `packages/server/src/routes.ts`: `PermissionSaved` imports `@orchestra/core/permission`; `SessionSubagentModels` imports `@orchestra/core/session` (merge with existing unaliased imports).
- `packages/server/src/handlers/permission.ts`: same `PermissionSaved` retarget.
- `packages/server/src/handlers/session.ts`: same `SessionSubagentModels` retarget.
- `packages/sdk-next/src/orchestra.ts`: same `PermissionSaved` retarget.

The acceptance set is exactly **five edges in four files**: routes has two; each of the other three files has one. Remove only these five matching R7 ledger entries through repository_density after the composed gate verifies them. Preserve HTTP status/error mapping, service/node identity, one SDK Database, shared MemoMap and custody/finalizer ordering. No new facade is required for these readers; remaining R7 debt is not silently waived.

**Focused new proof:** `packages/core/test/module-contract-identity.test.ts` verifies canonical public/private value identity and cross-facade error recognition, including the public SystemContext namespace. Add only assertions needed for extraction risks; call real implementation, no copied parser/policy or mocks.

**Existing CI witnesses:** `test/filesystem/{filesystem,search,search-index-freshness,search-fff,search-ripgrep}.test.ts`, `test/plugin.test.ts`, `test/system-context/{index,registry,builtins}.test.ts`, `test/session-runner.test.ts`, `test/prompt-context-compaction.test.ts`, `test/project-copy.test.ts`, `test/atlas-impact-{dependencies,history}.test.ts`, `test/atlas-generated-request.test.ts`, `test/review-toolkit/{analyze,oxlint-analyze}.test.ts`; Server `test/{client-contract-identity,node-server,model-execution-http,session-move-http}.test.ts`; SDK `test/{embedded,embedded-custody-options,embedded-custody-default,storage-custody,import-boundaries}.test.ts`. All paths must be validated before the request; missing names are not a skip or passing proof.

### K3 — ToolSafety contract, inspection and orchestration

**New leaves:** `packages/core/src/tool-safety-contract.ts` and `tool-safety-inspection.ts`. Existing public `tool-safety.ts` imports/reexports the same moved symbols explicitly, while retaining `Service`, `Interface`, `make`, `node`, `beforeInvocation`, `beforeHooked`, all native policy logic and its private state.

**Contract ownership:** move literally `Profile`, `ShellFact`, `ShellReport`, `reportShell`, private merge helper `worse` (internal export for the existing orchestrator), `Approval`, `RuntimeProfile`, `NativeContext`, `NativeHost`, `ProfileInvocation`, `RuntimeProfileLoader`, `Denied` plus its complete remediation table, `HookedCall`, `HostedOutcome`, `HostedCallHooks`, `HostedHooks`, `Invocation` and `SessionEvent`. This leaf depends only on Effect and external type contracts, not on any Core runtime service. `worse` and the new namespace are not newly exposed by the old public facade.

**Inspection ownership:** move original `inspect`, private `inspectValue`, and `sanitizeFailure` literally. Depend on canonical contract/Denied and existing `output-inspector.ts`; no hooks, sandbox, policy, IO or service construction. Preserve traversal depth 64, node budget 10,000, seen-set lifetime, key inspection option, recognized shapes, error/cause inspection and interrupt preservation.

**Retarget the complete static return set:** `sandbox-parents.ts`, `sandbox-project-config.ts`, `tcp-proxy-startup.ts`, `tcp-proxy.ts`, `tool-safety-appcontainer.ts`, `tool-safety-git-host.ts`, `tool-safety-git.ts`, `tool-safety-hooks.ts`, `tool-safety-sandbox-homes.ts`, `tool-safety-sandbox-runtime.ts`, `tool-safety-sandbox.ts`, `tool-safety-srt-read-alias.ts`. All are under `packages/core/src`. Their `ToolSafety` uses are contracts/References/errors/reportShell; the hooks' `inspect` uses target the inspection leaf. Mentions of `ToolSafety.run/before` in comments remain truthful, not executable reverse edges. Only imports and qualified symbol references change in adapters.

**Lifetime/authority freeze:** keep `hookCarriers` and `withHooks/native` together in `tool-safety.ts`; keep `shells`, `shellFact`, its 1024-Session bound/order and the writing observation/finalizer in that same file. A moved Reference is instantiated once and reexported, never recreated. `reportShell` still updates the same invocation cell and preserves the worse unenforced fact. Keep the current lazy hook→Relay/event/location/database lookups and fallback semantics; no eager import, dependency injection redesign or new claim of a globally acyclic dynamic graph. All policy, pin, download, fallback, backend and launcher bytes remain exact apart from canonical qualifier retargets.

**New proof:** extend the identity test with error constructor/`instanceof`, Reference equality and actual `Effect.provideService` cross-leaf reading, same `ShellReport` cell/worst fact, and both public/internal `inspect`/`sanitizeFailure` identity. Existing tests remain authoritative for native behavior, hooks and lifetimes.

**Linux CI witnesses:** the complete baseline `test/tool-safety*.test.ts` set, `test/{sandbox-project-config,tcp-proxy,tcp-proxy-startup,tcp-proxy-completion,agent-terminal,agent-terminal-e2e}.test.ts`, and the retained real sandbox probe `packages/script/test/site-proof-sandbox.test.ts`. Include `tool-safety-jail-enforced.test.ts`; require live Linux denial cases actually executed in sandbox/loopback/repairs suites, not only that sentinel. Platform-specific Windows/macOS cases remain unchanged but are not claimed executed by Linux. The three `.hosted.ts` probes are not automatically included in Bun's test discovery; record that limitation rather than fabricate coverage. No sandbox policy change is authorized, so no new policy or backend implementation is introduced.

### K4 — structural protection (repository_density owns implementation)

Use the existing module descriptor/checker and its AST/resolver, not a parallel inventory/runtime loader. Freeze these semantic obligations; density owns the minimal schema representation:

1. The new definition, algebra, error and safety-contract leaves cannot import or reexport their own public facade/assembler/adapter, including type-only paths. Their allowed canonical dependencies are exactly the imports named above (algebra: Effect; errors: Effect Schema and existing Core schema only where AbsolutePath is required; safety inspection: contract + output-inspector + Effect).
2. The 39 plugin declarators may not **load** `plugin/internal.ts`; `filesystem/search.ts` may not load `filesystem.ts`; `plugin/host.ts` may not load `plugin.ts`; `system-context/registry.ts` may not load `system-context/index.ts`; `atlas-impact.ts` may not load `atlas.ts`; `copy-strategies.ts` may not load `copy.ts`; `oxlint-analyze.ts` may not load `analyze.ts`; the 12 safety adapters may not load `tool-safety.ts`. Explicit type-only annotation imports may remain only in non-leaf consumers where listed above.
3. Detect equivalent resolved paths (`.js`, relative, package self-reference/exports, alias), value reexports, mixed type/value imports, literal `import()` and `require`. Unsupported/dynamic construction must not become an escape route. Preserve original R0–R15 behavior and report new structural findings without adding ledger exceptions.
4. Negative controls must mutate a real fixture to reintroduce a return edge and fail, while a valid canonical/type-only reader succeeds according to its declared rule. Existing exported APIs, package layering and current boundary ownership continue to pass. Recompute the same static graph: the eight named SCCs disappear; no new static SCC is introduced. Dynamic hook cycles are reported separately.

### Documentation and qualification

Allowed documentation-only locator edits: `.orchestra/skills/system-context-maintenance/SKILL.md` and `.orchestra/skills/tool-safety-maintenance/SKILL.md`. Preserve frontmatter and operational instructions; update only necessary ownership/file-locator descriptions after the actual move. No personal/installed skill files or remote-skills operations.

The lead qualifies the composed candidate through existing Linux test-ci infrastructure. Run package typechecks for Core, Server, SDK, Maestro and CLI, plus checker owner Script where changed; full boundary, guards, godfile, spawn-import and inventory gates; the focused real suites above. Qualification snapshots pin a sole product parent plus only declared request/wrapper delta, and record real exit status and source/artifact invariance. A missing suite, skipped required Linux backend, failed install, unknown result or permission gate remains a blocker. No local tests/build/install/typecheck/formatter; static Git/object comparisons and source analysis are permitted.

### Acceptance and rollback

Independent reviewer checks each source move, symbol identity, exact consumer set and unchanged behavior before publication. Success requires all original public APIs preserved, no new dependency/package/export, exact canonical identities, no new/stale boundary findings, five enumerated R7 reader entries removed honestly, eight static SCCs removed, new guards resistant to their negative fixtures, and the composed Linux proofs passing. Source review is not an execution PASS.

Rollback is a normal revert of a complete K1/K2/K3 commit with its matching K4 descriptor changes, preserving the public compatibility facade and tests. Do not revert only one side of a moved canonical class/Reference or relax a gate to land. No external writes, migrations, data conversion or configuration switch is involved.

## Frontend and Desktop contract

Coupling verdict: F1, F2 and F3 have independent implementation parameters. F4 and F5 preserve shared session ownership and are implemented sequentially after both production baselines. The verification/release parameter depends on all implemented cuts; it does not become a runtime dependency.

### Authorization and governing constraints

The user authorized the complete scoped proposal with extreme care. This contract implements the five frontend/Desktop cuts; it does not restart the application or server, invoke Desktop Commander, execute local tests/install/build/typecheck/formatter, dispatch CI, or publish. Root owns GitHub publication and Linux CI. Repository-wide registry/checker/ledger edits belong exclusively to repository_density.

Read in full before drafting: root `AGENTS.md`, `packages/app-shell/AGENTS.md`, `apps/desktop/AGENTS.md`, `packages/app-shell/e2e/AGENTS.md` and `packages/app-shell/e2e/performance/AGENTS.md`. Session/timeline production edits remain blocked until root records the passing production benchmark baseline with complete metrics. Manual benchmark numbers are diagnostics, not correctness coverage; no machine-dependent budget or reduced workload is introduced.

The hierarchy remains apps (entry/composition and privileged host adapters), packages (shared application/UI/services/contracts), modules (product capabilities), native (native implementation). No new workspace, public package export, runtime loader/discovery mechanism, dependency, manifest/lock change, framework, copy/i18n change, route change or migration of persisted data is authorized.

### Functional requirements and design parameters

| Requirement | Design parameter | Observable preservation |
| --- | --- | --- |
| FR1: Desktop uses existing public App contracts. | DP1: Retarget exactly two imports to already-exported symbols. | Same runtime module/symbol; ServerConnection remains type-only. |
| FR2: Board has one explicit owner of requests and writes separate from its rendered page. | DP2: One private `board/controller.ts`, directly composed by the existing Board entry. | Same API calls, errors, state, cancellation, generations, credentials and event refresh. |
| FR3: Owned-serve supervises the child while a private unit owns Activity client protocols. | DP3: One `owned-activity.ts` factory, receiving the existing live authority/lifetime state. | Existing factories, endpoint-specific authority, nonce, MAC, deadlines and refusal results remain exact. |
| FR4: Session user intents have a cohesive controller rather than living among panel markup. | DP4: One `composer/session-actions.ts`, with ownership preparation and action construction at their existing setup positions. | Same queue/send/revert/restore behavior, capture time, Solid owner, drafts and side effects. |
| FR5: Session projection and server event fanout have named private boundaries behind the existing facades. | DP5: `server-session-projection.ts` and `server-sync-events.ts`, reusing current requests/pages/reducer/recovery helpers. | Same `createServerSession`, `ServerSession`, server-sync exports and object/member behavior; same single stores/listeners/lifetimes. |

The design is a bounded responsibility extraction. Moving a large function unchanged into a new equally opaque file, creating one helper file per callback, adding parallel state owners or hiding behavior behind a generic dependency bag does not satisfy these requirements.

### Allowed write-set

Only these production files and test harnesses are assigned to this slice. A new path or changed behavior outside this list requires a reviewed amendment before editing it.

| Cut | Existing files | New files |
| --- | --- | --- |
| F1 public imports | `apps/desktop/src/renderer/i18n/index.ts`; `apps/desktop/src/renderer/initialization.ts` | none |
| F2 Board | `packages/app-shell/src/orchestra/chapters/board/board.tsx` | `packages/app-shell/src/orchestra/chapters/board/controller.ts` |
| F3 Activity clients | `apps/desktop/src/main/owned-serve.ts` | `apps/desktop/src/main/owned-activity.ts`; `apps/desktop/src/main/owned-activity.test.ts` |
| F4 session actions | `packages/app-shell/src/pages/session.tsx`; `packages/app-shell/test-browser/followup-idle.test.ts` | `packages/app-shell/src/pages/session/composer/session-actions.ts` |
| F5 session projection | `packages/app-shell/src/context/server-session.ts`; `packages/app-shell/src/context/server-sync.tsx` | `packages/app-shell/src/context/server-session-projection.ts`; `packages/app-shell/src/context/server-sync-events.ts` |

Total: eight existing files and six new files. All retained tests except the explicitly listed AST harness keep their bytes. No CSS, translation, route/provider frame, schema, protocol, generated Client, Core runtime, native source, preload/IPC registration, workflow or fixture/baseline workload changes are authorized. Existing entry paths remain so literal consumers continue to resolve them.

The scratch contract itself is an audit artifact. Root chooses its tracked freeze path in the shared delivery. Any required repository-wide ownership map or the two ledger removals are a coordinated density slice, not an implicit addition to this write-set.

### Pinned originals

| Path | Bytes | Git blob | SHA-256 |
| --- | ---: | --- | --- |
| `apps/desktop/src/renderer/i18n/index.ts` | 9088 | `58e3c1e26b59ed06852c38f455b37d5ec180284b` | `35b2d4853348e60dafb0e355b160eb96257862a00d1c1c6c1d8601d8b2a1e6b9` |
| `apps/desktop/src/renderer/initialization.ts` | 3220 | `854f04ce817a380b230ae482490a9edfacfc98d9` | `5f0829f1aaab91dad965833d4af053372c014b47c0a3e89ff1686a97f8383342` |
| `packages/app-shell/src/orchestra/chapters/board/board.tsx` | 62104 | `7f74ee342dcf55d402c5f32cc193aaa4f0deb669` | `5bc3e9fd5aaa0469923df8bf7a78c5054182bff2c997256cf002423170861ad2` |
| `apps/desktop/src/main/owned-serve.ts` | 57731 | `08b007e3507f0eb70b2a99fb07eb320ad117ae80` | `104dc76d9f305ee356addc9864aeff406eee802c9d0c54dfaa9a6fbae8eb3a3c` |
| `packages/app-shell/src/pages/session.tsx` | 82106 | `6c1a8941dafcd2e9e199d2c93889f63207dad085` | `2bcf255c9c3ff5989c4eb633c99d99beae5b9803bc4da12f51fb9720418ffa7b` |
| `packages/app-shell/src/context/server-session.ts` | 48899 | `b9a7c029032b31c759293201da59f1271d8036a3` | `0c5b0b3a247bd1e8bc5f4d2c298d82f3ed15ac67f974b22232a4a06646332a44` |
| `packages/app-shell/src/context/server-sync.tsx` | 29890 | `d7e22b02a6055fbcb942483996b0e2c5b621fbac` | `e267d589cc06c0ecc8a3f5461f94676d0f68c078a18ded06e73b4a683d14a38c` |
| `packages/app-shell/test-browser/followup-idle.test.ts` | 18124 | `d7648f46b0e44598c0140f5910998ac56990ea5c` | `09df6235b5993607f2468c88245c6d9a405ca72206d39001cf5fb3016224a2ed` |

The base commit/tree freezes every additional helper and test cited below. Review records must cite both the frozen contract and candidate commit/tree.

### F1 — two exact public imports

1. `apps/desktop/src/renderer/i18n/index.ts`: `../../../../../packages/app-shell/src/i18n/desktop-native` becomes `@orchestra/app/i18n/desktop-native`.
2. `apps/desktop/src/renderer/initialization.ts`: type-only `../../../../packages/app-shell/src/context/server` becomes type-only `@orchestra/app` (`ServerConnection` is already exported from `src/index.ts`).

No other code/copy is changed in these two files. Existing App package exports and dependencies remain unchanged. The remaining renderer imports of `src/i18n/en` and `src/utils/server-health` are outside this scoped cut; they are not reclassified as fixed.

Density may remove exactly these ledger identities after verifying their elimination:
- R5, file `apps/desktop/src/renderer/i18n/index.ts`, specifier `../../../../../packages/app-shell/src/i18n/desktop-native`.
- R5, file `apps/desktop/src/renderer/initialization.ts`, specifier `../../../../packages/app-shell/src/context/server`.

### F2 — Board ownership

The current `Board` entry remains `orchestra/chapters/board/board.tsx`, lazy-loaded by `chapterPages` and imported by real browser cases through `solidDom`. The controller owns the existing single store, list/board/page request channels, warm caches, read/write actions and their generation fences. UI rendering, DOM references, focus/scroll operations and keyboard interpretation remain in the page or existing views; callbacks may expose those effects without moving browser lifetime ownership.

Invariants:
- Keep the same current SDK/scope accessors and keys (`scope + NUL + project key`); never snapshot a reactive owner prematurely.
- Preserve cancellation per `list`, `board`, `page` channel, cleanup of all controllers, and the existing deferred trail loading/batch. No retry/cadence/caching policy changes.
- Preserve `generation` and `detailGeneration`, the single pending owner write, captured issue/project/ref identity and distinct late refusal placement.
- Preserve new-form, note and secret revision checks; a late successful write never erases a newer draft or another issue/project's values, including A→B→A.
- Credential-bearing state stays in the existing memory-only store. `protectSecret` guards all existing navigation paths; no persistence, query cache or diagnostics receive the credential. Preserve the 25 MiB admission bound and request contents.
- Keep `board.changed` refresh semantics, extras/proof/replay integration, history/selection state and lifecycle registration in the same Solid owner, with exactly one event subscription.
- Preserve markup, CSS classes, accessible names, i18n calls and payload ordering. Card/Detail layout extraction is not required by this cut.

A direct controller import is private to Board. It must not import the Board entry, chapter router, Desktop, Server or Core runtime; it may use current board helpers, typed SDK accessor/contracts, Solid state primitives and current browser-safe utilities. Do not broaden package exports.

### F3 — Activity authority and lifetime

`startOwnedServe` remains the only child lifecycle owner: spawn command/env, loopback allocation, password, readiness/version policy, stdout/stderr forwarding/redaction, stable/backoff schedule, startup fences, protected bootstrap and byte zeroing, stop state and awaited shared shutdown all remain there with unchanged behavior. `owned-activity` receives the same live state/reference or narrow accessors; it must not own a second child, generation, signer or cache.

Extract client factory/protocol behavior, including `probeActivityApproval`, `issueStopCredential` and `openActivity*`. Preserve the public return shape of `startOwnedServe` and the exact reader contract used by `main/index.ts`, Activity IPC and the main-only stop-query confirmation seam. A controller constructed once must read live state at each existing factory call; it must not freeze a child across restart or rebuild client handles at different times.

| Regime | Authority/transport preserved | Nonce/deadline preserved |
| --- | --- | --- |
| Approval probe | Current child + signer; authenticated signed loopback fetch, status 204 and separate probe-response domain. | `nonce()`, 3 s; caller signal; redirect error. |
| Credential issuance | Custody Unix socket; socket identity and process birth checked before and after; expiry/current checks. | `applyNonce()`, 3 s plus generation signal; arm-request/arm-response on issue endpoint. |
| Custody arm/apply/restore/empty/move | Existing custody-required and platform restrictions; custody signer/socket or existing permitted loopback fallback. | Arm uses `nonce()`, other kinds `applyNonce()`; inspect 25 s, other requests 12 s. |
| Legacy stop and Windows empty | Existing platform/isolated-executable admission; exact current child + signer; loopback. | `nonce()`, 3 s; do not promote this authority to custody/stop-query. |
| Stop-query confirmation | Main-only; current child, generation, signer, session and ready credential; socket/process recheck; exact existing internal harness admission. | Requests use `applyNonce()`, 3 s with generation signal; human affirmation retains its distinct `nonce()`, digest/expiry/proof rules. |
| Freeze | Linux-only, current child + signer, loopback. | `nonce()`, confirm 35 s / others 12 s. |
| Attestation | Custody required; reuse the existing arm-mode custody client, exact checkout pair/commit matching, signer approval and preview identity checks. | Arm-mode `nonce()`, 12 s for attestation endpoints; `signAttestation` remains a distinct approval operation. |

Every regime keeps its original endpoint, method, body serialization, UTF-8 decoder/BOM behavior, response status and header handling, maximum body bytes, request and response MAC domain, rechecks after awaits, failure result (`false`/`undefined`) and explicit schema decoder. Similar POST code is not permission to merge authority regimes. Existing `ActivityPrivateChannel`, Core trust helpers and schemas are unchanged.

New leaf runtime imports may be the existing Node network APIs, Effect Option, Schema/Core trust primitives and current private support modules. It must not import `owned-serve`, Desktop main entry, renderer or preload at runtime. Existing IPC client types can remain type-only dependencies. It cannot spawn processes or widen the spawn allow-list.

The new focused test uses the real exported client factory and real loopback/Unix transport plus the production signer/schema implementation for a valid exchange and wrong MAC/domain, stale authority/generation and abort/refusal cases. Do not mock `process.platform`, global fetch, the signer or the implementation; do not add a test-only permissive mode. Existing real `startOwnedServe`/Omni tests remain the child lifecycle proof. Linux CI cannot establish Windows execution; preserve those branch bodies and record that limit honestly.

### F4 — Session user-intent actions (baseline release required)

The route/entry/provider exports stay in `pages/session.tsx`: `SessionPage`, default `Page`, target route behavior and `SessionRouteErrorBoundary`. `TargetSessionPage` remains keyed by server scope + workspace directory, never by session id. The composer, terminal/file providers and all routing/DOM/scroll code retain their lifetime and markup.

`session-actions.ts` groups the current queue/followup ownership and send/edit handlers with revert/restore intent coordination. Use two explicit construction phases in this one module if needed: ownership preparation at the current early setup location; mutation/action construction where the existing mutations are created. Keep a single Solid owner. Do not move initialization across existing observers or defer it to mount.

Invariants:
- Keep the persisted queued store, owner key and payload format unchanged; no new queue or migration.
- Preserve base ownership versus binding ownership: server/client/API references, credentials, directory, session/workspace, transport current, reconnect/policy epochs, model context and policy write version are distinct guards.
- Preserve queued item object + fingerprint + token tracking and immediate `createComputed` observation, so edit/remove/reinsert and credentials ABA invalidate the right generation; cleanup aborts exactly the owned tokens.
- Preserve deep capture of the outgoing draft, distinction between admissionSignal and full signal, deliberate/manual flags, source release, ACK checks and state publication after capture.
- Preserve idle followup gating: one current first item; no automatic retry of failed/paused/child/blocked/busy items. Manual send and failure toast behavior remain exact.
- Keep the real idle effect in Page wired to the extracted production actions, or move it only together with an explicit same-owner registration at the same place. No extra effect, retry, scheduled task or timer.
- Revert/restore still captures the original prompt, batches optimistic changes, awaits interruption before staging, rolls back the captured session and prompt on failure, and protects independently typed text. Preserve `runPromptRollbackMutation` behavior, toast keys, error reporting and mutations' retry/default context.
- Existing public helper and submission APIs remain unchanged. The new module cannot import Page, router/DOM components or backend runtime. Inputs expose narrow accessors/intent ports, not a fresh context/provider or global singleton.

Literal reader closure: `test-browser/followup-idle.test.ts` currently parses the TypeScript AST of `Page`, selects named ownership/mutation declarations and its idle effect, then compiles the actual production code with IO ports. Its harness must be adapted to invoke the extracted production factory and still observe Page's real import/wiring and idle registration. Preserve every existing test case and assertion, including persisted input, foreign owner, late false response, manual error, edit/remove/credentials ABA, policy/reconnect/context and admission ACK cases. No copied algorithm, fake pass, weakened assertion or new test-only production export. That harness adaptation is the only retained test file whose bytes may change in this slice.

### F5 — Session projection facade (baseline release required)

Keep `createServerSession(sessionApi, messageApi, options)` and its complete returned shape at the existing path. Preserve the exact status, optimistic, lineage, sync/resync/recovery, prefetch, history, pin/unpin/evict and transcript semantics. The existing data store, maps, generation owners and cleanup remain singular. Existing requests/pages/reducer/transcript/recovery helpers are reused; no helper move or new package is needed.

`server-session-projection.ts` owns the cohesive transcript/event-to-view projection currently represented by transcript put/drop operations, incremental V2 projection and event application. The facade passes the existing stores/maps and narrowly typed callbacks for cache/recovery/lifetime; the leaf does not create a second store, subscribe to transport or change fetch timing. Keep asynchronous message hydration generation checks and error behavior. Shared types can be declared at this private boundary without adding a public export.

Preserve: touched-index and part equality optimization; skipped part kinds; orphan/tombstone handling; ordered parent/part writes; partial HTTP attempt markers; optimistic versus confirmed parts; content order; deletion/policy/revert/retry status handling; pin/protected eviction; per-server identity; dropped-transcript retention; finite limits and page sizes; cancellation and post-disposal behavior.

`server-sync-events.ts` names the current event fanout. The original facade subscribes once and unsubscribes once in the same Solid owner. Preserve dispatch order: apply V2, lifecycle/policy recovery, Home indexes, provider refresh, global reconnect/bootstrap, and directory updates/fences. Read mutable boot/recovery state through existing live accessors. Keep captured pre-delete placement, active-session snapshot recovery after a gap, closed-tab notification, queue ownership and reference-count/MCP grace behavior. Re-exports from server-sync remain exactly where existing consumers import them.

Neither leaf may import its composing facade or Page at runtime, introduce UI markup, start requests on import, add a query client, timer, subscription or persistent state. Existing event shapes, SDK endpoints and query keys remain unchanged. No timeline source/CSS or server protocol changes are part of this cut.

### Consumer/registration closure to preserve

- `AppBaseProviders`/`AppInterface`, `app.tsx` routes, `session-route-frame`, `TargetSessionPage`, chapterPages/navigation/serverWideChapters and lazy imports keep their paths and behavior.
- Atlas `orchestra/chapters/atlas/v2/screen-registry.ts` interprets the literal `chapterPages` registry. This delivery leaves that registry and reader unchanged.
- Desktop main entry reads `startOwnedServe` and its exact return shape; main-only proof clients must not become reachable from preload. `src/main/README.md` forbids conflating MCP Dock and Linux-workspace RPC authorities; neither is changed.
- App tests import `createServerSession` and `createServerSyncContextInner` by their existing paths; `solidDom` browser builds must still reach the real new leaves.
- Godfile, boundaries, spawn-imports, worker-side-effects, skill inventory and guards continue to apply without exceptions, limit raises or new allow-list entries. All new leaves must pass the existing policy.
- Repository_density receives exact private paths/directions above and the two R5 identities. It owns any architecture descriptor/checker change; it must not expose these private leaves as new public APIs. The following forbidden back-edges apply to resolved runtime and type-only imports alike: Board controller → Board entry/chapter-route/app; session-actions → Page/app; server-session-projection → server-session/server-sync; server-sync-events → server-sync; owned-activity → owned-serve/main entry/renderer/preload. The event-fanout leaf may consume the existing sibling ServerSession contract type; that is not its composing server-sync facade. Current helpers, Schema/Client types and expressly permitted browser-safe utilities remain allowed.

### CI and performance evidence

Only root runs/dispatches CI. Every request must be a child of the candidate it qualifies, with exact file selection, current headers/nonce/provenance, canonical setup, no spoofed environment and no source/test suppression. A setup failure or skipped applicable test is not a pass. Existing tests below keep their assertions; this lists intended selection, not an execution claim.

#### Baseline before F4/F5

First request already prepared by root: snapshot `0e29e6ce9610f8486e479ef8a0f8217d85bd66fc`, parent base964, tree `1ecd38b9e65c615dcde48ba4723ef13734ada64a`. The receipt is pending and must be reviewed before implementation release for F4/F5. The complementary baseline is snapshot `9ff2ad5ca86de9d92c7d89a41d6624edce84fbe3`, run `47715661023`, also pending; its request names the three navigation/cache scenarios below.

Use package `app`, runner `playwright`, config `e2e/performance/playwright.config.ts`, `benchmarkRenderer: current`, env `{}`:
- `e2e/performance/timeline/session-timeline-benchmark.spec.ts`
- `e2e/performance/timeline/session-research-benchmark.spec.ts`

Complementary baseline request for the cache/navigation cut, same config/renderer/env:
- `e2e/performance/timeline/session-tab-switch-benchmark.spec.ts`
- `e2e/performance/timeline/session-parent-hydration-benchmark.spec.ts`
- `e2e/performance/timeline/home-tab-navigation-benchmark.spec.ts`

The existing config builds apps/web and serves its production bundle. The validator fixes one worker, zero retries and three repetitions. Keep every default workload/history/delta/diff/mode and preserve raw BENCHMARK/BENCHMARK_PAGE diagnostics, Playwright runtime/selection and benchmark-runtime.json with actual snapshot SHA. Compare the same scenarios after F4/F5. No synthetic budget or deletion of outliers. Missing metrics, noncompletion or incomparable workload blocks a preservation claim.

#### Focused correctness gates

F1 Desktop: `src/renderer/initialization.test.ts`; Desktop and App package typechecks; exact import/export comparison and the real boundary gate.

F2 Board (app, explicit browser paths): `test-browser/board.test.ts`, `board-reply-drafts.test.ts`, `board-discussion.test.ts`, `board-executions.test.ts`, `board-views.test.ts`, `board-money.test.ts`; include current model/plan unit controls when their reader closure warrants it. No model or view code changes are authorized.

F3 Desktop: `src/main/owned-serve.test.ts`, `owned-serve-omni.test.ts`, `owned-serve-protected.test.ts`, `activity-private-channel.test.ts`, `activity-arm-ipc.test.ts`, `activity-attestation-ipc.test.ts` and new `owned-activity.test.ts`. Applicable Linux Omni controls must run, not skip; verify the positive-control verdict and exact native input identity. Desktop typecheck and full spawn/boundary/guard gates apply.

F4 app browser: `test-browser/session-ownership.test.ts`, `followup-idle.test.ts`, `prompt-submission-state.test.ts`, `prompt-admission-owner.test.ts`, `session-recovery-fixes.test.ts` and `session-policy.test.ts`. The changed AST harness must still execute production actions and the Page idle effect.

F5 app units: `src/context/server-session.test.ts`, `server-session-canonical.test.ts`, `server-session-incremental.test.ts`, `server-session-evict.test.ts`, `server-session-order.test.ts`, `server-session-reconnect.test.ts`, `server-session-v2-reducer.test.ts`. App browser: `test-browser/session-history-recovery.test.ts`, `server-sync-config.test.ts`, `server-resync.test.ts`, `session-list-regressions.test.ts`, `session-state-regressions.test.ts`, `peer-policy-projection.test.ts`, `session-archive.test.ts`, `session-recovery-fixes.test.ts`.

`test-ci.yml` recognizes explicit test-browser paths and runs them with browser conditions, isolation and happydom. Do not run those files as plain solid/server tests. Root may batch independent identical-setup selections but must retain file-level receipts. App and Desktop typechecks run only in CI, followed by composed repository gates. No broad whole-repository test sweep is implied by this contract.

If an existing source-sensitive test outside the declared harness needs adjustment, stop and present that exact closure and a minimal amendment before changing it. If CI exposes a baseline defect, keep its evidence and distinguish repair authorization from this structural refactor.

### Review, delivery and rollback

F1–F3 may receive independent phased freeze/release after review while F4/F5 remain draft-gated on their own review and complete baseline metrics. One coherent commit per cut, ordered F1, F2, F3, F4, F5; F4/F5 wait for baseline independently of F1–F3. Root publishes and integrates reviewed commits. No hook runs that execute checks locally. Use the existing sanctioned commit path while preserving Git history and the reviewed tree.

Independent review must verify meaningful ownership boundaries, exact source/test write-set, no new side effects or mutable global owners, no current/cancel/authority weakening, unchanged literal entrypoints and existing test bodies, and correct result attribution. Git/source/hash checks are read-only metadata work; none is a substitute for execution evidence.

Each cut can be reverted atomically with its new leaf and call-site changes; F1 ledger removals must roll back with the imports. No public API, route, persistence or schema migration makes rollback irreversible. Do not claim completion from a smaller file or a green unrelated suite. Completion requires the reviewed implementation, specific behavioral receipts, comparable production benchmark results where required, and clean composed gates on the actual integration tree.
