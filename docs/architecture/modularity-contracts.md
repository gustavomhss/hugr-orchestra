# Modularity preservation contracts

This is the execution contract for the next internal-modularity work in the [existing restructure plan](restructure-plan.md), authorized on 6 December 2026. It does not replace historical receipts or introduce a second architecture registry.

Baseline: `96433910c3c3ba1f72f336e830d6576e1971f79a`, tree `26ed29abb89d4e08a550d07bfb0c35ef3c8a0a86`. The immutable baseline defines original source, public entries, consumers and verification bodies. Each implementation and qualification must identify its candidate commit and tree.

## Release state

| Workstream | Contract state | Implementation release |
| --- | --- | --- |
| Core K1–K4 | Frozen; source draft SHA-256 `e90359bdb78f5a98ccf67273684412d1c353ce331111083282625e384429fbf7` | K1 may begin after this contract is committed; subsequent cuts remain separate reviewable commits. |
| Frontend/Desktop F1–F5 | Frozen; source draft SHA-256 `f3754034b8389736b9928e471a45530114a59feb883bb773bbc5c78585597120` | F1–F3 may begin after this contract is committed. F4/F5 require the completed production baselines described below. |
| Scaffolding/admission S1–S5 | Frozen; source draft SHA-256 `9cb6457f46a24c198c2b0213b699aa67ed45c37719adc8e8f7ef06e678642152` | Implementation released after this amendment is committed; descriptors and ledger removals compose with their corresponding product cuts. |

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
| `src/review-toolkit/analyze.ts`, `src/review-toolkit/oxlint-analyze.ts` | New `src/review-toolkit/analyze-contract.ts` owns the original `Failed`, `Lane`, `Status` and `Check` declarations; Oxlint consumes it plus explicit type-only `ReviewAnalyze` contracts. | Same `ReviewAnalyze.Failed`, pipeline/status/output, authority, scratch, caches, cleanup and all other analyzers. |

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
3. Detect equivalent resolved paths (`.js`, relative, package self-reference/exports, alias), value reexports, mixed type/value imports, literal `import()` and `require`. Closed-allowlist leaves reject indeterminate loads. Existing prohibition-only consumers retain calculated loads with explicit analysis diagnostics; direct resolvable returns fail, and transitive closure follows static import/reexport declarations only. Preserve the three calculated plugin loaders and the lazy hooks → Relay lookup. Do not claim dynamic acyclicity. Preserve original R0–R15 behavior and report new structural findings without adding ledger exceptions.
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

## Scaffolding and admission contract

### FR ↔ DP

| FR | Required result | DP |
| --- | --- | --- |
| S1 | Every registered package with discovered automatic tests has an actual test task or its real independent runner identified. | Add Rag Studio's test script and package-specific Turbo task; add non-ledgerable admission checks to the existing boundary gate; qualify the actual Turbo graph and command. |
| S2 | A producer change invalidates the test that executes it. | Add the exact `script/move-relink.ts` input to Script's existing test task and exercise cold/pass, unchanged/cache hit and producer-only mutation/cache miss/failure using real Turbo and the real relinker regression. |
| S3 | The two declared `full` export policies remain complete without changing prior resolution. | Share the existing pure full derivation, add exactly five missing explicit exports, and enforce completeness in the existing gate. |
| S4 | New Core/frontend leaves cannot regain the forbidden dependencies that their extraction removes. | Add narrow dependency rules inside the existing Package architecture descriptor and enforce them through the existing AST/resolver, with type/value distinctions from the product contracts. |
| S5 | A contributor can select the owner and complete registration without reading historical campaign cards. | Correct live README facts and add one placement/checklist section to CONTRIBUTING, pointing to the existing source map, registry and commands. |

Design matrix (X means the DP affects the FR):

| | DP1 admission | DP2 cache | DP3 exports | DP4 direction | DP5 instructions |
| --- | --- | --- | --- | --- | --- |
| FR1 | X | O | O | O | O |
| FR2 | O | X | O | O | O |
| FR3 | O | O | X | O | O |
| FR4 | O | O | O | X | O |
| FR5 | X | X | X | X | X |

The executable changes are independent; the short contributor instructions follow their verified behavior. No module-creation generator is justified in this wave: product leaves, npm packages, native domains and shipped assets have different contracts. Existing generators already solve README blocks, explicit exports and move relinking. The deliverable is a complete admission checklist plus executable invariants, not another template hierarchy.

### Global invariants

1. Existing package names, paths, public export keys and targets, schema/function/class identities, error/wire/HTTP contracts, Core/Server facade exports, and installed behavior remain unchanged. The only new public entry keys in this workstream are the five listed under S3; they point to existing source files. No source schema/Protocol definitions or generated Client files change.
2. No dependency, dependency version, lockfile, Bun version, minimum-release-age policy, cache publication authority, native binary source, workflow trigger/permission/runner/timeout, approval environment or process allowlist change. No native tests are converted to Turbo. No global test command or generic task is added merely to make the graph nonempty.
3. Preserve R0–R15, their AST/resolution interpretation, file discovery, minimum scan thresholds and scope behavior. New S1/S3/S4 findings are non-ledgerable; do not add waiver keys or loosen any existing rule. Existing unsupported constructs remain unchanged for ungoverned files. New leaves with closed dependency allowlists fail closed for indeterminate loads; consumer prohibitions check resolvable direct edges and static transitive edges, reporting unresolved loads as an explicit analysis limit without changing the frozen loaders.
4. Preserve all existing tests and assertions. Add no Linux skip, no relaxed timeout, no fake positive control, no mocked generator or copied policy implementation. Windows/macOS execution is not claimed from Linux.
5. Preserve all historical receipts/plans and the 4,495 retained Atlas/Omni evidence members, shipped skill payloads, prompts and seat grants. `restructure-plan.md`, `source-paths.md` and the single campaign contract are lead-owned and outside this author's edits.
6. `script/check-module-boundaries.ts` is protected by `script/check-*.ts`. The lead reviews the concrete change and handles real approval. This author applies no approval label or environment, including in CI. Workflows and the guard engine remain unchanged.
7. Tests, builds, installs, typechecks and formatters run only in lead-dispatched Linux CI. Local activity is source/Git reading, editing after release, diff/byte review and small commits with no local checks triggered by hooks. CI receipts must identify snapshot, sole product parent, exact request/wrapper delta, commands, results and limitations.

### S1 — test admission

#### Rag Studio

Add only `scripts.test = "bun test --timeout 30000"` to `modules/rag-studio/package.json`. Keep its existing test guard, dependencies, exports and all six existing test files unchanged. Add `@orchestra/rag-studio#test` to `turbo.json`, matching the existing module-test shape (`dependsOn: ["transit"]`, `outputs: []`). Keep lane filters/partitions and all current package-specific tasks unchanged.

The six automatic files are `test/{acceptance,admit,embed,parse,proof,search}.test.ts`. A `test:ci` success is distinct from the Turbo admission proof; both are required. This does not certify the manual UI QA sitting described by the Rag Studio QA skill.

#### Existing boundary gate

Use the registered workspace members and actual tracked/untracked-not-ignored file inventory already read by the checker. For each member owning automatic `*.test/spec.[cm]?[jt]s(x)` files, require a nonempty `scripts.test` and a configured effective Turbo test task (package-qualified or legitimate generic configuration). Report missing command/task against that member, even when another package has a valid test task. Do not consider `.hosted.ts`, Python, manual QA, corpus or external toolchain suites automatically executed by this rule.

Keep `check-module-boundaries.ts` as the composition point: put the cohesive admission rule in `script/check-module-admission.ts`, sharing the existing Workspace model. It introduces no standalone workflow, registry or command. Add `testRunner` only to the existing Package descriptor for the actual independent Omni binding runner. Minimal identity: workflow path, job id and canonical source entry. The initial record is `omni/bindings/node` → `.github/workflows/omni.yml`, job `gate`, entry `native/omni/scripts/ci.mjs`. Validate safe repository-owned paths and parse the real workflow with Bun's existing YAML parser: the selected job must contain an executable `node scripts/ci.mjs` step whose effective working directory resolves exactly to that source entry. A comment, missing/renamed command, nonexistent job, wrong cwd, dummy declaration or existing file alone does not satisfy admission. Invalid/missing separate-runner metadata fails; there is no broad exemption for `native/` or a package layer.

The descriptor proves an existing package runner connection, not that every native file runs on every OS. `ci.mjs`'s current Linux/Windows selection and its independent installed-service/manual/hosted proofs remain intact. In particular, this workstream does not claim discovery of `bindings/node/test/stop-batch.test.ts`, whose nominal reference was not found during the limited static closure review. No native source/workflow extension is authorized here.

#### Acceptance

- The real root Turbo dry-run graph contains a non-`NONEXISTENT` `@orchestra/rag-studio#test` command, selected by the existing Linux libs filter, and all other admitted package commands remain present.
- An isolated real Git/Turbo fixture with a good neighbor and a second package containing tests fails the actual admission gate when only the second package's command or Turbo task is removed. A lane containing the good neighbor cannot mask the defect.
- A normal fixture is accepted; missing/invalid test command, missing task, missing runner, wrong workflow job/cwd, commented-out runner and command removal each fail specifically.
- The independent-runner case reads the actual canonical YAML/entry, records the real command/cwd connection, and has mutation controls. It does not execute or replace the native gate.

### S2 — producer cache closure

Add only `$TURBO_ROOT$/script/move-relink.ts` to `@orchestra/script#test.inputs`; retain every current input. Do not add a broad cache wildcard or disable caching. Include the admission test's real external descriptor/manifest/workflow inputs where necessary so the new proof itself cannot replay stale classification.

The CI regression creates an owned temporary Git workspace, uses the installed pinned Turbo binary without installation/network, copies the actual relinker, shared architecture reader and existing `move-relink.test.ts`, and uses the production task input configuration. It runs the real tests to prime the fixture's local cache, repeats the unchanged task and observes a hit, then changes only the copied producer to reintroduce a known failure (for example disabling `MOVE_NOT_APPLIED`). The task hash must change; the third run must be a cache miss and execute the real failing assertion. Record task hash/cache status/exit code, and verify the copied shared reader, test and configuration stayed byte-identical across the mutation. Remote cache publication is disabled for the owned fixture; no production cache or user source is modified.

A textual assertion that the filename appears in JSON is not sufficient. No `--force` or cache-off flag may manufacture the observed invalidation. Use bounded per-test deadlines within the existing Linux lane budget and clean only the fixture-owned temporary directory.

### S3 — complete full exports

Add exactly these keys, all targeting existing source:

| Manifest | Key | Target |
| --- | --- | --- |
| packages/protocol/package.json | ./groups/formatter | ./src/groups/formatter.ts |
| packages/protocol/package.json | ./groups/rag-studio | ./src/groups/rag-studio.ts |
| packages/schema/package.json | ./board-execution | ./src/board-execution.ts |
| packages/schema/package.json | ./formatter | ./src/formatter.ts |
| packages/schema/package.json | ./maestro-review | ./src/maestro-review.ts |

All prior manifest fields and export mappings remain semantically and textually unchanged except insertion of these keys; no public source is copied and no barrel changes. Preserve Schema's specialized-entrypoint rule: these additions do not add root barrel exports or publish new events.

Move/reuse only the pure full-source derivation shared by `explicit-exports.ts` and the checker in `module-architecture.ts`. Preserve exact-key precedence, wildcard precedence, former sourceWildcards, asset wildcards, declaration/test/story exclusions, existing explicit mappings and demanded-literal scan behavior. The CLI's write/check/count/verify-resolution semantics and diagnostics remain otherwise unchanged. Do not call its process-exiting CLI failure function from the in-process checker.

Add a non-ledgerable completeness finding for a full-policy package missing a derived key. A full policy must have a nonempty source mapping that makes completeness meaningful; malformed/missing policy inputs fail explicitly. Keep demanded/none policies unchanged. The comparison is additive: no automatic pruning of existing public exports.

Acceptance: the five keys resolve to their original modules; all previous export pairs are retained; a new governed source without its key fails; unconsumed missing exports fail; assets/tests/declarations do not gain code exports; same-input derivation is deterministic; the real existing CLI derives no further change for Schema/Protocol after reconciliation. The Client generated tree and public schema definition bytes stay identical. CI may run `check:generated` as a consistency check; this workstream does not regenerate product files.

### S4 — enforce the frozen private directions

Keep the cohesive direction rule in `script/check-module-dependencies.ts`, called by the existing checker and using its resolved edges. Do not grow the checker into another godfile or duplicate the parser. Use `dependencyRules` in the current Package descriptor, not a second registry. Minimal rule shape: `from` selects exact package-relative files or trailing-slash directory prefixes; `allow`/`forbid` contain canonical targets and an explicit `mode` (`all`, `value`, or `type` as appropriate). Local targets are canonical package-relative files/prefixes; workspace public targets are resolved through current exports; external targets are exact module specifiers. Reject malformed, empty, unsafe or unmatched configured paths. Existing self namespace exports are allowed and do not grant another dependency.

The same parser/resolver must recognize equivalent relative, `.js`, package self-reference/exports and alias spellings; mixed type/value imports count as loads. Check every resolvable direct edge, including literal dynamic import, require and reexports. An `allow` list is closed: a new leaf governed by that list rejects nonliteral/dynamically assembled module requests and unsupported loader aliases because it cannot prove the allowed target. A `forbid` rule on an existing consumer checks resolvable edges and reports indeterminate loads as a bounded analysis diagnostic; it does not reject or rewrite the existing dynamic loaders. This is the rule's explicit scope, not a per-file waiver or an exception to another rule.

For transitive forbidden returns, traverse only static value import/reexport declarations with the existing finite traversal, regardless of the direct-edge mode. Explicit type-only edges are checked directly according to that mode but never form traversal bridges. A mode `all` prohibition therefore rejects a direct type-only return while preserving canonical helpers that themselves use facade types. This rule proves the configured runtime direction; it does not claim a type-dependency DAG. Dynamic import and require remain checked when they directly name a forbidden target, but are not traversal bridges. This preserves K3's deliberate lazy `tool-safety-hooks.ts` → `relay.ts` → ToolSafety lookup and its other lazy event/location/database lookups. Preserve the three existing calculated loads in `src/config/plugin/external.ts`, `src/plugin/provider/dynamic.ts` and `src/plugin/provider/sap-ai-core.ts`. Their indeterminate targets are reported as a limit of consumer analysis, not described as proven safe or dynamically acyclic. No source-loader body changes, new runtime dependency or parser are authorized.

Populate only the directions frozen by the other two packets:

#### Core

- `src/plugin/definition.ts`: only external type contracts `effect` and `@orchestra/plugin/v2/effect`; no Core assembler/provider/service. The `src/plugin/` and `src/config/plugin/` declarator families cannot value-load `src/plugin/internal.ts`; the legitimate `location-services.ts` assembler consumer remains outside that family. Provider `Requirements` may remain explicitly type-only.
- `src/system-context/algebra.ts`: Effect only; no return to `system-context/index.ts` or registry.
- Error/contract leaves `src/atlas-error.ts`, `src/project/copy-error.ts`, `src/review-toolkit/analyze-contract.ts`: only Effect Schema and the existing Core schema where AbsolutePath is needed, no own facade/adapter return. The ReviewAnalyze contract leaf carries the original `Failed`, `Lane`, `Status` and `Check` declarations together, as frozen by the K2 refinement; their public identities and facade exports remain unchanged.
- Six frozen consumers cannot value-load their old facade: `filesystem/search.ts` → `filesystem.ts`; `plugin/host.ts` → `plugin.ts`; `system-context/registry.ts` → `system-context/index.ts`; `atlas-impact.ts` → `atlas.ts`; `project/copy-strategies.ts` → `project/copy.ts`; `review-toolkit/oxlint-analyze.ts` → `review-toolkit/analyze.ts`. Type-only facade annotations allowed by K2 remain valid in these non-leaves.
- `src/tool-safety-contract.ts`: Effect plus the canonical RelayHook type contract only; `src/tool-safety-inspection.ts`: that contract, existing `output-inspector.ts` and Effect only. Neither may return to orchestration/adapters.
- K3's exact twelve adapters may not value-load `src/tool-safety.ts`: sandbox-parents, sandbox-project-config, tcp-proxy-startup, tcp-proxy, tool-safety-appcontainer, tool-safety-git-host, tool-safety-git, tool-safety-hooks, tool-safety-sandbox-homes, tool-safety-sandbox-runtime, tool-safety-sandbox, tool-safety-srt-read-alias (all `src/*.ts`).

The Core contract is authoritative for exact moved symbols and valid canonical imports; no blanket reclassification of its 31 current domains or weakening of package layers is authorized.

#### Frontend / Desktop

- App `src/orchestra/chapters/board/controller.ts` cannot return to `board.tsx`, `chapter-route.tsx` or `app.tsx`.
- App `src/pages/session/composer/session-actions.ts` cannot return to `src/pages/session.tsx` or `src/app.tsx`.
- App `src/context/server-session-projection.ts` cannot return to `server-session.ts` or `server-sync.tsx`.
- App `src/context/server-sync-events.ts` cannot return to `server-sync.tsx`; the canonical sibling ServerSession contract remains permitted as frozen by F5.
- Desktop `src/main/owned-activity.ts` cannot return to `owned-serve.ts`, `main/index.ts`, renderer or preload.
- These own-return prohibitions include type-only edges. No frontend leaf gains a package export.

Tests must demonstrate valid canonical/type-only cases, direct and statically bridged forbidden edges, `.js`/alias/public equivalents, value reexports, mixed imports, literal dynamic loads and cycles terminating without hangs. Indeterminate loads fail in a closed-allowlist leaf and remain explicitly diagnosed in a prohibition-only consumer. A lazy bridge is not treated as a static dependency proof; a direct literal dynamic load of the forbidden facade still fails. Retain positive controls for the three existing computed loaders and the deliberate lazy hooks lookup, without changing their bodies. A fixture that simply duplicates a regex is insufficient: call the actual checker on real temporary source files. Keep every old rule's negative cases intact.

#### Honest ledger removal

Only after integrating source retargets, remove exactly seven existing rows: the five K2 R7 entries (routes.ts has PermissionSaved and SessionSubagentModels; handlers/permission.ts, handlers/session.ts and sdk-next/src/orchestra.ts have one each) and the two F1 R5 entries below. Result expected: 89 → 82 entries (R5 76 → 74; R7 13 → 8). The composed gate must report 0 new and 0 stale; no seed, new row, waiver or broad prune.

- R5: `apps/desktop/src/renderer/i18n/index.ts` → `../../../../../packages/app-shell/src/i18n/desktop-native`.
- R5: `apps/desktop/src/renderer/initialization.ts` → `../../../../packages/app-shell/src/context/server`.

### S5 — contributor ergonomics

CONTRIBUTING gets one short placement table: executable/distribution → apps; shared runtime/contracts/UI library → owning packages; product capability → modules; build/test utility package → tooling or existing Script owner; native toolchain → its registered native domain; authored shipped skill assets → existing specialist/seat owner. A feature inside an existing owner starts as a cohesive folder/leaf, not a new npm package. A repository CLI adapter delegates to the owning package when it needs package dependencies.

The checklist names existing registry/architecture/workspace/lock responsibilities; public exports and generated README command; real test script/task and cache inputs for external producers; package-local typecheck, relevant focused `test:ci`, and the existing boundary/godfile/spawn/guard gates. No blanket install/update or generic scaffold command is invented. Preserve package names and history during moves; `move-relink --check` observes a movement rather than creating it.

Correct Rag Studio's root entry to `src/index.ts` and remove the obsolete 'once in runner' wording. Correct Script's Nix instruction to the registry-derived configuration actually passed by `nix/check-distribution.sh`; document the current helper commands and their limitations. Link to the current source map for status. Do not rewrite `module-scaffold-exit.md`, phase plans, archived evidence or Nix historical receipts.

### Bounded write-set

Existing source/config/docs files:

- `script/check-module-boundaries.ts` — base 35707 bytes, SHA-256 `2bac9089ce7a13ee323339811c94e7952aed0afee1b40580ee35fa40ecd6ae8b`.
- `script/module-architecture.ts` — base 17877 bytes, SHA-256 `36c07f182dc31952a00cd692b47e06f7d3c837172a98302f56a3c88143c1d120`.
- `script/module-architecture.json` — base 24190 bytes, SHA-256 `2ce6c1e094bbeae5dfdccd0e7d99e8438b5bdd0e68c43a3862a77fae0e842ce9`.
- `script/explicit-exports.ts` — base 7214 bytes, SHA-256 `d712033d0882beb9018ff583a5a1ac051c17741b2802114b37ee3f14038a4e83`.
- `script/boundary-ledger.json` — base 21304 bytes, SHA-256 `8b7d5944786c1a2e35e24561ba2d1a37bd3b214e9576430d966939c0797146f2`.
- `modules/rag-studio/package.json` — base 525 bytes, SHA-256 `07b99e3ef5b6d04707491e14185797902d0c1f6e34c773b2ca2d5fc52458d0f7`.
- `modules/rag-studio/README.md` — base 2270 bytes, SHA-256 `56e09a610f9120a574df7ceb498ea33b83380c6a2582aeb8238b132bd4c330ff`.
- `packages/schema/package.json` — base 6715 bytes, SHA-256 `e13e1614927db02ee9cf923dbcf8b24e089d827e689e7044d951aadb431b90b4`.
- `packages/protocol/package.json` — base 3839 bytes, SHA-256 `9505a0731353f104ce139e560d54a6e701dfec9e209e452a3648f88f6f74b0f1`.
- `turbo.json` — base 8117 bytes, SHA-256 `e4b1c011ae4492dbec97e49fbcc43c1cdc4338ba08bed9a8000b93632bce16e3`.
- `packages/script/test/module-boundaries.test.ts` — base 30714 bytes, SHA-256 `b6f7150fdc7e6aa1f66e4023787514124920bdd5bd459ec7670f0adcc83be427`.
- `packages/script/README.md` — base 3379 bytes, SHA-256 `d214fc3016e832174229d00bc5667c2f3e87e99eebea8d5f5ff94165b34cff9b`.
- `CONTRIBUTING.md` — base 9736 bytes, SHA-256 `a740bd62f0f01e4d5b99814f3f9dbc6d0300f3ffff9c6315f5d35d69f8d0e9e9`.

New cohesive rule sources (both match the protected `script/check-*.ts` pattern and require the same independent review):

- `script/check-module-admission.ts` — package command/task or canonical independent-runner admission, invoked by the existing gate.
- `script/check-module-dependencies.ts` — the frozen directional constraints over existing parsed/resolved edges, invoked by the existing gate.

Their exact external-source inputs are added to the existing Script test task; Script typechecking already follows them through the checker import. No new package dependency or parallel command is introduced.

New focused tests only:

- `packages/script/test/module-admission.test.ts` — real Turbo graph/admission fixture and canonical independent-runner connection; no imports across a package root added just for test convenience.
- `packages/script/test/module-tooling-cache.test.ts` — real producer-only invalidation proof using the unchanged relinker regression.

The existing `module-boundaries.test.ts` retains all current cases and receives only the fixture/config updates and actual new-rule controls needed. If adding them would exceed its existing hard source limit, split new cases through a CLI fixture under the package rather than add a waiver or new cross-root import exception. No local formatter or test is used to decide this; count/read statically and let CI verify.

No other file is authorized without an explicit reviewed amendment. In particular, `package.json` root, all lockfiles, package source definitions, native source/workflows, package layer declarations and existing public mappings remain pinned. Root owns campaign documentation and product authors own their exact source/test/README changes; their paths are not implicit permission for this author.

### CI qualification and receipts

The lead uses the existing Linux `test:ci` route on the composed candidate. Required slices:

1. Script: `test/module-boundaries.test.ts`, `test/module-admission.test.ts`, `test/module-tooling-cache.test.ts`, `test/move-relink.test.ts`, `test/test-plan.test.ts`, `test/module-catalog.test.ts`, `test/module-resolver.test.ts` and the retained `test/site-proof-sandbox.test.ts` when the Core safety extraction is integrated.
2. Rag Studio: the six exact current `test/*.test.ts` files named in S1, plus actual Turbo graph/command evidence from the Script proof. Do not infer UI/hosted QA from this suite.
3. Existing Schema/Protocol public contract suites selected by their owner/lead, including Schema's contract hygiene, compatibility and board-execution identity. Record precise filenames before dispatch and refuse missing selections. Confirm no Client generated source delta.
4. Package typechecks for Script, Schema, Protocol and Rag Studio; the full composed Core/frontend package set is specified by the other packets. No root-wide typecheck shortcut disguises a skipped owner.
5. Existing full `check:boundaries --base origin/dev`, guards, godfile, spawn-import and skill inventory gates; producer derivation check for Schema/Protocol using the actual CLI. Report the protected-path finding until the lead's independent approval is actually present; never fabricate approval to get green.

Acceptance depends on actual installation and executed assertions, not cache text alone. Receipts bind product parent/tree, request, changed-only wrapper if used, tools, command/cwd/exit, expected nonempty selections, cache hashes/statuses for S2 and source/generated-artifact invariance. Prior receipts remain historical; do not relabel them as executions on this candidate. CI snapshots may contain only the declared request/wrapper delta, with the product candidate as sole parent.

### Commit and rollback order

After the lead freezes and releases this contract: (1) Rag admission/cache wiring and their proof, (2) full exports derivation/completeness and exact additions, (3) dependency-rule enforcement/descriptors integrated with the corresponding product cuts and seven honest ledger removals, (4) current README/checklist corrections. Commits remain small and independently reviewable; root composes/publishes through GitHub MCP and dispatches CI.

Revert a product extraction together with its matching new direction descriptor and restored ledger row where the old edge returns. Revert admission implementation and its manifest/task together; do not leave a false declaration. Existing public exports are never silently pruned during rollback. No data migration or installed-runtime switch is involved.

## Reviewed amendments and baseline receipts

- A1 (before the K2 result-contract extraction): use `review-toolkit/analyze-contract.ts` for the original `Failed` and `Lane`/`Status`/`Check` declarations, with the same public reexports. Adding an import/reexport around only `Failed` would grow the existing 816-nonblank-line facade; the cohesive result contract removes that concentration without compressing code, deleting comments, weakening a limit or changing behavior. All other K2 paths and invariants remain frozen.
- A2 (before S4 implementation): closed allowlists reject indeterminate loads; existing consumer prohibitions cover direct resolvable loads and static transitive closure while reporting computed targets as limits. Preserve external/dynamic/SAP provider loaders and lazy hooks → Relay. This reconciles the structural proof with the frozen runtime behavior, without adding per-file waivers.
- The independent frontend reviewer accepted K1 source commit `ba3b17c948748a2a13b4a1b58c33c264088d2aab`; Linux run `47716714211`, job `146294584278`, executed 284 tests across 39 files with 0 failures. The product parent was `bfed25ffdf2af244b5d78d15def343b23330dafa`; this is a scoped receipt, not composed qualification.
- Navigation production baseline: snapshot `9ff2ad5ca86de9d92c7d89a41d6624edce84fbe3`, run `47715661023`, job `146291189583`: 18 passing executions, six scenarios, repetitions 0/1/2, zero retries. Raw benchmark records and job evidence are retained for the same-workload comparison. Timeline/research subsequently completed on snapshot `0e29e6ce9610f8486e479ef8a0f8217d85bd66fc`, run `47715500901`, job `146290705004`: 15 passing executions, five scenarios, three repetitions and zero retries. Both production baselines were verified before releasing F4/F5. Requests, artifact digests, runtime identity and lossless benchmark records are retained in [the baseline receipt](evidence/modularity/baseline-receipt.json) and its named NDJSON files. Each NDJSON `raw` field preserves the exact logged JSON payload; list-only selection statuses are not execution verdicts.
- Dev advanced to `e1490d9c0f2a6244ee10677322253d672d43861c` through the independent packaged Atlas delivery. Its delta is 29 new workflow/harness/documentation paths; runtime sources, dependency lock, performance fixtures and workloads used by these baselines are unchanged. Merge commit `1b96188d41a8679a0ac3d85db47dc1622a053e90` preserves both dev and the reviewed K1 history. Final qualification must use the composed current-dev tree.

- A3 (before S4/F5 production implementation): direct own-return prohibitions retain type-only coverage; all transitive walks follow static value edges only. Preserved Session helpers already depend on canonical facade types (projection → reducer → ServerSDK type; recovery → management state → ServerSession type). Traversing through those erased edges would contradict F5's frozen helper reuse and force unrelated rewrites. No direct prohibition, closed allowlist, source-loader behavior or existing rule is relaxed, and no per-file waiver is added. This precision was agreed by the frontend and scaffold authors and reviewed by the lead.

- A4 (before the Board test harness correction): the unchanged baseline run `47718104869` reproduced all eleven discussion failures from candidate run `47717444319`; isolated candidate run `47718378266` reproduced the same `createStore` temporal-dead-zone error. `test-browser/board-discussion.test.ts` may replace only its import of `createComponent`/`createStore`/`render` from the asynchronous Lean helper with static imports from their original Solid packages, as already used by the passing Board execution tests. Keep the same browser conditions, Solid DOM transform, fixtures, eleven cases and every assertion; leave the shared helper and product source unchanged. Core independently reviewed this bounded correction. CI must repeat the complete six-file Board selection; pre-existing red runs remain recorded.

- A5 (before the Desktop cancellation correction): diagnostic snapshot `c6bd00032c85b825a073a04e59c37fb038250adc`, run `47721277937`, job `146309262942`, reproduced the same pending cancellation through the real public `startOwnedServe` API in original `96433910` and candidate `3fd8cc69`. Both arms passed an authenticated positive inspection, held a second authenticated request, aborted it and released the server; neither settled within the explicit 3,000 ms observation. Both therefore failed, with two actual Omni spawns and no delegation. The original facade is byte-pinned (`104dc76d9f305ee356addc9864aeff406eee802c9d0c54dfaa9a6fbae8eb3a3c`), and the moved request bodies were independently verified literal. This is a pre-existing cancellation gap, not evidence of a successful test or an excuse to weaken it.
  The bounded production correction is only `openCustodyActivity.post` in `apps/desktop/src/main/owned-activity.ts`: subscribe the existing deadline's abort to rejection of its existing request promise, cover an already-aborted deadline before starting transport, and remove that listener in `finally` on every settlement/throw path. Keep `signal: deadline` on the actual request, the existing catch-to-undefined contract, all response/error/end handlers, authentication, nonce regimes, authority predicates, body limits and 25,000/12,000 ms deadlines. Do not broaden request/response close handling or change the other private request regimes. The existing real-transport test may strengthen its abort assertion to require refusal while the authenticated server response is still held and verify a subsequent ordinary request; preserve its 10,000 ms test deadline and all prior assertions. Acceptance requires the four Activity tests, the complete eight-file Desktop selection, the same public-API candidate diagnostic and the owning typecheck in Linux CI. The original diagnostic remains recorded as red. No dependency/runtime upgrade, public API or schema change is authorized by this amendment.

- A6 (before the full-repository admission and inherited-import corrections): full gate snapshot `4545c41d07a6e70be9e527d0e54ec26161f896ca`, run `47721698485`, job `146310590149`, reported five genuine R16 omissions and one inherited R5 edge; R18 had no findings and retained its three computed-loader analysis limits. The five owners already have real `scripts.test`, registry/workspace membership and 18 automatic test files, but no qualified or inherited Turbo test task. In `turbo.json`, add only `@orchestra/app-dock#test`, `@orchestra/capability-assets#test`, `@orchestra/continuity#test`, `@orchestra/janitor#test` and `@orchestra/omni-campaign#test`, each with `dependsOn: ["transit"]`, `outputs: []` and `inputs: ["$TURBO_DEFAULT$", "$TURBO_ROOT$/script/test-guard.ts"]`. Their declared workspace dependencies remain covered by transit; campaign's control preload is already a global dependency and its Core preload is covered by its declared Core dependency. Strengthen the existing real Turbo-graph proof in `packages/script/test/module-admission.test.ts` to cover those five owners and preserve Rag/Omni and all negative controls. Its five additional manifest reads become explicit inputs of the existing Script test task: `$TURBO_ROOT$/modules/app-dock/package.json`, `$TURBO_ROOT$/modules/capability-assets/package.json`, `$TURBO_ROOT$/modules/continuity/package.json`, `$TURBO_ROOT$/modules/janitor/package.json` and `$TURBO_ROOT$/native/omni/campaign/package.json`. Do not change scripts, manifests, lock, runner declarations, deadlines or the admission rule. Full Linux qualification must include these newly admitted suites; an earlier graph cannot prove their execution.
  The sole additional source path is `apps/desktop/test/atlas-delivery/journey.ts`, inherited byte-for-byte from dev `e1490d9`. Replace only `../../../../packages/schema/src/atlas-screen` with the existing public `@orchestra/schema/atlas-screen`. Keep its five bindings, every assertion/action, the existing Desktop dependency and Schema source/export mapping unchanged. The expected resulting file SHA-256 is `ec69daaacc961d521164ac2eeee2caa148635cad8335cb0d3fade0f5954564f8`. This fixes the new dev edge without growing the ledger. Acceptance requires the real graph proof, actual five owning commands through the full Linux lane, full boundaries with 82 ledgered/zero new/zero stale, the unchanged policy gates and relevant Script/Desktop types. No manual Atlas delivery or installed runtime is invoked.

- A7 (before the archived scope-receipt classification): full Linux run `47723152136`, Core shard 4 job `146315419924`, reported 326 passes, three skips and one failure because a historical JSON receipt contains two copied scope-control log lines outside the closed operational map. Original baseline snapshot `c77df59150770b4ddead1240dcfee4e6e65c65ae`, run `47724287894`, job `146318838359`, reproduced exactly the same unledgered-path failure (zero passes, one failure, 13 filtered cases); its focused control made no Omni spawn and is not an enforcement proof. The test, runtime preload and historical receipt have identical bytes in original `96433910`, current dev `e1490d9` and candidate `f7c70ab3`.
  The only code write-set is `packages/core/test/test-omni-control.test.ts`. Keep tracked-file enumeration and Latin-1 reading unchanged. Require the one historical receipt `docs/specs/atlas-2/execution/evidence/r21-native-quality-review.json` (19,995 bytes; Git blob `e875faa7076982acfd3e50168d81df6a94c2961b`; SHA-256 `3ec8e276f4ac274f744c3ef72927fb621b728f956ad9d569e338388833ed89da`). Validate its complete original bytes, exact two scope occurrences, and exact existing values at `/omni/exportedScope/text` and `/omni/exportedScope/body` before excluding it from the operational-source comparison. The first value is the timestamped historical log line at `2026-12-02T00:47:18.9446209Z`; the second is its original body. Recover the original bytes from Latin-1 for hashing, not a UTF-8 recoding. The receipt is mandatory: omission, removal of its token, modified bytes or fields must fail.
  Preserve all 17 operational-map entries, assignment analysis, scope/environment/nonce checks, existing cases and assertions, and empty/stale/unledgered error semantics. Only positive source fixtures may gain the actual immutable receipt. Add negative cases for missing receipt, unrelated byte modification with both fields intact, removed/changed field, identical content at another path and a new operational source containing the token. No directory/extension/comment exclusions, new operational authorization, historical artifact edits, bypass flags or weakened controls are allowed. Keep the file at or below 500 physical lines, without compressing existing source to meet that limit. An independent reviewer must inspect the authored diff. Acceptance requires the entire control test file and real tracked-corpus discovery in Linux CI, followed by the affected canonical Core shard with its actual Omni enforcement proof. The failed baseline and original full-run verdict remain recorded.

- A8 (before the artifact revision-test correction): the full Linux other-packages job `146315423256` in run `47723152136` executed all five A6 tasks successfully with actual cache misses, then failed the separate Script assertion `artifact builds preserve revision inputs and limit cache mode to read`. Original baseline snapshot `dc383fa68de161b8f16ad5c0a486bea551cd1db3`, run `47725528927`, job `146322816415`, reproduced the exact failure (two passes, one failure across three tests in one file): the test treats both artifact jobs as the ordinary build checkout, but the existing native canonical-main job intentionally checks out its validated immutable source. Both the workflow and test are byte-identical in the original, current dev and candidate.
  Author only `packages/script/test/omni-cache-scope.test.ts`. Preserve the Omni gate and PR-head tests, dispatch input contracts, every cache-mode restriction and every checkout's disabled credential persistence. Replace the flattened artifact-ref assertion with exact roles for the existing `build` and `canonical-main` jobs, requiring one checkout per job and no unknown job. Ordinary build keeps its original input/default ref. Canonical-main must remain conditional on native qualification, obtain its proof head directly from the ref input, require pack plus a full lowercase 40-hex SHA before checkout, use that proof head for checkout, and actively compare actual HEAD before packing. Keep the build job's conditional proof-head mapping, canonical-main dependency/success condition and actual HEAD verification before native production. Reject step-level proof-head overrides. A small private test helper may inspect the actual YAML and support meaningful mutations for wrong pin/ref, missing or reordered guards/HEAD comparison, write cache and credential persistence; no new module or subprocess is required. Keep this file at or below 180 physical lines. Do not change workflows, pins, native sources, runtime versions, cache authority or production behavior. Independent review and the complete three-case suite plus its new negative controls, Script typecheck and affected canonical other-packages lane must pass in Linux CI. Preserve the baseline and first full-run failures as evidence.

- A9 (before the Atlas browser fixture correction): full Linux App browser shard 3 job `146315421539`, run `47723152136`, passed 310 cases and failed the three `atlas-object-relations.test.ts` cases during mount because the required coverage prop is absent. Original baseline snapshot `4b1585da3fdb230425df06005430c95a2e4d0eb4`, run `47725424277`, job `146322493876`, reproduced all three identical failures in that file, with no Omni spawn or enforcement claim. The test and complete Atlas chapter source tree are byte-identical in original `96433910`, current dev `e1490d9` and candidate `f7c70ab3`.
  The sole allowed edit is `packages/app-shell/test-browser/atlas-object-relations.test.ts`: supply `ExplorerObjectRelations` the same explicit partial coverage fixture already supplied to `ExplorerRelations` in that mount (`classification: "partial", details: []`), matching the required prop passed by the real caller. Preserve all three cases, every assertion, fixture edge order/identity, empty-versus-unavailable semantics, browser conditions and deadlines. No production component, shared fixture, selector, timeout, skip or other Atlas test is changed by this amendment. Independent review, the original complete file and affected canonical App browser shard must pass in Linux CI.

## Implementation and review packet

The reviewed cuts K1–K4, F1–F5 and S1–S5 are implemented. The [qualification packet](evidence/modularity/qualification.md) records the exact products, source-preservation reviews, Linux executions, bounded corrections, production benchmark observations and remaining legacy Atlas limitation. Historical results retain their original source identities; the packet does not convert a partial run into a green full suite. PR #1900 records the final evidence commit, its technical gate run and the separate protected-path review decision. This closure note changes none of the frozen requirements above.

## Integration amendment after the reviewed dev advance

- A10 (frozen before the operational scope-ledger update): dev advanced from `7ca84d9793bbdf990944c702795f2e23c028bc94` to `11a76d7e7e7176f7c5286dfe2b64eb5e066367e8` while PR #1900 awaited its protected-path review. The pure composition `8bf5273b1e2eb79461c4e792b8c0086081e3f61e`, tree `f1f6f614da12df2e80f4e4dccb9bb32583997131`, preserves the 63 incoming paths and all 140 authored paths; the two shared files retain both disjoint changes. The newly inherited `.github/workflows/atlas-runtime-checks.yml` is an operational source, absent from A7's closed 17-path map. This is a source-inspection finding, not a claimed test execution.
  Author only `packages/core/test/test-omni-control.test.ts`. Add that exact workflow as the eighteenth operational path and change only the corresponding cardinality assertion from 17 to 18. Keep the mandatory historical receipt's path, complete original bytes, digest, exact fields and all negative controls unchanged. Extend the existing native-assignment inspector to require exactly one scope assignment and one spawner assignment in the workflow, both at `jobs.runtime.env`, with declared scope and enabled native spawning. Require exactly one unconditional focused runtime/npm step, its original name, Core working directory and Bash execution, with no continue-on-error escape. Bind the complete LF-normalized body of that step to its reviewed source in `11a76d7`, workflow blob `5d8b9344f21c483b23f0a49c2a4de8a276a94a0e`, using a literal SHA-256 commitment: two common test files, seven Linux additions, cryptographic nonce, original Bun invocation, pipefail, captured log and nonce-specific positive-verdict check all remain intact.
  Extend the existing real-source mutation table to reject renamed job/path, wrong or relocated scope, disabled spawner, altered directory, duplicated or conditional step, expanded selection, absent or changed nonce, removed verdict check and success replacing failure. Preserve the fifteen existing cases and every existing workflow/guest inspector; no new historical exemption, broad ignore, operational mode change, test suppression or production change. Keep the updated test at or below 500 nonblank lines without compressing existing code. Independently review the exact diff, then execute the entire file and its mutations in Linux CI on the composed source. Core and Desktop canonical typechecks, affected runtime/contract/entrypoint tests and the complete repository gates qualify the composition separately; existing benchmark/full-suite receipts retain their original products and limitations.

- A11 (frozen before the inherited post-merge guard integration): the incoming `atlas-runtime-checks.yml` runs its repository guard against the pre-push dev revision without reading the approving PR. This would report the same reviewed protected paths again after merge. Preserve the complete guard scan and its real failure behavior; derive authorization from the actual reviewed merge instead of suppressing the check.
  Author only `packages/script/src/guard-merge-approvals.ts`, `packages/script/test/guard-merge-approvals.test.ts`, the guard step and required read permissions in `.github/workflows/atlas-runtime-checks.yml`, and one additional input (`$TURBO_ROOT$/.github/workflows/atlas-runtime-checks.yml`) in the existing `@orchestra/script#test` task of `turbo.json`. The helper is private to Script, with no new public export, dependency, spawn, package, policy exception or cross-root import. Its source and tests are already covered by the task's default inputs. Preserve every other workflow job, platform, trigger, runtime test body, timeout and artifact setting.
  For any approval, require the real push event and repository, dev ref, nonzero full commit identities, event after equal to the verified checkout HEAD and workflow SHA, exactly two Git parents with the first equal to event before and the resolved guard base, and exactly one associated PR confirmed by its individual API record. That PR must be closed and merged into this repository's dev, have merge commit equal to the actual source and head equal to its second parent. Bind the base through Git parents, not a potentially historical PR base SHA. This campaign uses a merge commit; do not infer review for squash, rebase, forced/create/delete events or unrelated PRs.
  A valid but ineligible origin (the feature branch, a direct push without a conventional reviewed merge, or no matching merged PR) grants no approvals and still runs the full guard. Inconsistent context, ambiguous matching PRs, malformed API data, HTTP/redirect failure, incomplete pagination or timeout must fail resolution; they never grant authorization or become silent success. Obtain only GET responses from the fixed GitHub API origin/repository, with bounded complete pagination and a bounded deadline. Never expose tokens, headers or arbitrary remote error bodies in the receipt.
  An eligible merge may inherit only current approval labels whose latest application event belongs to an actor with current write, maintain or admin permission, using the official guard's intended reviewer semantics. Accept the documented plain label as the protected-path rule and the exact qualified syntax as one rule only; reject empty, malformed, lookalike or comma-injecting suffixes. Removed labels, missing events and reapplication by an unauthorized actor grant nothing. Preserve observations of the actual merge/base/head, PR, label event, actor and permission in a non-sensitive receipt inside the existing runtime evidence directory.
  The workflow verifies local source/parents and resolves the guard base, invokes the helper, retains its exit and receipt, and always runs the complete engine archived from that exact base with the current checkout as cwd. Pass only the rules established by the helper for that one invocation; do not persist approvals to later steps. On resolution failure the engine runs with an empty approval set, and even an otherwise successful engine cannot hide the resolver failure. Keep pipefail, the original guard log and both real exits. No candidate-engine fallback, narrowed path set, warn-only mode, skipped guard, fabricated status or unconditional approval is permitted. The canonical PR guard workflow and all files under `script/guards` remain unchanged.
  Test the real helper through injected GET transport and data fixtures, without modifying globals: exact positive merge, label aliases and authorized permissions; mismatched context/parents/merge/head/repository/ref; unrelated or ambiguous PRs; current-label removal and latest unauthorized reapplication; invalid rule suffixes; later-page events; API, pagination, shape and timeout failures; and empty approval for the feature/direct-push origins. Verify the actual workflow's Git checks, base-engine extraction, full invocation and preservation of both failures. A real feature-branch CLI invocation may prove receipt/output without adding a production fixture mode. Run the entire new test, actual Script cache-input proof and canonical Script typecheck in Linux CI. Qualify the integration with the eleven selected Core/runtime/contract/launch files, Core and Desktop typechecks, the canonical Desktop delivery-harness typecheck and all repository gates. Fresh native platform automation after the final dev merge retains its own source identity; do not claim its result in advance or relabel historical full-suite/benchmark evidence.

## A12 — Preserve the inherited Atlas observer through the existing public manifest

Frozen before implementation on product `073a67aadff45b9b329a6951bb50d00f53019b02`, tree `701dbaf8afdf232492dbebbf2057eabcf641c7f9`, against dev `11a76d7e7e7176f7c5286dfe2b64eb5e066367e8`. Linux qualification run `47814700640`, job `146613769518`, found one new R5 violation in `apps/desktop/test/atlas-delivery/runtime.ts`: its inherited relative Node-manifest import leaves Desktop. The actual result remains 83 violations, 82 ledgered, one new and zero stale; the failed run is retained.

**FR / DP.** The Desktop delivery observer must inspect the same canonical pinned Node data through an existing public Core entry. Replace the private relative leaf import with `{ RUNTIMES }` from `@orchestra/core/backend-toolkit/manifest` and bind the local `node` to `RUNTIMES.node`. The existing package export maps to `src/backend-toolkit/manifest.ts`; that module directly imports the same default `./runtimes/node` object and retains it in `RUNTIMES`. This changes the import boundary, without adding a public export or copying manifest data. The facade is a data manifest; it must not install, acquire, write or launch a runtime.

**Write-set and preservation.** The implementation may change only the import and local alias in `apps/desktop/test/atlas-delivery/runtime.ts`. The entire `observeManagedNode` function body, all evidence/receipt assertions, target selection, paths, hashes, original artifact custody, process invocation and failure behavior remain byte-identical. Core manifests and public exports, dependency/lock files, policy/allowlist/ledger files and the three protected scripts remain unchanged. No added exception or threshold relaxation is permitted.

**Verification and limit.** Review the public mapping and canonical object identity by source, then execute the existing Atlas delivery harness typecheck and the complete boundary gate in Linux CI. The boundary result must return to 82 ledgered violations with zero new or stale findings; all other existing technical gates remain required. Reuse the already observed Core/manifest tests only under their original source pins. This import correction is not a new installed-runtime/indexing proof or a Windows/macOS execution claim.

### A12 verification adjunct — the actual Node driver linkage

Source review identified a concrete packaging boundary: the existing `build-driver.ts` bundles `run.ts` with `target: "node"`, `format: "esm"`, `packages: "external"` and `env: "disable"`. A public bare import must remain loadable in that actual driver. Before accepting A12, a CI-only Linux snapshot must invoke this unchanged builder and the existing Node 24.15.0 runtime, without a loader or alternate bundle configuration. It must validate the build receipt and output identity, then load the built driver with `CI=false`, observing exactly the first assertion in `run.ts` (`Atlas delivery runs only in GitHub Actions`). That assertion precedes receipt/profile/evidence access and application launch. An import/linkage error is a failed qualification, not an accepted sentinel.

The probe must verify the exact product parent/tree, its two declared snapshot-only files, bounded process deadlines and unchanged tracked source; exclusively create the attempt-bound driver output and remove only that new output in `finally`. No product driver behavior, public export, policy or launch condition is changed for this probe. Passing establishes build/linkage up to the entry assertion only, not an installed native journey, production index result, platform matrix or performance result. Any production build correction found necessary requires a further frozen write-set before implementation.

## A13 — Preserve public data imports in the actual Node delivery bundle

Frozen before implementation on product `bf085ffb3f5e06673193e52d35755a34e4b58dd6`, tree `ffd48a0735c5c69c8d50cada08a223502750491a`, against dev `11a76d7e7e7176f7c5286dfe2b64eb5e066367e8`. The canonical Linux probe `0e7fc79a90598ebda7bdc8212a4f2f04b8da8219`, run `47819287587`, job `146629329300`, built the unchanged driver successfully (109702 bytes, Bun 1.3.14), but Node 24.15.0 failed before the CI entry assertion with `ERR_MODULE_NOT_FOUND` for Schema's local `atlas-review` import. The real FAIL, earlier request-format failure and original receipts remain recorded; a successful build alone does not close this condition.

**FR / DP.** The installed-journey driver must load the existing public data contracts with native Node, while callers keep their public package imports. Add a Bun build `onResolve` plugin in the file namespace, restricted to exactly `@orchestra/core/backend-toolkit/manifest` and `@orchestra/schema/atlas-screen`. Resolve each selected specifier through `Bun.resolveSync(args.path, args.importer)` and return its resolved file path in the file namespace with `external: false`. Their relative data/schema dependencies are bundled normally. The existing `packages: "external"` default remains for all other package specifiers, including `effect` and Playwright. The API is present in the pinned Bun 1.3.14 definitions and implementation.

**Write-set and preservation.** Only `apps/desktop/test/atlas-delivery/build-driver.ts` may change for this implementation, adding that restricted plugin and a concise explanation. Preserve the absolute entrypoint/output assertions, `target: "node"`, `format: "esm"`, `packages: "external"`, `env: "disable"`, in-memory build without `outdir`, exactly one output, regular output artifact and exclusive `wx` write. Preserve the existing build-receipt shape. Keep `run.ts`, its entry assertion and native version checks, journey/observer bodies, all data/schema definitions, public exports, dependencies, locks, policies, boundary ledger and protected scripts unchanged. No runtime loader, extra Node flag, global package bundling, private import path, wildcard export or new waiver is permitted.

**Verification and independence.** Independently review the exact two-entry filter and public resolution, then rerun the existing actual-builder/Node-24.15 probe with identical sentinel and cleanup requirements, using source pins for this implementation and canonical request bytes. Run the existing delivery harness typecheck and the complete final technical gates in Linux CI. The 19 Script tests, Core tests and earlier type receipts keep their actual source pins; no fresh installed journey, index, benchmark or cross-platform result is claimed by this bounded probe.


## A14–A17 — Next scaffolding cuts after PR #1900

Frozen on 7 December 2026 before authoring, against `7ed64a97bcb93fb3b8120e280f39a5f231745514`, tree `971a4c84fe9c44c52b1178a36cc9103e56fb2620`. PR #1900 is already merged at `db2460b32a285b1a61b54783a1b41340959602b4`; this base additionally contains the separately owned Apple-signing policy integration. The six incoming paths are preserved. These amendments continue this existing contract and the existing restructure plan; they do not replace earlier receipts.

### Release, independence and common invariants

| Requirement | Design parameter | Independence and owner |
| --- | --- | --- |
| The native-control check recognizes exactly the reviewed current command. | A14: update its exact command fingerprint and extend the existing mutation table. | Test-only integration repair; separate commit/review. |
| HTTP integration witnesses belong to Server without Core importing Server internals. | A15: relocate the two existing witnesses, retarget ten imports each and remove only their obsolete ledger rows. | No production behavior or public surface change. |
| A contributor finds the current owner and applicable repository check. | A16: repair the two existing documentation entry points. | Documentation-only; no new registry or generated catalogue. |
| Board navigation and a single issue's workspace have separate presentation owners. | A17: extract the existing local detail component into one private sibling. | Controller and reactive lifetime remain unchanged; no dependency on A15. |

All authors start from this committed freeze, write only their assigned paths and create separate commits. The lead composes and publishes; another agent and the lead review source before qualification. Tests, builds, typechecks and repository gates run only through Linux GitHub Actions. No local execution, installed application changes, full-suite label, test suppression, new waiver, policy relaxation or dependency update is authorized by these amendments. Rollback is the individual normal commit revert, retaining public entries and existing persisted data.

Preserve production Core/Server/Protocol/Schema/Client/native trees, migrations, manifests, locks, CSS, translations, skill bodies and shipped payloads except the two explicitly named App presentation files. Preserve all existing protected scripts, guard rules, spawn allowlist and Godfile waivers/500–750 limits. The only ledger edit is removal of the fourteen A15 entries; no entry is added or broadened. Historical timings and qualification failures stay historical. Do not duplicate operational control declarations into documentation or new receipts.

### A14 — Review the inherited Atlas runtime command

**Observed defect.** Base `7ed64a97bcb93fb3b8120e280f39a5f231745514` adds exactly `files+=(../../apps/desktop/test/atlas-platform-delivery/signing.test.ts)` to the focused runtime step while its source check still pins the previous command. Linux snapshot `16c312bb5857599ac17f1e0a4302e13af776346c`, run `47826258923`, job `146653261593`, executed all fifteen existing control tests: thirteen passed and two failed with `OMNI_ATLAS_RUNTIME_COMMAND`. The outer native control reported not applicable, with no spawn or delegation; this is not a native execution proof. The red run remains recorded.

**Write-set:** only `packages/core/test/test-omni-control.test.ts`. Update the reviewed-command comment and the expected SHA-256 from `d7f2c601e9dc2cfd2a6a1fce02e9f4287e65cdfbf7f4e536586745ad580e6d47` to `5d841f7d17e2ffc880577c457d5860e9a848a5fecd670000791f74fcc7424024`. The new value covers the complete normalized YAML run scalar, not an extracted allowlist or a partial match. Removing only the added signing-test line reconstructs the old command and its old hash exactly.

Extend the existing mutation table with two cases on that added line: deletion and substitution of the named test with another file. Both must fail with the same exact command error. Keep the existing fifteen test declarations, all assertions and mutation cases, the closed set of eighteen operational paths, mandatory historical-receipt byte checks, scope/job/step checks, nonce binding, pipefail and exit checks unchanged. No workflow or runtime code changes, dynamic expected hash, dual accepted fingerprint, ignored command portion or newly accepted control source.

**Acceptance:** independent source/digest review; the same fifteen-test file passes in Linux with both added negative cases executed; Core package typecheck and existing guards/Godfile pass. Prior red evidence is not rewritten. The signing policy and installed-platform campaign remain separately owned.

### A15 — Put the existing HTTP witnesses in Server

**Exact relocations:**

| Source | Destination | Original blob |
| --- | --- | --- |
| `packages/core/test/session-archive-http.test.ts` | `packages/server/test/session-archive-http.test.ts` | `fd2875531a6185e069646ccefb99a755d0f86cda` |
| `packages/core/test/tool-task-http.test.ts` | `packages/server/test/tool-task-http.test.ts` | `449b352e1ec26333252f4e4b8969a37811448d7f` |

Each moved file changes only ten import specifiers: two Protocol paths become their existing `@orchestra/protocol` exports; the three Core test helpers become existing `@orchestra/core/test/fixture/{omni-expect,tmpdir}` and `@orchestra/core/test/lib/effect` exports; five Server paths become local `../src/...` imports. Reversing these replacements must recover each original byte for byte. Keep every other import, statement and comment, including existing private Core imports, unchanged.

Additionally remove exactly the fourteen R5 rows for these two original paths from `script/boundary-ledger.json` (original blob `1d1bf3e04570ce34232f0a591906648152cb65a6`). Preserve order and content of every other row. The expected full boundary result is sixty-eight remaining debts, zero new and zero stale; this is an expectation until actual execution.

**Execution/lifetime contract:** all four existing live cases, thirty-three expectation calls and four native-spawn declarations remain, with their names, bodies and deadlines intact. They exercise recovery holds/unknown evidence, archive CRUD/history/errors, both cursor directions and the native Task-bearing HTTP Location. Preserve real TCP/NodeHttpServer, SQLite, Git via AppProcess, authentication/middleware/Layer ordering, SessionExecution noop versus local nodes, canonical helper identity and fixture finalization. No new mock, fixture, service or export.

**Discovery closure:** Core and Server resolve the same three preload files; Server already owns the corresponding package dependencies and neighboring HTTP witnesses. The real planner must cease selecting the removed Core paths, and existing Server discovery must include both new paths. Four old timing measurements remain historical under their measured paths; do not relabel them as Server measurements. Inspect remaining operational references in CI and distinguish historical documents/timings from live selectors. Renames remain within the existing test globs; verify Git rename recognition and actual guards rather than presuming that outcome.

**Acceptance:** byte-mapping review; all four cases execute at the new paths in Linux, with zero skip and a successful actual native control; Core/Server package typechecks; actual planner/admission/readers inspection; existing boundaries, spawn, Omni expectation guard and repository guards. No full-suite rerun solely because test ownership moved.

### A16 — Keep the existing navigation current

**Write-set:** only `docs/architecture/source-paths.md` (original blob `05df9477104a620fc1abf5e81922b48ad3d1af53`) and `script/README.md` (original blob `e0a15ac7811a400aeb67564e844a7c42c43d63b5`).

The source-path map currently repeats an obsolete live count of eighty-nine exceptions. Replace that volatile claim with the existing ledger as current authority and a correctly pinned link to PR #1900's historical qualification. Preserve its navigation tables. Add a short task-oriented entry index to the existing tooling README, linking the actual boundary/export/README/skill/test commands and their owners; verify command syntax against the implementation. Clarify dated CI-once instructions as historical and point current cadence to the existing contributor instructions, without rewriting the historical evidence.

Preserve generated blocks, catalogue, module registry, operational skills and all runtime content. No new page, registry, generator, taxonomy or counter. The skills catalogue describes source/distribution roles; it does not grant runtime access or register a seat's skills.

**Acceptance:** independent diff/link/command review against the candidate tree, exact two-path scope and unchanged generated blocks. Existing composed guards suffice; no new unit tests or separate test suite for these prose changes.

### A17 — Separate an issue workspace from Board navigation

**Write-set:** modify `packages/app-shell/src/orchestra/chapters/board/board.tsx` (original blob `4ca51b2189ee9572dda735fda3531af9a2206f19`) and create its sibling `issue-detail.tsx`. Extract the existing local `Detail` into one private `IssueDetail` component. The existing controller `d77a4991e7b5eec7720a3a64001bcd5a62d08709` remains byte-identical and is the only owner of requests, caches, generations, cancelation, writes, secrets and drafts.

Board retains project/list/lanes/replay/inbox/overview, keyboard navigation, root/scroller and peek/full transitions. The extracted component owns the existing one-issue header and Overview/Conversation/Executions/History/Properties composition, attachments and its local picker. Do not create a package, public export, registration, controller, provider or dependency abstraction.

**Reactive/presentation contract:** keep the public Board entry and chapter lazy registration unchanged. Mount the extracted component at the same existing DetailState Match with the same issue-ref equality condition, without keyed semantics, new roots, effects, memos or intermediate mounting. Pass the existing store, setters, actions and reply-draft references; never snapshot reactive page/full/epic values. Use explicit narrow props or type-only Picks of existing owner types; do not instantiate another controller or introduce a generic service container.

Root/scroller, openFull and the DOM scroll operation stay in Board. The area's navigation callback preserves the same store update followed by the same queued microtask and selector. Picker state remains local to the detail instance. Keep one module-level lazy IssueDocument with the same literal dynamic import and Suspense/fallback. Preserve markup, order, classes, IDs, ARIA, hidden state, i18n keys, attachments, form handlers and action/secret/draft ordering. No runtime return import from the new component to Board, router, SDK, Core or Server; any controller contract import must be type-only. No CSS, model, controller, translation, skill, test, manifest or policy changes.

**Acceptance:** independent source mapping and review of Solid ownership, eager reads, method binding and module/lazy identity; the existing real-entry browser tests `board.test.ts`, `board-reply-drafts.test.ts`, `board-discussion.test.ts`, `board-executions.test.ts`, `board-views.test.ts`, `board-money.test.ts` execute under the existing browser conditions/preload in Linux; App package typecheck and real boundaries/Godfile/guards pass. No test edits or new benchmark claim. Session/timeline are unchanged, so their production benchmark gate is not triggered by this cut.

### Composition and closure

Qualify the stable composed product using exact source/tree identities, existing Linux test-ci requests and bounded snapshot-only type/gate wrappers. Product commits must not contain the request or qualification wrappers. Preserve before/after source, generated and policy identities; preserve real exits and complete command receipts. Tests keep their actual candidate pins, and only checks affected by a correction repeat. Open separate reviewable PRs for the independent concepts, land with verified head/base and do not treat an automatic installer matrix or the old legacy Atlas tests as a fresh full-suite pass. Record outcomes in the existing qualification packet and the PRs, including the observed A14 baseline failure.

## A18–A19 — Public test consumers and Board decisions

Frozen before implementation on 7 December 2026 against `d7faf0c8f69a13691c105ff01006896fee21e588`, tree `d773df084c17d34d6a430df9d70a2487c7b73b40`. Source review began at `14f6dab46e84738b6bc2a8d2f5dd89d2c2337f81`; the intervening 22-path Atlas integration preserves every A18/A19 source and contract blob cited below. A14–A17 is merged; its exact qualification and post-merge observations remain in PRs #1908–#1911. This amendment continues the existing restructure plan. Historical receipts above keep their original sources and scope.

### Release and common preservation

The lead commits this amendment before releasing either author. A18 and A19 have separate implementation commits and reviewable PRs. Another agent and the lead inspect each source transformation before change-scoped Linux GitHub Actions qualification. The lead rechecks the current target, incoming changes, approved head and expected merge content before landing.

Preserve public APIs, package manifests/exports, lockfiles, dependencies, generated code, policies, guard rules, protected scripts, spawn allowlist, Godfile limits and waivers. Preserve all production source except the three A19 presentation paths below. No added package, public entry, service, registry, mock, skip, suppression, waiver or approval environment. All existing test names, cases, assertions, fixtures, helper order, timeouts and spawn declarations remain byte-identical apart from the exact A18 specifier replacements. No tests move or change discovery. Tests, builds, typechecks and repository gates run only in Linux Actions; installed applications and user data are outside this write-set.

During review, the separately owned Atlas polishing PR #1912 merged as `d7faf0c8f69a13691c105ff01006896fee21e588`. All 22 incoming paths are retained in this baseline and no path intersects either implementation write-set. Other open changes, including older PR #1769's ledger and Board work, are not imported or overwritten. Any further target advance is reconciled explicitly before integration.

### A18 — Exercise existing public package contracts

**FR / DP.** Cross-package test consumers use already declared public interfaces whose canonical implementations they currently reach through private relative paths. Retarget only the seven boundary identities below; do not add exports or dependencies to manufacture a clean graph.

| Test or fixture | Original blob | Exact replacement |
| --- | --- | --- |
| `packages/client/test/actions-transfer-download.test.ts` | `cfca559d4571517dd1e9b69c5525066b20524958` | `../../schema/src/actions` → `@orchestra/schema/actions` |
| `packages/client/test/actions-transfer-fixture.ts` | `7bf081a0eadaeebd3b530c65d8517a76fe84813b` | Same single Schema replacement |
| `packages/client/test/actions-transfer-upload.test.ts` | `fe34b39f37c35431fe1413d97f500f43e9ea95eb` | Same single Schema replacement |
| `packages/server/test/actions-http-fixture.ts` | `b2a29915d14cbc9246d9f41210874171ab6f4a85` | `../../client/src/generated/index` → `@orchestra/client` |
| `packages/app-shell/test-browser/lean-tool-preservation.test.ts` | `7648cc48cd56a8f7e518baa340bcea229b5096e8` | `../../session-ui/src/components/message-part` → `@orchestra/session-ui/message-part`; `../../session-ui/src/context/data` → `@orchestra/session-ui/context` |
| `packages/app-shell/test-browser/prompt-attachments.test.ts` | `83588e610dce9a44749dc951dccf0abbd13fdaaa` | Type-only `../../session-ui/src/v2/components/prompt-input/types` → `@orchestra/session-ui/v2/prompt-input/types` |

Each Client/Server/type-only replacement occurs once. Both Lean replacements occur twice, in the existing `typeof import` and `solidDom` argument; preserve each pair and the original awaited import order. Reversing the nine literal replacements must recover all six original files byte for byte, including their final newline. The private attachments implementation and Core assembly fixture imports remain unchanged.

The Schema and direct Session UI exports point to the same files. Client's existing root reexports the same generated `Orchestra`; its other entry reexports must remain unchanged. The Session UI context barrel reexports the same Data provider and ToolPartSlot. The preceding awaited message-part load already reaches that barrel through part-maps; the existing Solid DOM resolver applies the same physical-path suffix to imports and reexports. Preserve that single module/context identity, without changing the loader or adding an alternate resolver. Client, Server and App already declare their corresponding dependencies.

Remove exactly the seven matching R5 rows from `script/boundary-ledger.json`, original blob `21037427564dd1912f1e378eecb253e58ef59c51`. Keep every other entry and its order. Expected boundary result: 61 existing debts (53 R5, eight R7), zero new and zero stale; this remains an expectation until CI. No change to the checker or its policy.

**Acceptance.** Independent exact reversal and package-resolution review; existing Client transfer download/upload tests; the five existing direct Server-fixture consumers `test/actions-gitlab-dispatch-http.test.ts`, `test/actions-http.test.ts`, `test/actions-resource-query.test.ts`, `test/actions-run-rename-http.test.ts` and `test/actions-workflow-dispatch-http.test.ts`; existing App Lean-preservation and prompt-attachment browser tests under the normal browser conditions/preloads. Confirm that complete reader closure against the pinned tree before dispatch. Run canonical package `bun typecheck` for Client, Server and App. Client's canonical typecheck includes src only; its changed test files are exercised by the selected test runs and are not claimed typechecked by that command. Real network/socket, raw-byte, native-spawn and existing negative cases retain their original behavior. Record nested child results separately instead of summing them into an inflated pass count.

CLI's installed-distribution fixture, codegen's undeclared Schema dependency, unexported Core helpers and Script's undeclared Core dependency are excluded. They require their own ownership/distribution work; no debt is silently reclassified.

### A19 — Separate Board decision editing from financial reporting

**FR / DP.** A contributor can change the decisions presentation without traversing the financial report. Move the existing decision component into a private sibling and give the already shared sheet one internal owner. Preserve the existing `money.tsx` entry and its exported values.

**Write-set:** modify only `packages/app-shell/src/orchestra/chapters/board/money.tsx` (original blob `9e5e72791db78f008e788f80e6c3fa8c90195eba`); create siblings `decision-panel.tsx` and `sheet.tsx`. Move the entire existing `DecisionsPanel` declaration literally (original lines 304–476). Move the existing `Sheet` declaration and its comment literally (lines 63–91), adding only its internal `export`. In money, replace the moved code with an explicit `DecisionsPanel` reexport and a `Sheet` import, removing only now-unused imports. The existing money CSS import stays in money.

The decision leaf imports only Solid's existing primitives, `useLanguage`, `against`/`chain`/`Decision` from model, `decidedKey` from keys and the new Sheet. The Sheet leaf imports only Solid's `onMount`/`JSX` and `useLanguage`. Neither leaf imports money, Board, extras, controller, router, SDK or backend runtime. No package export or caller retarget is introduced.

**Lifetime and behavior.** Preserve all moved function signatures and bodies, four local decision signals, reactive prop reads, decision-chain derivation, failure handling, return values, onOverturn arguments/order, requestAnimationFrame scheduling, DOM selector and scroll options. Sheet retains one local DOM ref, its original onMount focus, markup, ARIA, scrim and close callbacks. Preserve the caller's existing Match and owner lifetime in extras; no wrapper component, new root, provider, effect, memo, dynamic import or keyed semantics. Keep MoneyPanel, SettingsPanel, ProofPanel and SpendChip bodies exact. Do not modernize existing state, fix unrelated interactions or change CSS, strings, translations, controllers, models, tests, Session or timeline in this cut.

**Acceptance.** Independent exact source mapping and import-closure review; verify the facade reexports the same component function and all existing caller imports stay intact. Run the existing `test-browser/board-money.test.ts` (real Board entry, SDK transport fixture, decision chain/overturn, money, settings and proof-to-decision navigation) and `test-browser/board.test.ts` with their existing browser conditions/preloads, plus App package typecheck. The money test has one outer wrapper and six child cases; its data-focus assertion does not establish real scroll or Sheet activeElement behavior. Those unchanged focus/scroll operations are covered by source preservation, without claiming a missing DOM assertion. These are source-component/runtime tests, not installed Desktop or production performance measurements. Session/timeline production source is unchanged, so this cut does not trigger their benchmark gate.

### Qualification and delivery

After composition, run the unchanged full boundary, Godfile, spawn-import, skill-inventory, Schema/Protocol export and repository guard commands in Linux Actions. Qualification snapshots have a sole identified product parent and only declared request/wrapper additions. Validate the source/tree identity, exact normalized selection, actual command exits, bounded timeouts, unchanged tracked source and generated/policy artifacts. New temporary wrappers stay outside product commits.

Use one existing qualification packet for the outcome: append `docs/architecture/evidence/modularity/qualification.md`, and add the source-bound `a18-a19-receipt.json` plus the two independent `source-review-a18.json`/`source-review-a19.json` receipts in that directory. Freeze the tested source and distinguish any final documentation-only delta. PR descriptions record final checks and actual integration readbacks, avoiding self-referential evidence commits. Failures remain recorded with their correction; a whole-suite, installer or cross-platform pass is not inferred from this change-scoped qualification.

Each implementation remains independently reversible by a normal revert; preserve the public facade and historical evidence. Expected line/debt reductions are reported as observed metrics only after the actual source and gates confirm them.

## A20–A22 frozen amendment — remaining internal boundaries and current navigation

Frozen on 7 December 2026 before implementation. The lead reviewed the exact source slices, caller closure, transaction policy and preservation requirements against the baseline below. A20, A21 and A22 are released only after this amendment is committed. Independent source review and Linux qualification remain required before integration.

### Source baseline and closed scope

Repository: `gustavomhss/hugr-orchestra`.

Baseline: `dev@e269fcfce8e58a49b215470b30b8a56d2817d79a`, tree `6a80d44dffd27ec90890c75172b406b42e9d04f0`.

| Original path | Git blob |
| --- | --- |
| `packages/core/src/review-toolkit/analyze.ts` | `5e0e2b086f9172ee3af1338f309d113862e7188e` |
| `packages/core/src/board/board.ts` | `8a9e42b74c418e14d4cf9188fc992ffd621c11ee` |
| `packages/core/src/board/service-contract.ts` (read-only) | `063c0b5fa1f8545984f1b08e5646e96dc60a265c` |
| `docs/architecture/restructure-plan.md` | `6e5620781eef67a3cc68480b75cda178fb17d32e` |
| `docs/architecture/module-scaffold-exit.md` | `a7cd9f546cc796f3180b79a7820c0cfae8971447` |
| `docs/architecture/monolith-map.md` | `d06cafc23fac3c113661e8cc80b1d9fead7c01aa` |
| `docs/architecture/phase-plans/70-90.md` | `f340d61b1edf002cb49d9123ee0421252267b4aa` |

The Board source is `packages/core/src/board/board.ts`; neither `packages/core/src/board.ts` nor `packages/core/src/orchestra/board.ts` is its source path.

The three write sets are disjoint. A20 and A21 each contain exactly two production files; A22 contains exactly four documentation files. The lead owns the canonical contract append and subsequent qualification packet. No author changes those integration files without a separate assignment.

Preserve all other source, tests, public exports, package manifests, lockfiles, generated code, Schema/Protocol/Client files, database schemas/migrations, policies, References, service tags, native files, skill payloads, paths used by installed runtimes, guard rules, protected scripts, spawn allowlist and Godfile waivers/500–750 limits. No new package, dependency, registry, public package entry, service, cache, test skip, mock, suppression or approval environment.

Root `AGENTS.md` applies. Direct reads found no additional `packages/AGENTS.md`, `packages/core/AGENTS.md`, `packages/core/src/AGENTS.md` or `packages/core/src/review-toolkit/AGENTS.md`; the current `packages/core/src/board` directory has no `AGENTS.md`. This finding is pinned to the baseline and must be rechecked if an intervening commit adds applicable instructions.

All tests, builds, installs, typechecks and repository gates execute only in Linux Actions. Local work is limited to fetched source, static transformations, source mapping and hashes. Session/timeline and installed applications are outside this wave.

### A20 — Give confined analysis inputs one private owner

**FR / DP.** Review analysis orchestration currently also selects and stages copied workflow, JavaScript/TypeScript, Python and SQL inputs. Move that cohesive input boundary into a private `analyze-input.ts`, retaining the existing orchestration, public facade and all policy differences.

**Closed write set:**

1. `packages/core/src/review-toolkit/analyze.ts`
2. New `packages/core/src/review-toolkit/analyze-input.ts`

**Literal source slice.** Move original physical lines 525–719 inclusive: 195 physical lines, 180 nonblank lines. This includes `workflowStaging`, `workflowUnavailable`, `sourceStaging`, `sourceUnavailable`, `sourceSelection`, `sourceName`, `regularSource`, `workflowSelection`, `pythonUnavailable`, `pythonSelection`, `copiedFile`, `pythonName`, `regularPython`, `sqlUnavailable`, `sqlSelection` and `regularSql`, with their comments. Preserve each function signature and body byte-for-byte, except adding the necessary `export` modifiers to functions consumed by the facade. Keep the private traversal/name helpers private to the new file.

The new file imports the existing canonical `FSUtil`, `ReviewNativeFiles` and Effect definitions plus the same filesystem/path APIs. An explicitly type-only `RunInput` import from `./analyze` is allowed; it must not become a runtime import or cause another value back-edge. No runtime import of the orchestration facade, analyzer adapters or result composition is allowed. Do not move `RunInput`, `Failed`, `Lane`, `Status`, `Check`, Context References or the existing `analyze-contract.ts` leaf.

The facade imports the ten moved functions it already uses: both staging functions, all four selection functions and all four unavailable classifiers. Reexport `workflowStaging` and `sourceStaging` from their original public facade as the same bindings, without wrappers. Existing readers keep their current import paths. Remove only imports made unused by the literal move; retain `mkdir`, `writeFile`, path and the orchestration's other dependencies. Hook type aliases and call sites may continue to refer to the imported unaliased names, keeping their bodies intact.

**Preservation boundaries.**

- Keep `Effect.acquireRelease` creation, scope, release operation, cleanup ordering, prefixes and error strings exact. No staging work moves to module initialization.
- Preserve the workflow `.github/workflows` restriction, YAML matching, 10,000-input bound, candidate sorting, parent `lstat` order, symlink refusals and head/base absence distinctions.
- Preserve source and Python extension sets, lexical containment, physical copied-tree traversal, sorting, absolute/relative handling and exact refusal classifications.
- Preserve SQL's current `FSUtil`/`realpath` algorithm as written. Do not unify it with `copiedFile`, change containment policy, normalize errors or repair unrelated behavior in this extraction.
- Preserve `RunInput` semantics, native qualification, raw reports/path maps/stderr, `workspaceExecuted`, head/base interpretation, no-input behavior, rule selection, cache keys, pipeline, retained artifacts and pagination.
- `BeforeSqlSelection`, `ObserveCatalog`, `ReadDiagnostics`, `ReadImpact`, `baseCache`, the scratch-copy owner and all process/confinement calls stay in `analyze.ts`.
- `ReviewAnalyze.workflowStaging` and `ReviewAnalyze.sourceStaging` retain callable identity through direct reexports. The public package export manifest stays unchanged.

**Exact existing correctness selection, in this order:**

```text
test/review-toolkit/analyze.test.ts
test/review-toolkit/actionlint-analyze.test.ts
test/review-toolkit/actionlint-conformance.test.ts
test/review-toolkit/oxlint-analyze.test.ts
test/review-toolkit/ruff-analyze.test.ts
test/review-toolkit/squawk-analyze.test.ts
test/review-toolkit/zizmor-analyze.test.ts
```

Run via the existing Core `test:ci` path in Linux Actions with its existing preloads and sandbox/native preparation. Do not claim the native branch from an unqualified-host refusal. The logs must identify the effective native qualification/jail and Omni verdicts; an existing conditionally registered Windows case is not a Linux execution. If a required Linux native branch does not execute, record that coverage as open rather than widening a skip or counting a refusal as native conformance.

The witnesses exercise the real `ReviewAnalyze` entry, copied Git trees and current pinned scanners. In particular, `actionlint-conformance.test.ts` directly verifies failed staging acquisition and successful cleanup; Oxlint/Ruff/Zizmor cases exercise selected paths and symlink/escape refusal; Squawk covers unreadable SQL input and first/selected inputs. The general analyzer file preserves orchestration/retained-output checks. Test source remains unchanged.

**Acceptance.** Independent function-by-function source mapping; original blobs verified; exact public reexport/import closure and absence of a new runtime SCC; the seven-file selection above; Core package `bun typecheck` through Actions; existing boundary/Godfile/guards checks. The original 803 nonblank-line facade should lose the 180-line body slice plus its unused import(s), offset only by necessary imports/reexports. Report measured final counts; do not compress code or claim a total-source reduction.

**Rollback.** Revert only the A20 source delta to the pinned original and remove the private leaf; no data, API or manifest rollback is involved.

### A21 — Give Board issue content one private owner

**FR / DP.** Owner-authored notes and issue attachments have one cohesive write responsibility distinct from project/issue planning and queue orchestration. Move those existing methods into `board/issue-content.ts`, while the Board layer remains the sole owner of transaction policy, service acquisition and event publication.

**Closed write set:**

1. `packages/core/src/board/board.ts`
2. New `packages/core/src/board/issue-content.ts`

**Literal source slices.** Move the five property implementations `note`, `attach`, `editNote`, `deleteNote`, `removeAttachment` from original physical lines 1244–1385 inclusive, including both secret-handling comments. Move `ownerNote` from original lines 1582–1596 inclusive. Combined: 157 physical lines, 153 nonblank lines. Method signatures, `Effect.fn` names, generator bodies, helper body, comments and relative ordering remain literal, apart from uniform indentation needed for the private factory.

Use one synchronous private factory named `make`, exposed through the new file's `BoardIssueContent` self-export namespace. It receives the existing captured `write`, `credentials` and `global` values as parameters with those same names. It creates no service, Effect scope, state, cache or task. Its returned shape is checked against `Pick<Interface, "note" | "attach" | "editNote" | "deleteNote" | "removeAttachment">` from the existing type-only `service-contract.ts`.

The generic type for the passed `write` must preserve the existing storage-defect exclusion (`SqlError` and `EffectDrizzleQueryError`) rather than widening, swallowing or recategorizing errors. Type-only annotations required to represent the existing closure are permitted; changes to its implementation are not. `Credential.Interface` and `Global.Interface` are existing canonical type contracts, not new service definitions. No import, including type-only, may return from the new leaf to `board.ts`.

Keep all `yield* Database.Service`, `EventV2.Service`, `Credential.Service`, `AppProcess.Service` and `Global.Service` acquisitions at their original locations. Keep `quiet`, `write`, `reading`, all other helpers, poll setup, service tag, `layerWith`, default `layer` and `node` in `board.ts`. Immediately before the existing `Service.of` construction, after the original poll setup, construct the one `BoardIssueContent.make(write, credentials, global)` object. Replace the five methods at their original property positions with direct references to that object's same five functions. No forwarding wrappers, object spread or reordered public properties.

Move `fs`, `Integration` and `CredentialTable` imports with their sole moved uses; retain the canonical `Credential` and `Global` value imports in the Board layer for its unchanged service acquisition. Retain `path`, `BoardNoteTable`, `BoardAttachmentTable`, row projectors and any other imports that still have original readers. The leaf imports the existing Schema Board/Integration values, canonical SQL tables, shared error classes and helpers directly. Do not redefine IDs, error constructors or table objects.

**Preservation boundaries.**

- Preserve the one immediate transaction per write, the same transaction-scoped `BoardMoney.evaluate`, and the existing `board.changed` publication only after commit. Pass the original `write` closure; never copy its implementation into the leaf.
- Preserve note ownership/no-op/not-found refusals, exact error messages, activity actor/actions, before/after values and response shapes.
- Preserve attachment ID generation and content validation order; secret values reach only the credential store, while Board rows and events retain only the label.
- Preserve file base64 decoding, `global.data/board/<id>/<basename>` path construction, file write order relative to transaction operations, credential creation/deletion and the existing failure behavior.
- File removal remains after the committed removal result, with the same `fs.rm(path.dirname(file), { recursive: true, force: true })`; do not introduce cleanup/failure-policy changes.
- Keep the existing public `Board` namespace, `Service`, `Interface`, errors, layers, node and all reader paths. No new public package export.

**Exact existing correctness selection, in this order:**

```text
test/board.test.ts
test/board-budget.test.ts
```

Run via Core `test:ci` in Linux Actions with the current fixture/SQLite/Effect layers and Omni control. The first file calls the public Board service and verifies append/refusal behavior, note author restrictions, no-op/missing-note errors, secret exclusion from reads/rows/events, credential deletion and forecast effects; the second guards the unchanged shared budget/forecast behavior. No replacement mocks, copied algorithms, assertion edits or test-name filters.

**Acceptance.** Independent literal-method/helper mapping; same original closure and captured services; stable public function/type/error/table identity; the two-file selection above; Core package `bun typecheck` through Actions; existing boundary/Godfile/guards checks. Record actual source counts. This bounded ownership extraction need not drive the remaining Board facade below 750 lines, and does not authorize other Board refactors.

**Rollback.** Revert only A21 to the original Board blob and remove the private leaf. Existing persisted notes, attachments, credentials and paths require no migration or data rollback.

### A22 — Distinguish historical scaffolding baselines from current obligations

This new amendment narrowly supersedes S5's earlier instruction not to edit `module-scaffold-exit.md` or phase plans, solely for the notices/checkpoint below. Historical measurements, receipts, plans and qualification verdicts remain intact. No archive deletion or retrospective relabeling of a run is authorized.

**Closed write set:**

1. `docs/architecture/module-scaffold-exit.md`
2. `docs/architecture/monolith-map.md`
3. `docs/architecture/phase-plans/70-90.md`
4. `docs/architecture/restructure-plan.md`

Insert the following notice directly after each existing document title, preserving the old body and its historical numbers verbatim.

#### Notice for module-scaffold-exit.md

> Historical scaffold checkpoint. The counts and exit conditions below describe the original P5 rehearsal and are retained as its evidence; they are not the current repository inventory. The phase plan is now tracked at [phase-plans/70-90.md](phase-plans/70-90.md). For the current ownership and exports, use [the registry](../../script/module-architecture.json); for subsequent changes and actual execution limits, use the [modularity contracts](modularity-contracts.md), [qualification packet](evidence/modularity/qualification.md) and [current scope checkpoint](restructure-plan.md#current-scope-checkpoint--7-december-2026).

#### Notice for monolith-map.md

> Historical source map. The measurements and implementation-status statements below retain their original baseline identities. Current paths and ownership are recorded in [the registry](../../script/module-architecture.json), while the [modularity contracts](modularity-contracts.md) and [qualification packet](evidence/modularity/qualification.md) record later changes and their limits. Use the [current scope checkpoint](restructure-plan.md#current-scope-checkpoint--7-december-2026) to distinguish remaining obligations from completed migrations; do not restart an old migration from this map alone.

#### Notice for phase-plans/70-90.md

> Baseline-scoped plan. The measurements, cards and rehearsal exit conditions below describe the cited 70–90 scaffolding baseline. Later product migrations and internal cuts are tracked in the [modularity contracts](../modularity-contracts.md), [qualification packet](../evidence/modularity/qualification.md) and [current scope checkpoint](../restructure-plan.md#current-scope-checkpoint--7-december-2026). Preserve the historical decisions and receipts when reconciling current work. This plan does not by itself establish completion of the 0–100 acceptance matrix.

Append this checkpoint to restructure-plan.md without modifying earlier chronological receipts:

#### Current scope checkpoint — 7 December 2026

This checkpoint is pinned to `dev@e269fcfce8e58a49b215470b30b8a56d2817d79a`, tree `6a80d44dffd27ec90890c75172b406b42e9d04f0`. The [registry](../../script/module-architecture.json) contains 34 packages and 31 Core domains. The [A18–A19 qualification](evidence/modularity/qualification.md) records 61 boundary debts and 380 legacy Godfile warnings at its actual tested source; these measurements are evidence for that qualification, not new executions at this checkpoint. A large-file warning is not an instruction to split a file without an independent responsibility.

The runtime/declaration package graph and the completed contract, Maestro/Continuity/engine, legacy V1 and SDK work must not be reconstructed from historical plan names. The [frozen contracts](modularity-contracts.md) preserve those boundaries. The Core file-level static value graph, domain aggregation graph and dynamic execution graph have different scopes; the qualification packet does not claim that every one is acyclic.

Remaining work is tracked by evidence and ownership: retire the explicitly inventoried boundary debts through real consumer changes; isolate the confined Review input boundary and Board issue-content writes under A20/A21; reconcile the outstanding toolkit recipe/asset ownership target before any movement; and close the functional qualification, recoverability, archive-disposition and onboarding obligations in sections 8–9 with their own source-bound receipts. An obligation absent from the current packet is not automatically a demonstrated product failure. Old Atlas UI coverage requires its separate functional mapping, and installed/cross-version/platform scenarios require their declared environments. Session/timeline changes are outside A20–A22 and retain their production-baseline prerequisite.

The notices in [module-scaffold-exit.md](module-scaffold-exit.md), [monolith-map.md](monolith-map.md) and [the 70–90 plan](phase-plans/70-90.md) distinguish their historical baselines from this checkpoint. They do not replace the original evidence or declare the entire 0–100 plan complete. Optional campaigns listed in section 10 remain separate.

**Acceptance.** Static review verifies the four exact documentation paths, all relative links/anchor destinations and preservation of every old body byte outside the title-adjacent insertion and final append. Do not update historic counts, job colors or claims to match current numbers. A22 does not require product-suite reruns; run only the existing final composed documentation/architecture gates the lead selects under the campaign cadence.

**Rollback.** Remove the four added notices/checkpoint blocks, restoring the exact pinned documentation blobs. No runtime rollback.

### Composition and evidence

Author A20 and A21 separately from the same frozen source or an independently proved source-identical descendant. Each artifact records original Git blobs, source ranges, exact mapping, final newlines and resulting Git/SHA-256 hashes. Verify both sets independently before composing. A22 is disjoint and follows the approved literal notices above.

Run each focused product selection once on the qualified composed source after source review; do not duplicate nested child counts or relabel earlier successes as new execution. A shared Core typecheck and repository gates may qualify both source cuts when their exact common source is recorded. No full suite is triggered solely by a docs append. The final merge must preserve incoming source changes, have the reviewed head/base ancestry and reproduce the qualified tree.

### Remaining commitments outside the 61-entry ledger

| Commitment | Current observed evidence | Concrete disposition |
| --- | --- | --- |
| Current navigation and scaffold status | Exit file still carries 29-package/735→487 baseline and says the plan is outside the branch; current registry has 34 packages and the plan is tracked. | A22 notices and one current checkpoint; preserve all old receipts. |
| Cohesive private implementation owners | ReviewAnalyze mixes confined input acquisition with orchestration; Board mixes issue-content writes with planning/queue service composition. | A20/A21 closed two-file cuts and existing real witnesses above. |
| Toolkit recipe/asset owner, 70-D | Registry still targets `modules/backend-toolkit`; that module is absent, while packs and generated entry skills remain under Core. `OutputInspector` already has its canonical Core owner. | Separate reader/generator/default/provenance inventory and owner decision before any pack movement; keep acquisition/host/process engine in Core. |
| Retired/unused disposition, 80-D | Registry explicitly marks `packages/effect-sqlite-node` unused and says removal needs a lockfile change. Vendored github-copilot is separately intentional. | Confirm current consumer/build/lock closure before a separately scoped removal or documented retention. No blind deletion or provider changes. |
| Functional qualification, 80-C / 90-A | The packet retains the old nine-case Atlas UI gap, a failed historical full run and bounded later receipts. | Independent Atlas functional mapping and exact execution contract; then the required final matrix. Existing V2 tests do not prove all legacy cases equivalent. |
| Recovery/distribution, 90-B and section 8 | The plan and packet distinguish current-source/Linux witnesses from installed, cross-version, other-platform and full data scenarios. | Reconcile durable receipts by source/artifact/OS/CPU/ABI; leave required unexecuted scenarios open. No installed app actions in this wave. |
| Complete archive/ownership/onboarding closure, 90-C/E | The plan requires all campaign/spec/research/history items classified, durable restore before removal, and a cold onboarding exercise. The current modularity packet is not that exhaustive closure. | Inventory and receipt reconciliation; do not erase old corpora, claim absent evidence is a failure, or claim 100 from the local cuts. |
| Godfile backlog | Existing final gate reports 380 warnings, including tests, locales and generated files; limits and waivers are unchanged. | Prioritize only proven responsibility boundaries. A20/A21 are two such cuts; no 380-file extraction program. |

The audit has not executed a new check, mutated a repository ref, edited product source, operated an installed app or claimed that every remaining obligation is a currently failing feature.

## A23–A25 — Public test imports and ownership of Node-compatible CI bootstrap

**Frozen source baseline:** `e269fcfce8e58a49b215470b30b8a56d2817d79a` on dev. These three cohorts are independent of A20–A22 and of open startup, runtime and Atlas work. The lead composes the shared ledger/manifests/lock delta. This amendment authorizes only the write-sets below after its contract commit; qualification remains exclusively GitHub Actions Linux. Preserve installed instances and do not execute project tests, typechecks or builds locally.

**Shared ledger baseline:** `script/boundary-ledger.json`, blob `016021dd2ff10a2dd2cb90c47aa8df6f7d8210df`, has 61 entries (53 R5, 8 R7). Remove only the ten listed R5 keys after their source changes; retain every other ledger byte/entry, rule and rationale. Expected composed result is 51 entries (43 R5, 8 R7). A23 removes three; A24 five; A25 two. The lead owns the shared ledger edit. No R7 entry is reclassified, no exception is added and no checker/architecture policy is weakened.

### A23 — CLI distribution proof uses the existing Schema contract

**FR / DP.** The installed-distribution proof consumes the same exported Schema values through their existing public package entries. Preserve the fixture, installed runtime checks, failures and build/cleanup behavior.

**Write-set:** only `apps/cli/test/fixture/distribution-native-proof.ts` (blob `e4dc82a2234840d2c64e123e86d00397da84a485`) plus the lead's three matching R5 ledger removals. Replace exactly these three import specifier strings once each; preserve all other bytes, including EOF.

| Existing specifier | Replacement |
| --- | --- |
| `../../../../packages/schema/src/skill` | `@orchestra/schema/skill` |
| `../../../../packages/schema/src/location` | `@orchestra/schema/location` |
| `../../../../packages/schema/src/schema` | `@orchestra/schema/schema` |

The CLI already declares `@orchestra/schema: workspace:*` in `apps/cli/package.json` (blob `2f99bdf2e7be3b9b1d3d387f1d1278a2b56f27dd`). Schema's existing explicit exports (manifest blob `d33f9ca6cebf6ebc635cdbcd1995f55c02fba73d`) resolve to the identical source files: Skill `32b8818b030402c63b9e5f49c11a92eff4aeebca`, Location `c01ce36372a698a289b1591466d4b01b323543d9`, and Schema `d19a39b9708cfcaeedc1d7c62503afbadfee5dd7`. No manifest, lock, export, Schema source or production CLI byte changes belong to A23.

**Reader and discovery closure.** All 65 TS/JS source files in the pinned CLI test subtree (tree `d2a8063ea59649b094a2656489e252985ef90584`) were read. Direct proof-fixture readers are `test/distribution-native.test.ts`, `test/distribution-windows.test.ts`, `test/fixture/distribution-musl-guest.test.ts`, `test/fixture/distribution-native-curl.ts` and `test/fixture/distribution-native-npm.ts`. All remain byte-identical. A Linux qualification inventory checks any other operational reference before claiming repository-wide closure; an incomplete GitHub search is not evidence of absence.

**Acceptance.** Independent exact reversal and resolution to the three same source blobs; canonical CLI typecheck; selected Linux CLI `./test/distribution-native.test.ts` under the real hosted test-ci/native-artifact setup. Preserve `apps/cli/bunfig.toml` (blob `b63db7a054a18092d613327093aaec2acba606b2`): normal test-guard and Omni-control preloads, plus the existing top-level OpenTUI preload. Keep the fixture's Bun 1.3.14, RUNNER_OS/host/architecture checks, its 1,800,000 ms build setup, 600,000/900,000 ms curl/npm tests, cleanup and nonce-bound Omni proof intact. Record actual build/installer/public-launcher/rollback results and source/tree identities. Do not replace this with a mocked fixture run. Linux proves the selected Linux host; this amendment does not claim fresh Darwin, Windows or musl qualification. Existing shared-platform source equivalence is recorded separately.

### A24 — Give the CI bootstrap implementation to the Script library

**FR / DP.** CI package selection, request validation and argument normalization have one canonical tooling owner. Keep the existing root entry paths because hosted workflows load them through Node before Bun installation. This is an implementation move with compatibility shims, not a dependency change or test relocation.

**Existing write-set and source pins:**

| Path | Frozen Git blob |
| --- | --- |
| `script/test-ci-request.ts` | `a963eb8de2b4dd70f4b18e77147ab337040b7227` |
| `script/test-ci-package.ts` | `a10c7b04ca6633f688b62069a9a9832aaa4543dd` |
| `script/test-ci-location.ts` | `ee07aaf93c54fa935e6c4e9d845aa73af3b464ee` |
| `script/test-ci-paths.ts` | `b6977405d4dd8b2db95f3926f2a0322fd511357e` |
| `packages/script/test/test-ci-bootstrap.test.ts` | `c446c736a98254fff930f1e0292ca4f984a42cec` |
| `packages/script/test/test-ci-location.test.ts` | `eaeb2220bdbfccc98bfe391ebb161bf14aab971b` |
| `packages/script/test/test-ci-package.test.ts` | `67f66bb1929c2eefa23ce89484784130944e585e` |
| `packages/script/test/test-ci-paths.test.ts` | `971b8fdb7efd0cdb538f25f887d25ef50fb5952b` |

**Create exactly four absent canonical files:**
`packages/script/src/test-ci-request.ts`,
`packages/script/src/test-ci-package.ts`,
`packages/script/src/test-ci-location.ts`,
`packages/script/src/test-ci-paths.ts`.
Their absence was checked in the pinned `packages/script/src` directory.

Copy each original root implementation literally to the corresponding canonical file. In the new `test-ci-package.ts` only, replace the single `../packages/script/src/module-catalog.ts` import with `./module-catalog.ts`. The new location file's existing `./test-ci-package.ts` import is already correct and remains literal. Request and paths implementations remain exact copies. Preserve all signatures, exported names/types, errors, ordering, return values, parsing/normalization and containment checks.

Replace each original root file with exactly its relative ESM compatibility reexport, with one trailing LF:
`export * from "../packages/script/src/test-ci-request.ts"`,
and equivalently package/location/paths. These root shims import no package alias, Bun module, external dependency, environment mutation or eager effect. Keep the `.ts` extensions needed by Node type stripping. Do not add exports or dependencies to Script's manifest.

In the four Script tests, change only these five static import specifiers:

| Test | Existing import | Replacement |
| --- | --- | --- |
| `test/test-ci-bootstrap.test.ts` | `../../../script/test-ci-location.ts` | `../src/test-ci-location.ts` |
| `test/test-ci-location.test.ts` | `../../../script/test-ci-request.ts` | `../src/test-ci-request.ts` |
| `test/test-ci-package.test.ts` | `../../../script/test-ci-package.ts` | `../src/test-ci-package.ts` |
| `test/test-ci-package.test.ts` | `../../../script/test-ci-request.ts` | `../src/test-ci-request.ts` |
| `test/test-ci-paths.test.ts` | `../../../script/test-ci-paths.ts` | `../src/test-ci-paths.ts` |

The bootstrap test contains a second textual occurrence of the location path in `new URL(..., import.meta.url)` inside its Node child setup. **Do not replace that occurrence.** Keep both Node child URLs pointing at the original root location/request shims so the existing test continues to exercise pre-install compatibility. Its existing Core tmpdir fixture edge remains untouched and ledgered. All other test bytes and all test names/locations remain exact.

**Closed dependent import graph.** Canonical request/paths contain no imports or global runtime operations. Canonical location depends only on Node fs/path and canonical package; package depends on existing Script ModuleCatalog `c0439d3e356a42db80a2f1397837c33b1514a170`; ModuleCatalog depends on Node path and existing ModuleResolver `7c6b5a4a2d998ebb411f2e57dcda254e7bb71293`, which has no external import. Preserve both existing modules exactly.

A pinned read of all 108 TS/JS/YAML files under root `script/` and `.github/` found operational readers in `script/test-ci.ts`, `script/test-ci-upload.ts`, `.github/workflows/test-ci.yml` and `.github/workflows/distribution-bundle.yml`, plus the old location→package edge. Preserve those four operational readers exactly. In particular, preserve the actual plain `node --input-type=module` loads before setup-bun and the after-setup loads. Keep root upload unchanged, including its import of the paths shim. The three existing Core request consumers (`distribution-bundle-workflow.test.ts`, `omni-expect-guard.test.ts`, `test-ci-request.test.ts`) and Core's `test-ci-upload.test.ts` keep their imports, files, preloads and four R5 debts unchanged. A qualification inventory reviews any additional operational readers; historical docs/ledger receipts are not automatically active selectors, and zero-reader claims require complete inventory.

**Acceptance.** Independent byte mapping/reversal: request, paths and location canonical bodies equal their original blobs; package differs only by the one authorized ModuleCatalog literal. Verify each shim and canonical export resolves to the same implementation value, without duplicating a module, wrapper function, cache or service. Verify actual Node bootstrap through the unchanged workflow before Bun/install, and the existing child invocation with `node --experimental-strip-types --input-type=module`. Preserve failure cases for bad selectors, ambiguous/legacy selectors, registry/manifest mismatch, traversal, symlinks, unowned/out-of-root manifests and ordered file/filter arguments.

Run canonical Script typecheck and these exact Script tests under unchanged `packages/script/bunfig.toml` (blob `6a7a84a36a8a7ca8625c92217cf090743d8a42d2`, only test-guard):
`./test/test-ci-bootstrap.test.ts`,
`./test/test-ci-location.test.ts`,
`./test/test-ci-package.test.ts`,
`./test/test-ci-paths.test.ts`.
Run the existing Core consumers `./test/test-ci-request.test.ts`, `./test/distribution-bundle-workflow.test.ts`, `./test/omni-expect-guard.test.ts` and `./test/test-ci-upload.test.ts` under unchanged Core's three preloads (test-guard, Omni control, Core preload). These validate the preserved root API and policy readers. Do not move those tests to Script or replace their preload contract in this cohort. Separate process counters and actual verdicts; a Script run without Omni control does not imply an Omni-control pass.

### A25 — Declare the real development contracts of Codegen and Storybook

**FR / DP.** Two existing test/mock type consumers use already published workspace contracts and declare their actual development dependencies. No new export is invented.

**Write-set:**
| Path | Frozen Git blob |
| --- | --- |
| `tooling/httpapi-codegen/test/capability-contract.test.ts` | `54f6d08992584b7e2b6b4805e1159980afd6cc85` |
| `tooling/httpapi-codegen/package.json` | `72c383d240c98fbc21e463cb60b3b3533fbd7553` |
| `apps/storybook/.storybook/mocks/app/context/platform.ts` | `6cd85705ba1041d610bee9842caa3fbd6458b20e` |
| `apps/storybook/package.json` | `61a8b2cfa27ff15cc6a5bf113273fa6cb67ae98c` |

The shared root `bun.lock` starts at Git blob `0553dfc82177a3eabc0f9ebd56186a8f69454c26`; the lead owns its two corresponding workspace-development dependency additions and the two ledger-key removals. No other package manifest, lock, generator output or dependency version is in scope.

In Codegen's capability test replace exactly once `../../../packages/schema/src/capability` with `@orchestra/schema/capability`. Add `"@orchestra/schema": "workspace:*"` only to Codegen's devDependencies. Schema's existing `./capability` export resolves to the same source blob `f2d1bf5a52f9995257c296edd4f606e935cac90e`.

In Storybook's Platform mock replace exactly once `../../../../../../packages/app-shell/src/context/platform` with `@orchestra/app`, preserving the `import type` and every mock implementation byte. Add `"@orchestra/app": "workspace:*"` only to Storybook's devDependencies. App manifest `5da1c15d60f305e0257c228cf360737a458a5531` exports root `src/index.ts` (blob `8ac7cb1c427cee96c3b3a6c7654ef162d3db492f`), whose existing type reexport identifies the same Platform declaration in `src/context/platform.tsx` (blob `17ad066cc0a0f87827b4e9e024489727b81fbfee`). Type erasure must preserve the mock's runtime module graph; do not turn this into a value import.

**Lock acceptance.** Lock changes may be prepared as only the corresponding two literal workspace devDependency additions, but canonical generation/validation happens in Linux Actions using the repository-pinned Bun and the existing setup-bun lock-update mode where needed. Read back the generated lock and require it to match the proposed final lock; unexplained transitive/version/manifest churn is outside this contract and blocks that delta. Then require a normal frozen-lock installation, the existing ci-install-lock validator, and a regeneration/readback with no tracked manifest/lock difference on the final candidate. Do not merely hand-edit the lock and infer consistency. Do not modify setup-bun/workflows to relax frozen-lock checks; the existing `allow-lockfile-update` interface is the canonical controlled generation path.

**Acceptance.** Independent resolution/source identity and exact reversal of both import changes; no Schema/Protocol definitions or generated Client source change. Run Codegen `./test/capability-contract.test.ts` with its existing test-guard preload and canonical Codegen typecheck. The existing test exercises actual generated/imported Effect clients, authoritative imports, detail decoding and negative barrel-collision handling; record those actual cases. Run Storybook's existing `bun run build` and App's canonical `bun typecheck` from its package directory through Linux Actions. Storybook has no canonical package typecheck script; do not invoke a direct compiler, add a script/compiler dependency, or claim that the erased mock type import was typechecked by the build or App's command. Its preserved type-only binding to the exact same Platform declaration is established by independent source/export-resolution review. Record this coverage limit and any baseline failures instead of altering unrelated code/config or claiming they passed. No browser interaction, installed-Desktop or runtime Platform coverage is inferred from the type-only mock change.

### Qualification, ownership and evidence

Every cohort remains independently reversible. Independent review compares exact files and source identities against the frozen baseline before publication. The lead alone composes ledger/manifest/lock files; the tooling author writes only A24's twelve files. Do not edit the same paths from multiple agents.

After composition, run the unchanged full boundary and dependency checks, Godfile, spawn-import and required repository guards on the exact candidate. Expected ledger reductions are acceptance checks, not a substitute for preserved runtime behavior. Qualify actual commands, selected files, preloads, exported source identity, lock consistency, tree/SHA and unchanged tracked generated/policy artifacts. Keep any first failed run and its specific correction in the qualification record; do not rename failures as passes.

Temporary CI wrappers/request files have a single identified product parent and stay outside product commits. A qualification-only source inventory may record active imports/selectors, test helper consumers, validators and historical receipts separately using exact paths and source pins. It must not broadly exempt docs or suppress unclassified readers. Evidence/docs receipts are coordinated by the lead in the existing qualification packet; any final documentary-only delta is stated explicitly.


## A26 — restore the nine recurring Atlas browser behaviors on the current V2 interface

Frozen on 7 December 2026 before implementation. The lead accepts the explicit current-UX mappings and coverage limits below. The two test-owned paths are released only after this amendment is committed; independent source review and actual Linux qualification remain required.

### Source and baseline

The inspected product is `e269fcfce8e58a49b215470b30b8a56d2817d79a`, tree `6a80d44dffd27ec90890c75172b406b42e9d04f0`. The current source of `packages/app-shell/e2e/orchestra/chapter-atlas.spec.ts` is Git blob `822182e1eed3640bc0e6b906b6a1cd20196adc02`.

The fresh baseline is [run 47857112519 / job 146760945093](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47857112519/job/146760945093): **1 pass, 8 failures, nine unique cases, zero retries, 4.8 minutes**. Its snapshot is `24bcaf63f90694fd5778c1b4799dc68883b22326`, tree `589bb34df3a55a6f3d6639c4d9b240e9a24d26a5`, sole parent the product above. The sole added path is `.ci-run.json`. Artifact `16077575619` has ZIP SHA-256 `bd8a85d1490bfad1cbb0586c7e813fd9f238343d2445e9b79b2d74e6ae452365`. Preserve that failure and the original log; do not replace it with a later result.

This is a **production bundle** baseline admitted by `test-ci`; it is not a reproduction of the canonical default/dev-server configuration. The earlier full Linux failure remains separately source-bound.

### Why the old renderer is not a recovery route

[Atlas MIGRATION.md](https://github.com/gustavomhss/hugr-orchestra/blob/e269fcfce8e58a49b215470b30b8a56d2817d79a/docs/specs/atlas-2/execution/MIGRATION.md), blob `04bc697f019a86798d666c382916a73aec7701fe`, explicitly records R2 removal of the duplicate renderer and old-URL compatibility. R1 remains historical old-interface evidence. R2 source `4cf4064d36f5d99e40e0bc3fed5b68d6c358a4e9` is recorded there; the integrated campaign is [PR #1836](https://github.com/gustavomhss/hugr-orchestra/pull/1836).

The current `v2/navigation-transition.ts` blob `b49f2b702d4871a0a37149d8c72dd62123d34086` normalizes `experience=1` to 2. Root entry now resolves to `/orchestra/atlas/explore?experience=2&surface=knowledge&corpus=genesis`. `atlas.tsx` blob `20711e4e9f36fea599cd251b4e382cae13dc0584` renders one V2 frame. An `experience=1` test would exercise URL compatibility, not the removed renderer.

Migration explicitly maps History/Genesis to Operations/discovery, Architecture to source-backed explanatory flows, How to the fact-to-context explanatory flow, review to current governance tabs, territory declaration to Ownership, and reconcile to Operations/maintenance. Changes below are declared UI migrations, not claims that obsolete labels still exist.

### Authorized write set

Exactly two test-owned paths:

1. Modify `packages/app-shell/e2e/orchestra/chapter-atlas.spec.ts`.
2. Add private helper `packages/app-shell/e2e/orchestra/chapter-atlas.fixture.ts`.

The private helper may reuse `atlas-v2-synthetic.fixture.ts` and `atlas-v2-synthetic.data.ts` read-only, and add scenario-specific typed data and HTTP overrides. It must remain private to this spec. No production source, shared fixture, route, locale, generated file, schema, export, dependency, ledger, workflow, CI validator, timeout, retry setting or quarantine list is in the implementation write set. Keep both authored files under the existing 500-line threshold without compressed statements or a waiver. Contract/evidence additions are separately owned by the lead.

The nine existing titles remain the stable behavior IDs below. No `skip`, `fixme`, `only`, blanket exception handling, production-channel tag, or exclusion may make them disappear from canonical default discovery. The shared synthetic fixture is admitted as synthetic UI data, never as a real native catalog/index verification receipt.

### Required behavior matrix

| ID and existing title | Required current-UX assertions | Disposition |
| --- | --- | --- |
| A26.1 — every Atlas view renders the store | Current V2 navigation, directory-bound snapshot/review, review cohorts and exact fact identity, blocking merge check, activity, discovery selection and unavailable-model behavior, explanatory source/step, Ownership, memory proposal/unbound state, keyboard shortcut, encoded unit and fact entry. Detailed submatrix follows. | Migrate each subscenario through the documented destination. Do not reduce this to nonempty-route checks. |
| A26.2 — Atlas looping animations and smooth scrolling stop under reduced motion | Preserve all three injected CSS probes: skeleton, building spinner, travel arrow; reduced-motion animation-name none and scrolling auto; positive no-preference control restores exact animation names and smooth scrolling. Wait for the current rendered store rather than the deleted context rail. | Same CSS invariant, new readiness witness only. |
| A26.3 — the Atlas review tabs move with the arrow keys | Four actual tabs Changed/Mined/Ratify/Held; one tab stop; ArrowRight/Left update focus, selection and URL; End selects Held, wrap reaches first/last, Home returns first. | Held is now the real last tab. Preserve automatic activation and roving tabindex; do not retain the obsolete three-tab assumption. |
| A26.4 — the command palette input is a combobox and announces its empty state | Focused combobox; expanded=true and matching aria-controls while listbox exists; impossible query produces the exact live status, removes listbox and sets expanded=false. | Preserve original assertions; fixture/startup changes only. |
| A26.5 — Enter in an Atlas sheet field confirms the sheet | Ownership opens the existing TerritorySheet. Enter while the primary action is disabled leaves the dialog open and performs zero Atlas POSTs. Supplying the required owner enables Enter and emits exactly one territory POST with the selected scope/globs. | Preserve browser form submission. No forced click or direct handler invocation. |
| A26.6 — a server without the atlas routes says so | An explicitly unsupported project Atlas API yields the current unavailable state on Map/project surface. Snapshot and review each read once; revisiting/refreshing the project surface does not retry these unsupported routes. Record Genesis requests separately. | Default entry is the independent Genesis library; lack of project Atlas must not be misrepresented as lack of Genesis. Assert each channel honestly. |
| A26.7 — Genesis Home preserves facts and Explore reads the approved body and review | Current Home/current-reading displays the fixture's known fact count; facts remain reachable under their exact key/content. Navigate the knowledge library, search a phrase present in the approved body, open the matching document and read the original reviewer provenance. | Replace obsolete “Atlas knows” and aggregate link with current Home/library UI. Do not claim native Genesis verification from the mocked payload. |
| A26.8 — Genesis refresh supersedes an in-flight generation and shows verification failure | Hold first request A; issue B through the real current Refresh control while A is still pending; accept/render B; release A after B and prove A never replaces it; fail a subsequent read and verify the error replaces B rather than leaving old content. Retain ordered request evidence. | This must remain an actual in-flight supersession race. A sequential refresh test is not equivalent. |
| A26.9 — a failed reasoning read says so and offers a retry | Open the actual fact with its reasoning ID. A failed read shows the error state and Retry, distinct from “no stored reasoning”; record exact requested ID. Retry can be exercised with a controlled successful response if it fits this same behavior. | Current fact-detail/reasoning component; never replace failure with missing data or swallow the request failure. |

#### A26.1 subscenario preservation

| Old subscenario | Current path and assertion | Authority and explicit limit |
| --- | --- | --- |
| Project rail and read identity | Current V2 frame/manifest/project witness; first project snapshot uses the exact selected directory, and review is read. Assert parsed request URLs, not just visible text. | Root entry is now Genesis library. Snapshot/review remains the project projection contract. |
| Explore store | Current exploration surface renders the declared native-shaped fixture with known scope/object identity and no unbuilt placeholder. | Synthetic UI witness only. |
| Changed/mined/ratify | Show the fixture's drifted fact and commit, candidate and proposal/empty state appropriate to the exact private fixture. Bind displayed item keys to fixture identities. Include Held in the independent keyboard case. | `v2/review-workspace.tsx` blob `9b6921344e57438e0e96374c6bd17ba5aa906`. |
| Merge check and Escape | Navigate Operations → maintenance; open `reconcile`; assert one drifted fact blocks the merge; Escape closes the dialog. Use a fixture with exactly one state=drifted fact; do not count a merely stale/no-diff fact as drift. | `operations-workspace.tsx` `3755aa93e0a6fbe78579bfa14c0603ed233879a5`; `sheets/host.tsx` `8c1cc4fa95e933a100f373ba8375f4e6e998d636`; `sheets/review-sheets.tsx` `2f247014e604843f828d8825703b43eb6a57a960`; model `0355ec7d67b7afb6c590d8380634fd5b19af8439`. The dialog computes `model().reconcile()` from the supplied projection. This does **not** execute native backend reconcile; the original test did not establish that either. |
| Activity empty/read and changed code | Current Activity renders the declared empty recorded-actions state; select the actual Code filter and assert the fixture commit SHA, subject and one affected fact. The code row navigates to review with that commit retained. | `v2/activity-workspace.tsx` blob `0bf62f4dbcb6b4f675bc81bea4c9d344bd244454` still has the Code filter and `model.codeChanges()` rendering. No replacement with the unrelated impact/Changes workspace is needed. |
| Interview/delegation | Operations discovery renders the exact question. Delegate is disabled without selection; selecting it enables a one-question dialog; question text persists, no connected model is explicit and Draft remains disabled; Escape closes it. | `discovery-workspace.tsx` `a67b67c75937457b625560e18fdd007a3fd37425`; `sheets/delegate-sheet.tsx` `daa208775d347e61dfad406b4650adea0f103c63`. Disabled-before-selection replaces the obsolete toast but preserves the prerequisite. |
| Architecture/Store explanation | Open the current explanatory flows and preserve source path, manifest identity and step navigation. Check actual CAS/reference health counts in Operations when asserting store quantities. | MIGRATION expressly moves Architecture to explanatory implementation paths. Old chapter=store/“5 objects” presentation was removed; explanatory text is not native execution. Do not assert the old label or fabricate a second renderer. |
| Ownership and declaration | Current Ownership displays the exact scope, owner/skill content and declaration action; dialog is initially disabled without owner. | `ownership-document.tsx` `f74a1e9ce3ac89bc879be9a79d5c66affd7ea41c`; `more-sheets.tsx` `ff390929b0f73d6ffac3cb974e223cf9bdee3ff7`. |
| Follow one fact/checked step | Current `flow=fact-to-context` advances from the first governed-emission source step to the next governed-promotion source step, retaining manifest and step in URL; the fixture's actual fact remains reachable by its full key. | `flow-data.ts` `fd08e6670e631f2423a5eb0012ebdce7670b172a`; `flow-workspace.tsx` `6e2a9c4daa6a57b98c9efc332c1cc2ca3d5464b9`. This is explanatory progression, not a claim that the removed “Well-formed” animation performed validation. |
| Backend proposed rule and unbound member | Backend project memory shows the exact pending rule and proposer; a deliberately unbound known member reports unbound, with complete read-manifest availability so it cannot accidentally test unknown/unreadable instead. | `memory-workspace.tsx` `d3cdf1e3c7d3799e65c786c7909b3c8698655e7e`. Private review fixture supplies the proposal. |
| g,r shortcut | Focus a noneditable Atlas region and press g then r; current review route selected, query-aware URL assertion. | Existing `atlas-palette.tsx` handler; no synthetic click substitution. |
| Encoded unit and fact routes | Direct encoded unit entry preserves scope in normalized V2 route and exposes its exact known fact; current Ownership gives the territory action. Direct fact entry preserves key, content and fact-detail view. | R2 route compatibility; no legacy-renderer claim. |

#### Lifetime, fixtures, and assertions

- Use the current synthetic fixture with English locale explicitly selected; avoid relying on stale language-storage keys.
- Add only local controlled responses for interview/proposal, territory POST, unsupported project reads, reasoning failure, and the Genesis race. Validate payload shapes with existing public types; no type disguise or new export.
- The base synthetic fixture's unknown endpoint remains a failure. Every locally overridden request has its own exact path/method/request ledger. Do not silently turn unknown API calls into success.
- The shared synthetic fixture's hold helper does not absorb an aborted route fulfilment. The race helper may handle **only the expected abort of the superseded request**, retain that disposition, and rethrow other errors.
- Release every held response in finally; close the page before disposing the fixture's SSE server; await disposal. No fixed sleeps to manufacture request ordering.
- For A26.8, Operations Refresh is the current real control: it is disabled for project loading/health loading, not for Genesis-only pending. Wait for the independent project/health readiness, then prove A is still held before issuing B. Do not remount Atlas to manufacture the supersession, because that would test cleanup rather than same-owner refresh.
- If a declared equivalent cannot be implemented using this source's real interface, report that specific remaining behavior before source approval. Do not remove it, replace it with an unrelated assertion, or repair product code under this test-only contract.

### Qualification and acceptance

1. Independent source review before publication: exactly two authorized paths; nine stable tests discovered; complete submatrix; no product/config/timeout changes; both files under policy; typed fixture contracts; real same-owner in-flight ordering and cleanup.
2. Focused Actions request, same bundle/channel scope as the new baseline:

```json
{
  "package": "app",
  "directory": "packages/app-shell",
  "runner": "playwright",
  "args": ["e2e/orchestra/chapter-atlas.spec.ts"],
  "env": {},
  "config": "e2e/playwright.production.config.ts"
}
```

The existing validator forces one worker, zero retries and one repeat for this request. Accept only nine actual unique passed cases, zero failures/skips/retries/flakes, original job log and retained Playwright report. Any failed trial remains in the receipt.

3. Canonical App package typecheck, including `packages/app-shell/e2e/tsconfig.json` blob `8a79accf370a0ffd3531e16575ebefee0af53511`, whose `./orchestra/**/*.ts` include covers this spec and private fixture. Do not reuse A18's excluded test-browser coverage claim.
4. After all cohorts compose, run the full cold Linux driver on exact final product P. All nine must occur in the canonical default/dev-server discovery and execute there. No config substitution, exclusion, arbitrary shard-number pin or timeout increase. Record actual dynamic shard count and every selected unique case.
5. Full gates, artifact identity and installed Linux receipts remain separate deliverables with their own source pins. A synthetic Atlas browser PASS does not qualify native indexing, real store writes, installed desktop or platform trust.

### Parallel Atlas work

Open #1769 and #1779 also contain the legacy spec; their branch contents are not inputs. #1784 and current Atlas map/modal experiments are separate sources. This change uses only the inspected dev source and a private helper. Do not edit shared synthetic data, V2 navigation/layout, modal behavior or other session files. Before publication/landing, recheck the target/base and the exact two paths for concurrent updates and reconcile explicitly if they changed.

### Source disposition

The merge-check gap is **resolved at source level**: the feature is still present at its documented current destination. The old renderer is intentionally removed; using `experience=1` cannot recover it. The remaining work is authoring and real Actions qualification of the matrix above. This document does not claim those runtime assertions have passed.


## A29–A30 — Shared test support and public CI tooling contracts

**Frozen on 7 December 2026 before authorship.** The lead reviewed the literal fixture/helper bodies, dependency direction and compatibility shims. A29 and A30 are released after this amendment is committed. Source inspection is pinned to `bfdd991bbe358812b36725d21f1dad40349772a4` (the branch included A20–A25 product changes and the A26 contract). The lead must commit this amendment before releasing authorship and compose shared manifest/lock/ledger files with any intervening approved cohort. The source files below are closed and individually pinned; a changed source pin requires a readback before implementation.

The inspected ledger is `script/boundary-ledger.json`, blob `61092d36f18d02f8c104c7864a95d793b96d8c12`: 51 entries, 43 R5 + 8 R7. A29 removes two exact R5 keys; A30 removes four. Their isolated composed result is 45 entries (37 R5 + 8 R7). Other separately frozen cuts retain their own ledger deltas. Do not change checker classifications, add a waiver, move a test file, or replace any test/preload to make these keys disappear.

All project tests, types, builds and lock generation run only in Linux Actions. Preserve the user's installed instance. No local runtime/project execution is part of authorship or source review.

### A29 — Shared filesystem fixtures belong to Script test support

**FR / DP.** Generic disposable directories and a synthetic monorepo fixture have no Core domain dependency. Give their existing implementations one canonical Script owner while preserving the established Core test entry paths. Core remains a consumer of a deliberately declared development contract; Script does not acquire a Core dependency.

**Source files and existing write-set:**

| Path | Source Git blob |
| --- | --- |
| `packages/core/test/fixture/tmpdir.ts` | `f15d9766a2cd72f9bd0164308c3fe25c0900b289` |
| `packages/core/test/fixture/monolith-inventory.ts` | `7039bca4a9619c2abeac9ba3ed0d0323ec2a0242` |
| `packages/script/test/test-ci-bootstrap.test.ts` | `2ba6f0ff129aee2c5900b1695c199330c0580714` |
| `packages/script/test/module-resolver.test.ts` | `66add638b89b74b890895ae1e1b2abc0104bffa6` |

Create exactly:
- `packages/script/src/test/tmpdir.ts`
- `packages/script/src/test/monolith-inventory.ts`

Copy the corresponding Core fixture bodies literally, including imports, comments, all whitespace and EOF. Inventory's existing `./tmpdir` import remains correct because both new files are siblings; do not rewrite it. The canonical new files must retain the exact original Git blobs `f15d9766a2cd72f9bd0164308c3fe25c0900b289` and `7039bca4a9619c2abeac9ba3ed0d0323ec2a0242`.

Replace the old Core tmpdir file by this one-line direct reexport with one trailing LF:
`export { tmpdir, removeExecuted } from "@orchestra/script/test/tmpdir"`

Replace the old Core inventory fixture file equivalently:
`export { inventoryFixture } from "@orchestra/script/test/monolith-inventory"`

These files preserve the old Core paths and exact callable bindings. Core's existing public `./test/fixture/tmpdir` manifest export remains unchanged. **Do not add a new Core public export for its inventory fixture**; that old path is a private compatibility shim for existing Core tests.

In `packages/script/test/test-ci-bootstrap.test.ts`, replace only the static import specifier `../../core/test/fixture/tmpdir` with `../src/test/tmpdir`. Preserve A24's canonical location import and both Node child URLs through the root request/location shims.

In `packages/script/test/module-resolver.test.ts`, replace only `../../core/test/fixture/monolith-inventory` with `../src/test/monolith-inventory`. Its existing root monolith producer import is a separate debt and remains until the provenance cohort. Preserve every other test byte.

**Shared manifest/lock write-set, lead owned:**

| Path | Source Git blob |
| --- | --- |
| `packages/script/package.json` | `20bc02ec6e9dbdbae241dbd4b044b0209395dcac` |
| `packages/core/package.json` | `c54948851f2d2faa9637252a90dac376d42b10d3` |

Add only these demanded explicit Script exports:
`"./test/tmpdir": "./src/test/tmpdir.ts"` and
`"./test/monolith-inventory": "./src/test/monolith-inventory.ts"`.

Add `"@orchestra/script": "workspace:*"` only to Core devDependencies. Preserve Core runtime dependencies and exports. Script's runtime dependencies remain unchanged and Script gains no Core dependency. The baseline root lock is `bun.lock` blob `2b07f18b8265692cc464f13bb97f213e3cccc8ad`; its allowed dependency delta is the corresponding Core workspace development dependency. The lead composes this with any separately frozen manifest change and validates/regenerates the lock canonically in Linux Actions; unexplained package/version churn requires review before inclusion.

Remove only the two ledger keys whose files are the two changed Script tests and whose specifiers are their old Core fixture imports.

**Lifetime and error contract.** Retain `orchestra-core-test-` exactly as the temporary-directory prefix. Preserve physical realpath, mkdtemp ordering, returned shape, async-disposal method, recursive/force removal and retries. Preserve all EBUSY-only predicates, retry count, delays, Bun.gc call and the 5,000 ms removeExecuted deadline; every non-EBUSY and exhausted-bound error retains its behavior. Do not simplify the fixture or create a second implementation. Preserve all synthetic manifest/assets/registry data emitted by inventoryFixture. No new provider, Core service, database, process wrapper or eager work is introduced.

**Acceptance.** Independent byte-copy and direct-binding review, source/export resolution and exact two-import reversal. Confirm only the explicit new Script leaf entries resolve, without loading Script's root index. Preserve all remaining Core/CLI/Server fixture reader paths; their target Core shims continue to expose the same functions. A source inventory records the existing public/relative helper readers; discovery paths and selectors do not move.

Run canonical `bun typecheck` in Script and Core through Actions. Core's pinned tsconfig `636b03034ffbcd5ea02d8f1f7d450a7bb359a236` has no include/exclude narrowing; Script's pinned tsconfig `6aca2bc06666998ebbc6102fe9ba755948f2195a` includes both src and test. Execute these existing selections without name filters:
- Script: `./test/test-ci-bootstrap.test.ts`, `./test/module-resolver.test.ts`.
- Core: `./test/monolith-inventory-source.test.ts`, `./test/monolith-inventory.test.ts`.

Keep Script's current test-guard-only preload (`6a7a84a36a8a7ca8625c92217cf090743d8a42d2`) and Core's current ordered three preloads (`73901b177ab7f2ddb0ed6ab75802cf6904698649`: test-guard, Omni control, Core preload). Existing tests exercise real temporary directories, disposal, synthetic workspaces, Git snapshots, symlink/ownership refusals and the Node bootstrap child. Exact source preservation supports the unchanged Windows EBUSY branch; a Linux run does not newly qualify Windows behavior. Record real counts/verdicts; do not infer an Omni pass from a Script run without that control.

### A30 — Core CI guards consume the Script CI contract

**FR / DP.** Core's existing guards consume the canonical tooling contract without changing their test ownership, process guards or setup. The upload-decision helper joins the request/path implementations already moved by A24, while the root uploader entry keeps its historical API.

**Existing source/write-set:**

| Path | Source Git blob |
| --- | --- |
| `script/test-ci-upload.ts` | `4c9281e63e5ad1bdabce5ed8f00a6cbe4fb24d37` |
| `packages/core/test/distribution-bundle-workflow.test.ts` | `1b9ae51ef38f09881e1c5e1137e8240ca1465a27` |
| `packages/core/test/omni-expect-guard.test.ts` | `30f737b7942c1ff65ec3d1e0acae2bdf9a65d179` |
| `packages/core/test/test-ci-request.test.ts` | `44fd81ce023a44acbda597cf207352a1ea8650fe` |
| `packages/core/test/test-ci-upload.test.ts` | `b6b678f6d3281ac88d5a58f644d2535c07b4a031` |

Create `packages/script/src/test-ci-upload.ts` as an exact byte copy of `script/test-ci-upload.ts`. Its existing `./test-ci-paths.ts` import already targets A24's canonical sibling; do not change it. The new canonical file's expected Git blob is `4c9281e63e5ad1bdabce5ed8f00a6cbe4fb24d37`.

Replace the root file with exactly `export * from "../packages/script/src/test-ci-upload.ts"` and one trailing LF. Keep `script/test-ci.ts`, all workflows and all other root request/package/location/paths shims unchanged. Root upload/importers must resolve the same exported function values.

Retarget exactly these four existing static import specifiers once each:

| Core test | Old specifier | Public Script specifier |
| --- | --- | --- |
| `test/distribution-bundle-workflow.test.ts` | `../../../script/test-ci-request` | `@orchestra/script/test-ci-request` |
| `test/omni-expect-guard.test.ts` | `../../../script/test-ci-request` | `@orchestra/script/test-ci-request` |
| `test/test-ci-request.test.ts` | `../../../script/test-ci-request` | `@orchestra/script/test-ci-request` |
| `test/test-ci-upload.test.ts` | `../../../script/test-ci-upload` | `@orchestra/script/test-ci-upload` |

No assertion, child command, test declaration, timeout, fixture, guard policy, operational-reader map or file path changes. Both guard tests stay in Core with Core's native/Omni preload contract.

**Manifest/ledger composition.** In the lead-owned Script manifest, add only:
`"./test-ci-request": "./src/test-ci-request.ts"` and
`"./test-ci-upload": "./src/test-ci-upload.ts"`.

Core consumes these only as development/test support using the devDependency introduced by A29; if A30 is delivered independently, the lead includes that same development dependency and lock entry explicitly once. A30 needs no new runtime dependency and no source change to A24 request/paths files, pinned respectively at `a963eb8de2b4dd70f4b18e77147ab337040b7227` and `b6977405d4dd8b2db95f3926f2a0322fd511357e`. Remove only the four exact R5 ledger keys matching the four old imports above.

**Behavior.** Preserve upload workflow/run binding, first-match behavior, ordered argument normalization, legacy selectors, tie ordering of merge-base candidates, real Git subprocess parameters/cwd/error propagation, HTTP header/body parsing, status/secondary-limit detection, retry-after/reset precedence, clock argument and exponential delay calculation. The canonical upload helper imports Bun's shell API exactly as before; it is a Bun helper and is not newly claimed Node-compatible. A24's pure request/location/package path remains available to plain Node before Bun through the unchanged root shims.

**Acceptance.** Independent exact copy, shim and four-import reversal; import and callable identity through root and package entrypoints; Core/Script canonical typechecks and canonical frozen-lock/regeneration evidence. Existing Core selection, in this order:
`./test/test-ci-request.test.ts`,
`./test/distribution-bundle-workflow.test.ts`,
`./test/omni-expect-guard.test.ts`,
`./test/test-ci-upload.test.ts`.

Use the unchanged Core three preloads and actual native preparation/Omni verdict. Retain the existing real Git selection tests and all malformed request/path/preload/control and HTTP/rate-limit cases. Also run the four A24 Script tests under their existing guard-only preload to validate the shared request/path/Node-bootstrap interface, without moving them or changing their content. A normal qualification run exercises the actual pre-Bun workflow bootstrap on the composed candidate; do not count a Bun-only import check as that proof.

### Qualification and boundaries shared by A29–A30

Independent review precedes publication. The author writes only the closed source/test files; the lead alone owns Script/Core manifests, root lock and ledger composition. Verify every source pin against the actual freeze commit. Preserve all work outside those lists, especially the native runtime, Desktop startup and Atlas branches.

Run the unchanged full boundary/dependency, Godfile, spawn-import and required repository guard commands on the exact source candidate. Lock generation uses the repository's existing controlled setup-bun update path or the already established lock-only generation followed by a normal frozen-lock installation and ci-install-lock verification; require a no-diff generated lock on the final candidate. Do not alter validators to admit a mismatch.

Keep expected reductions tied to exact removed keys. Preserve the first failing run and source/tree pins for any correction. Source review does not assert completed runtime or cross-platform qualification. Both cohorts are independently reversible: restore original Core/root implementations/imports, remove new Script leaves/exports and revert only their own development-dependency/lock/ledger delta when no other approved consumer still needs it.

## A27 — Explicit shared integration fixtures

Frozen before implementation on 7 December 2026 against product `6df9d392a89b890a314244dc0209244ea48c81ea`, tree `31b9c074aaa2f95ec9b8f52e156c2d90cea0cf6a`. This continues the existing boundary closure. Root owns manifest and ledger composition; independent review and Linux Actions qualification precede integration.

### Responsibility and public contract

Core adapter tests and Server transport tests intentionally exercise the same canonical fixtures as their lower-layer owners. Publish two explicitly test-scoped entries so those integrations share one fixture implementation, environment, database identity and cleanup owner. This does not relocate tests, create replacement fixtures, change production entries or introduce a dependency. Core already depends on Relay; Server already depends on Core. Both packages already use explicit entry contracts, and Core already publishes test fixtures.

Add exactly `"./test/arm-harness": "./test/arm-harness.ts"` to `modules/relay/package.json` (baseline blob `c7145670d8f79d2db91eb8545af5361bc04549f1`) and `"./test/actions/assembly-fixture": "./test/actions/assembly-fixture.ts"` to `packages/core/package.json` (baseline blob `c54948851f2d2faa9637252a90dac376d42b10d3`). Keep all existing exports/dependencies/scripts and their values. No root barrel reexport, fixture wrapper, new runtime import or lock change.

The fixture implementations remain byte-identical: Relay arm harness `6c7a1bfb911d65cba328d6c4bcc0ebf7d7d5ea05`; Core Actions assembly `d5ca5e9ef3876d8eadb49c82c13945be801d23b9`. Preserve Relay's single cleanup list, pinned Git identity, TestClock, port construction, scrubbing and pre-existing spawn surface. Preserve Actions' existing testEffect registration, scoped filesystem/database, canonical directories, transport bodies, IDs, LayerNodes and process calls. The same resolved physical fixture must retain one module identity regardless of relative or package entry consumption.

### Closed write set and literal consumer changes

| Consumer | Original blob | Exact specifier replacement |
| --- | --- | --- |
| `packages/core/test/relay-workflow-binding.test.ts` | `6205649eb98d965768999475a475a4578b15f0e9` | `../../../modules/relay/test/arm-harness` → `@orchestra/relay/test/arm-harness`, once |
| `packages/core/test/relay-workflow-evaluator.test.ts` | `1bb5b9805043d297395a551d6e10a679cfb1c94e` | Same Relay replacement, once |
| `packages/server/test/actions-http-fixture.ts` | `73546cc757591279f9d573cee6d11eaa93235a6d` | `../../core/test/actions/assembly-fixture` → `@orchestra/core/test/actions/assembly-fixture`, twice: existing import and reexport |
| `packages/server/test/actions-http.test.ts` | `5c0c9e06a246a55f8ded387c03c910f057a6940c` | Same Actions replacement, once |

These four consumers, the two manifests and `script/boundary-ledger.json` are the entire implementation write set. Reversing five literal replacements must reproduce all four original consumer blobs. Remove only the four corresponding R5 identities, preserving all other rows/order. Starting from the composed 51-entry ledger, the expected result is 47 entries: 39 R5 and eight R7. This is an expectation until the unchanged checker executes.

Do not change fixture bodies, test cases/assertions/names/locations, child invocation order, preloads, test discovery, timeout/retry settings, Core/Server runtime, Schema/Protocol/Client outputs, native binaries, policies, allowlists, guard approvals or dependency versions. No new waiver or suppression. Other cohorts may append disjoint reviewed manifest entries; the lead must preserve those additions during composition.

### Acceptance and rollback

Independently verify exact source reversal, the two export resolutions, declared dependency direction, same fixture value/module identity and all unchanged test/preload bodies. Exercise the two Core Relay files through canonical Core test-ci in Linux Actions. Exercise the five direct Server fixture consumers in their existing order: `test/actions-gitlab-dispatch-http.test.ts`, `test/actions-http.test.ts`, `test/actions-resource-query.test.ts`, `test/actions-run-rename-http.test.ts`, `test/actions-workflow-dispatch-http.test.ts`. Confirm the reader inventory before dispatch and retain real Git/socket/raw-byte/negative cases and nonce-bound process proof; never sum nested child counts twice.

Run canonical Core, Relay and Server package `bun typecheck`; normal frozen-lock setup and lock/manifest validation must remain clean despite the export-only manifest delta. Run unchanged full boundary/architecture, spawn, Godfile and guards checks on the composed candidate. Retain first failures and corrections. A test fixture export does not establish installed SDK/distribution behavior; those require their own evidence.

Each pair of manifest/consumer changes is independently reversible; no persistent data or migration is involved. Record source pins, actual request/command/results and the final qualified tree in the existing modularity evidence packet.

## A28 — Config file and PTY ticket contracts through their existing domain entries

Frozen before authorship against the inspected Core/Server source retained in product `c4f45a82a95de06a1b8b93896a80ef520e9a3734`, tree `8c98ac9cb055f5aeae5989b6674d8977512fdf1e`. Root owns composition; independent review and Linux Actions qualification precede integration.

### Responsibility, source identity, and closed changes

Publish the existing Config agent-file operations and process-global PTY ticket service through the already public Config and PTY domain entries. This is a binding-preserving facade addition, not a new service implementation or a service acquisition. Keep every existing package exports key, including compatibility leaf entries, unchanged.

| Path | Original Git blob | Only permitted source change |
| --- | --- | --- |
| `packages/core/src/config.ts` | `0a81d660f69dc5c4c8dadc547c1f20f247a2f6cc` | Add `export { ConfigAgentFile } from "./config/agent-file"` after the existing self export |
| `packages/core/src/pty.ts` | `9fe455611e736ba3961b254f0269b042a243dcf6` | Add `export { PtyTicket } from "./pty/ticket"` after the existing self export |
| `packages/server/src/handlers/agent.ts` | `672d2fd280c0c86ea8fb7bbe8e2976b7b2952cf1` | One specifier `@orchestra/core/config/agent-file` to `@orchestra/core/config` |
| `packages/server/src/handlers/pty.ts` | `645a7974a2526ef26b870a7e71b3333e9970510f` | One specifier `@orchestra/core/pty/ticket` to `@orchestra/core/pty` |
| `packages/server/src/routes.ts` | `969e0dbf69071d0ad90d4e9259e2d2413409fd4f` | The same single PTY specifier substitution |

The sixth product path is `script/boundary-ledger.json`: remove only the three corresponding R7 tuples, preserving every other row and its order. Other amendments may have independently changed that ledger; report actual composed counts. No manifest, dependency, lock, schema, Protocol, Client, generated file, route body, service node, test, workflow, policy or timeout change belongs to this cut.

The original leaf implementations remain byte-identical: Config agent-file `8a17f3a90007eafad4adaecb43cf72a1c050e9cc`, PTY ticket `aaa22ac97bb5577b4379127dabe39c8fff747ee8`. Reversing the two added export declarations and three literals must reproduce the original five blobs, or a specifically reviewed later composition.

### Lifetime and graph constraints

ConfigAgentFile keeps its actual revision/conflict/protected-path checks, FSUtil service, flock lifetime, Markdown serialization, filesystem confinement and error constructors. Its Agent dependency is the existing lightweight Agent service declaration, not a new import from the Config facade. The Config facade already closes over FSUtil, Location and global configuration; no claim of a smaller startup graph or performance improvement is made.

PtyTicket retains its single Service tag, process-global LayerNode, deferred Cache.make, 60-second TTL, capacity 10,000, random token generation, scoped matching and atomic consume. Exporting a namespace may not call make(), acquire a layer, create a second cache, change ticket invalidation or move the service to Location lifetime. The Server composition keeps the same node object and service requirements.

Inspect the actual value-import closure of each leaf before publication, including Agent/State/Flock/Markdown and Workspace/schema/app-node. Reject any new return path through the public facade. The existing ProjectCopy and SessionExecutionLocal composition problems are outside this closed cut and require their own contracts; do not hide those debts in A28.

### Acceptance

Independently verify the exact source reversals, leaf blobs, three ledger identities and existing public export resolution. A disposable Linux qualification witness compares public and existing leaf namespace/functions, Service and node bindings by strict identity; it must also inspect the Core/Server module graph without substituting a test implementation.

Use the unchanged canonical Core selections `./test/config/agent-file.test.ts`, `./test/config/config.test.ts`, `./test/pty/ticket.test.ts`, `./test/pty/protocol.test.ts`; and Server `./test/agent-file-http.test.ts`, `./test/pty-origin-http.test.ts`, `./test/pty-outbox.test.ts`. These paths were verified in GitHub's directory listing at the inspected product, rather than inferred from an empty code-search result. Preserve all cases, assertions, preloads, nonce requirements and native/process reach. Record any expected negative child separately from the parent result.

Run canonical Core and Server `bun typecheck`, full unchanged boundary/spawn/Godfile/guard gates, and the final cold Linux suite on the composed source. Keep first failures and correct actual causes. Focused tests and namespace identity do not prove every platform's installed PTY behavior; final installed Linux evidence remains separately source-bound. No waiver, extra exception or policy relaxation is authorized.

Rollback removes only the two exports, reverses three consumer literals and restores the three exact ledger rows; it requires no data migration.

## A31–A35: Script ownership, producer identity, and native artifact tooling

Status: **frozen before authorship** on 7 December 2026, parent `a4523ac476840a78ab433ea71fb4e5fe8c9e308e`, tree `941237144cfde375ae48abb00275b95ded4ea30c`. A36 remains a separate uncommitted proposal pending A33 policy composition.

Inspection began at `2151f24d88cf43109a96412b7d57f72526062aa0`, tree `a65de47213b7db7b1695c99eb060bc6545b56459`. All original source pins below were independently fetched at that reference. The freeze parent now includes A27 `c4f45a82a95de06a1b8b93896a80ef520e9a3734`, A29 `d81eb6c2d0cbe77674843b4c04225c953bc498eb`, A30 `a4523ac476840a78ab433ea71fb4e5fe8c9e308e`, A26 and the exact concurrent dev `22bdf847e9552c8fcfd722fcc22716de0f396882` changes. Original pins are inspection identities; explicitly named composed pins below govern changed consumers.

These five bounded cohorts retire exactly 13 existing R5 tuples: A31=1, A32=2, A33=4, A34=3, A35=3. No R7 is retired here. Root owns all shared manifests, lock and ledger edits. The published ledger starts this group at 41 entries (33 R5 and eight R7); 28 is the expected result after these five transformations only, subject to actual checker execution and separately reviewed disjoint cohorts. Authors write only the declared source/test/shim/policy mirrors after this committed freeze.

### Common invariants and qualification

- Root entrypoints remain at their current paths. Their invocation grammar, output, exit behavior and repository-root calculations remain exact unless an explicit adjustment is named below. Package ownership moves the implementation, rather than adding a forwarding export around a foreign implementation.
- Source files preserve every function body, comment, constant, error message and newline except the named import/root-location/policy substitutions and exact CLI extraction. Produce a reversible source map and byte/hash receipt. Existing file modes stay `100644`; new TypeScript files use `100644`.
- Keep all workflows, bunfig files, package scripts, discovery roots, selected test names, fixtures and test bodies unchanged except the explicitly named A36 reader ownership migration. No focused selector may silently become a broader package run or skip a file.
- A29's legitimate Core dev dependency on Script precedes A31/A33/A34. A29/A30's exports and A27's shared fixture exports survive every later manifest composition. Public exports are literal subpaths to the real owner, never wildcards added for this work.
- Run tests, package `bun typecheck`, builds and dependency regeneration only in Linux Actions. No local product executions. Run the actual selected tests through the existing test-ci machinery; preserve its admission, preloads, nonce handling and Omni verdict requirements.
- Every product snapshot pins source commit/tree separately from any disposable qualification overlay. Receipt fields distinguish selection, discovery, execution, positive/negative results, failures and coverage limits. Preserve a first failed attempt even after recovery.
- Independent source review precedes the final gate. Every cohort requires the real boundary, spawn-import and guard gates; no new debt, stale ledger record, weaker rule, generic path exclusion or raised size waiver is authorized.
- CI reader inventory must cover the whole tracked tree for each moved implementation's old path, new path, exported symbol, and any protected metadata key it owns. Categorize executable imports, source-reading validators, selectors/configuration, and frozen historical evidence separately. Do not call a validator historical just because its input is a receipt. Unexpected operational readers or byte-pinned source validators require a specific committed amendment before modifying them.
- These source reads establish the readers named below. GitHub's search index returned empty results and the full repository recursive-tree request failed, so neither proves global absence. The complete tracked-tree inventory in Actions is a merge gate, not a fabricated claim of already complete scanning.
- Root reread all four manifests, spawn allowlist and protected-path policy at the actual freeze parent above. The composed manifest blobs are Script `72ee9d95cd1f1277a63b568427c63963b7f10530`, Core `a53e7ac554bf48336a75248c19c72f10be3f84f7`, Server `65c7f94052dd7c94d6f6724a6c4e2d7575ec64d0`, CLI `2f99bdf2e7be3b9b1d3d387f1d1278a2b56f27dd`. They are composition inputs, not stale replacements for later manifests. Root regenerates a changed dependency lock canonically in Linux, requires frozen installation and then a no-diff regeneration; exports-only changes do not invent lock metadata.

### A31 — Deno hosted setup implementation in Script (1 R5)

#### Source pins

| Existing path | Git blob |
| --- | --- |
| `script/distribution-deno.ts` | `4a9825e3be27a0967c4ffc55f3fab9728754cd0c` |
| `packages/core/test/distribution-bundle-deno.test.ts` | `6ce00d3283fd0da58c3dcfb455655e33536eeea4` |

#### Exact product write set

1. Add `packages/script/src/distribution-deno.ts`: preserve the root file's library body through the end of `installDistributionDeno`; exclude only the final `import.meta.main` dispatch. Change exactly the checkout ancestor in `admitDistributionDeno` from `path.resolve(import.meta.dirname, "..")` to `path.resolve(import.meta.dirname, "../../..")`, so it still admits the producer checkout, not the caller's cwd.
2. Replace `script/distribution-deno.ts` with a relative import of the three CLI-used functions from the canonical `.ts` file, an export-all compatibility facade, and the original final three-line dispatch. Do not alter `--admit`, `--verify-version`, default installation or how argv is interpreted.
3. In `packages/core/test/distribution-bundle-deno.test.ts`, change only the one source literal to `@orchestra/script/distribution-deno`.
4. Root adds Script export `"./distribution-deno": "./src/distribution-deno.ts"` and removes the exact ledger tuple below. No new dependency or lock delta beyond the existing A29 composition.

The six native asset pins, version, size/stream limits, abort-before-reader-cancel order, path/owner/link checks, host matrix, download receipt and environment publication remain byte-equivalent. This is a Bun library/CLI; no plain-Node execution claim is added.

#### Readers and acceptance

The existing Core Deno suite directly exercises setup admission, HTTP streaming limits/digest failures, cancellation and version validation. Preserve `packages/core/test/distribution-bundle-workflow.test.ts` (after A30) and `.github/workflows/distribution-bundle.yml` as active root-CLI consumers.

Linux Actions selectors: Core `./test/distribution-bundle-deno.test.ts` and `./test/distribution-bundle-workflow.test.ts`; canonical `bun typecheck` from Script and Core. Add a qualification witness invoking the unchanged root CLI for admitted hosted Linux paths and positive/negative version files, so the root wrapper and revised producer checkout calculation execute. Existing network controls remain the Deno test's loopback controls; no new upstream download requirement is invented merely to test import ownership. A full native distribution run, if used by the parent qualification, is recorded independently.

| Retired R5 file | Old specifier |
| --- | --- |
| `packages/core/test/distribution-bundle-deno.test.ts` | `../../../script/distribution-deno` |

### A32 — Nix bootstrap libraries in Script (2 R5)

#### Source pins

| Existing path | Git blob |
| --- | --- |
| `nix/scripts/control-ledger.ts` | `57270aa933470c3fd7786cce40af1cd8b1e41e69` |
| `nix/scripts/workspace-config.ts` | `e6f3f3755d8a0b475706b3821eee4344d5f67c2e` |
| `packages/script/test/control-ledger.test.ts` | `7991831063b132e6cc1b33f05d4eaa571ae8ca0c` |
| `packages/script/test/workspace-config.test.ts` | `2e0fae78e3404aba59fce93d6f6f2597713fd767` |

#### Exact product write set

- Add `packages/script/src/control-ledger.ts` as an exact copy of the Nix control-ledger implementation.
- Add `packages/script/src/workspace-config.ts` with every library function unchanged. Exclude the final CLI block and its now-unused `node:util` parseArgs import only.
- Replace `nix/scripts/control-ledger.ts` with a relative export-all facade to the canonical `.ts` file. The preinstall facade must not require a workspace alias.
- Keep `nix/scripts/workspace-config.ts` as the CLI adapter: relative canonical imports/reexports, the original CLI-only Node imports, and its original `import.meta.main` block. Preserve its argv restrictions, source realpath, registry/manifest ownership checks, newline and output.
- Change one import literal in each named Script test to the corresponding `../src/*.ts` canonical file.
- Root removes the two exact ledger tuples. No new package export, dependency, lock, Nix manifest or Nix workflow is required.

`workspaceConfig` is pure; `sourceModule` uses Bun.file and is a Bun bootstrap API. Do not claim the entire helper runs under plain Node.

#### Active readers and bootstrap closure

`nix/check-distribution.sh` blob `6256c3936ff1fe82957148185fa7fc3126b7b18c` runs the root Nix CLI before its downstream checks. `nix/scripts/probe-distribution.ts` blob `5c55ab30734758b9d6b789fcf6a61d35688ca31a` imports both original helper paths and parses its own control ledger. `nix/scripts/verify-distribution.ts` blob `dea1c13145a27881c776bc4723668d3e57733723` imports sourceModule. Keep all three untouched.

`nix/node_modules.nix` blob `8e8d8020881ccfa918663c48fca4d2a0b5d1e888` includes the packages source tree and workspace dev dependencies; the new Script files are inside that existing source closure. The real orchestration file is `.github/workflows/nix-distribution.yml` blob `f46f9c6db20067a495eff609e2c544ceb5efe401`. Its owner-held final-batch measure/verify admission is preserved; this amendment does not authorize inventing a measurement identity or broadening that workflow.

Linux Actions selectors: Script `./test/control-ledger.test.ts ./test/workspace-config.test.ts`; Script `bun typecheck` (its existing tsconfig includes the active Nix readers). Execute the existing `bun --bun --no-install nix/scripts/workspace-config.ts --source <actual-checkout> --out <runner-temp-file>` command with no added package installation and inspect the generated source/path identities. Verify the original shims and canonical functions are the same binding, and leave the tests' raw reads of `nix/scripts/probe-distribution.ts` at that path. This proves the helper/bootstrap path; it does not claim a full Nix consumer build.

| Retired R5 file | Old specifier |
| --- | --- |
| `packages/script/test/control-ledger.test.ts` | `../../../nix/scripts/control-ledger.ts` |
| `packages/script/test/workspace-config.test.ts` | `../../../nix/scripts/workspace-config.ts` |

### A33 — Repository policy implementations in Script (4 R5)

#### Source pins

| Existing path | Git blob |
| --- | --- |
| `script/godfile.ts` | `5867f2f37c511155ceeee66a2fa9508d9b132677` |
| `script/rename-ledger.ts` | `fed1e9bf4afb96b1fd4e28d3f3055d0902a761dc` |
| `script/module-architecture.ts` | `72d8e88eb49b29b0dbfd578e5f7f329cfc07b4d0` |
| `script/check-module-boundaries.ts` | `27b1bcc6ac49ca77ad445da0e973463025c78539` |
| `script/check-module-admission.ts` | `35e95143ade227643cb4eaed1ba3b29e7ac953e3` |
| `script/check-module-dependencies.ts` | `02fb1af6ca0ef46e25fda00dfe001d295ffe73b0` |
| `packages/core/test/godfile.test.ts` | `babbbf78dd43dac327be39e98a690823efe9954a` |
| `packages/core/test/rename-guard.test.ts` | `b9bd528cae51beabd5d913ce57dba030ae357f70` |
| `packages/script/test/module-boundaries.test.ts` | `91adb78f1514a3ab63b9f20687dbd68cb8c8c111` |
| `script/spawn-allowlist.json` | `532e0a09e7ca43777ec6f9792f9429bb73148348` |
| `script/guards/rules/protected-paths.toml` | `c8f48c58c20bd1840950df459fd1b131e55597b8` |

#### Exact product write set and closure

Add the following six files under `packages/script/src/`, preserving their basenames:

`godfile.ts`, `rename-ledger.ts`, `module-architecture.ts`, `check-module-boundaries.ts`, `check-module-admission.ts`, `check-module-dependencies.ts`.

Their six original `script/` paths remain compatibility adapters. The four non-CLI libraries use relative export-all facades. Godfile keeps its private parseArgs function and final CLI block at the root, imports the two used canonical functions, and reexports the library; the canonical file contains the original implementation preceding parseArgs. The boundary checker keeps its original CLI block at the root with a canonical run import, a path import and export-all facade; remove that block only from the canonical library. Both root adapters continue to calculate the repository using their existing root-script location. Internal policy-reader imports remain sibling imports in the new common owner.

Only four consumer literals change: Core godfile and rename-guard use `@orchestra/script/godfile` and `@orchestra/script/rename-ledger`; the two imports in Script module-boundaries use `../src/check-module-boundaries` and `../src/module-architecture`. Root adds only those two required public Script exports. Script already declares TypeScript; no dependency or lock change is needed.

Policy metadata has an exact, reviewed ownership migration:

1. In `script/spawn-allowlist.json`, replace the single `script/godfile.ts` key with `packages/script/src/godfile.ts`, preserving its one `child_process` allowance. The old shim no longer imports child_process. All other entries remain exact; no additional capability is granted.
2. In the canonical rename-ledger's first kept-path expression, retain the original root rename-codemod and Core guard/codemod test cases; replace only the root rename-ledger case with exact `packages/script/src/rename-ledger.ts`. Preserve every protected string, reason, required-path rule and non-owning exemption. The old shim contains no protected old-product payload and receives no new exemption.
3. In `script/guards/rules/protected-paths.toml`, retain every existing protected path and add the six exact new canonical paths. Do not add a package-wide wildcard, change severity, bypass approval or alter exclusions. Existing guardrail review/approval semantics remain effective for the move.

No edits to `script/module-architecture.json`, registries, Godfile thresholds, waivers, rule algorithms, ledger-growth checks or historical evidence are authorized. Root owns shared ledger and manifest composition.

#### Readers and acceptance

Active root module-architecture callers remain `script/compat-facade.ts` (`823040195602f31aa68ae2622abec30cad4a4cac`), `script/explicit-exports.ts` (`2150cc8ef4f561a153abfc0f3e438fc941d1a59c`), `script/module-readme.ts` (`3751e06303e8044ae6bdaa35005173f00d135857`) and `script/move-relink.ts` (`776013fe1ed193c6a03f495be63ed280769d23fe`); their imports continue through the root facade. Preserve these identities in the qualification reader inventory. No assertion of Node bootstrap compatibility is made: the admission dependency intentionally imports Bun YAML.

Linux Actions selectors: Core `./test/godfile.test.ts ./test/rename-guard.test.ts`; Script `./test/module-boundaries.test.ts`; Script and Core `bun typecheck`. Run the actual root boundary gate with the real merge base, actual root Godfile gate, spawn-import checker and guard self-checks. Capture non-vacuous discovery and the unchanged failure behavior of existing planted defects. Verify the moved capability is admitted exactly once and fails if the exact allowlist key is omitted. Protected destination paths must be positively matched by the same guard rule and cleared through its ordinary approval route.

The moved checker remains above the 500-line target but below the unchanged 750-line hard threshold. This ownership cut is not reported as elimination of every large tooling file.

| Retired R5 file | Old specifier |
| --- | --- |
| `packages/core/test/godfile.test.ts` | `../../../script/godfile` |
| `packages/core/test/rename-guard.test.ts` | `../../../script/rename-ledger` |
| `packages/script/test/module-boundaries.test.ts` | `../../../script/check-module-boundaries` |
| `packages/script/test/module-boundaries.test.ts` | `../../../script/module-architecture` |

### A34 — Monolith inventory producer in Script (3 R5)

#### Source pins and A29 composition

| Existing path at inspection reference | Git blob |
| --- | --- |
| `script/monolith-inventory.ts` | `1a508ed56a1a9c1a038a815efd3f168a51a641b8` |
| `packages/core/test/monolith-inventory.test.ts` | `d5b4e844b8f54c22ef7c6bfe267d86f5a5118b1e` |
| `packages/core/test/monolith-inventory-source.test.ts` | `004f0e1916c52a847d7310f1104a79e1996021d0` |
| `packages/script/test/module-resolver.test.ts` | `66add638b89b74b890895ae1e1b2abc0104bffa6` |

A29 changes only the fixture import of Script module-resolver first, producing blob `a4195d4abafac6b3e064e15d34ce94a1e3d4a6bf`. A34 must use that composed blob, preserve its A29 change, and then change only the producer import. The earlier `66add638...` blob is historical input, not permission to revert A29.

#### Exact product write set

- Add `packages/script/src/monolith-inventory.ts` with the complete original library body, excluding the final CLI block only. Preserve the producer self-hash expression exactly: it must now hash the actual canonical producer file.
- Keep `script/monolith-inventory.ts` as a root CLI adapter with the original final block, Node path import, canonical function import and export-all facade. The root CLI's default directory and revision remain exact.
- Change the two Core test imports to `@orchestra/script/monolith-inventory`, and the Script module-resolver producer import to `../src/monolith-inventory`. Fixtures, test bodies, declaration fingerprints and source-capture modes remain unchanged.
- Root adds Script export `"./monolith-inventory": "./src/monolith-inventory.ts"` and removes the three exact ledger tuples. No additional dependency or lock delta is required.

#### Provenance acceptance

Linux Actions selectors: Core `./test/monolith-inventory.test.ts ./test/monolith-inventory-source.test.ts`; Script `./test/module-resolver.test.ts`; Script and Core `bun typecheck`.

Execute the root CLI against the actual candidate with an explicitly pinned Git revision and independently compute the SHA-256 of the canonical source bytes. Require the emitted producerHash to equal that digest and not a shim-only digest. Record canonical producer path/blob/hash and root adapter path/blob/hash separately. The existing tests check the producer field's shape, so they alone are insufficient for this provenance acceptance.

Preserve all previously captured producer/source hashes and historical receipts. Audit executable readers for producerHash/path validation before changing or classifying any such reader; no generic docs exemption is authorized. This proposal's root-script/Nix read set found no additional operational producer import, but the whole tracked-tree inventory remains required. The fingerprint, committed-source rejection rules, Git replace suppression and source-drift controls remain byte-equivalent.

| Retired R5 file | Old specifier |
| --- | --- |
| `packages/core/test/monolith-inventory-source.test.ts` | `../../../script/monolith-inventory` |
| `packages/core/test/monolith-inventory.test.ts` | `../../../script/monolith-inventory` |
| `packages/script/test/module-resolver.test.ts` | `../../../script/monolith-inventory` |

### A35 — Archive/recovery and actual-process ELF tooling in Script (3 R5)

The lead explicitly reserved the ELF helper for this cohort, avoiding overlap with the separate artifact-contract work.

#### Source pins

| Existing path | Git blob |
| --- | --- |
| `script/archive-inventory.ts` | `fbebe3ab34381245627a0889f49db7ebffc3c285` |
| `script/recovery-bundle.ts` | `62be21abf9f2742f00eec7851e516a7afae1bd37` |
| `script/recovery-publication.ts` | `39db6701b8cb134fa13e6995c9581e5c03f18a5a` |
| `apps/cli/script/artifact-elf.ts` | `9e43743d4b70b7854898153740dcc931d13a9b51` |
| `packages/script/test/archive-inventory.test.ts` | `e6ddba89bc298813229fb470eba9e268746f2cd9` |
| `packages/script/test/recovery-bundle.test.ts` | `a59b80d77bec7aa5a69846ebbd24d4ede69e761d` |

#### Exact product write set

1. Add `packages/script/src/archive-inventory.ts`: preserve the entire library except the final CLI block; change only the default policy URL from the root sibling to `new URL("../../../script/archive-scopes.json", import.meta.url)`. The policy remains the producer repository's original file, never an untrusted target repository's file.
2. Add `packages/script/src/recovery-bundle.ts` as an exact copy. Its sibling archive/publication imports already target the two canonical siblings and remain exact.
3. Add `packages/script/src/recovery-publication.ts`. Preserve all OS-specific no-replace algorithms, fd lifetimes, namespaced Windows strings, Darwin flag, Linux syscall numbers, FFI signatures and error behavior. Replace only the Linux branch's WorkspacePaths-plus-file-URL lookup of the CLI helper with a lazy `await import("./artifact-elf")`; remove the unused Node pathToFileURL import. Do not make this import eager or load Bun FFI in another branch.
4. Add `packages/script/src/artifact-elf.ts` as an exact byte copy of the 2719-byte CLI helper. It owns one observed-process ELF inspection function, depends only on Node fs/promises and path, and does not import CLI/Core/Schema.
5. The three original root archive/recovery paths become relative canonical export-all adapters; archive-inventory additionally retains its original CLI argv/output block and canonical function import.
6. `apps/cli/script/artifact-elf.ts` becomes the compatibility reexport of `artifactLinuxRuntime` from `@orchestra/script/artifact-elf`. Its function identity and error strings remain those of the canonical implementation.
7. Change only the three Script test import literals: archive test's value import, recovery test's value import, and recovery test's Scope type import, all to `../src/` owners preserving their current extension style.
8. Root adds Script export `"./artifact-elf": "./src/artifact-elf.ts"` and removes the three exact ledger tuples. CLI already declares Script in devDependencies. No other dependency or lock delta is authorized for this cohort.

The policy `script/archive-scopes.json` blob `a4af0a2664f5c0b90d52cdc4be4d24ab1af388c6` remains byte-for-byte unchanged. No recovered archive content is deleted, rewritten, regenerated, or reported newly qualified. No installed application is exercised or changed by this source migration.

#### Known readers and native bootstrap closure

- `apps/cli/script/artifact-linux.ts` blob `a6e47795ff3dd766d61839d554e0900849e21fe0` statically imports the old CLI helper and feeds its observed library into the real POSIX ABI adapter.
- `apps/cli/test/artifact-native-lane.test.ts` blob `c604239a166c49b03f11f41d83dc0716dc6c5c3d` lazily imports that same CLI helper on admitted Linux native lanes. It tests running glibc with a foreign musl loader installed and actual musl syscall availability.
- `script/artifact-native-workspace.mjs` blob `94b2bffe7960109a99c6dc9a17bf60c892c6ec23` already links Script and Core from registry-owned paths before installing external dependencies. The new helper needs only Node builtins, so the existing closure is sufficient.
- `.github/workflows/artifact-native.yml` blob `d18645ea4a9888998d188ea7012542b1bd310818` uses that bootstrap, an empty Bun config and the guarded native entrypoint. The musl container binds the complete source checkout read-only. Keep this special harness intact.
- Root recovery consumers continue through their old facades. CI must fail for any remaining canonical Script import or computed-file lookup into CLI.

#### Linux acceptance and limits

Run Script `./test/archive-inventory.test.ts ./test/recovery-bundle.test.ts`, including malformed bundles/manifests, path aliases, output collisions, concurrency and exclusive directory publication. Run Script and CLI `bun typecheck`.

Because these tests supply explicit scopes, add a qualification witness using omitted scopes against the real candidate commit and prove exact identity with the unchanged producer policy. Execute the root archive CLI and root recovery exports against controlled temporary repositories. No operation targets the user's installed workspace.

Run existing native artifact qualification on Linux glibc-with-musl and actual musl, using `./test/artifact-native-lane.test.ts` under its real host/Bun/empty-config admission. Preserve the source-link bootstrap and actual foreign-loader checks; do not run that special file as an ordinary CLI package selector or simulate libc through an environment override. A Linux-only qualification records its actual architecture and does not claim Darwin, Windows or unrun ARM64 coverage. The lead may compose these Linux witnesses with its existing artifact qualification; a generic Script test pass does not replace native resolution evidence.

| Retired R5 file | Old specifier |
| --- | --- |
| `packages/script/test/archive-inventory.test.ts` | `../../../script/archive-inventory` |
| `packages/script/test/recovery-bundle.test.ts` | `../../../script/archive-inventory.ts` |
| `packages/script/test/recovery-bundle.test.ts` | `../../../script/recovery-bundle.ts` |

### Release order

A31 and A32 may be authored immediately; A33 follows the exact protected-policy migration. A34 preserves the already published A29 fixture import. A35 owns the pure ELF helper and must retain the real glibc/musl qualification. A36 will receive a later freeze that records A33's actual composed policy blob and A27/A30's retained test imports. No A36 implementation is released by this freeze.

## A26 recovery amendment — frozen current V2 and shared CSS expectations

Frozen before the scroll change at parent `c6f85fa3686dab654ac17b90ccfb52fcf342c0cc`, tree `d1c9d16b91ecc45dff164db6d5f08f37a5282a46`, on 7 December 2026.

### Preserved first result

Focused production run 47870744248, job 146809197438, snapshot be0c8fe06c2368bf997a210979ca4dd00392b59b/tree a1133040e19fb6e83354b798492f042272981789 completed with 7 passes and 2 failures across the same nine cases, with no retry reported by the lead. The complete log remains in baselines/atlas-v2-first.log. Original authored bytes and metadata are preserved in a26/first-qualification/.

The two failures are A26.1 selecting the absent optional recorded-actions section, and A26.2 expecting smooth scrolling from the V2 main container under no-preference. App canonical types separately failed at the optional memory access (TS18048); Core, Relay and Server results are reported by the lead as passing. None of these results is converted to a pass by this proposal.

### Two already authorized source corrections

1. A26.1 selects .atk-operation-receipts for the exact existing “Nothing recorded yet.” expectation. The workspace-content caller passes host receipts but no events prop, so .atk-recorded-actions is not mounted. The code-change filter, exact commit identity and review navigation are unchanged.
2. A26.1 uses readManifest?.memory?.unreadable and still requires false. An absent memory field yields undefined and fails the assertion; no type cast or weakened expectation is introduced.

### Scroll diagnosis and bounded amendment

The production rule in packages/app-shell/src/orchestra/chapters/atlas/v2/workspace.css, blob 1fbcb262ecf48fc79c9ba419f923e641fb6d0894, explicitly sets .atlas-scope.atw-frame .atlas-main.atw-main to scroll-behavior:auto in all media modes. This exact blob is present both at frozen bfdd991bbe358812b36725d21f1dad40349772a4 and concurrent dev 22bdf847e9552c8fcfd722fcc22716de0f396882. It overrides the less-specific smooth base in atlas.css, blob bb6cafbb6869450884e83f06f69026dbfa5948d1; that base also has an explicit reduced-motion auto rule.

This establishes an existing V2 source policy, not a new concurrent regression. It does not establish a broader design rationale. The first authored port incorrectly assumed that the legacy smooth baseline still applied to the V2 container.

Frozen scope, preserving the A26.2 title and all nine test IDs:

- Bind the actual mounted container using .atlas-main.atw-main; require auto under reduce and under no-preference, matching the existing V2 rule.
- Preserve all three current looping-animation probes, their reduce:none assertions and all three positive no-preference animation-name assertions.
- Add one explicitly test-owned CSS scroll probe with class atlas-main and a unique ID, nested inside the real Atlas scope, without atw-main, next to the existing three animation probes. Keep that same DOM node across the media change.
- Apply no inline style, no test stylesheet and no product/class mutation. The probe receives the shipped atlas.css rule and shipped reduced-motion override. Require auto under reduce and smooth under no-preference on this separate probe. This is a computed-CSS media-rule proof, not a physical scrolling or animation-timing measurement.
- Scope the evidence honestly: actual V2 scrolling remains auto in both modes; the separate probe proves the retained Atlas CSS smooth-to-auto media override. Do not claim the probe is an end-user V2 smooth-scrolling surface.
- Preserve the same production request/config, nine complete cases, zero skips/only/fixme, no retry/deadline increase, unchanged private fixture and a subsequent full canonical Linux run obligation.

Only the existing A26 spec may change for the two named corrections and this CSS probe. The private fixture remains byte-identical to e379d200899e998582fd81f2937216dcae492e7d. No production or configuration source is authorized.

### Source pins

- activity-workspace.tsx: 0bf62f4dbcb6b4f675bc81bea4c9d344bd244454
- workspace-content.tsx: e628a5433bb2b703d84535d2532b7eb1cb9cbb14
- activity-receipts.tsx: 9d10f33af5f49b11afee25473ae13364e14f1d00
- v2/workspace.css: 1fbcb262ecf48fc79c9ba419f923e641fb6d0894
- atlas.css: bb6cafbb6869450884e83f06f69026dbfa5948d1

All read through GitHub MCP at exact refs. Local work is static text/hash only.

# A37–A42 — Desktop/App/UI ownership and public Node bootstrap

**Status: frozen for source authorship by this commit.** Independent source review and scoped Linux Actions qualification remain required before integration. The proposal audit ran no project code; all project execution for these amendments is Linux GitHub Actions only.

## Baseline, ownership and source evidence

Repository: gustavomhss/hugr-orchestra. Product baseline: e269fcfce8e58a49b215470b30b8a56d2817d79a, tree 6a80d44dffd27ec90890c75172b406b42e9d04f0. Effective freeze parent: 9121d8ac1abdf451b67a394b5d0da0be481ea56f, tree e319cc15debf8ecf9507d30686c187c6829c1957. The readback preserves the approved A29/A30 Script exports and incoming dev Atlas changes. The Script manifest pin below is the composed current source; other pinned originals remain unchanged. Later approved cohorts may compose; verify pertinent blobs and preserve their deltas.

This slice has **10 R5 entries**. Storybook Platform is already A25 and is excluded. The parent owns ledger, registry, final documentation, publication and qualification. No new exception, historical receipt rewrite, unrelated Atlas/startup change or Session/timeline production change is authorized.

| Amendment | Responsibility | R5 |
| --- | --- | ---: |
| A37 | Existing theme, synchronous English dictionary and lazy health leaves | 3 |
| A38 | App-owned Janitor host type | 1 |
| A39 | App-owned browser deep-link ingress | 1 |
| A40 | UI-owned lazy AAC registry | 1 |
| A41 | Desktop/Session UI/packaging test ownership with complete CI discovery | 3 |
| A42 | Generated public Node bootstrap preserving the canonical validators | 1 |

Author separately. App/UI/Script manifests, test.yml and A36's Core scope-reader guard are deliberate composition points; the parent applies the union of approved additions without replacing another cohort. These amendments add no dependencies and authorize no bun.lock edit.

Applicable AGENTS: root 643ec9f8f960895b2e3294f7f2cc25db6f8488e4; Desktop 5040a3d090c75ff05ab0aab956b7efbbe0c1f6df; App a9ed3dc797d2756089a032e75bc0ab77256b3a03; UI 73b12de4d7cea0029707d89edff72c14575498cc; Session UI 678ae1bf90d8466fc47859eb01678d9e31586133; App E2E 2e24eecc8ccea104922263bf6c7ccc8e93da24ec. Relevant ancestor/subdirectory checks found no further instructions. Preserve copy, reactive lifetime, lazy loading, cleanup and type identity. No import aliases, star imports, any or casts hiding incompatibility. E2E uses the existing setup and observable user actions, with no fixed waits or action retries. Official Playwright best-practice/actionability/assertion guidance was read.

### Immutable source pins

The static audit artifact desktop-app-ui/source-pins.json retains 48 MCP-fetched originals; all 48 local copies match their Git blobs. desktop-app-ui/new-paths.json confirms every proposed new file absent at baseline. These are source receipts, not execution results. The added Core scope-reader guard was read in full; packages/core/AGENTS.md and packages/core/test/AGENTS.md are absent at this baseline, so the root instructions govern that added path.

| Original path | Git blob |
| --- | --- |
| apps/desktop/src/main/windows.ts | e7f2cd787ea82e5303330e51aa2547e3295a12d8 |
| apps/desktop/src/renderer/index.tsx | 8c3259428de41e052754e51072814f3ca0565288 |
| apps/desktop/src/preload/types.ts | 15ce5afaab8c7a1b9f4b601696626561d3126c92 |
| apps/desktop/src/renderer/deep-links.ts | 60d1808cb2d05ab91cecae617fcf60187881a0f2 |
| apps/desktop/src/renderer/webview-zoom.ts | 2104b8a7a5491c2f55d147f65fd2bdf5d8516770 |
| apps/desktop/electron.vite.config.ts | 5c61f4ea3d203e0e289118d2b792137de9bfa584 |
| apps/desktop/package.json | cc33508d17701e3c5d68589c5cb6f976bde4329e |
| apps/desktop/bunfig.toml | 9db8dab519e74879c062095c86128dbcd9b27aea |
| apps/desktop/scripts/resource-paths.ts | 0f7fdda3d1000df99a651c0c54fcecdab36ceb64 |
| packages/app-shell/package.json | 5da1c15d60f305e0257c228cf360737a458a5531 |
| packages/app-shell/src/i18n/en.ts | 18014a2186274a4f3b70321f2a0e9fc30d19f6a2 |
| packages/app-shell/src/utils/server-health.ts | 60674c1e23e0515529194921520e9882cb2f5c61 |
| packages/app-shell/src/utils/sound.ts | 78e5a0c565e0ad96540e8d37328a4cffdcedc693 |
| packages/app-shell/test-browser/deep-link-ingress.test.ts | 33059698ea626e52c44e3ddc11e389c9c662e281 |
| packages/app-shell/test-browser/desktop-zoom.test.ts | b8ad5fe78871744ecdaa3df73f3abca33940a8f6 |
| packages/app-shell/test-browser/prompt-attachments.test.ts | 303763d62d031c1a8681fb05dc7842236f97bf15 |
| packages/app-shell/e2e/regression/janitor-pocket.spec.ts | 73ff5a719225c00b2214b523d28f46eb6e50c433 |
| packages/app-shell/e2e/orchestra/chapter-settings.spec.ts | e9579fa97203adaa3343e6c210de63ddf9dcf440 |
| packages/session-ui/package.json | 09d7903f387d6f1e01b8136d4daaf1b7b5ddaa69 |
| packages/session-ui/src/v2/components/prompt-input/attachments.ts | 89f38ec4a3279b7d22bde2eab65c2094b434a746 |
| packages/ui/package.json | 8efb6ce8daec1e860b57588a0642a95b696068a1 |
| packages/ui/src/theme/themes/oc-2.json | ce5826083a2a921493956d03332e13f6df990186 |
| packages/script/package.json | 72ee9d95cd1f1277a63b568427c63963b7f10530 |
| packages/script/src/workspace-paths.ts | 7e84903752776142e1ac43c0a5dd1f304de2cf9f |
| packages/script/src/module-catalog.ts | c0439d3e356a42db80a2f1397837c33b1514a170 |
| packages/script/src/module-resolver.ts | 7c6b5a4a2d998ebb411f2e57dcda254e7bb71293 |
| packages/script/test/workspace-paths.test.ts | e13b6d73a36a3658503575f0886917f05dce119c |
| packages/script/test/resource-paths.test.ts | 414e49fddad99a401f4d703957dfb364b780368f |
| packages/script/src/test-plan.ts | 794265730c6fd1dd9512d974bc17a37b6cac9f19 |
| packages/script/test/test-plan.test.ts | e511912d7095d4ab0730f4a09e506ceb22c95db5 |
| packages/core/test/test-omni-control.test.ts | 8751b0fb2be81df8b6b0c8dbe7a2946bad93bb9f |
| .github/workflows/test.yml | 36fa86c450ebaf42a5cf615be2a8c22f704f01e8 |
| .github/workflows/test-ci.yml | 40f4c467cdb84713b855f4241200bb250f7578ea |

## A37 — existing public leaves

### Closed write set: four paths

1. apps/desktop/src/main/windows.ts
2. apps/desktop/src/renderer/index.tsx
3. packages/app-shell/package.json
4. packages/ui/package.json

Add only these exports:

~~~json
// App exports
"./i18n/en": "./src/i18n/en.ts",
"./server-health": "./src/utils/server-health.ts"
// UI exports
"./theme/oc-2": "./src/theme/themes/oc-2.json"
~~~

Retarget the Desktop theme default import to @orchestra/ui/theme/oc-2, the renderer English import to @orchestra/app/i18n/en, and the existing dynamic health import to @orchestra/app/server-health. No body, binding, cast, other import or execution-order change.

The theme leaf resolves to the same JSON; do not load the default-themes barrel. Preserve both background computations and the JSON/resolver bytes. The dictionary stays synchronous when requestFailed is initialized; do not substitute async loadLocaleDict. The health import stays at its current narrow dynamic scope, using the same physical module/cache/fetch identities and behavior.

**Qualification:** canonical App/Desktop typechecks; App src/utils/server-health.test.ts (6fd3012c34fc2878aa9e30d38dfba511ebe3f888); actual Linux Electron-Vite build and final installed startup. The health test covers response, timeout/abort/retries, client identity and polling, using injected fetch; do not call it live-server proof. Inspect emitted closure for narrow JSON inclusion and lazy health. A source-fixture theme test is not native first-paint evidence.

**Rollback:** restore the three imports and remove the three export entries atomically.

## A38 — App-owned Janitor host contract

### Closed write set: four paths

1. packages/app-shell/src/janitor.ts — new
2. packages/app-shell/package.json
3. apps/desktop/src/preload/types.ts
4. packages/app-shell/e2e/regression/janitor-pocket.spec.ts

Move the existing JanitorAPI type block literally to the new App leaf; add "./janitor": "./src/janitor.ts". Preserve every parameter, optional argument, Promise union, event field and unsubscribe signature. Desktop imports this type from @orchestra/app/janitor and directly re-exports it for existing readers; ElectronAPI's janitor property and every runtime preload/IPC byte remain unchanged.

The App spec replaces its empty Desktop renderer/env type import with the same-owner ../../src/janitor type import, and changes only its assertion from:

~~~ts
satisfies Pick<Window["api"], "janitor">
~~~

to:

~~~ts
satisfies { janitor: JanitorAPI }
~~~

The five-method shape is the actual ElectronAPI contract, not a weaker fixture-only copy. App context/janitor.tsx is a real consumer, while Desktop implements the privileged port; this follows the existing App-owned updater/live/native-titlebar boundaries.

Do not remove the assertion or alter the E2E tsconfig's Desktop ambient includes needed by other cases. Closing this import does not establish that all App ambient coupling is gone.

**Qualification:** canonical App typecheck including the spec, and Desktop typecheck covering actual preload consumers. Existing Janitor E2E bodies/registrations remain byte-identical apart from the authorized import/assertion. Desktop janitor-ipc.test.ts remains an unchanged implementation witness for sender validation, source persistence and dismissed replay. No new runtime suite is needed solely for the erased type move; full Linux retains existing cases.

**Rollback:** restore the old type/import assertion and remove the new leaf/export together.

## A39 — App-owned browser ingress

### Closed write set: four paths

1. packages/app-shell/src/utils/deep-link-ingress.ts — new
2. packages/app-shell/package.json
3. apps/desktop/src/renderer/deep-links.ts
4. packages/app-shell/test-browser/deep-link-ingress.test.ts

Move the entire existing Desktop helper literally to the App leaf; add "./deep-link-ingress": "./src/utils/deep-link-ingress.ts". The old Desktop file becomes exactly:

~~~ts
export { listenForDeepLinks } from "@orchestra/app/deep-link-ingress"
~~~

Retarget only the App test import to ../src/utils/deep-link-ingress. Desktop index.tsx keeps its local facade caller; A37 must not modify it.

The helper is browser-neutral, with injected Window/bridge and no Electron dependency or module singleton. Preserve readiness, initial-before-pending order, live queueing, cancellable event/acknowledgement, fallback buffer, rejection handling, disposed guard and exact cleanup. The App layout receiver stays literal. No event, URL grammar, listener timing or state container changes.

**Qualification:** existing one-case App deep-link-ingress browser test with its real producer/receiver and unchanged body; App/Desktop typechecks and composed Desktop build. It witnesses initial/live/late delivery, between-mount buffering and no remount replay, not OS protocol registration.

**Rollback:** move the sole implementation back and restore both import/export changes.

## A40 — UI-owned lazy AAC registry

### Closed write set: four paths

1. packages/ui/src/audio.ts — new
2. packages/ui/package.json
3. packages/app-shell/src/utils/sound.ts
4. packages/app-shell/e2e/orchestra/chapter-settings.spec.ts

Move only the files cache and getFiles implementation into UI, exported as getAudioFiles. The moved body's sole change is the glob literal from ../../../ui/src/assets/audio/*.aac to ./assets/audio/*.aac. Add "./audio": "./src/audio.ts".

App adds the unaliased getAudioFiles import, removes that cache/function and changes the sole call. Keep loads, all 45 SOUND_OPTIONS, types, basename mapping, promise cache, catches, Audio construction/play/pause/reset and playSoundById literal.

Importing the new module must not eagerly fetch audio or construct Audio. The first call lazily initializes the same registry. Prefix changes are permitted only because the retained reader uses the final basename. No asset or handwritten catalogue changes. desktop-app-ui/audio-source-pins.json records all **45 AAC blobs and byte sizes**; output/data-URL bodies must match them. The existing public audio wildcard is not assumed to be a Vite alias.

The existing general-controllers.test.ts (95d25d3b06c336bcfff9f4b657e0a6997a1c407f) tests debounce and stopping owned previews through an injected playback function; it does not test Vite resolution. Append exactly one case to chapter-settings.spec.ts, reusing existing setup/fixtures and preserving all prior bodies/helpers. Drive the real Settings General sound selector on a production build; select alert-01 (6304 source bytes, beyond Vite's default inline threshold), observe the actual successful media response and verify the selected setting. Do not replace Audio/play, import a page source fixture, synthesize a registry or add a product hook. Capture response body identity in the qualification evidence. Request counts do not prove the App promise cache.

**Qualification:** canonical UI/App/Desktop typechecks; existing controller test; complete chapter-settings.spec.ts on e2e/playwright.production.config.ts, with listed cases and original timeout/retry policy. Record any retry. Require actual Web and Desktop renderer builds and a source-to-output inventory of all 45 bodies, including inlined data URLs. Real browser fetching is not audible-speaker proof. Installed Linux is separately qualified on the composed product.

**Rollback:** registry/cache/call/export/added regression case revert atomically.

## A41 — tests stay with their actual owners

### Closed write set: thirteen paths

1. packages/app-shell/test-browser/desktop-zoom.test.ts — delete
2. apps/desktop/test-browser/desktop-zoom.test.ts — new
3. packages/app-shell/test-browser/prompt-attachments.test.ts — delete
4. packages/session-ui/test-browser/prompt-attachments.test.ts — new
5. packages/script/test/resource-paths.test.ts — delete
6. apps/desktop/scripts/resource-paths.test.ts — new
7. apps/desktop/package.json
8. apps/desktop/bunfig.toml
9. packages/session-ui/package.json
10. packages/script/test/test-plan.test.ts
11. .github/workflows/test.yml
12. .github/workflows/test-ci.yml
13. packages/core/test/test-omni-control.test.ts

No production implementation or test-only public API.

| Moved test | Only test-source edit | Cases |
| --- | --- | ---: |
| Desktop zoom | typeof import and dynamic prefix become ../src/renderer/webview-zoom; keep .ts?zoom-${earlyEvent} | 2 |
| Prompt attachments | Factory import becomes ../src/v2/components/prompt-input/attachments; public type import stays | 2 |
| ResourcePaths | Import becomes ./resource-paths.ts | 1 |

Keep every other byte. Zoom must retain fresh per-case modules, descriptors, promise ordering, newer native-event precedence and finally restoration. Attachments retain real factory/Solid store/native File behavior, duplicate clipboard/Desktop paths, changed files and disposal. ResourcePaths retains real temporary relocated workspace/toolchain fixtures and cleanup. Its new path enters Desktop's existing recursive planner; the old Script case disappears.

### One existing browser harness

Do not alter script/test-browser.ts (83425b4897d4668630938269a146fa89d9958cb8), packages/core/script/test-browser.ts (d0d1211dbd1c653b484432f9e5efbf065ea58ee8) or App happydom.ts (eb766a70655e1ea04e38d01ec84c38c92a486024). Approved A36 facades may replace control/guard ownership at the same paths.

The wrapper preserves cwd and supplies --isolate, --conditions=browser, root Omni preload and the same App HappyDOM preload, including preservation of Bun's native fetch/Request/Response/Headers/FormData/Blob/File/Abort/DOMException. No new DOM implementation/dependency.

### Package scripts and discovery

Desktop preserves test:bun="bun test" and its complete test:node command. Append "&& bun run test:browser" to test. Add test:browser with the already defined Omni scope-control environment key set to declared immediately before the following command; the prefix is deliberately not reproduced in this contract:

~~~text
bun run ../../script/test-browser.ts ./test-browser --path-ignore-patterns 'src/**/*.node.test.ts'
~~~

Add only the literal test-browser/desktop-zoom.test.ts to bunfig exclusions, with the browser-runner comment. Keep existing exclusions/preloads. The explicit browser command overrides discovery exclusions for its selected directory and keeps Node-only tests excluded. Bun 1.3.14 docs/test/configuration.mdx, blob 8cc1b8948ee7b5ff552811fd5a8b0abcbef78916, confirms CLI override semantics; actual execution must still prove nonzero selection.

Session UI preserves its current "bun test src --only-failures" as the first test command and appends "&& bun run test:browser". Its new test:browser sets the same existing scope-control key to declared immediately before this command:

~~~text
bun run ../../script/test-browser.ts ./test-browser
~~~

Its bunfig/dependencies remain unchanged. The new tests are outside src, so each case runs once. Of the scripts changed here, only the two test:browser values receive the declared prefix. Neither package's test command nor Desktop test:bun/test:node receives a scope assignment; the additional browser subprocess does not change the preceding unit/Node environment. These browser cases declare no subprocess; full Desktop Bun shard controls retain their inherited suite scope. N/A is not an Omni-spawn claim.

### Exact operational reader guard and A36 composition

The Core guard's baseline is 8751b0fb2be81df8b6b0c8dbe7a2946bad93bb9f. Its whole tracked-tree scan examines raw bytes, including comments and documents. Keep its exact-token scanner, stale/unledgered reader rejection, request-derived test-ci scope assertion, native assignment checks and all existing positive/negative controls. New contracts and receipts must not reproduce the raw scope key, encode it in pieces to evade detection, or acquire a generic document exemption. This prose names the existing key by role; the two package scripts remain literal operational assignments.

Add exactly these two entries to the existing mentions map, with these roles:

| New operational reader | Role |
| --- | --- |
| apps/desktop/package.json | Its dedicated test:browser script sets declared scope only for the selected Desktop browser directory; unit, Node and default commands inherit their prior scope. |
| packages/session-ui/package.json | Its dedicated test:browser script sets declared scope only for the selected Session UI browser directory; the preceding src unit command and default command inherit their prior scope. |

Change the existing exact operational-reader count assertion from 18 to **20**. Both new manifests must contain exactly one raw occurrence, in the literal test:browser command, and extraction must positively identify each path with count one. Do not manufacture a dummy occurrence, classify a real script as historical, relax list equality, or add a wildcard/path family.

Add one narrow browser-script assignment inspector in this same Core test file and call it from the real-source scan. It parses exactly the two package manifests and pins their complete test:browser values to the existing scope key, declared value and the two commands specified above. It also pins Desktop test to "bun run test:bun && bun run test:node && bun run test:browser", test:bun to "bun test", test:node to the complete existing Node command, and Session UI test to "bun test src --only-failures && bun run test:browser". Assert no other script receives the scope assignment and neither new manifest overrides the spawner mode. Inspect the already ledgered test.yml Desktop branch to retain zero inline scope assignments and exactly one added browser call inside the Node branch, after its successful Node task. The existing request-derived test-ci assertion remains unchanged.

Give this inspector real-source positive controls and exact-path negative mutations for each of these changes: missing or duplicate browser assignment; declared changed to suite/off; assignment moved or copied into test, test:bun or test:node (where that script exists); an added unit/default script assignment; changed browser selector or wrapper; missing/duplicated/reordered canonical browser invocation; and an inline declared assignment injected into a Desktop Bun shard. Require every mutation target to exist uniquely and every mutation to fail with its concrete path. These are strict checks of the two real readers and unchanged scope boundaries, not authorization for additional assignments. Preserve the existing Script planner's negative assertion against a declared prefix in the Desktop workflow branch.

The sole historical receipt remains docs/specs/atlas-2/execution/evidence/r21-native-quality-review.json with exactly 19,995 bytes and SHA-256 3ec8e276f4ac274f744c3ef72927fb621b728f956ad9d569e338388833ed89da. Preserve its exact classification and all changed/copy/missing receipt rejection controls; this contract adds no second historical exception.

A36's ownership change replaces script/test-omni-control.ts with packages/core/test/omni-control.ts in the same exact reader map and corresponding extraction assertion. It does not add another reader. Whether A36 lands before or after A41, preserve its renamed owner and A41's two manifest entries, inspector and mutations: the final inventory is **20**, not 18 or 21. The root shim contains no dummy scope-key occurrence. The original child preload URL, runtime control implementation, nonce handling, native controls and browser wrapper remain unchanged by A41. The parent composes this shared file and repins its source before publication.

### Explicit workflow changes

test.yml:
- Keep all three Desktop Bun bins/anchors, original limits/flags and full Node command.
- In Desktop=="node", after successful test:node and before exit, add "(cd apps/desktop && GITHUB_ACTIONS=false bun run test:browser)".
- Keep the generic Session UI Turbo lane; its complete test script now includes the browser directory.
- Update the branch comment. No other selector, cache, timeout, retry or OS change here.

test-plan.test.ts:
- Add the literal zoom file to the excluded partition expectation; retain full Bun+Node+excluded equality, unique bin membership and all anchors.
- Update exact package-script expectations and assert the browser invocation/default inclusion.
- Assert new ResourcePaths membership and old App zoom/attachment absence from dynamic discovery.
- Preserve timings/history; do not modify test-plan.ts or hardcode new shard IDs.

test-ci.yml:
- Extend the existing App unit/browser partition to exactly App, Desktop and Session UI.
- Keep argument order/parsing, name-pattern/timeout handling, child statuses, explicit selectors and request validation.
- --conditions=solid remains App-unit-only; Desktop/Session non-browser partitions keep plain Bun.
- When a Session UI test-ci request supplies no file/directory selector, explicitly select ./src for its unit partition; its bunfig has no root, so bare discovery would otherwise run the moved browser test under Node conditions. A no-selector test-ci request keeps the previous unit-only selection and does not claim browser coverage. The complete canonical package test/full workflow executes unit plus browser, and an explicit browser selector executes the browser partition. Retain the same distinction between unit defaults and explicit browser selection for App and Desktop.
- Browser partitions keep --isolate/--conditions=browser/root Omni/App HappyDOM. Desktop/Session use ../../packages/app-shell/happydom.ts, resolving the same physical preload.
- Inject the literal discovery override only into Desktop's browser partition.
- Preserve request-derived Omni scope and all node/pytest/Playwright/schema/env/aggregation behavior.

### Qualification and counting

If exact-source baselines are absent, run old App zoom/attachments once before moving. Afterward, ordinary focused desktop/session-ui requests for the new browser paths must observe **2 and 2 cases**; Desktop ResourcePaths must observe **1**. Run Script test/test-plan.test.ts and a focused App deep-link/browser witness after generalizing routing. Core must run ./test/test-omni-control.test.ts over the composed tracked tree, including all unchanged native/nonce/receipt controls and the new browser-script positive/negative cases; its actual operational inventory must equal 20. Reuse A36's exact-source qualification for unchanged isolate/runtime controls when applicable, without claiming it ran on another source tree.

Execute both new package test:browser commands through the real wrapper on Linux; raw Bun alone is insufficient. Read child/footer/wrapper/preload identities, actual selected files and Omni scope. Do not count the wrapper's spawn as another product test or as a child's Omni proof.

Run canonical Desktop/Session UI/Script/App/Core typechecks. Desktop excludes .test.ts and App's old browser directory lacked canonical compiler coverage; Session UI's new test is included. Runtime evidence remains necessary.

Final cold Linux must use the updated workflow and discover each moved case exactly once. Rebuild/review the full driver from that final workflow; the previous 36fa86c pin/template is obsolete for final qualification.

**Rollback:** restore all three test locations and every corresponding discovery/command change together. Remove the two manifest reader entries and their new inspector only when removing both operational assignments, restoring the exact count to 18 while preserving A36's current owner key and every pre-existing guard/receipt control.

## A42 — generated public Node bootstrap with unchanged validators

### Concrete loader constraint

The lock pins Electron-Vite 5.0.0. Its upstream v5.0.0 src/config.ts blob 87994bc65630b55d1211329e2cc8482dabdb8d51 externalizes every non-relative/non-absolute import, including "#" aliases, while bundling configuration for Node20. A bare public TS retarget would introduce a type-stripping requirement absent from the original bundled path.

Preserve WorkspacePaths.make(import.meta.dirname), full registry validation and the publicDir computation. Do not replace them with an App path constant, runtime TS compiler/loader, copied resolver or weaker validation.

### Closed write set: twelve paths

1. apps/desktop/electron.vite.config.ts
2. packages/script/package.json
3. packages/script/src/workspace-bootstrap.ts — new generator/check
4. packages/script/generated/workspace-paths/workspace-paths.js — generated
5. packages/script/generated/workspace-paths/module-catalog.js — generated
6. packages/script/generated/workspace-paths/module-resolver.js — generated
7. packages/script/test/workspace-paths.test.ts
8. packages/script/test/fixture/workspace-paths-contract.mjs — shared test contracts
9. packages/script/test/fixture/workspace-paths-contract.d.mts — narrow declaration
10. packages/script/test/workspace-paths-bootstrap.node-smoke.mjs — native Node registration
11. .github/workflows/test.yml
12. packages/script/.gitattributes — new, scoped LF byte contract

The three TS runtime files in the pin table are read-only and must retain their exact hashes. Existing public entries/callers remain unchanged. No registry/schema/dependency change.

Add exactly:

~~~json
"./workspace-paths/bootstrap": {
  "types": "./src/workspace-paths.ts",
  "default": "./generated/workspace-paths/workspace-paths.js"
}
~~~

Config retargets only the WorkspacePaths import to @orchestra/script/workspace-paths/bootstrap and updates its adjacent obsolete comment. Preserve every other byte: make/import.meta.dirname, channel, publicDir, plugin order and all build options.

### Single maintained implementation

Use the already declared TypeScript **5.8.2**, with exactly the three canonical TS input files. Emit exactly the three listed JS outputs through transpileModule, ES2022 target, ESNext modules, rewriteRelativeImportExtensions and explicit LF newlines. The compiler removes type syntax and rewrites .ts references to .js. No bundling, minification, name mangling, algorithm change or runtime evaluation.

The new package-scoped .gitattributes fixes only src/workspace-paths.ts, src/module-catalog.ts, src/module-resolver.ts and generated/workspace-paths/*.js to text eol=lf. Preserve the canonical Git blobs and compare exact bytes on every OS; do not normalize a stale artifact into a pass. Root .gitattributes (46be651e7ec3a78580b4d3538edef3cda956931a) has no matching rule and documents the same need for other generated contracts. No other attribute is changed.

Headers identify canonical source path, compiler version and source digest, with no machine path or time. Fail on compiler errors, outputs outside the fixed directory, or runtime imports beyond the three-file closure and existing node: builtins.

Expose an internal callable check and explicit --check/--write modes; reject other arguments. --check regenerates in memory, compares exact committed bytes and rejects missing, extra owned or stale outputs without writing. --write is the sole authoring mode. Add only generate:workspace-bootstrap and check:workspace-bootstrap scripts invoking these modes.

TS is the only maintained algorithm; JS is generated delivery, never hand-edited. A source/compiler change requires regeneration, clean check and all contracts/Node jobs. Public typing resolves directly to canonical TS, with no duplicated hand-maintained public interface.

Initial generation runs **only on Linux Actions**, pinning frozen generator, compiler and source inputs. Retain output bytes/hashes, then publish exactly those outputs. That generation run does not qualify the subsequently committed candidate: final-head check and runtime gates remain required. Local copies/hashes are allowed; no local generator/compiler run.

### Six shared real filesystem contracts

Extract the existing six registrations and fixture setup into workspace-paths-contract.mjs, injecting the registration function and WorkspacePaths API. Preserve inputs, filesystem mutation order, symlinks, exact error fragments and cleanup. Remove only TS parameter annotations and translate the **31 expectations** to equivalent node:assert/strict operations: 11 strict equalities, 1 deep equality, 19 message-substring failures. A small reused error-substring assertion is allowed; no validator logic is reproduced.

The companion declaration types only the registration callback and typeof canonical WorkspacePaths, with no any/cast. The Bun wrapper registers the same six contracts against source TS and the public generated JS namespace, without import aliases, then adds one actual generation-freshness case: **6 + 6 + 1**. Maintain the assertion mapping; Node assertions still execute even though Bun's expect-call counter differs.

The .node-smoke.mjs imports the public self-reference and shared fixture, registering the same six with node:test. Runtime closure: generated JS, the shared test fixture and node: builtins only. It must run before node_modules exists, with no Bun/TypeScript/.ts runtime import.

Preserved cases:
1. Physical root discovery, file starts and symlinked source ancestors.
2. Relocated module identities, domain/binding distinction, snapshot semantics and replacement-registry refusal.
3. Stale identities and missing module/domain manifests.
4. Invalid paths/aliases/selectors and escaped module symlinks.
5. Incomplete toolchain registries, symlinked manifests and symlinked source markers.
6. Lexical/physical domain escapes and non-regular manifests.

### CI discovery, loader and native proof

The existing Script default command discovers workspace-paths.test.ts and its actual freshness gate. Keep that command unchanged.

Add one explicit Linux job to test.yml: Node **20.19.0 and 24.15.0**, ubuntu-24.04, five-minute deadline, existing pinned checkout/setup-node actions. It runs for full epic and relevant Script/Desktop selections, installs nothing, and runs:

~~~bash
node --test packages/script/test/workspace-paths-bootstrap.node-smoke.mjs
~~~

Retain exact Node version, source SHA and generated entry identity. Each cell must discover/pass six cases; no zero-case/skipped acceptance. Preserve all existing job budgets/concurrency. These Linux cells do not establish Windows/macOS equivalence.

Focused qualification additionally loads the actual Desktop configuration through Electron-Vite 5.0.0's public loadConfigFromFile under Node20 and Node24 in a real frozen workspace, command=build/mode=production. Verify returned config path and renderer publicDir against the registered App root. Use the actual vendor loader, not a substitute parser/source assertion. Preserve output/errors/runtime pins.

Run canonical Script/Desktop typechecks and then the actual Linux Desktop build/installed qualification of the composed product. A successful config load is not a built or installed app.

**Rollback:** restore old test/config and remove generated entry/generator/outputs/shared registrations/workflow job atomically. Never leave a stale entry or weaker validators.

## Final composed acceptance and limits

- Independent source review confirms exact write sets, source mappings, type/module identity and final newlines. Shared file composition preserves every other frozen cohort.
- Final repository guards pass with only the approved ledger removals, without new exceptions. Parent separately owns registry/readme/evidence reconciliation.
- Focused receipts bind product SHA/tree, snapshot, source, tools and original logs. Preserve failed runs and recovery; do not anticipate success.
- Regenerate/review the full cold Linux driver from final test.yml, including A41 routing and A42 job. Do not reuse the older 36fa86c template/pin.
- Installed Linux uses the separate reviewed qualification-drivers/installed-linux.template.yml, unchanged atlas-platform-producer.yml/atlas-platform-consumer.yml, factory under apps/desktop/test/atlas-platform-delivery and journey under apps/desktop/test/atlas-delivery. AppImage/deb/rpm identities, isolated profiles, lifecycle, zero retries and artifact digests remain separately reported. No user-installed application is operated.
- Count unique cases, repeated runtime qualifications and wrapper/child footers separately. Source, compiler, DOM fixture, config loader, build and installed UI each support their own claim.

At proposal publication every new implementation, generated output, CI route, runtime/compiler/build/installed result, debt removal and merge remains pending.

## A43 — CLI artifact integrity and signing owned by Script

Status: frozen for A43/A44 source authorship by this commit. Independent source review and scoped Linux Actions qualification remain required. Effective source parent e8c532af07b9be7ee9a5e515660fc9bdaae12157, tree 4c118511dd6f817967c0bfa87c88176613b82086. The twelve write-input readbacks match the originals below; the composed Script manifest is 1a110f8c84f21225714d660a94b96088c402f8b4 and boundary ledger a7809f749fb61091eaa27f8574c81c06ac85bf08 contains 28 entries (20 R5 + 8 R7). Preserve all A31–A35 exports and A33 policy changes. Historical illustrative counts below are not the composed result. Inspection baseline: `0d7e64817015117ffb8f717bdea6ebbae435151e`, tree `7c638d73ca312c7d70311d5e463939794e5ba949`. Concurrent A31–A42 changes must be retained. Shared manifests, lock and ledger remain lead-owned.

### Purpose and boundary

The CLI's two production proof scripts and two filesystem tests currently load Desktop implementation paths for platform-neutral artifact verification or signature command construction. Script already owns shared artifact/build helpers and is declared in both CLI and Desktop devDependencies. Move the actual reusable implementation there, preserving Desktop compatibility and every artifact format, digest, descriptor, path validation, signature policy and error string.

The integrity implementation uses Node builtins only. Signature helpers construct commands/policy but do not spawn. No Script import may reach Core or Desktop. Desktop's copiers, tree-sitter handling, atomic installer, WSL transfer and macOS layout checks stay with Desktop. This is shared implementation ownership, not a package export over the old Desktop implementation.

### Exact product write set — 10 paths

| Path | Input Git blob | Authorized delta |
| --- | --- | --- |
| `packages/script/src/cli-artifact-integrity.ts` | absent | Exact 4,811-byte copy of Desktop integrity input; resulting blob must be `e8f3084e0623926aa23ccffa5a8cc6f63c562d9d`. |
| `apps/desktop/src/main/cli-artifact-integrity.ts` | `e8f3084e0623926aa23ccffa5a8cc6f63c562d9d` | One direct named reexport of nativeCliTarget, readCliManifest, verifyCliArtifact and type CliArtifactManifest from `@orchestra/script/cli-artifact-integrity`; no wrapper or duplicate implementation. |
| `packages/script/src/cli-artifact-signature.ts` | absent | Extract the contiguous comments and complete signatureCheck/ripgrepSigning declarations from cli-artifacts input, preserving their bodies byte for byte. The extracted file ends after the second closing brace with one LF; no imports are needed. |
| `apps/desktop/src/main/cli-artifacts.ts` | `b438d612e366d80c862b979f3fa6d40c535cb376` | Remove only that extraction block; import ripgrepSigning from the new Script entry for verifyMacOwnedCli's existing call; reexport signatureCheck and ripgrepSigning from that entry. All other bytes are retained, including the existing local integrity import/reexport and Core Bundle import until A44. |
| `apps/cli/script/ripgrep-proof.ts` | `b325faec6e9a37a438f2ebc7e3e519e161087be2` | One literal: Desktop cli-artifacts specifier → `@orchestra/script/cli-artifact-signature`. |
| `apps/cli/script/runtime-proof.ts` | `a883bc92cd4a4851d93f03c87bb33c6c7a8d8991` | One literal: Desktop cli-artifacts specifier → `@orchestra/script/cli-artifact-integrity`. |
| `apps/cli/test/artifact-fs.test.ts` | `0d7ce659483132f05a682c156b6818928a460f97` | Same one literal to integrity entry. |
| `apps/cli/test/export-artifacts.test.ts` | `56a056b72ec33f3987c4f9d5a3ecebe047e88891` | Same one literal to integrity entry. |
| `packages/script/package.json` | `72ee9d95cd1f1277a63b568427c63963b7f10530` at inspection | Add exactly `./cli-artifact-integrity` → `./src/cli-artifact-integrity.ts` and `./cli-artifact-signature` → `./src/cli-artifact-signature.ts`, preserving all composed exports, scripts and dependencies. |
| `script/boundary-ledger.json` | `8da79280aa4c75c32bcd2b78906c8c6bfa8e3cf6` at inspection | Remove exactly the four R5 tuples whose files are the four CLI consumers above and whose specifier is `../../desktop/src/main/cli-artifacts`; retained entries preserve bytes/order/reasons. |

The extraction starts at the comment beginning “How to check a CLI target's code signature” and ends immediately before the comment beginning “Copies a ripgrep directory staged by RipgrepBundle”. A source map must record exact offsets, extracted bytes, final-LF handling and inverse reconstruction. No cleanup of surrounding functions, imports or styles is included.

CLI package `2f99bdf2e7be3b9b1d3d387f1d1278a2b56f27dd` and Desktop package `cc33508d17701e3c5d68589c5cb6f976bde4329e` already declare Script. No dependency, lockfile, exports wildcard, new process-spawn allowance or guard exception is needed. Root's concurrent manifest additions are composed, not overwritten. A43 removes four R5 entries; an isolated application to the inspected ledger would be 41→37 (29 R5 + 8 R7), not a claim about the later composed total.

### Operational readers and packaging contract

Direct old-integrity readers are Desktop cli-artifacts, cli-digest-worker and background-cli. The old Desktop facade is retained specifically for them. Known cli-artifacts readers include CLI's four changed consumers; Desktop cli-install, cli-cache, cli-version, background-cli (dynamic imports), wsl/artifact, scripts/cli-staging, scripts/cli-packaging, scripts/utils and electron-builder.config; tests cli-artifacts, cli-staging and cli-native.integration. Those unchanged readers must bind to the same function objects through the facade.

The packaging metadata is operational:
- `apps/desktop/electron.vite.config.ts` input `5c61f4ea3d203e0e289118d2b792137de9bfa584` names the old integrity facade in manualChunks and emits `out/main/chunks/cli-artifact-integrity.mjs`; it separately emits `out/main/cli-digest-worker.mjs`.
- `apps/desktop/electron-builder.config.ts` input `e53047fd25f6bd515d6a75daa0f29e30352848a2` lists those exact two files in asarUnpack.
- `apps/desktop/src/main/background-cli.ts` input `a5ada87af5f54e330d9b810aab1b47e327a394a8` starts the built worker from app.asar.unpacked with an empty environment and execArgv. Its packaged worker branch is macOS-specific.
- `apps/desktop/src/main/cli-digest-worker.ts` input `bdc9fa0d6dae55a6b4cf34d5399a7a43a8007b94` uses the verifier with an 8 MiB buffer and posts artifact plus verifiedAt.

A42 owns only the config's WorkspacePaths import/comment. A43 changes none of these metadata/readers. The build and worker must still prove that this is valid. Electron-Vite 5.0.0 is the inspected lock pin. Its config `87994bc65630b55d1211329e2cc8482dabdb8d51` passes build.externalizeDeps to plugin `076f244796d9ecdce60a15ee774d37127cb84e95`; that plugin selects package.dependencies plus explicit include, and utils `a87a0c67a326fb1004dc6dce6d5757b508465c8d` reads only dependencies. Script is a Desktop devDependency and absent from include. This is static evidence that the new helper is not externalized by that mechanism; it is not a substitute for the emitted-artifact witness.

### Independent acceptance, Actions Linux only

1. Recompute Git blobs and source SHA256; verify the exact integrity copy, exact two function bodies and full inverse reconstruction of every changed existing source. Assert the four literal replacement counts, two exports, four ledger removals and unchanged remaining functions. Verify direct Script imports do not load Desktop or Core.
2. Run canonical `bun typecheck` in packages/script, apps/cli and apps/desktop. Preserve the respective package configurations; no direct compiler invocation.
3. Select CLI `test/artifact-fs.test.ts` and `test/export-artifacts.test.ts`; preserve the real native filesystem setup and negative cases. If reusing the existing artifact-native lane, keep its actual host/libc and selector `test/artifact-native-lane.test.ts`: it imports these two bodies and must not be replaced by fabricated host metadata.
4. Select Desktop `src/main/cli-artifacts.test.ts`, `src/main/cli-cache.test.ts`, `scripts/cli-staging.test.ts` and `src/main/wsl/artifact.test.ts`. Keep exact discovery and per-file results. These cover real filesystem bytes, symlink/refusal cases, copy/install/cache, staged ripgrep and guest shell validation.
5. A qualification-only binding witness must compare old facade bindings with both new Script entries, exercise real valid/invalid artifact data and the deterministic signature command/policy cases. Linux can verify the returned Darwin/Windows command data and quoting; this does not attest native codesign or Authenticode.
6. Run the canonical Desktop build with its real prerequisites. Assert the emitted worker and fixed integrity chunk exist. Copy only the worker plus its declared chunk closure to an isolated directory outside the checkout; run a real Node worker with empty env and execArgv, without TS loaders or workspace resolution. Positive fixture must report the exact descriptor/version/digest and finite verifiedAt; tampered digest and symlink fixtures must fail. Ensure no missing extra chunk, bare Script/TS import or Core runtime import is hidden by checkout node_modules. Record actual Node version(s), paths, hashes and result. The Node 20/24 runtime matrix may be shared with A42's existing Linux qualification.
7. On the same compiled Linux CLI artifact, retain actual runtime-proof and ripgrep-proof execution, including wrong credential where the existing proof checks it, proxy positive control, missing-rg fail-closed mutation and restoration. Use the scripts' real named options and canonical native build/caller. The source-pin change alone is not proof that these scripts executed.
8. Run the standard boundaries, guard, spawn-import, godfile and installed-lock gates on the composed product. No production source is changed solely to make qualification pass.

Limits: Linux Node execution does not attest packaged macOS signing/asar behavior, Windows native signature checking or a real WSL host. The existing cli-native.integration test builds background-cli with Bun and uses the non-packaged Linux branch; it cannot replace the fixed-worker witness. Any build/chunk failure is blocking and requires a scoped amendment before config or packaging changes.

## A44 — Core installation ownership for Ripgrep bundles and release pins

### Purpose and dependency shape

Ripgrep Bundle and Release are shared installation libraries already used by packaging and Desktop. Their implementations import only Node builtins and each other; they do not load Effect, the runtime Ripgrep service, process spawners or path-relative assets. Bundle performs real filesystem/network work when called, so “pure” here means independent of Core runtime services, not effect-free.

Move the implementation, preserve the existing process-owned binary/search consumers through compatibility facades, and expose a cohesive installation module. Do not add exceptions to the old Ripgrep module, reexport the runtime service into the new module, export each internal leaf, introduce dependencies, change pinned versions/digests or change musl detection.

### Exact product write set — 11 paths

| Path | Input Git blob | Authorized delta |
| --- | --- | --- |
| `packages/core/src/installation/ripgrep/bundle.ts` | absent | Exact 13,752-byte copy; blob must remain `72d1b057fbdc9e8ba38fa5ffb00687a91c592762`, including sibling `./release`. |
| `packages/core/src/installation/ripgrep/release.ts` | absent | Exact 4,798-byte copy; blob must remain `6956695a0f2d2fb23cce945b7b75a9af1ed3f5e2`. |
| `packages/core/src/installation/ripgrep.ts` | absent | Only named reexports RipgrepBundle from `./ripgrep/bundle` and RipgrepRelease from `./ripgrep/release`, with LF termination. |
| `packages/core/src/ripgrep/bundle.ts` | `72d1b057fbdc9e8ba38fa5ffb00687a91c592762` | Only named RipgrepBundle reexport from `../installation/ripgrep`. |
| `packages/core/src/ripgrep/release.ts` | `6956695a0f2d2fb23cce945b7b75a9af1ed3f5e2` | Only named RipgrepRelease reexport from `../installation/ripgrep`. |
| `apps/desktop/src/main/cli-artifacts.ts` | A43 output, derived from `b438d612e366d80c862b979f3fa6d40c535cb376` | One literal `@orchestra/core/ripgrep/bundle` → `@orchestra/core/installation/ripgrep`; retain all A43 changes. |
| `apps/desktop/src/main/cli-install.ts` | `4ebda8da8228885deee3b6f4281501641e17647f` | Same single literal to the installation entry. |
| `apps/desktop/src/main/wsl/artifact.ts` | `e1460bab237adbf8fd82f5c47870a1915dbe9f46` | One literal `@orchestra/core/ripgrep/release` → the installation entry; no guest script or transfer-body change. |
| `packages/core/package.json` | `a53e7ac554bf48336a75248c19c72f10be3f84f7` at inspection | Add exactly `./installation/ripgrep` → `./src/installation/ripgrep.ts`; retain both old public keys, all composed exports and dependencies. |
| `script/module-architecture.json` | `25ee6fc9a990b3ca079c1359a444b881fbf201ce` | Add exactly one Core modules record: path `src/installation/ripgrep`, kind `cohesive`, entries [`src/installation/ripgrep.ts`]. Preserve installation collection, old Ripgrep module/entries, domain patterns, layers and every exception. |
| `script/boundary-ledger.json` | actual composed input, originally `8da79280aa4c75c32bcd2b78906c8c6bfa8e3cf6` | Remove exactly the three R7 tuples above: cli-artifacts/cli-install + old Bundle specifier, wsl/artifact + old Release specifier. |

Both old facades route through the new entry so callers retain the same namespace objects. The new entry loads both installation leaves, which allocate constants/functions and Node module bindings; neither imports the runtime service. The source map and independent review must make that extra static closure explicit rather than claim an unchanged module graph.

The architecture checker applies R7 only across packages and tests cohesive prefixes directly; installation's collection does not exempt its new cohesive child. No checker change is needed. Existing runtime domain pattern `src/installation/` owns the new files; existing process patterns own the old facades and binary/search service. No domain-pattern or generated README block change is needed. The amendment documents the new owner; no generic README exception is introduced.

A44 removes three R7 entries. Applied after A43 alone to the inspected ledger, the result would be 34 (29 R5 + 5 R7). For the real composed wave, assert the exact three tuple deletions from its frozen ledger instead of copying this illustrative total.

### Known consumers, source readers and policy

- Core `src/ripgrep/binary.ts` blob `cd98a7b533a35192829df8c73c31316aea227831` imports its sibling old Release facade and continues to own runtime acquisition/process behavior. Its VERSION/key/keys/release exports must retain identity/data.
- Core `src/tool-safety-sandbox-runtime.ts` blob `84db2d51b78585128555f9b862ef3c371adf6842` consumes RipgrepBinary, preserving the process-owned path.
- Unchanged build readers include CLI script/build (dynamic old Bundle import), CLI script/ripgrep-proof, Desktop scripts/cli-staging and cli-packaging. Desktop cli-ripgrep.fixture and cli-staging tests retain their old facade imports.
- `script/check-ripgrep-pins.ts` blob `2e0fbb6cb5b455b5f813007bb96bb49808916670` executes a module import of the old Release, enumerates all seven keys and compares published checksums/latest release. It does not parse the old source file. Keeping the facade preserves this operational validator; it is not a historical reference.
- `packages/core/test/ripgrep-binary.test.ts` blob `6a6d7ca31cb9aa485c30f78893edfd953cbf65ff` reads `.github/actions/ripgrep/action.yml` bytes (blob `4f175d6f305a699fe3ad43382e31f88f328d1643`) to verify action pins against the namespace. Neither file changes.
- `packages/core/test/ripgrep-bundle.test.ts` blob `e66ea9a6e484de5539bd8394187482732fe09dc2` exercises real archive formats, staging, verification, signed callbacks, wrong archive/digest and fail-closed behavior through old public paths.
- No new child_process, omni or other spawn surface is introduced. The inspected spawn policy `532e0a09e7ca43777ec6f9792f9429bb73148348` and protected-path policy `c8f48c58c20bd1840950df459fd1b131e55597b8` are unchanged by A43/A44; preserve A33's later authorized policy composition.
- Root pin validator/action comments that still name the old Release path refer to a live compatibility module, not a second pin table. They are not reclassified as inactive and are not silently edited.

### Independent acceptance, Actions Linux only

1. Verify both canonical bodies against the original blob and byte count, the two one-export facades and two-export public entry, three one-occurrence import substitutions, one explicit package export and one cohesive record. Prove that each new/old namespace binding is the same object and all seven archive descriptors, executable digests, key mapping, version/license/repository values are unchanged.
2. Inspect the transitive static closure of the new entry: only its two leaves and Node builtins. Reject any dependency on runtime Ripgrep, Binary, Process, Effect, Desktop or Script. No package dependency or lockfile change is permitted.
3. Run canonical Core and Desktop `bun typecheck` on the composed product. Run Core exact selectors `test/ripgrep-bundle.test.ts` and `test/ripgrep-binary.test.ts`. The existing runtime consumers are additionally surveyed by `test/filesystem/search-ripgrep.test.ts`, `test/ripgrep.test.ts` and `test/tool-search-ripgrep.test.ts`; these remain admitted to the epic's full suite, not represented as executed by a narrower selector.
4. Reuse A43's exact Desktop tests and emitted-artifact qualification on the same composed tree. CLI build must still stage pinned rg through its old Bundle facade; real Linux ripgrep-proof must exercise the shipped executable, deny download, mutate the bundle away and restore it.
5. Execute `bun run check:ripgrep-pins` through the unchanged root command in Actions. Record all seven keys and its real result. Network/latest-version failure is retained as a failure; this ownership change must not alter pins or suppress the gate to make it green. This gate checks published archive checksums, not extracted executable bytes; the bundle tests and real shipped artifact provide those different witnesses.
6. Run the standard composed boundary/guard/spawn/godfile gates with zero new/stale entries. The architecture change must have a negative control that a cross-package production import into either new internal leaf is still rejected as R7 if made resolvable in the controlled witness; the public entry is admitted. This qualification must not add leaf exports or exceptions to product manifests.

### Shared closure, receipts and sequencing

The MCP survey contains 54 repository files plus four exact Electron-Vite source files, with all 58 Git blobs independently recomputed from retrieved bytes. Five proposed new destinations returned 404 at the inspection ref. This is a source review, not a completed repository-wide reader inventory. GitHub code search returned incomplete_results=true and zero matches; no absence conclusion is drawn from it.

On the actual frozen parent and candidate, qualification must inventory tracked text references to the old/new artifact paths, the two signature bindings, the old/new Ripgrep paths and the two namespaces across source, tests, scripts, manifests, workflows and docs. Resolve imports/exports, URL/file reads, generated-source metadata and selectors separately. Record exact path/blob/line/reference role. Ledger entries are debt metadata, not runtime readers. Preserve historical records without treating all docs as exempt. Any previously unseen operational source reader or file-content validator must be reviewed explicitly; a required edit outside these write sets needs an amendment before authorship.

A43 precedes A44 for the shared cli-artifacts file. Its A43 output blob is part of the A44 source map and readback; A44 must never restore the A43 input version. The lead composes shared manifests/ledger with other authorized cohorts. A42's config import change and A35's ELF helper are outside these write sets.

Per-cohort author/source receipts must include frozen commit/tree, exact path set, original/new blobs, byte-copy/extraction/inverse proofs, occurrence counts, manifest semantic delta, ledger tuple delta, unchanged policy and lock pins, reader classifications, and explicit non-execution limits. Qualification receipts record product tree plus wrapper/request delta, Actions run/job IDs, actual selected files/test counts, preloads, Omni control verdict, command exits, emitted artifact hashes and negative controls. No unrun platform, native signature, WSL or packaged macOS behavior may be reported as qualified.

Inspected preloads remain: Core root test guard + Omni control + Core test/preload; Desktop root guard + Omni control; CLI root guard + Omni control plus its existing top-level OpenTUI preload. The canonical runner derives its narrow/full control mode from the real request. Do not bypass preloads, alter scope declarations, forge host metadata or infer coverage from a successful empty discovery.

## A47 — Plugin-owned package metadata through the existing public tool surface

Frozen for source authorship by this commit, against product ffd28b6c31da5e4eed3eb1dffe12086f6a98e56d, tree a8919c7d3d329dcd3d8032268dfdb16613ec7a49. Independent source review and actual Linux Actions qualification remain required. Root AGENTS 643ec9f8f960895b2e3294f7f2cc25db6f8488e4 applies; packages/Plugin ancestor instructions and Plugin test directory were absent at this source.

### Responsibility and closed write set

Plugin owns its package metadata. Core's SDK package builder and real registry fixture consume an existing public Plugin surface instead of reaching into Plugin's private package file. Keep the seven package export keys and every generated SDK bridge byte unchanged.

| Path | Input blob | Authorized delta |
| --- | --- | --- |
| packages/plugin/src/package-metadata.ts | absent | Import the owning package's ../package.json with a JSON import attribute and export sdkPackageMetadata(), returning a fresh structuredClone of the imported manifest on each call. |
| packages/plugin/src/tool.ts | cdf9a933f496db2a00907a4f388220715aec0097 | One named reexport of sdkPackageMetadata from ./package-metadata.js, preserving all existing declarations and runtime behavior. |
| packages/plugin/tsconfig.json | 553713f7d4a0282a527c91819be964fbfb722ebe | Add resolveJsonModule: true only; retain rootDir, outDir, module, moduleResolution, declaration and include. |
| packages/core/src/plugin/sdk-package.ts | a969919940aa47410f14386b43dbe9fc52101f83 | Replace private JSON import with named sdkPackageMetadata import from @orchestra/plugin/tool and private const sdk = sdkPackageMetadata(); retain every subsequent byte. |
| packages/core/test/fixture/sdk-registry.ts | da67e07241321d2eed35dfd3786b17939cf21802 | Same import and private local initialization; retain exported sdk object, all HTTP/tar/registry behavior and cleanup. |
| packages/plugin/test/package-metadata.test.ts | absent | Three focused cases: metadata equals the real owning manifest including all seven exports; nested mutations of one returned copy cannot affect other calls or the original; existing root and tool exports expose the same function binding. No mocks, global mutation, retries or timeouts. |
| script/boundary-ledger.json | actual composed parent | Remove only the two R5 tuples for these Core consumers and ../../../plugin/package.json. Preserve all other rows and order. |

No package export, package version, dependency, lockfile, PluginSdkRuntime registration key, authority policy, public Protocol/HttpApi, generated Client file or install layout changes belong to this cut. The Plugin package manifest remains 3f696f1b3b6543ba659ca95b6c4880eccf04a3dc.

### Runtime and authority constraints

The existing root index 539ebc5a3859fca106d9fb44f5805fa5bbffa6a0 reexports tool.js. SDK runtime 5f7483c7ae4731f3b00d9b6de2e4e872f77c80b4 maps both root and tool to the same bundled tool surface; putting this function there therefore preserves all seven closed registration keys without an eighth JSON export. Adding ./package.json to exports would collide with the SDK builder's package.json output and is forbidden.

Never expose the imported mutable manifest object. The two Core consumers receive independent private deep copies, so a plugin cannot alter version/scope admission by mutating a public return value. Preserve all fields and key order, rather than introducing a second metadata table. The new module reads no runtime filesystem and uses no createRequire or module-relative asset lookup; direct JSON import remains available to Bun's compiled embedding.

The current compiler is TypeScript 5.8.2. Source inspection indicates its JSON source emission and rootDir check can support this existing layout, but that is not a qualification result. The actual canonical Plugin build is mandatory. Emitted dist/package-metadata.js must resolve the existing package root JSON under normal Node ESM, and native compiled execution must preserve embedded metadata when run outside the checkout. A compiler or embedding failure is blocking and requires a concrete scoped amendment, never a cast or skipped check.

### Acceptance

Independently verify exact inverse reconstruction of tool.ts and both Core consumers, the single compiler option, unchanged manifest and runtime mapper, and only the two ledger removals. The public and old consumer objects must retain actual manifest field values and order; SDK generated manifest plus every sources entry must equal pre-change bytes derived from the immutable original package manifest.

Run the three new Plugin cases through the ordinary Linux request. Run unchanged Core test/npm-sdk.test.ts (251aa64a711afbe702fcb764a0e7a5b41bb5203a), test/plugin/sdk-runtime.test.ts (3c2dd5208de038a0b49b8e8c540979274034d431), and test/plugin/sdk-authority.test.ts (7eb2aa6e7f35992682f7babab93aa8db5d7a0b23), preserving their real filesystem, HTTP registry, planted-package and Bun/Node/compiled authority controls.

Run canonical bun typecheck in Plugin and Core, then Plugin's existing bun run build script. A source-bound Linux witness loads the actual emitted dist module with Node 24.15.0, verifies the same metadata and independent copies, and records output hashes. Also build fresh Node and native Bun executables from the existing public tool entry, execute them from an isolated directory outside the checkout with no loader or workspace resolution, and verify name/version/seven exports plus copy isolation. Use the canonical pinned Bun, no mock package or runtime metadata table. Record actual commands, statuses, hashes and source trees.

Final discovery must include the new real Plugin test file. Run unchanged composed boundary, spawn, guard and Godfile gates; no new exception or source-policy exemption. These metadata operations do not claim macOS/Windows runtime or signing qualification.

Rollback restores the two private imports, removes the one reexport/module and new tests, reverses the compiler option and restores precisely the two ledger rows. It changes no user data.

## A26 — segundo recovery: proveniência da Activity (congelado)

**Estado:** congelado por este commit antes de autoria. Produto inspecionado ac282cc6d316ce1eaf5df15b90e21f6af1448380, árvore 2e679b62f6e94b801cce1e3c975b68e30d001aaa. O spec continua no blob 0d79f436048f1b0decd72f1821726439a7c2a779. Nenhuma fonte de produto, fixture ou configuração foi alterada nesta investigação.

## Evidência que exige a correção

O run [47875481635](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47875481635), job 146825878990, terminou com **9 casos, 8 pass e 1 fail**, um worker, zero retries e repeat-each 1. O request selecionou o spec completo com e2e/playwright.production.config.ts; trata-se da qualificação focada do bundle de produção.

O snapshot Q é cf4cb28fa539d9efad9d582e7cb7ebe72e286e70, árvore 9ff50dc9b47a5d9df5f3700b996249450d5cf059, filho único do produto P 6cb1324b9c80020eb53e1cbc2f963694a0603a12, árvore 7ea88bd8aa7ed307caee12a60ada7825de41114f. O request .ci-run.json é o blob 753caf20de105573bfd2c9f196a9204051ce86da.

A falha está exclusivamente no quinto passo do primeiro caso, antes do filtro Code: o teste pede “Nothing recorded yet.” na seção de recibos, mas a fixture compartilhada retorna dois recibos sintéticos e a UI exibe ambos como “Outcome not confirmed”. O primeiro recovery trocou o seletor sem conferir essa população. Foi um erro de expectativa do teste, não uma observação de perda de dados do produto.

O job foi relido via GitHub MCP; seu log é byte-idêntico ao arquivo de baseline do lead. O artefato 16085356725, playwright-ubuntu-24.04-1, tem SHA256 07eb2eeede1f70efe4d6743bd0892a9407a0dbfbe3de6a53952a9d4e42d79f51. O ZIP não foi descompactado nesta revisão; o diagnóstico usa o log integral e fontes pinadas. O log preservado tem SHA256 d79055286dc7ee5cdb61619ef6691bcb03d5838dab969e6b6a9ae5d5c7db9de3.

A versão 7 pass/2 fail anterior e a versão 8 pass/1 fail atual permanecem arquivadas separadamente. A chegada ao passo 5 comprova que os passos 1–4 terminaram naquela execução, mas eles não são contados como casos adicionais. O restante do passo 5 e os passos 6–8 ainda não chegaram a executar.

## Fonte e distinções preservadas

Todas as fontes abaixo foram lidas no SHA Q do run:

| Fonte | Blob | Fato observado |
| --- | --- | --- |
| e2e/orchestra/atlas-v2-synthetic.fixture.ts | ee00bed5c68b1dd87f0c9f134de7fa728ade87ab | GET /api/atlas/workspace/activity responde state ok com dois receipts; o segundo deriva do primeiro mudando somente operationId e preparedDigest. |
| e2e/orchestra/atlas-v2-synthetic.workspace.ts | 1a9693934ff2b59662eb44574282cc64d2736f3d | O receipt original tem kind context, state unknown, sessionId/messageId null, started false, paths vazios e razão explícita de ausência de prova de entrega. |
| e2e/orchestra/atlas-v2-synthetic.data.ts | fdfaf97da7e7fc6276dff8679885cc7f770f9956 | Existe um commit conhecido com um fato alterado. A memória também contém cinco registros e uma orientação; a Activity inteira nunca foi vazia. |
| src/orchestra/chapters/atlas/v2/workspace-content.tsx | e628a5433bb2b703d84535d2532b7eb1cb9cbb14 | Passa hostActivity.receipts e sua disponibilidade ao componente; não passa events. |
| src/orchestra/chapters/atlas/v2/activity-workspace.tsx | 0bf62f4dbcb6b4f675bc81bea4c9d344bd244454 | A seção de agent-events só existe quando events foi fornecido. Recibos e histórico de código são coleções distintas; Code remove a seção de recibos e navega ao Review com commit completo. |
| src/orchestra/chapters/atlas/v2/activity-receipts.tsx | 9d10f33af5f49b11afee25473ae13364e14f1d00 | Cada artigo expõe data-operation-id e data-outcome; unknown usa o rótulo não confirmado, preserva a razão original e não oferece Open session. Identidades completas ficam nos detalhes do receipt. |
| src/orchestra/chapters/atlas/atlas-model.ts | 0355ec7d67b7afb6c590d8380634fd5b19af8439 | codeChanges agrupa os commits do drift. A fixture fornece exatamente um commit com um fato, sem atribuir esse commit a uma entrega do host. |

Os caminhos da tabela são relativos a packages/app-shell. As 33 fontes completas lidas, com URLs, blobs e conteúdo, estão em activity-recovery-sources.json (SHA256 79955aa9272e1282c3ee606a032b0009078efcedff9706192d4067d720a507c0).

A ausência da seção de agent-events representa uma fonte não fornecida por esse caller. Não demonstra que uma fonte disponível foi consultada e estava vazia. Os dois recibos são respostas sintéticas de UI, não prova de execução, entrega, persistência nativa, criação de sessão ou inferência.

## Write set e delta proposto

Somente packages/app-shell/e2e/orchestra/chapter-atlas.spec.ts pode mudar, dentro do quinto passo de “every Atlas view renders the store”. A linha de expectativa vazia será substituída pelo bloco abaixo e o título desse passo passará a nomear os três estados. O restante do passo Code e dos oito passos do caso será preservado byte a byte.

~~~typescript
  await test.step("Activity distinguishes absent agent events, unconfirmed host receipts and a known code change", async () => {
    await navigate(page, "activity")
    const activity = main.locator('[data-atlas-v2="activity-workspace"]')
    const receipts = activity.locator(".atk-operation-receipts")
    await expect(receipts.locator("article[data-operation-id]")).toHaveCount(2)
    await expect(activity.locator(".atk-recorded-actions")).toHaveCount(0)
    expect(atlas.requests.some((request) => request.method === "GET"
      && request.path === "/api/atlas/workspace/activity")).toBe(true)
    for (const { operationId, preparedDigest } of [
      { operationId: "synthetic-recorded-operation", preparedDigest: "synthetic-recorded-preview" },
      { operationId: "synthetic-recorded-operation-b", preparedDigest: "synthetic-recorded-preview-b" },
    ]) {
      const receipt = receipts.locator('[data-operation-id="' + operationId + '"]')
      await expect(receipt).toHaveAttribute("data-outcome", "unknown")
      await expect(receipt.locator(".atk-receipt-state")).toHaveText("Outcome not confirmed")
      await expect(receipt.locator(".atk-event-reason")).toHaveText(
        "Cenário sintético: resultado ainda não confirmado; sem prova de entrega.",
      )
      await expect(receipt.getByRole("button", { name: "Open session", exact: true })).toHaveCount(0)
      await receipt.locator(".atk-event-evidence > summary").click()
      await expect(receipt.locator(".atk-event-evidence .atv-identity-code")).toHaveText([operationId, preparedDigest])
    }
    expect(atlas.requests.filter((request) => request.method === "POST"
      && request.path === "/api/atlas/workspace/execute")).toEqual([])
    // O bloco Code já existente continua aqui, sem alteração.
~~~

A espera pelos dois artigos antecede a asserção de ausência de agent-events, evitando que um estado de carregamento satisfaça sozinho a prova negativa. Os dois pares de identidades são explícitos; B não pode ser substituído por A. Abrir detalhes somente lê identidades e a coleção de requests atesta ausência de POST execute. A checagem do commit, seu assunto, um fato alterado, a navegação para Review e o fato correspondente continuam intactos.

A fixture privada e379d200899e998582fd81f2937216dcae492e7d e as três fontes compartilhadas da tabela permanecem idênticas. Preservam-se os nove IDs/títulos completos de test, oito passos do primeiro caso, ambos os arquivos abaixo de 500 linhas, fixtures de corrida e unsupported, seletores dos outros oito casos, defaults, limites, retries, configs, produto e CSS. Não se importa trabalho das PRs 1769/1779.

## Auditoria de todos os oito passos do caso 1

| Passo | Prerrequisitos e afirmações preservadas | Evidência e disposição |
| --- | --- | --- |
| 1 — Map/diretório | O scope inicial é o diretório Atlas codificado. O catálogo contém o anchor; o botão do nó é habilitado; não há tela “not built”. A requisição snapshot leva location[directory] exatamente SYNTHETIC.directory e review também foi pedido. | Snapshot, nós e catálogo da fixture conferidos. Este passo terminou antes da falha de Activity no run atual. Nenhum delta. |
| 2 — Review | Changed mostra a claim de drift, referências com SHA completo e assunto. Mined mostra a candidate e To ratify mostra a claim original e synthetic-reviewer. | A fixture possui um drift real declarado, duas candidates e ratificação daquele nodeKey. Este passo terminou no run atual. Nenhum delta. |
| 3 — Operations/merge check | Projeto correto; Stored objects mostra 5 referências usadas e 0 faltantes; Merge check declara um fato que perdeu código; Escape remove o diálogo. | health e snapshot mantêm os valores declarados. Este passo terminou no run atual. Não se converte essa UI sintética em auditoria CAS ou merge nativo. Nenhum delta. |
| 4 — Discovery | QUESTION presente; rótulo antigo ausente; Delegate inicialmente desabilitado; selecionar a questão habilita; diálogo mostra uma questão e “No connected model.”; Draft answers desabilitado; Escape fecha; nenhum request delegate. | A fixture privada mantém a pergunta e intercepta o catálogo para nenhum modelo conectado. Este passo terminou no run atual. Nenhum delta. |
| 5 — Activity/Code | events não fornecido → seção agent-events ausente; dois host receipts distintos, ambos unknown e sem entrega; Code mantém SHA/assunto/um fato e abre Review filtrado pelo commit completo. | Diagnóstico confirmado no log e nas fontes. Apenas a expectativa vazia e o nome desse passo mudam conforme o bloco congelável. O trecho Code ainda requer execução real. |
| 6 — Architecture/Ownership/How | Architecture oferece “One clear path at a time.” e guia fact-to-context. Passo 1 declara governed-emit.ts, manifesto completo e classificação Explanatory path. Ownership mantém scope, atlas-ui-reviewer e a regra original. How retoma passo 1; Next step produz flow=fact-to-context e step=fact-to-context:2, título Review its eligibility, governed-promote.ts e o mesmo manifesto. | flow-data exige chapter-route.tsx, presente no catálogo; flow-workspace deriva os objetos e manifesto do guia e mantém o leitor entre essas rotas. state.ts preserva flow/step e o passo ainda não foi avançado antes de How. own responde com a invariant ligada à claim. Textos/seletores conferidos em fontes e catálogo en. Os paths de implementação são declarações do guia, não arquivos nativos lidos ou execução. Nenhuma contradição estática; runtime pendente porque este passo não foi alcançado. |
| 7 — Memory/atalho | Backend mostra a proposta privada, “proposed by backend” e a regra do projeto. Maestro é opção conhecida; selecioná-lo marca aria-pressed e mostra No bound memory. readManifest.memory.unreadable é false. Clique fora de campos editáveis seguido de g,r navega a Review. | O modelo inclui Maestro com bound false e nenhum project-rule dele; a leitura de memória está disponível e não corrompida. Backend tem a regra seq3, mantida pelo header, e proposta para o mesmo membro. AtlasKeys arma g e usa CHORDS.r; só campos input/textarea/select e diálogos/paleta bloqueiam. Nenhuma contradição estática; runtime pendente. |
| 8 — Entrada unit/fact | URL de unit decodifica scope e entra em experience 2. Facts mostra a claim original, Ownership conserva scope. Declare territory tem owner vazio e fica desabilitado; Escape fecha. Entrada fact preserva claim, hash completo e manifesto no painel de identidade; nenhuma tela “not built”. | parseAtlasRoute decodifica o segmento; migrateAtlasHref materializa o scope da unit. TerritorySheet preenche name/globs, mas owner continua vazio e ready exige os três. FactDetail renderiza identidade/manifesto completos por AtlasIdentityValue. O helper usa o diálogo atual c38fdffb. Nenhuma contradição estática; runtime pendente. |

A auditoria dos três passos ainda não executados não constitui PASS. Não há motivo de fonte identificado para modificá-los preventivamente. Se CI revelar outra falha, ela será mantida e diagnosticada em vez de enfraquecer assertions ou mudar produto implicitamente.

## Aceite e evidência

Antes de autoria, o lead congela este delta e confirma no candidato corrente os blobs do spec e das fixtures acima. Depois, a revisão deve provar que reverter somente este quinto passo restaura o spec 0d79f436 e que a fixture privada permanece e379d200.

A primeira execução após autoria deve continuar sendo o spec completo — nove casos, nenhum filtro por caso, nenhum retry adicional — pela seleção já admitida do bundle de produção. A nova evidência deve registrar os oito passos completos do caso 1, os nove resultados e a ausência de endpoints inesperados/page errors. O typecheck canônico App e o bundle Linux frio final continuam na qualificação global coordenada pelo lead; um resultado deste config de produção não será descrito como execução do config default.

A fonte e os metadados do run 8/1 foram copiados byte a byte para second-qualification/. O recibo second-qualification-receipt.json retém source pins, request, resultado, limite dos passos não alcançados e o artefato original. O recibo anterior de 7/2 não é alterado.


## A33-R17 — Restore the real exports CLI fixture closure

Status: proposal only, before freeze and before authorship. The inspected product is `478a42e46884df619db9098cc6ed42521112b36b`. Root must record the exact composed parent/tree and preserve any later disjoint edits before committing this amendment.

### Observed failure and limits

Linux Actions run `47879275049`, job `146839296863`, executed the six selected Script files and reported **86 pass, 1 fail**. The failed case was `R17 catches an unconsumed source and the real exports CLI repairs it without changing prior mappings`; at source line 581, `cli("--write").exitCode` was 1 where the existing assertion requires 0. The initial `--check` assertion accepted exit 1. The later `--check` and mapping assertions were not reached. Preserve this run and its failure in the evidence packet.

The captured job log does not print the child's stderr. It does not prove a particular runtime error string. The source review establishes a concrete incomplete copy closure: the fixture copies only `script/explicit-exports.ts` and `script/module-architecture.ts`; after A33 the latter is a 62-byte relative facade to `../packages/script/src/module-architecture.ts`, and the fixture does not create that target. This is the direct static diagnosis to qualify, not a claim that an unobserved error message was already read.

### Source pins and reader chain

| Path at the inspected product | Git blob | Role |
| --- | --- | --- |
| `packages/script/test/module-boundaries.test.ts` | `e98628f38d0ffb1b4af362d2f168d16e6c77397a` | Sole product write target; test and bounded copier |
| `script/explicit-exports.ts` | `2150cc8ef4f561a153abfc0f3e438fc941d1a59c` | Unchanged real CLI; imports its sibling module-architecture facade |
| `script/module-architecture.ts` | `8ad70802416801325677f9d1e9d8a2ba28651a6a` | Unchanged facade to the canonical Script implementation |
| `packages/script/src/module-architecture.ts` | `72d8e88eb49b29b0dbfd578e5f7f329cfc07b4d0` | Canonical implementation to be copied byte-for-byte into the temporary fixture |

The canonical implementation has only three runtime imports: `node:fs`, `node:path`, and `typescript`. There are no runtime sibling imports. The existing fixture already links its `node_modules/typescript` to the installed TypeScript directory. Resolution from the copied `packages/script/src` file ascends to that same fixture root; no new dependency, manifest, package alias, install or loader setting is needed. The CLI continues to derive its root from the fixture's original `script/` location and passes that root explicitly into the canonical library.

### Exact bounded write set

Modify only `packages/script/test/module-boundaries.test.ts`, and only inside the existing R17 case:

1. Add the exact third copier element `packages/script/src/module-architecture.ts` after the two existing root paths. Use the existing `put` plus `readFileSync(path.resolve(import.meta.dir, "../../..", file), "utf8")` mechanism. The fixture receives the real canonical bytes; neither facade nor implementation is synthesized or mocked.
2. Expand the local `cli` arrow into a block returning the same `Bun.spawnSync` result. Keep argv, cwd, stdout/stderr pipes and synchronous execution unchanged. When stderr is nonempty, print it with the flag identifying that invocation, so a later unexpected loader/CLI failure is visible in the Actions log. Do not throw or reinterpret exit codes in this diagnostic helper.

Preserve the test name, its body order, initial R17 planted source and violation assertion, all three existing exit-code expectations (1, 0, 0), prior mapping equality, exact `./future` target assertion, and final zero-findings assertion. Do not skip the case, catch away failure, mark it expected-failing, replace the real CLI with a stub, or weaken discovery/minimums. No implementation, policy, ledger, registry, manifest, lock, test-selection, preload or workflow change is authorized by this recovery.

### Qualification and evidence

Before publication, independently reverse the third copier element and diagnostic helper back to the pinned input and require exact original bytes, including EOF. Pin the new test blob and retain the four reader-chain blobs above in the author/source review receipts.

In Linux Actions, rerun the same six Script selectors used by the failing run: `./test/control-ledger.test.ts ./test/workspace-config.test.ts ./test/module-boundaries.test.ts ./test/module-resolver.test.ts ./test/archive-inventory.test.ts ./test/recovery-bundle.test.ts`. Preserve the package's existing preload and request admission. Record actual counts, stdout/stderr and every exit code; no pass is claimed before that run finishes. If the CLI still fails, the added stderr is evidence for a further bounded diagnosis, not permission to broaden the change silently.

The standalone A32–A35 witness remains separate: product gates, actual Nix preinstall CLI, capability/protected-path controls, canonical producerHash and default archive policy still require their real receipts. A successful recovery of this test does not clear protected-path approval or replace those witnesses.


Frozen composed parent: `b1e64c82e8d663dcfebf2dbc9986fcd1ad78db30`, tree `77e370a4545ed38dade51d746991daa4ed96638c`. All four reader-chain source blobs above were re-read via GitHub MCP at this parent and remain identical. This amendment authorizes only the one test file delta described above.


# A36 — Generic guard em Script; preload Omni em Core

**Contrato aprovado para autoria após o commit de freeze.** Substitui somente a seção A36 do draft a31-a36-contract-draft.md. Inspeção atual: 1eaf0b1b5b0f32c53242ff6512b4a34e2b3bcd3e, árvore 629c7462b3c6af9be57ad9f3fc9bf52eca5e7e21. Esse produto já inclui A27, A30, A33 e as composições A41, A42, A43, A44 e A47.

O guard Core é 3b37a08b9e10c6d3d7815aca77c7f43e47f527ec e exige **20 leitores**, incluindo os manifests Desktop e SessionUI adicionados por A41. A36 troca um dono dessa lista, preservando seu tamanho e todas as provas nativas/browser. O draft histórico que diz 18 não rege esta composição.

A regra AGENTS aplicável é 643ec9f8f960895b2e3294f7f2cc25db6f8488e4. As buscas exatas nos dez caminhos AGENTS intermediários de Script/Core/Server e guards retornaram 404; nenhuma instrução adicional foi encontrada nesses caminhos. Somente inspeção de texto/bytes foi feita; execução de produto fica em Actions Linux.

## Pins da composição

| Fonte | Git blob |
| --- | --- |
| script/test-guard.ts | f2f55d97fd05a5136e17eac7043bbf315de88bb6 |
| script/test-omni-control.ts | 643ad90a4606c2afd6c6c9aee389ca6389ab54e9 |
| packages/core/test/test-omni-control.test.ts | 3b37a08b9e10c6d3d7815aca77c7f43e47f527ec |
| packages/server/test/actions-http.test.ts | 4196d51ea3bd66aa755f9d9afd7ee133e86c5963 |
| packages/server/test/actions-resource-query.test.ts | 459d0a993524f08fffc7ce1ac786d4d4507fd06e |
| script/guards/rules/local-tests-escape.toml | 99c1befc806dfdd571c197c3851520feb2374978 |
| script/guards/rules/protected-paths.toml | 336723f5bcc10308e088b20957db4200a9d25e17 |
| script/spawn-allowlist.json — somente leitura | 1425bc822c0a8094f659c933a68a7ed8fb55d7b4 |
| packages/script/package.json | ea17da682819b3921cf5d30cb82f9aba5427ab8b |
| packages/core/package.json | 4c0bd4a55e0f1834ae19fcdf5be40866d84fbbc0 |
| packages/server/package.json | 65c7f94052dd7c94d6f6724a6c4e2d7575ec64d0 |
| bun.lock | 17c33fcea52107a90ef4fa55414f3f00adb83aad |
| script/boundary-ledger.json | 7cacf55ac93eddfe187d335b8d3c7d0d1b689917 |

O lead relê os arquivos compartilhados no pai exato do freeze. Se outra coorte compuser manifests/lock/ledger antes dele, preserva todos esses bytes e atualiza os pins e contagens deste adendo; os pins acima nunca autorizam sobrescrever a composição posterior.

## Write set fechado: 14 paths de produto

1. Adicionar packages/script/src/test-guard.ts como cópia **byte-idêntica** do guard raiz de 22 linhas, incluindo comentários, mensagens, negação padrão, exceção que só o dono controla e timer Windows. Nenhum comportamento novo.
2. Substituir script/test-guard.ts exatamente por uma linha LF: import "../packages/script/src/test-guard.ts". Sem reexport ou código adicional.
3. Adicionar packages/core/test/omni-control.ts com os 81 lines do controle original, alterando somente os três literais de caminho: expectations passa a "./fixture/omni-expect"; import lazy do flag passa a "../src/flag/flag"; import lazy de Omni passa a "../src/omni". Nenhuma importação Core será adiantada para o preload.
4. Substituir script/test-omni-control.ts exatamente por uma linha LF: import "../packages/core/test/omni-control.ts". Sem comentário contendo o token de scope e sem ocorrência fictícia para satisfazer a enumeração.
5. Em packages/server/test/actions-http.test.ts, retargetar só os dois imports side effect iniciais para @orchestra/script/test-guard e @orchestra/core/test/omni-control, na mesma ordem. Preservar especialmente o import A27 de @orchestra/core/test/actions/assembly-fixture e todos os corpos.
6. Fazer os mesmos dois retargets iniciais em packages/server/test/actions-resource-query.test.ts, sem outra edição.
7. Em packages/core/test/test-omni-control.test.ts, fazer **duas substituições exatas** do dono: a chave da tabela mentions e a chave da asserção positiva de inspectScopeSources passam de script/test-omni-control.ts a packages/core/test/omni-control.ts. As outras quatro menções do caminho raiz permanecem: comentário de entrada, preload do child e os dois comandos/controles do musl. Preservar a asserção literal de 20, todos os testes, parsers, contagens, normas de browser e mutações negativas.
8. Em script/guards/rules/local-tests-escape.toml, substituir apenas a exclusão exata script/test-guard.ts por packages/script/src/test-guard.ts. Os outros excludes, severidade, padrão, exemplos, skip_comments e mensagem ficam idênticos.
9. Em script/guards/rules/protected-paths.toml, conservar as 14 entradas atuais, incluindo as seis entradas canônicas de A33, e acrescentar exatamente quatro paths: script/test-guard.ts, script/test-omni-control.ts, packages/script/src/test-guard.ts e packages/core/test/omni-control.ts. Resultado: 18 padrões protegidos, sem mudar severity gate, aprovação, excludes, exemplos ou demais regras.
10. Root compõe packages/script/package.json com apenas o novo export literal "./test-guard": "./src/test-guard.ts". Os 23 exports atuais permanecem e passam a 24; nenhuma dependência nova em Script.
11. Root compõe packages/core/package.json com apenas "./test/omni-control": "./test/omni-control.ts". Os 542 exports atuais e a devDependency Script já existente permanecem; passam a 543 exports.
12. Root compõe packages/server/package.json com a devDependency "@orchestra/script": "workspace:*". Core já é dependência do Server e não recebe adição duplicada. Scripts, exports, runtime deps e demais dev deps permanecem.
13. Root compõe bun.lock para essa única nova dependência de workspace do Server. A diferença deve ser validada pelo Bun pinado em Linux, com instalação frozen e regeneração canônica subsequente sem diff. Não há bump, pacote externo novo ou edição incidental autorizada.
14. Root remove exatamente as quatro tuplas R5 listadas abaixo de script/boundary-ledger.json. Nenhuma R7 e nenhuma outra linha é retirada; conservar ordem e bytes das demais entradas.

| R5 a retirar | Specifier antigo |
| --- | --- |
| packages/server/test/actions-http.test.ts | ../../../script/test-guard |
| packages/server/test/actions-http.test.ts | ../../../script/test-omni-control |
| packages/server/test/actions-resource-query.test.ts | ../../../script/test-guard |
| packages/server/test/actions-resource-query.test.ts | ../../../script/test-omni-control |

No produto inspecionado, o ledger tem 6 entradas = 4 R5 + 2 R7; A36 isoladamente produz 2 = 0 R5 + 2 R7. Se uma coorte anterior retirar outras entradas antes do freeze, o lead fixa a contagem composta real mantendo a retirada de A36 em exatamente essas quatro tuplas.

Nenhuma outra edição de produto é autorizada. Todos os arquivos novos usam modo 100644. As duas implementações curtas ficam abaixo de 500 linhas; o teste guard já existente mantém suas 606 linhas, sem crescer e sem mudar waiver.

## Invariantes de capacidade, hooks e resolução

- O spawn allowlist atual tem 66 sites e é byte-idêntico em A36. Nem a cópia do guard, nem os adapters ganham capability. O allowance Godfile já movido por A33 e o allowance tree-sitter já composto permanecem.
- A raiz mantém dois adapters físicos com imports relativos .ts para permitir os preloads existentes antes da resolução pública. A implementação pertence efetivamente ao package; o export público não aponta de volta para uma implementação raiz.
- Root e público devem carregar o mesmo módulo canônico físico. O controle mantém um único afterEach e um único afterAll no mesmo momento de avaliação; o guard genérico mantém o afterAll do timer somente em Windows. Nenhum cache, registro, snapshot de ambiente ou hook novo.
- As três imports Core continuam dentro dos hooks. Guard genérico, controle e Core/test/preload mantêm sua ordem. Não capturar prematuramente flag/env de Core antes do preload do pacote.
- Bunfigs atuais ficam byte-idênticos: Core 73901b177ab7f2ddb0ed6ab75802cf6904698649, Script 6a7a84a36a8a7ca8625c92217cf090743d8a42d2, Server 5cd70b389549c550201d0c869babbe6a2d53fb1e.
- Nenhum workflow, package script, nonce, scope value, deadline, opção isolate, filtro, browser routing ou comando de guest muda. Nenhum novo wildcard, local bypass, dummy scope token ou exclusão genérica.
- As novas fontes de preload não usam sufixo .test.ts e não acrescentam casos por descoberta. O controle de três arquivos Core e os cinco consumers Server conservam seus seletores e corpos.
- Esta mudança não toca Protocol/HttpApi/schema/generated e não exige geração Client.

## Os 20 leitores do guard composto

A36 move somente a primeira linha para packages/core/test/omni-control.ts. Todos os demais 19 paths e seus papéis permanecem. As fontes abaixo foram lidas individualmente no SHA inspecionado; isso não substitui a enumeração do tracked tree por CI.

| Path atualmente reconhecido | Blob lido |
| --- | --- |
| script/test-omni-control.ts | 643ad90a4606c2afd6c6c9aee389ca6389ab54e9 |
| packages/core/script/test-browser.ts | d0d1211dbd1c653b484432f9e5efbf065ea58ee8 |
| packages/core/test/browser-suite-control.test.ts | d10334207228531abd027a58cc252d318778237a |
| .github/workflows/test-ci.yml | a245135c6e892559c17ab3dd0b01c6445b9eb558 |
| .github/workflows/test.yml | d5c95a6fa43a86f5eb45b1d6b67afaaefb0b15f2 |
| .github/workflows/omni.yml | ff7eff3b088b8f3b2f962ad312744484e6600fba |
| .github/workflows/omni-desktop-smoke.yml | 6ebbbd851e911bbb52755ff0a12cb7b149258386 |
| .github/workflows/atlas-runtime-checks.yml | db07ce5de17d9b1309bce8b09534c60dfdb9b977 |
| turbo.json | a8ac01d33c5ae040505d544bc93309985518b44a |
| .github/workflows/distribution-bundle.yml | 36ef61283126b3365122466b16f3e53be634cfa5 |
| apps/cli/test/fixture/distribution-musl/bootstrap.sh | 214646cf25fa6a01cf2769aa2d321bdb5e1d3c5a |
| packages/core/test/distribution-bundle-workflow.test.ts | f5e978b336fa056299280c2d9e6540b594c2cfa9 |
| packages/core/test/fixture/distribution-bundle.ts | a319bf88a51a602836373919d0ed8324263138d7 |
| packages/core/test/test-omni-control.test.ts | 3b37a08b9e10c6d3d7815aca77c7f43e47f527ec |
| packages/core/test/fixture/omni-control-isolate.ts | 7e94b0d5ffc2702c8433831d841d92cfd6340ea0 |
| packages/script/test/test-plan.test.ts | 3a02e3696fbdb3b0a43ed1260b3d765f43e20126 |
| native/omni/campaign/package.json | b3da731a621865b196d854a42eaf8c4cce37b45d |
| apps/desktop/package.json | 54ab5af31203ac5fbed3ab9adc031f8d79cabd20 |
| packages/session-ui/package.json | 98202e33cd32e7468b1da60dfb7085c696f49cb3 |
| AGENTS.md | 643ec9f8f960895b2e3294f7f2cc25db6f8488e4 |

O recibo histórico docs/specs/atlas-2/execution/evidence/r21-native-quality-review.json permanece exatamente no mesmo path: blob e875faa7076982acfd3e50168d81df6a94c2961b, 19.995 bytes, SHA256 3ec8e276f4ac274f744c3ef72927fb621b728f956ad9d569e338388833ed89da. Seus bytes e hash foram conferidos nesta inspeção. Ele continua uma exceção de **dado histórico integralmente pinado**, não um 21º leitor operacional. Preservar controles de recibo ausente, alterado, duplicado em outro path e os dois campos exatos do recibo.

O guard deve continuar falhando em fonte vazia, leitor inesperado, leitor conhecido ausente, scope inválido, nonce inválido, alteração native/browser, supressão de comandos, if/continue-on-error e adulteração de receipt. O teste não remove o root preload do child ou de comandos guest; a ausência do token na root shim é consequência real da nova propriedade.

Não escrever o token bruto de scope neste contrato, em novos recibos de evidência ou em um wrapper tracked. Não construí-lo em pedaços para esconder um novo leitor. O witness não precisa lê-lo nem alterá-lo: usa o scope admitido pelo request canônico, e o controle continua sendo seu dono.

## Aceite Linux, sem execução local

### Suites canônicas

Core, seleção exata e ordem preservada:

~~~text
./test/test-omni-control.test.ts
./test/omni-control-isolate.test.ts
./test/omni-expect-guard.test.ts
~~~

O último arquivo mantém o import A30 de @orchestra/script/test-ci-request, blob atual c7eb93acaa8721e25de38d2985a868dcd3a5c6c7. O primeiro usa filhos Bun reais e estímulos explícitos do contador Omni para qualificar a lógica do controle; isso não será descrito como prova de addon. A suite isolate usa o helper real 7e94b0d5ffc2702c8433831d841d92cfd6340ea0, AppProcess e strict: seu segundo arquivo faz um spawn real no positivo, falha quando não faz no negativo, preservando nonce, limite, root URL, ambiente fechado e cleanup.

Server, todos os cinco consumers existentes:

~~~text
./test/actions-http.test.ts
./test/actions-resource-query.test.ts
./test/actions-gitlab-dispatch-http.test.ts
./test/actions-run-rename-http.test.ts
./test/actions-workflow-dispatch-http.test.ts
~~~

Os verdicts declarados das suites devem ser reais e nonce-bound conforme o workflow. Execuções de child esperadamente vermelhas são controles internos; o pai precisa terminar verde.

Rodar bun typecheck canônico nos diretórios Script, Core e Server. Script inclui explicitamente src/test e leitores tooling; Core e Server não estreitam include/exclude em seus configs locais. Registrar o alcance efetivo dos comandos, sem inventar nova cobertura de Node/Windows/browser.

### Witness de preload e negação padrão

O lead prepara um wrapper **somente do snapshot de qualificação**, sobre o produto pinado, sem editar os 14 paths além do contrato e sem acrescentar um leitor bruto de scope:

1. Num processo Bun de teste real e isolado, carregar as root shims na ordem de produção, depois importar os respectivos specifiers públicos. Conferir os destinos por resolução real e realpath: os exports públicos apontam exatamente aos dois canônicos. Conferir a igualdade estrita do namespace do specifier público e do caminho canônico referenciado pela root shim; conferir ainda a shim de uma linha byte a byte. Não comparar o namespace vazio da própria shim com o namespace do canônico, pois são módulos distintos.
2. Capturar exatamente um verdict externo nonce-bound e executar os controles de isolamento acima. Um único verdict **isolado** não prova que não houve hooks duplicados: nested pode esconder um afterAll duplicado e settle repetido pode ser no-op. A conclusão de registro único exige a identidade de módulo observada, a root shim exata e o corpo canônico com uma chamada de registro por hook; deve ser relatada como a combinação dessas provas, não como uma contagem interna de hooks medida diretamente.
3. Em children descartáveis da máquina Linux do Actions, executar o guard genérico pelos dois caminhos (root adapter e público) com CI e a opção local ausentes: ambos devem sair 1 antes do marcador do corpo do teste e mostrar a mensagem padrão. O controle positivo conserva o CI=true real do runner e chega ao marcador. Não habilitar a exceção local, não mudar a máquina do usuário e não alterar proveniência do produto.
4. Conservar a preparação Core posterior aos preloads e verificar que os aliases físicos e as expectativas continuam únicos. Não instalar mocks de bun:test, não substituir hooks, não usar um contador global artificial e não duplicar a implementação de negação no witness.

Registrar a árvore produto P e o snapshot Q separadamente, o delta estrito do wrapper/request e a origem real dos comandos. Se a capacidade do runner não fornecer a identidade observável ou qualquer parte do witness falhar, registrar bloqueio; não substituir a prova por um verdict isolado.

### Gates de merge

Executar o guard original modificado contra todo o tracked tree real; exigir exatamente 20 leitores operacionais e o receipt histórico obrigatório. Fazer inventário amplo dos dois caminhos antigos/novos e símbolos, classificando imports executáveis, source readers, bunfig/workflow e histórico. As tabelas acima são fontes conhecidas, não alegação de busca global já executada.

Exigir os gates reais de spawn-imports, fronteiras (zero nova dívida/zero stale), policy e protected-paths com aprovação ordinária do lead. O teste de exclusão do guard genérico deve mostrar que só o novo caminho é excluído e que a root shim não precisa de escape. Exigir reversão byte a byte dos dois corpos, das duas chaves do guard de 20 leitores e dos quatro imports Server; ledger e manifests devem preservar toda a composição anterior.

O bundle Linux frio final e a qualificação instalada do epic continuam separados destes seletores. As falhas históricas e novos resultados continuam source-bound. Nenhum sucesso focado autoriza chamar o aggregate completo verde.


## A45 — ProjectCopy as a cohesive Location-owned workflow

Status: proposal only. No A45/A46 source authorship, CI dispatch, commit or reference mutation is authorized by this document. The lead must commit the exact amendment against the composed parent before releasing work. Inspected source ref: `6cb1324b9c80020eb53e1cbc2f963694a0603a12`. The source inputs below are stable across the inspected earlier A31–A35/A43–A44 ownership work, but shared manifests, architecture, README and ledger must be read back at the actual freeze. Preserve every concurrent authorized delta.

### Decision and architectural basis

ProjectCopy already owns a distinct service tag, per-Location strategy registry, create/remove/refresh workflow, Location node and scoped boot refresh node. Its public schemas originate in the dedicated Schema ProjectCopy contract; the Project service owns project identity/catalogue and ProjectDirectories owns persisted directory registration. Moving this complete workflow into a cohesive `project-copy` module gives those responsibilities a real implementation owner.

Do not reexport ProjectCopy from Project. Copy currently imports Project and Location; Location imports Project and uses Project.Service and Project.node. Changing only the three Project.ID references would leave the Copy → Location → Project return path. A Project → Copy export would create a static cycle. This proposal keeps Project and Location byte-identical and preserves Copy's existing dependencies.

The desired graph is: Server handler → ProjectCopy public entry → canonical service → canonical error/strategies, Project, ProjectDirectories, Location and existing infrastructure. Location-services composes the same ProjectCopy.node and refreshNode through the new public entry. Old project/copy paths forward to the new owner; no canonical file imports those compatibility paths. The enclosing architectural domain remains `project`; no new package or blanket domain reclassification is proposed.

### Exact product write set — 14 paths

| Path | Inspected Git blob | Authorized delta |
| --- | --- | --- |
| `packages/core/src/project-copy/service.ts` | absent | Move complete `src/project/copy.ts` body from `9cfd7e0e0cac1fbc7ab10a976bbea71959dbd948`, changing only the six import/reexport literals listed below. |
| `packages/core/src/project-copy/error.ts` | absent | Exact 254-byte copy of `src/project/copy-error.ts`; resulting blob `308d1bdfb2bc1c48add78b0fc2128aa0db56802f`. |
| `packages/core/src/project-copy/strategies.ts` | absent | Move complete `src/project/copy-strategies.ts` from `fa94021cc1ea49fa62a3f4c1b04a6dfe4d026518`, changing exactly two literals below. |
| `packages/core/src/project-copy.ts` | absent | One public reexport of the canonical service's existing exports, preserving the ProjectCopy namespace and its self-reference. No new wrapper, schema, Service or node. |
| `packages/core/src/project-copy/README.md` | absent | Seven-section ownership contract: public entry, actual consumers/dependencies, Location lifetime, global storage dependencies, compatibility, commands and limits. No executable examples that alter state on import. |
| `packages/core/src/project/copy.ts` | `9cfd7e0e0cac1fbc7ab10a976bbea71959dbd948` | Direct `export * from "../project-copy"` compatibility facade only. |
| `packages/core/src/project/copy-error.ts` | `308d1bdfb2bc1c48add78b0fc2128aa0db56802f` | Direct named DirectoryUnavailableError reexport from `../project-copy/error` only. |
| `packages/core/src/project/copy-strategies.ts` | `fa94021cc1ea49fa62a3f4c1b04a6dfe4d026518` | Direct named makeGitWorktreeStrategy reexport from `../project-copy/strategies` only. |
| `packages/core/src/location-services.ts` | `4a0c8077c32cfd237dc8b78a3419cef43d3f1146` | One import literal `./project/copy` → `./project-copy`; list/order and all layer construction remain exact. |
| `packages/server/src/handlers/project-copy.ts` | `fa6258457253f29e7edb555079aac1565c2a9409` | One import literal `@orchestra/core/project/copy` → `@orchestra/core/project-copy`; every handler, error mapping and model naming path remains exact. |
| `packages/core/package.json` | `a53e7ac554bf48336a75248c19c72f10be3f84f7` at inspection | Add only `./project-copy` → `./src/project-copy.ts`; preserve old `./project/copy`, all concurrent exports and dependencies. No public keys for the three internal leaves. |
| `script/module-architecture.json` | `25ee6fc9a990b3ca079c1359a444b881fbf201ce` before A44 | Exact cohesive/ownership/scaffold and R18 deltas below; preserve A44's installation module and every unrelated rule. |
| `packages/core/README.md` | `048563cd27dd4581888c30afc6aad40ee0ce1e1d` | Add one file-map link to the new owner README and refresh only the generated project-domain line required by the two new patterns. The canonical module-readme check must agree. |
| `script/boundary-ledger.json` | actual frozen composed input | Remove only R7 tuple file `packages/server/src/handlers/project-copy.ts`, specifier `@orchestra/core/project/copy`. Preserve all other entries, order and reasons. |

The service mapping contains six literal occurrences:
- Self namespace source `./copy` → `./service`, once.
- `./copy-error` → `./error`, twice (import and reexport).
- `./directories` → `../project/directories`, once.
- `./sql` → `../project/sql`, once.
- `./copy-strategies` → `./strategies`, once.

The strategies mapping contains `./copy-error` → `./error`, once, and type-only `./copy` → `./service`, once. All other relative paths preserve their resolved files because the new directory is at the same depth. There are no import.meta, dirname or filename references in the three original files. Project.ID continues to come from the existing Project facade; the attempted ID retarget is unnecessary in this topology.

The service's self namespace, exported class/function/schema bindings and named exports must preserve their shape and single ownership. Existing old/new ProjectCopy imports must expose the same canonical namespace, Service, error constructors, node, refreshNode and locationLayer. Do not duplicate the module body to preserve a filename.

### Lifecycle and behavior invariants

Keep the same Context.Service tag, Schema identifiers, StrategyID and all canonical Schema bindings. The Map of strategies is still allocated inside the Location service layer, never at module scope or global root; default registration still occurs at the same layer-acquisition point. No second registry, service acquisition or boot refresh is introduced.

Preserve exact bodies/order for canonicalization, source registration, real Git worktree strategy, destination suffix admission, forced dirty removal, directory transaction, event publication and refresh discovery/pruning. Preserve all DB tables and transactions; no data migration, new schema, path change, cache or persistence change.

ProjectDirectories remains a global node. ProjectCopy.node remains a Location node with exactly [FSUtil.node, Git.node, ProjectDirectories.node, EventV2.node, Database.node]. refreshNode remains a Location node named project-copy-refresh with exactly [node, Location.node], the same effect/forkScoped/catchCause lifetime and startup behavior. Location-services retains both node objects in the same positions.

### Architecture and guard delta, without an exception

1. Add Core cohesive module `{path:"src/project-copy", kind:"cohesive", entries:["src/project-copy.ts"]}`. Do not add an entry/exception to the old `src/project` cohesive module.
2. Add exactly `src/project-copy.ts` and `src/project-copy/` to the existing project domain patterns, keeping every old pattern. Update the corresponding generated Core README line using the existing renderer contract.
3. Add exactly `packages/core/src/project-copy/README.md` to scaffoldReadmes. Its seven standard headings must be present and referenced paths must exist.
4. Preserve K2/R18 protection when ownership moves. The canonical error's closed allowlist stays exactly Effect (all) + existing `src/schema.ts` (all). It may not import/reexport the new public entry, canonical service/strategies, or any of the three old compatibility files, in type or value position.
5. The old error file becomes a closed compatibility forwarder: allow only `src/project-copy/error.ts` (all), with no allowance to a service/facade/strategy. This replaces the old leaf's allowance because its implementation has actually moved; it does not exempt that implementation.
6. Apply the former strategy prohibition to both old strategies facade and new canonical strategies. Neither may value-load old `src/project/copy.ts`, new `src/project-copy.ts` or canonical `src/project-copy/service.ts`. The canonical strategies' explicit type-only service import remains valid.
7. The new service/public entry must not return to any old copy compatibility file. This can be checked in the qualification graph/source map and with exact R18 forbidden-path rules; no graph-analysis scope may be reduced.

Every changed guard path has an existing preserved or new canonical target. The lead may encode the listed direct closed-allowlist/forbidden sets in the existing dependencyRules structure; the checker implementation and original unrelated rules remain unchanged. Keep aliases, package self-reference, reexports and type/value handling under the existing resolver.

### Existing evidence and acceptance

The existing Core selector `test/project-copy.test.ts` (blob `c210e18e67b015d3bbea252a9f382e97b767da0f`) uses the real ProjectCopy service and real Git worktrees. It checks strategy admission/duplicates/unavailability, create/remove, dirty-force refusal, first-use source registration, wrong source, destination suffixes, discovery/pruning/stale worktrees and names. Keep its old public import as a compatibility witness; do not duplicate or rewrite its bodies.

Use exact Core selections `test/project-copy.test.ts`, `test/location-layer.test.ts` and `test/location-startup-globals.test.ts`. The Location suites build the real application map and preserve isolation/late-root semantics. Use Server `test/http-extensions.test.ts`, whose production cases invoke createRoutes and instantiate the actual handler aggregate; this witnesses module/layer composition, not every ProjectCopy HTTP operation. No dedicated ProjectCopy HTTP test was found in the inspected Server test directory, so do not claim one ran. Source reversal proves unchanged handler bodies; Core's worktree suite proves the implementation.

Run canonical `bun typecheck` in Core and Server. Run the existing Script boundary suite after its A33 relocation, plus the composed repository gates. A qualification-only identity witness imports old and new entries and compares all exported keys and schema/error/Service/node identities; it must not create a replacement service implementation.

R18 negative controls must fail when the canonical error imports the new entry or the old error facade; when the canonical strategy value-imports old/new service facade; when a compatibility error forwards to the service; and when a canonical file returns to compatibility. The allowed canonical/type-only counterparts must pass. A controlled resolvable cross-package deep import into new service/strategies must still fail R7, while the new public entry passes. Product manifests do not gain leaf exports for that control.

Record pre/post static value graphs with moved-node correspondence. No new SCC may appear; retain the earlier distinction between static value closure and known dynamic loaders. An unreviewed reader or required change outside these 14 paths blocks publication pending amendment. No tests/types/builds execute locally.

## A46 — Host-owned local Session execution provider

### Decision and boundary

The concrete provider is a composition choice of the application host. The current Host contract already reserves SessionExecution.node, SessionV2.node and LocationServiceMap.node to the root and forbids product contributions from owning them. Server routes selects SessionExecutionLocal.node as the replacement for the unbound port. The concrete implementation owns the process-global coordinator and resolves each Session's recorded Location at drain time; it is not a Location service.

Move that complete concrete implementation into `src/host/session-execution.ts`, an actual implementation entry under the existing Host collection and runtime domain. Leave its Session port, coordinator algorithm, store, recovery, ownership fence and Location runners with Session. The new file is not a barrel back to the old implementation. Its old path becomes a forwarder to the new owner.

Do not reexport Local from SessionExecution or from Session's facade. Do not import Host's public merger into the provider, create a second coordinator, insert a Session ID into node construction, or move provider/tool/model/filesystem services out of Location. The Host directory is already a collection of public composition contracts; adding one real provider entry requires no new exception to the Session cohesive module or artificial empty cohesive record.

### Exact product write set — 9 paths

| Path | Inspected Git blob | Authorized delta |
| --- | --- | --- |
| `packages/core/src/host/session-execution.ts` | absent | Entire concrete Local implementation from `82570dac923da9734aba868d279631ba6384b064`, with exactly eleven source-location literal substitutions below. |
| `packages/core/src/session/execution/local.ts` | `82570dac923da9734aba868d279631ba6384b064` | Only named reexports node and SessionExecutionLocal from `../../host/session-execution`. |
| `packages/server/src/routes.ts` | `969e0dbf69071d0ad90d4e9259e2d2413409fd4f` before A28 | One literal `@orchestra/core/session/execution/local` → `@orchestra/core/host/session-execution`. Preserve A28's unrelated Pty import delta and every layer, replacement, option and array order. |
| `packages/core/package.json` | actual composed input | Add only `./host/session-execution` → `./src/host/session-execution.ts`; preserve old `./session/execution/local` and all other entries. No dependency/lock change. |
| `script/module-architecture.json` | actual composed input | Add exact R18 provider/port direction rules below and Host README scaffold path; retain Host collection, runtime ownership and all A44/A45 records. No Session entry exception. |
| `packages/core/src/host/README.md` | absent | Seven-section Host composition contract covering the existing contribution/reference entries and the concrete local provider, global/Location split, ownership fence, compatibility, commands and limitations. |
| `packages/core/src/session/README.md` | `0ea2325d76c3b05fce325dca474bb53e578dd074` | Locator/ownership descriptions only: execution.ts remains the port; host/session-execution is canonical provider; old execution/local is compatibility. Preserve other Session rules, lists and commands. |
| `.orchestra/skills/session-core-maintenance/SKILL.md` | `1a21a52b410d9b1feb407bc86bf2637dd3a555f0` | Update only the description's trigger locator, Code locator and the local.ts filename mention to include/name the canonical Host provider and old compatibility entry. Preserve every operational instruction and test command. |
| `script/boundary-ledger.json` | actual frozen composed input | Remove exactly R7 tuple file `packages/server/src/routes.ts`, specifier `@orchestra/core/session/execution/local`; preserve remaining tuples and reasons. |

Canonical Local source literal map, one occurrence each:
- `../../location-service-map` → `../location-service-map`.
- `../../effect/app-node` → `../effect/app-node`.
- `../run-coordinator` → `../session/run-coordinator`.
- `../runner` → `../session/runner`.
- `../schema` → `../session/schema`.
- `../store` → `../session/store`.
- `../execution` → `../session/execution`.
- `../../database/database` → `../database/database`.
- `./fence` → `../session/execution/fence`.
- `../recovery` → `../session/recovery`.
- The self namespace's `./local` → `./session-execution`.

Perform replacements at exact import/reexport tokens, not ambiguous substring replacements. Reversal must reproduce the entire 3,540-byte original. The file contains no import.meta or path-derived runtime assets. The new public namespace and old compatibility namespace expose exactly the same canonical node and namespace bindings.

### Global/Location lifetime invariant

Preserve, byte for byte apart from source literals:
- Fence acquisition precedes Database/Store/Location map acquisition, recovery and any wake.
- Exactly one SessionRunCoordinator.make invocation remains inside the global layer's acquisition. Session IDs are keys of run/wake/interrupt/exclusive/withRunner; nodes are not parameterized by a Session ID.
- drain reads store.get(sessionID) at execution time, treats a disappeared non-forced wake as a no-op, returns the existing typed MissingSessionError for forced disappearance, and preserves staged-revert Busy/no-op behavior.
- Each drain obtains SessionRunner.Service from locations.get(session.location); runner instances, provider/model/tool/permission/filesystem services remain Location-scoped. No cached Location is attached to a Session across placement changes.
- Existing failure logging, interruption handling, active/interrupt/run/wake/exclusive delegation and withRunner behavior remain exact.
- SessionRecovery.recover runs only after the lifetime ownership fence and schedules only the same returned Session IDs.
- makeGlobalNode retains SessionExecution.Service and exact dependencies [SessionStore.node, LocationServiceMap.node, Database.node, SessionExecutionFence.node]. It remains the single concrete replacement selected before contributed replacements in Server routes.
- Host.merge's reserved-node list, AppNodeBuilder's MemoMap/global-context handoff, and LocationServiceMap's deferred acquisition/finalizers remain unchanged.

Unchanged pins include: port `3ed950f9413ae75e7d4cacb0323a983097d37575`; coordinator `3cfc203b1aec833c94d115482aef48269da0782a`; fence `d015eb408fcab75ed66f3b0f7103b7c6b7fb5e70`; recovery `98023045b5a642e0017fbe5e9a7d336e7097efd8`; Host merger `a0fc5bc9a36e50315b0ddddf4de3566555711250`; Location map `2f9f70c7edf21ab9e8d57eb6966aacab13c47c33`; AppNodeBuilder `f81f07cd9f4876742c1e8039f4453bf31fd55f58`; scope tags `e8112f921ad7a7dcefbf6985c24995df1855c96b`.

This move makes the dependency direction explicit; it does not implement remote placement or clustering. The local provider comment about future placement stays unchanged. Do not change user data, database location, lock inode or recovery policy.

### Guard and documentation requirements

- Port `src/session/execution.ts` must forbid both canonical `src/host/session-execution.ts` and old `src/session/execution/local.ts` in all direct type/value import/reexport positions. Static value transitive return paths remain checked by R18; literal loader handling and indeterminate-load diagnostics are not weakened.
- Canonical Host provider must forbid return to old local compatibility path in all positions. Its allowed direct dependencies can be closed to exactly Effect plus the ten canonical internal imports listed in the map; they remain at the same resolved targets.
- Old local compatibility file has an exact closed allowlist containing only `src/host/session-execution.ts`. No second implementation or import of a different provider.
- Add only `packages/core/src/host/README.md` to scaffoldReadmes. Existing `src/host/` runtime-domain ownership already covers the canonical provider and README, so the generated Core module-contract block does not change for A46.
- The maintenance skill remains repository-only. No installed skill, runtime seat registration, source registry, permissions or instruction policy change is included. The skill inventory implementation `09d787c21c7821e73236e8d4989bc351042c8f71` derives the catalogue from registry metadata and tracked SKILL paths, not their content/description; this locator-only edit does not require catalogue regeneration. Run its unchanged check in qualification.
- Session's README is already an R8 scaffold and explicitly describes the old path as canonical; updating that live locator is required. Keep historical contracts/receipts intact and classify their old paths correctly.

### Existing suites and limits

Mandatory focused Core selections for this adapter/ownership cut:
- `test/host.test.ts` checks the real Host merger's reserved coordinator/Location ownership constraints.
- `test/location-startup-globals.test.ts`, `test/location-hoisted-map.test.ts`, `test/location-layer.test.ts` use the real Local node and verify late global context, hoisting, Location construction and cache/isolation.
- `test/session-stop-runs.test.ts` includes a real Local-node case where post-Deleted callbacks wake parent/child without acquiring a runner; its positive control proves an existing Session reaches the acquisition boundary. Other cases use controlled execution layers; distinguish those scopes.
- `test/session-removal-admission.test.ts` includes a real Local-node forced-disappearance case, preserving typed failure before placement lookup; do not claim every case uses Local.
- `test/session-run-coordinator.test.ts` and `test/session-run-coordinator-exclusive.test.ts` retain the maintenance skill's wake/interrupt/failure/concurrency controls. They test the real generic coordinator algorithm, not by themselves the production Local adapter.
- `test/session-recovery-crash.test.ts` executes real Linux process ownership/death and shared-memory refusal controls. Preserve its actual Omni spawn declarations and zero required Linux skips.

Mandatory Server selections: `test/http-extensions.test.ts` (real createRoutes aggregate) and `test/tool-task-http.test.ts` (real Local node, live HTTP Location and native Task). The latter keeps the old public import as a compatibility consumer. Record actual test counts rather than estimating from declarations.

Do not substitute `session-archive-http`, `session-background-http`, `session-parent-placement` or generic Session prompt/runner fixtures for the Local proof: inspected versions use noop or controlled replacement layers in those cases. Their existing coverage remains useful for their own contracts but does not establish Local routing.

Run canonical Core/Server `bun typecheck`, the current Script boundary test suite, the skill-catalog/module-readme checks and existing repository gates on the composed candidate. A disposable qualification witness must compare the old/new Local namespace/node identity and the provider's unchanged Service/tag/dependencies; evaluate actual Host/Server composition, not a copied stand-in.

Negative R18 controls: the port directly or through a static intermediary value-reexports the canonical provider; the port directly imports old Local; the canonical provider returns to old compatibility; and old compatibility forwards anywhere except its canonical provider. All fail. Normal port imports and the actual host replacement pass. Preserve the generic checker's type/value and dynamic-analysis limits.

### Shared receipt requirements and remaining blockers

The current source survey includes 66 repository files; their Git blobs were independently recomputed from fetched content. It is not a whole-repository absence proof. Before publication, the frozen/candidate tracked-file inventory must identify imports, type imports, reexports, dynamic literals, disk/source readers, generated data, operational skills, selectors and documentation for old/new ProjectCopy and Local paths. Do not rely on the incomplete GitHub code search or broadly exempt docs. Any extra operational reader needing a change requires a bounded amendment before authorship.

Record the exact source mapping, complete export-key and identity checks, graph/SCC correspondence, rule mutation controls, package export and ledger deltas, current combined policy/lock pins, actual preloads and Omni verdict, Actions run/job/tree identities and every real exit. A45 removes one R7 and A46 removes one R7; final ledger totals depend on the lead's composed parent. No new ledger row, waiver, package dependency, generated client edit, schema migration or controller lifecycle is authorized.

The two cuts are independent in implementation but share Core manifest/architecture/ledger and may share focused suite evidence on one product tree. The lead composes those shared files and freezes exact blobs; authors must not overwrite A44's module, A28's routes change, A31–A42 work or concurrent product changes. Both preserve old callable entry paths for rollback, and normal per-cohort reverts remain possible without data rollback.

Conclusion of this review: both ownership changes are architecturally defensible with the described implementation moves and guards. Neither is ready to be called qualified before the source readback, graph closure and required Actions evidence. No fallback that merely adds a reexport to Project/SessionExecution or waives the old R7 is acceptable.


## Composed freeze inputs for A36, A45 and A46

These three bounded contracts are frozen on parent `1eaf0b1b5b0f32c53242ff6512b4a34e2b3bcd3e`, tree `629c7462b3c6af9be57ad9f3fc9bf52eca5e7e21`. Product authorship is authorized only after the freeze commit. The shared files must be composed additively in publication order. A44's installation/ripgrep registry record and A28's PTY routes change are mandatory retained input. A47 has already removed the two SDK rows. Current ledger is six entries (four R5, two R7); A36 removes exactly four R5, A45 one R7 and A46 one R7. Combined result is zero; none may delete another cut's row prematurely. Script currently has 23 exports and Core 542. A36 adds one to each, A45 and A46 each add one Core export; combined Core count becomes 545 and Script 24. Counts are provenance checks, not replacements for exact mapping preservation.

- `script/test-guard.ts`: `f2f55d97fd05a5136e17eac7043bbf315de88bb6`
- `script/test-omni-control.ts`: `643ad90a4606c2afd6c6c9aee389ca6389ab54e9`
- `packages/core/test/test-omni-control.test.ts`: `3b37a08b9e10c6d3d7815aca77c7f43e47f527ec`
- `packages/server/test/actions-http.test.ts`: `4196d51ea3bd66aa755f9d9afd7ee133e86c5963`
- `packages/server/test/actions-resource-query.test.ts`: `459d0a993524f08fffc7ce1ac786d4d4507fd06e`
- `script/guards/rules/local-tests-escape.toml`: `99c1befc806dfdd571c197c3851520feb2374978`
- `script/guards/rules/protected-paths.toml`: `336723f5bcc10308e088b20957db4200a9d25e17`
- `packages/script/package.json`: `ea17da682819b3921cf5d30cb82f9aba5427ab8b`
- `packages/core/package.json`: `4c0bd4a55e0f1834ae19fcdf5be40866d84fbbc0`
- `packages/server/package.json`: `65c7f94052dd7c94d6f6724a6c4e2d7575ec64d0`
- `bun.lock`: `17c33fcea52107a90ef4fa55414f3f00adb83aad`
- `script/boundary-ledger.json`: `7cacf55ac93eddfe187d335b8d3c7d0d1b689917`
- `.github/workflows/test.yml`: `d5c95a6fa43a86f5eb45b1d6b67afaaefb0b15f2`
- `script/module-architecture.json`: `3d4538bc1e78a5e4fb71356c42b53b0faf640539`
- `packages/server/src/routes.ts`: `04b07e538329fad906e1f9d0afe7db0f8c5d74d8`
- `packages/core/src/project/copy.ts`: `9cfd7e0e0cac1fbc7ab10a976bbea71959dbd948`
- `packages/core/src/project/copy-error.ts`: `308d1bdfb2bc1c48add78b0fc2128aa0db56802f`
- `packages/core/src/project/copy-strategies.ts`: `fa94021cc1ea49fa62a3f4c1b04a6dfe4d026518`
- `packages/core/src/session/execution/local.ts`: `82570dac923da9734aba868d279631ba6384b064`
- `packages/core/src/session/README.md`: `0ea2325d76c3b05fce325dca474bb53e578dd074`
- `.orchestra/skills/session-core-maintenance/SKILL.md`: `1a21a52b410d9b1feb407bc86bf2637dd3a555f0`

The repository-owned Session maintenance skill update is limited to the three live code locators in A46 and is saved through this Git repository. No personal skill installation or plugin update is requested. Existing frontmatter, operational instructions and commands remain unchanged except those specified locators. Validate the existing repository skill catalogue in Linux Actions.


# Deno instalado — segundo recovery: closure CommonJS do adaptador

**Proposta para congelamento. Nenhuma autoria de produto ou nova execução feita nesta revisão.**

## Falha observada e causa

O run [47877425641](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47877425641), job [146832779247](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47877425641/job/146832779247), terminou em failure: 0 pass, 2 fail e 3841 expect calls. O snapshot é 4e25c218bac524862f02d16095403461561058af, árvore 5c8e01f75b45b20ab35852af48738c089eeb60b2, com único pai produto ffd28b6c31da5e4eed3eb1dffe12086f6a98e56d. O workflow confirma sucesso de admissão da fonte, CPU nativa, instalação e extração do Deno, rejeição CLI da versão errada e controle positivo nonce-bound. O passo Run tests falhou. O log integral anterior permanece em baselines/cli-deno-recovery.log.

Ambos os casos chegaram ao Deno nativo 2.9.7, Linux x64, target x86_64-unknown-linux-gnu, com identidade validada. O probe observou fisicamente os dois companions instalados e seus hashes. Falhou na etapa adapter-import com MODULE_NOT_FOUND de ./npm-names.cjs; configured ainda era false. Isso não demonstra sucesso de configure, spawn ou dos controles instalados que vêm depois.

A fonte da fixture lê native/omni/bindings/node/index.js e grava esses bytes como adapter.cjs no diretório temporário próprio. O index.js exige ./npm-names.cjs no topo do módulo. Esse arquivo adjacente não é copiado. A dependência tem 376 bytes, exporta apenas nativePackageName e npmTarballName e não faz import, require, I/O ou spawn. O manifesto do pacote declara index.js e npm-names.cjs no mesmo conjunto de arquivos distribuídos. A closure local CommonJS observada é exatamente esses dois arquivos. Os requires node:fs, node:path e node:crypto são builtins.

O require.resolve de pacote por plataforma só pertence à descoberta automática. configure(paths) continua recebendo addon e supervisor absolutos da instalação real; addonLocation retorna o addon explícito antes da descoberta por pacote ou checkout. Este recovery não muda esse caminho.

## Pins da fonte

Os quatro blobs abaixo foram relidos tanto no snapshot falho quanto no freeze atual 614081bb674a7316b71aafcbde0697fcbde1d7ad e permanecem idênticos.

| Path | Git blob |
| --- | --- |
| apps/cli/test/fixture/distribution-native-deno.ts | 060d86d42feb16edbea67b340066928acd6accfc |
| native/omni/bindings/node/index.js | 78ff156198e7c411b72cb60980def804a538378f |
| native/omni/bindings/node/npm-names.cjs | 373f3383c583aa9a57076048e5f40187803a59aa |
| native/omni/bindings/node/package.json | 2846b6b42ef9fe14c5f0218d479c86f5f057c7cc |

Leitores: distribution-native-proof.ts b17f112230b764dd8a5c7ad6dcdc7acf22e44a57 exige exit 0, stderr vazio, oracle instalado e exatamente quatro controles; distribution-native.test.ts 89ba87d6b7ad59ffeb6ca92a2541dfdb1843432e conserva exatamente os dois casos reais curl e npm. Nenhum desses leitores precisa mudar.

## Write set e delta proposto

Único path de produto: apps/cli/test/fixture/distribution-native-deno.ts.

Inserir somente a instrução abaixo imediatamente depois da gravação atual de adapter.cjs, dentro do mesmo bloco protegido pelo cleanup:

~~~ts
    await writeFile(join(directory, "npm-names.cjs"),
      await readFile(resolve(import.meta.dirname, "../../../../native/omni/bindings/node/npm-names.cjs")),
      { flag: "wx" })
~~~

A fixture passa de 299 para 302 linhas físicas. Nenhum import novo, dependência, reexport, package manifest, ledger, arquivo runtime ou workflow de produto muda. Os bytes dos dois arquivos CommonJS originais não são editados. O nome relativo real continua intacto; não há bundling, transformação do código ou desvio de resolução. A gravação usa wx e o mesmo diretório temporário exclusivo, removido pelo finally existente.

Preservar integralmente adapterSha256 e seu significado atual: hash do index.js canônico. Não apresentá-lo como hash da closure inteira. O recibo de qualificação registra os dois blobs separadamente. O adaptador é uma cópia da fonte canônica do checkout, enquanto addon e supervisor vêm das instalações reais. Não afirmar que o adaptador foi obtido do pacote instalado.

## Invariantes

- Deno executável absoluto e versão 2.9.7, pin de download, identidade Linux x64 nativa e header ELF permanecem obrigatórios.
- Os dois companions continuam sendo os arquivos reais da instalação curl ou npm, com regular-file, sem symlink, nlink e SHA256 observados.
- configure recebe somente os caminhos explícitos instalados; nenhuma variável de override, fallback de addon do checkout ou package global.
- Cada admissão usa processo Deno e cache próprios; flags, timeout, limites de saída, encerramento, PID separado e vazio da árvore de processos permanecem.
- A rejeição interna de versão errada, as quatro mutações missing/corrupt de addon/supervisor, as admissões positivas antes e depois e a restauração de bytes/modo permanecem byte-idênticas.
- Sem skip, retry, troca de host, emulação, redução de assertions, mudança de seletor, deadline ou alegação de sucesso retroativo.

## Aceite Actions Linux

Reutilizar o caller Linux x64 já admitido, com snapshot novo filho do produto corrigido e equivalência explícita dos blobs de produto. Separar P e Q, conservar GITHUB_SHA real e verificar o delta permitido do caller. Repinar apenas os identificadores de produto e fontes que o contrato do caller exige; o setup canônico A31 e os controles de versão permanecem.

O seletor continua exatamente ./test/distribution-native.test.ts em apps/cli. Exigir os dois casos completos e os limites existentes:

1. native curl HTTPS/sh install, update and rollback retain complete closures and qualify public launcher — 600000 ms.
2. native npm pack/registry install, update and downgrade qualify public launcher and retained extracted roots — 900000 ms.

O resultado só fecha a recuperação se os dois casos terminarem pass, sem stderr inesperado, com todos os recibos NATIVE_DENO_COMPANION reais. Cada probe concluído deve incluir o controle de versão e os quatro controles de companions previstos, além das restaurações e o spawn do filho real. Ler todos os recibos efetivamente emitidos: não inferir a quantidade de probes internos a partir de dois títulos de teste.

A falha de provisionamento anterior run 47865467727/job 146790491613 e esta falha de closure continuam registradas. O primeiro admission deste último run retornou antes da rejeição interna de versão, das quatro mutações e das restaurações; esses resultados seguem pendentes. O controle CLI de versão do workflow é uma prova distinta, que já passou.

Conservar o controle Omni nonce-bound e os artifacts reais. Qualificação focada verde não é o aggregate completo nem validação de Mac/Windows. Não executar nada na máquina do usuário.



Frozen composed parent `340f6f47ecee68ee4b874fabef9aaf5414d703e6`, tree `1f2316d4df785c2c8fe5d4b5ce3b764c1f6dad43`. The four source blobs above were re-read via GitHub MCP at this parent and are identical. Only the three-line copy addition is authorized after this freeze.


# A47-R16 — Plugin test task registration (frozen recovery)

## Observed source-bound failure

The Linux tooling qualification run 47885413254, job 146861084810, tested product d8a1889a45423331784b7f5222d29f1bff2f368c against dev c73a3e02d1e444a2cac4ff3506c5b71dc263d15f. The canonical boundary gate parsed 6944 files and 6967 cross-package edges and reported one new R16 finding: the Plugin manifest declares test but has no effective Turbo task. Its six pre-existing ledger rows remain separate. No checker or ledger relaxation is authorized.

At composed parent 2c428c8ad02d8005f998dfcb76d806b571941c2d, tree 8506ac66ef08b05d479cd3a218456790ea05da66, Plugin manifest blob 3f696f1b3b6543ba659ca95b6c4880eccf04a3dc declares the exact canonical Bun test command. Root turbo.json blob a8ac01d33c5ae040505d544bc93309985518b44a lacks the package-specific task.

## Bounded authoring surface

After this freeze, change only turbo.json to add the package-specific @orchestra/plugin#test task. It depends on transit, emits no cached output files, and hashes its default package inputs plus both the root test-guard facade and the canonical Script test-guard implementation. Preserve every existing task, dependency, cache input, environment declaration, timeout and package script byte-for-byte. No generic test task, new dependency, new export, package manifest edit, checker edit or ledger entry is authorized by this recovery.

## Qualification

Require independent source review of the single task and exact preservation of all existing bytes. On Linux Actions, rerun the unchanged canonical boundary gate and run the Plugin task through the installed Turbo binary with cache bypass for this qualification. The complete Plugin test cases must execute under the same canonical script and CI guard. Keep the original failed run as evidence. Include this correction in the final composed cold Linux and fresh installed Linux source; a focused green result does not establish either full qualification.


# A31/A38/A42 — composed type and native reporter recovery (frozen)

## Source and observed evidence

The composed source candidate is 70b056ebace7ebde5fdecb5e5f507cf37b2a2fd9, tree 1d8610ab9fff065e06795515f15eedf42f2ef90c. Linux run 47890339455, type job 146878575257, ran all eight canonical typechecks. Desktop, Session UI, Core, CLI, Plugin and Server passed; App failed with TS6307 for the new public Janitor type owner omitted from its explicit E2E project input list; Script failed with TS2345 because unchecked array indexing makes the first Deno version output line statically optional. Plugin forced Turbo tests, its canonical compiler build and all SDK runtime witnesses succeeded independently. Preserve these original outcomes.

Node 24 job 146878575205 and Node 20 job 146878575202 passed the six bootstrap cases and the real Electron Vite loader. The actual Node 24 smoke output used the spec reporter summary while the canonical workspace-bootstrap workflow requires exact TAP summary lines. Its command must choose TAP explicitly; count assertions must not be relaxed.

Pinned source blobs: packages/app-shell/e2e/tsconfig.json 8a79accf370a0ffd3531e16575ebefee0af53511; packages/script/src/distribution-deno.ts 43108653dce5cee63a4350657f00c6f56a379f0c; .github/workflows/test.yml d5c95a6fa43a86f5eb45b1d6b67afaaefb0b15f2. Read-only context: App Janitor contract b998c468ce4aa780b5e73d52a439eacc44c3a5ca and Desktop preload types 25065fb628c674fa23b38e24f15db8770a3be864 remain unchanged.

## Exact bounded edits after this freeze

1. Add only ../src/janitor.ts to the explicit include list in the App E2E tsconfig. Preserve all existing list entries, strictness, references, rootDir and compiler options. Do not widen to a directory glob or suppress diagnostics.
2. In requireDistributionDenoVersion only, pass the first split line with an empty-string nullish fallback to RegExp.test. For every string input the first split element already exists at runtime; empty and invalid versions must still reject through the same named error. Preserve regex, exact pinned version, download/admission/size/hash policy, errors and every other byte.
3. In the canonical workspace-bootstrap command only, add the explicit native Node TAP test reporter argument. Preserve both Node versions, the same smoke file, pre-install assertions, all five exact summary checks, selectors and the five-minute deadline. Do not modify a qualification copy instead of the canonical source.

These are three distinct recovery changes with an exact three-file product write set. The contract is frozen on the staged source before authorship; integration publication of A36/A45/A46 still requires their outstanding reader and runtime qualification.

## Acceptance

Require independent source review, exact inverse reconstruction of each original blob, and Linux qualification. Repeat the canonical App and Script typechecks; also run the required UI typecheck for the A40 public asset owner. Exercise the Deno version helper with its pinned version, wrong versions and empty output without changing the runtime policy. Run the canonical six-case bootstrap command and its unchanged exact TAP assertions under both Node 20.19.0 and 24.15.0 with no installed dependencies. Keep every prior failure and every independent green receipt. The final cold Linux caller must be regenerated from this corrected canonical workflow and still run the complete discovered suite, with no cached pass reuse. No test body, skip, retry, timeout, guard or ledger change is authorized.

## Linux native fixture recovery — musl C compiler input

Frozen source parent: `23fb4498f8221a8e9c45dfcb6bc2bd93f7bca98e`, tree `6753513ebbbf061ef0cd7a276534c2fff867f41d`; incorporated dev `c73a3e02d1e444a2cac4ff3506c5b71dc263d15f`. This amendment authorizes only the bounded source change below after this contract commit.

### Observed failure and preserved evidence

Linux qualification run `47891793732`, snapshot `705257688b657dff0cc24a6400bf759956e71d7a`, exercised the composed product `70b056ebace7ebde5fdecb5e5f507cf37b2a2fd9`. Both glibc hosts passed. The native Alpine x64 and arm64 artifact suites each reported 10 pass / 19 fail with `tcc: error: library 'c' not found` when the actual `artifactPosixShim` invoked Bun's C compiler. The separate actual syscall-based recovery witness passed all four cases on each musl host. Preserve the original failure; neither those recovery successes nor a fixture change is a substitute for the complete native suite.

The canonical fixture installs runtime C++ dependencies but omits the musl development linker inputs required by the unchanged Bun C compilation. The bounded correction is to supply those inputs inside the test image.

### Exact write set and invariants

Only `.github/workflows/artifact-native.yml`, inspected Git blob `d18645ea4a9888998d188ea7012542b1bd310818`: replace the single Dockerfile line `RUN apk add --no-cache libstdc++ libgcc` with `RUN apk add --no-cache libstdc++ libgcc musl-dev`. Preserve every other byte. No product ABI, syscall implementation, libc selection, native test, assertion, runner architecture, deadline, retry, environment admission, readonly mount or network-isolation change.

The Alpine 3.20 image digest, Bun 1.3.14 download hashes, actual musl 1.2.5 gate and negative check for the unavailable legacy renameat2 symbol remain unchanged. If providing musl-dev changes the observed libc version or exposes a further failure, retain that failure and investigate it; do not relax the gate.

### Qualification and review

Independent source review must confirm the exact one-line delta. A reviewed Linux-only qualification snapshot may carry the same one-line Docker fixture correction alongside its existing source admission and A35 witness. Run all four native Linux cells (x64/arm64 musl and x64/arm64 glibc with foreign musl), the complete canonical native artifact suites and all four actual A35 publication/refusal controls per cell. Require each actual outcome and unchanged tracked product. No local product execution and no macOS/Windows qualification claim. Final full cold Linux, fresh installed Linux and reviewer-owned protected-path approval remain required before merge.

## Unused SQLite workspace removal — frozen bounded disposition

Parent `94fd7da087729bf0eafa57314fbb37223cf9041a`, tree `dbe3f9df91dbe544686b3923310bfa4b7100faa7`, incorporated dev `8d520c484cbf943f764bc599fc19b422667c5874`. This amendment authorizes the exact removal below only after its contract commit.

### Evidence and ownership

Whole-tracked-blob inventory run `47892547942`, snapshot `a658cb6e6c0151c118bc2fb53b1fc50dfb5dc752`, searched the composed G tree. The SQLite terms occur 78 times in 21 files: the four-file private workspace (9,256 bytes), one unused Core dependency, lock/registry metadata, one current architecture playbook and historical/planning/audit records. No other executable source imports this workspace; no named Nix reader was found. The subsequent parent changes affect unrelated Atlas, type/TAP and native-fixture paths. Removal of this unused private workspace does not remove Core's live Node or Bun database adapters.

### Exact write set

Delete exactly these four tracked files, retaining their history in Git:
- `packages/effect-sqlite-node/README.md`, blob `5b1aa3d802989d35580a1f9fc970d9a3b3958892`.
- `packages/effect-sqlite-node/package.json`, blob `9d761d16b59bc62abaad776389c6fa02c18d72f9`.
- `packages/effect-sqlite-node/src/index.ts`, blob `fe8d67b91b7c8a9fc977eba61f14de94db22fabf`.
- `packages/effect-sqlite-node/tsconfig.json`, blob `2bc480ffbb603a3144b086d1f2a6c128d111bf46`.

Edit only:
- `packages/core/package.json`, blob `c342fec525cc15c26b523cad55d101b062c6add3`: remove only dependency `@orchestra/effect-sqlite-node: workspace:*`; preserve all 545 exports and every other field.
- `script/module-registry.json`, blob `3cb465a1c06f28181009602290ebcc4a53b0df58`: remove only the workspace record with alias `effect-sqlite-node`.
- `script/module-architecture.json`, blob `90ac2df2998076aed3da9bb628ed4b109a696b9f`: remove only the corresponding `packages` object, `legacy` record and `scaffoldReadmes` entry. Preserve every other boundary/rule/domain/ledger decision.
- `modules/maestro/coordination/playbooks/maestro-orchestra/start/architecture/SKILL.md`, blob `da6766bcfc2ebebe7866af5483bdebfd379f9ce2`: remove only that workspace from `covers` and its four-line unused-workspace section. The existing Core database description and all other playbook instructions remain exact.
- `bun.lock`, starting blob `5c32b20707d94637fe3cc0867d403975b82afbbd`: only a real Linux Bun generation may remove the workspace's own `workspaces` record, Core's one dependency and the workspace package-link record. No unrelated resolution, version or integrity update is authorized.
- `docs/architecture/evidence/modularity/sqlite-node-removal.json`: final concise source/reader/generator/qualification receipt, with exact identities and explicit limitations; publish only after observed qualification.

Do not edit historical phase plans, audit captures or archived Atlas records to erase their original state. Core `database/sqlite.node.ts` blob `53635360ab14b0fe93bf8d388e7811e65b0552fc`, `database/sqlite.ts` blob `4ff24e50b7fa4c7ee1ecfdb7c371823710efd71d`, the Bun adapter, migrations, database schemas and installed database bytes remain unchanged.

### Required verification

Independent review must compare the exact bounded edits and all four deleted source pins. Run dependency/lock generation only on Linux Actions with the repository's pinned Bun, `bun install --lockfile-only --ignore-scripts`, the real frozen-lock validator, frozen install, and a second generation/byte comparison. Reject unrelated lock changes. Preserve the untouched manifest and live-adapter hashes; inspect generated bytes before integrating the lock.

On the complete generated candidate, require the real module-readme and full boundary gates, Core typecheck and existing database SQLite/preparation tests; use the existing native Node database smoke to check its actual Node adapter. Preserve their canonical runners/preloads/deadlines. Inventory and classify every remaining nominal reference: allowed survivors are this frozen contract, final disposition receipt and historical records, not executable importers or active metadata. The final full cold Linux and fresh installed Linux remain mandatory, with no local product execution.

## A36 cache dependency recovery — canonical preload owners

**Frozen source:** product `7617f8ec473929a1af6a587d38c2ff9b048a1db7`, tree `d188d186aefc3f319414f84c4e84d4dc155724b6`, incorporating dev `8d520c484cbf943f764bc599fc19b422667c5874`. The unused SQLite workspace source removal is present; its real Linux-generated lock remains pending. This freeze does not claim that obligation passed. No source for this recovery was authored before this freeze.

**Observed finding.** The six-case A36 Linux identity/refusal witness passed in run `47897739482` on product `70b056ebace7ebde5fdecb5e5f507cf37b2a2fd9`. Its inventory covered 22,380 tracked entries and 330 matched files. Root classified all matches, resolved 229 simple expectation imports to the canonical fixture, and re-read the other 101 complete sources through GitHub MCP with matching blobs. Schema has no workspace dependencies; Protocol depends only on Schema. Their test tasks depend on transit, but the generic guard now belongs to Script, outside their dependency closure. Hashing the root compatibility path cannot detect changes only to its canonical implementation. The Omni root compatibility preload similarly remains a global dependency without its relocated owner.

**Exact source write set:** only `turbo.json`, before blob `6ec6e7074e54e21d227e9265305fac90d8283cf4`. Add exactly `packages/script/src/test-guard.ts` and `packages/core/test/omni-control.ts` to `globalDependencies`, immediately after the retained root Omni preload. Preserve all prior entries in their original order and every other byte. The generic guard remains blob `f2f55d97fd05a5136e17eac7043bbf315de88bb6`; the Core control remains blob `f40e3edb7a6cce96ea69a25d3545c2b06eabda40`. No package, export, workspace, lock, registry, task command, timeout, retry, assertion, environment policy or guard is changed. An evidence-only receipt may later be added at `docs/architecture/evidence/modularity/preload-cache-qualification.json`.

**Behavioral contract.** Runtime/test behavior and root/public module identity stay unchanged. Cache keys now include both physical preload implementations, also for consumers without a workspace dependency on the owner. Conservative global invalidation preserves the previous global role of the Omni control and closes the generic guard gap without adding dependency cycles.

**Independent review and Linux qualification.** Review the exact two-line delta and unchanged control pins. On real Linux Actions, run the repository's actual pinned Turbo in JSON dry-run mode for Schema, Protocol and Core test tasks. Retain actual commands, statuses, global input map and selected task hashes. A qualification-only harmless comment appended separately to each canonical preload must change every selected task hash. Do not invoke tests under a mutated preload. Restore exact original bytes between controls and at the end; the restored dry run must reproduce baseline hashes. Reject absent tasks or canonical global inputs, unchanged mutation hashes, changed commands, incomplete evidence or any remaining tracked mutation. Use actual Turbo, never a hand-computed substitute. Run the full base-sensitive boundary gate on the candidate. Prior identity/refusal and actual native/isolate proofs remain distinct. Final full cold Linux and fresh installed Linux follow the remaining product cuts.

## 70-D-A — shared toolkit descriptors and stable Review identity

**Frozen source and review.** Product `1f83e9dc2f102d0daddd31de300548ad1cc9029d`, tree `649b9669ec00d83082eb4b64ad3866666d12ca0d`, incorporating dev `8d520c484cbf943f764bc599fc19b422667c5874`. The exact revision-three proposal (SHA-256 `9e526e268051cd08aec8242028d1e87eeae7832eb230e8217e1cc9f8f7dfaa04`) was independently reviewed before authorship: 36 checks and 124 verified source bodies. Root re-read 33 nonrecursive Git trees on this product, validated all 154 distinct relevant paths, all 108 source write paths, all 124 pinned existing sources and every new-path absence. The complete proposal, exact per-path transformations, active compatibility occurrences and source-bound tree revalidation are frozen in `docs/architecture/evidence/modularity/toolkit-shared-contract.json`. Revisions one and two were superseded before any product source authorship; no behavior claim from either survives this revision.

The private SQLite workspace removal and canonical preload cache correction are staged predecessors. Their pending Linux work remains separate; this freeze does not turn pending generation or cache proofs into passes.

**Ownership.** Move exactly these nineteen shared native descriptors from Core's Backend-specific pack directory into Core's existing toolkit capability domain: `actionlint`, `ast-grep`, `cargo-audit`, `cargo-machete`, `gitleaks`, `gosec`, `jscpd`, `kubeconform`, `kyverno`, `opa`, `osv-scanner`, `oxlint`, `ruff`, `shfmt`, `squawk`, `staticcheck`, `syft`, `tsgolint`, `zizmor`. Move their three notice JSON files byte-for-byte. Keep the seventeen Backend-exclusive descriptors in their current owner in this cut. Extract six generic engine/pack type declarations into `packages/core/src/toolkit/manifest.ts`, with `Pack<Skill extends string = string>` and the same readonly structure. The Backend manifest retains a closed `Pack<EntrySkill>` type and its original exported names and values. No new package, runtime service, public export or dependency is introduced.

**Runtime and history preservation.** The ordered twenty-two Backend defaults remain exactly: `actionlint`, `ast-grep`, `sqlc`, `buf`, `gitleaks`, `kiota`, `orval`, `protoc-gen-es`, `openapi-generator`, `datamodel-codegen`, `ogen`, `sqlx`, `controller-gen`, `kubeconform`, `kopium`, `squawk`, `postgres-language-server`, `sqlglot`, `kysely-codegen`, `datafusion-cli`, `gocqlx-schemagen`, `modelina`. Shared descriptor bodies are byte-identical after reversing only the frozen import rewrites. The Backend barrel retains the same five shared object identities. Review wrappers preserve their existing object identities or intentional clone/spread adaptation, including target/artifact identity; do not invent whole-object equality where the original wrapper did not provide it. Runtime versions, artifact integrity, notices, fit, policy, routing, severity and engine ordering do not change.

Review `pin.source` strings and computed local-check identities are active compatibility identifiers. They are not physical file lookups. Preserve all twenty-six exact occurrences in twenty-three files, enumerated in the frozen companion, including the four compatibility-only fixtures/tests that stay byte-identical. Changing these strings changes `catalogDigest` and `ReviewLedger.generation`, which can reset an existing rule's phase; this cut explicitly forbids that change. Preserve every catalog runtime value, generation and admitted prior active/demoted/dropped history. Current documentation explains the new physical owner and the stable identifiers separately. Historical research/audit references remain source-bound evidence and require explicit classification rather than a blanket exemption.

**Bounded transformations.** Retarget the sixty-eight physical imports in the fifty-seven enumerated Review source/test readers; preserve source-identity string bytes and every unrelated byte. Additionally retarget exactly the four type-only `Pack` imports in the existing ast-grep, gitleaks, ruff and squawk Review wrappers to the generic manifest. The proposed source-wide string substitution from revision one is prohibited.

- `packages/core/src/toolkit/manifest.ts`: Move six generic type declarations; Pack parameterizes Skill extends string = string, with same readonly shape; imports point to existing PinnedArtifact, ToolkitRuntime and BackendToolkitTarget types. No data, effects, catalog imports or runtime export.
- `packages/core/src/backend-toolkit/manifest.ts`: Extract generic RuntimeId/Runtime/HostedEngine/Engine/NativeEngine and generic Pack<Skill> types to toolkit/manifest.ts; re-export original type names, preserve closed Pack<EntrySkill>, EngineId, EntrySkill, namespace, ENGINES, ENTRY_SKILLS and RUNTIMES values/order.
- `packages/core/src/backend-toolkit/packs/index.ts`: Retarget exactly actionlint, ast-grep, gitleaks, kubeconform and squawk imports to ../../toolkit/packs/; preserve 22 keys/order/identities; add type-only Pack import and satisfies Readonly<Record<string, Pack>> so the closed backend skill check remains.
- `packages/core/script/toolkit-pack.ts`: Keep add and generated entry skills Backend-owned; route bump to an existing toolkit/packs/<id>.ts when present, otherwise Backend pack path. Adjust add barrel closing-pattern to preserve new satisfies constraint. All current shared engines are native, so four npm lock destinations and their producer remain unchanged; no version, fetch, recipe or default changes.
- `packages/core/test/backend-toolkit-packs.test.ts`: Preserve all existing asserts; extend TODO-PIN scan across Backend and shared toolkit pack directories, keep Backend barrel existence assertion and require 19 shared descriptors plus three notice JSONs. Keep typed closed Backend Pack validation.
- `packages/core/src/backend-toolkit/README.md`: Update only ownership/producer path prose to distinguish 19 Core shared pins and 17 Backend-exclusive pins; document preserved Review pin.source values as active stable catalog IDs, not current filesystem paths; preserve c73 shell consumer and runtime details.
- `.orchestra/skills/lucy-maintenance/SKILL.md`: Update existing osv-scanner physical locator to packages/core/src/toolkit/packs/osv-scanner.ts; add concise ownership/compatibility note that relocating pins must retain existing pin.source IDs because catalog/ledger generations include them; preserve landing rules and every other policy.

Keep these shared files byte-identical throughout A:

- `package.json`: `2a2c0bb5f43da79f0043f218e677e1c167f35fb0`
- `packages/core/package.json`: `fe476022b6a30e3177ee9a08073b087271af0e08`
- `bun.lock`: `5c32b20707d94637fe3cc0867d403975b82afbbd`
- `script/module-architecture.json`: `6f476695b6ed14e8cbd8662f433e64cf318543fd`
- `script/module-registry.json`: `dc115206e728c4f0e929cdf5f4913b56bcdb0615`
- `script/boundary-ledger.json`: `046955d4b9cdd4a5e628876ee021d8cfc5cef348`
- `script/archive-scopes.json`: `a4af0a2664f5c0b90d52cdc4be4d24ab1af388c6`

**Exact source write set (108 paths).** The twenty-two original shared paths are removed only after their canonical replacements exist. The twenty-three new paths consist of twenty-two moved files and one generic type module. Exactly sixty-three existing files may be modified as described in the frozen companion. No other source file is authorized.

| Path | Operation | Blob before this cut |
| --- | --- | --- |
| packages/core/src/backend-toolkit/packs/actionlint.ts | delete_after_move | 2ab2537376abdfd0a4657c4038c3aa82b09a243d |
| packages/core/src/toolkit/packs/actionlint.ts | add_moved_file | absent |
| packages/core/src/backend-toolkit/packs/ast-grep.ts | delete_after_move | c59c577e3ac8b36c8cd70f3af5c62145fa72f559 |
| packages/core/src/toolkit/packs/ast-grep.ts | add_moved_file | absent |
| packages/core/src/backend-toolkit/packs/cargo-audit.ts | delete_after_move | 86c523a05601b8a24e31330180d4bcf8ffe15f80 |
| packages/core/src/toolkit/packs/cargo-audit.ts | add_moved_file | absent |
| packages/core/src/backend-toolkit/packs/cargo-machete.ts | delete_after_move | b14bdd6df7d5f82e89191290a80908adf1f60aef |
| packages/core/src/toolkit/packs/cargo-machete.ts | add_moved_file | absent |
| packages/core/src/backend-toolkit/packs/cargo-machete.notices.json | delete_after_move | 2286757677b40fe70b844a093f043e2dd2631057 |
| packages/core/src/toolkit/packs/cargo-machete.notices.json | add_moved_file | absent |
| packages/core/src/backend-toolkit/packs/gitleaks.ts | delete_after_move | ca2e4948a9b81538b5d013c730c041490795794a |
| packages/core/src/toolkit/packs/gitleaks.ts | add_moved_file | absent |
| packages/core/src/backend-toolkit/packs/gosec.ts | delete_after_move | c087c3ae3a06684e42fef5676cf005ae82db9c4c |
| packages/core/src/toolkit/packs/gosec.ts | add_moved_file | absent |
| packages/core/src/backend-toolkit/packs/jscpd.ts | delete_after_move | 82a7d992f7cfd2d8a216e005d27b890dc52f5343 |
| packages/core/src/toolkit/packs/jscpd.ts | add_moved_file | absent |
| packages/core/src/backend-toolkit/packs/kubeconform.ts | delete_after_move | 0749d979ff1712b22f5fd53b46937e5ee234c579 |
| packages/core/src/toolkit/packs/kubeconform.ts | add_moved_file | absent |
| packages/core/src/backend-toolkit/packs/kubeconform.notices.json | delete_after_move | 6170d10267fbd335ab7ed1884f8a430d548dd133 |
| packages/core/src/toolkit/packs/kubeconform.notices.json | add_moved_file | absent |
| packages/core/src/backend-toolkit/packs/kyverno.ts | delete_after_move | 527815c9f8d1217c3a4835a8d555f107f01467c4 |
| packages/core/src/toolkit/packs/kyverno.ts | add_moved_file | absent |
| packages/core/src/backend-toolkit/packs/opa.ts | delete_after_move | 94ce8e04ef7ce5957314d85b9a13392f0c96e8fb |
| packages/core/src/toolkit/packs/opa.ts | add_moved_file | absent |
| packages/core/src/backend-toolkit/packs/osv-scanner.ts | delete_after_move | c3e347423042ef1ed6ee3a00cfbe58354b907172 |
| packages/core/src/toolkit/packs/osv-scanner.ts | add_moved_file | absent |
| packages/core/src/backend-toolkit/packs/oxlint.ts | delete_after_move | 3879441b6207c75590ffbd921202817dd6ecc2a0 |
| packages/core/src/toolkit/packs/oxlint.ts | add_moved_file | absent |
| packages/core/src/backend-toolkit/packs/ruff.ts | delete_after_move | d28cbd5a84bb9431a124b4b63c1b375a134b03ee |
| packages/core/src/toolkit/packs/ruff.ts | add_moved_file | absent |
| packages/core/src/backend-toolkit/packs/shfmt.ts | delete_after_move | f438c579afeb6a1070e2bc7fb6c28ca47160b43e |
| packages/core/src/toolkit/packs/shfmt.ts | add_moved_file | absent |
| packages/core/src/backend-toolkit/packs/shfmt.notices.json | delete_after_move | e117bbe9ab2c1bb0f5923e58e029bab59db25cb0 |
| packages/core/src/toolkit/packs/shfmt.notices.json | add_moved_file | absent |
| packages/core/src/backend-toolkit/packs/squawk.ts | delete_after_move | fe59f063520d0a445eba6f4dcc5f300159a70c6c |
| packages/core/src/toolkit/packs/squawk.ts | add_moved_file | absent |
| packages/core/src/backend-toolkit/packs/staticcheck.ts | delete_after_move | b68aa3e26e16f37182fe33bda3294c75903a2201 |
| packages/core/src/toolkit/packs/staticcheck.ts | add_moved_file | absent |
| packages/core/src/backend-toolkit/packs/syft.ts | delete_after_move | 194defbbf60997d807f50dc71aa490bc2817904c |
| packages/core/src/toolkit/packs/syft.ts | add_moved_file | absent |
| packages/core/src/backend-toolkit/packs/tsgolint.ts | delete_after_move | 2af048cb6299aa385ffa1d8fed073b3c030cb84b |
| packages/core/src/toolkit/packs/tsgolint.ts | add_moved_file | absent |
| packages/core/src/backend-toolkit/packs/zizmor.ts | delete_after_move | fbab978ab36df547adf2171ef33891ce9802f795 |
| packages/core/src/toolkit/packs/zizmor.ts | add_moved_file | absent |
| packages/core/src/toolkit/manifest.ts | add_generic_types | absent |
| packages/core/src/review-toolkit/cargo-audit-facts.ts | modify | 126ef3d2a7a6eee669c9970c925f2794b63d8c3c |
| packages/core/src/review-toolkit/go-pinned.ts | modify | 015608d3e6e22d577844f96bb1d76a07f55457d5 |
| packages/core/src/review-toolkit/kubeconform-prepare.ts | modify | e73924ca3dfe49c16c1d3f670ba2b0f3b5584df8 |
| packages/core/src/review-toolkit/kyverno-prepare.ts | modify | 0739e3c7bf2adf89922b0c4a08d41b63a91380a7 |
| packages/core/src/review-toolkit/local-tools.ts | modify | 523535dd31ec17b69e26a96ea7c8fe28293fbe94 |
| packages/core/src/review-toolkit/manifest.ts | modify | 2ad9691095ecf7f5e2a708df4b337ebf601fc30f |
| packages/core/src/review-toolkit/osv.ts | modify | 63dc759907588678a1f64d47a434aa94c010fb44 |
| packages/core/src/review-toolkit/packs/actionlint.ts | modify | a8cbeae16f1a785a9b655fcf91ddc6f1e0e73b0c |
| packages/core/src/review-toolkit/packs/ast-grep.ts | modify | acb4d7d2a79e81659f014c37c1b79f2c717d9a4b |
| packages/core/src/review-toolkit/packs/gitleaks.ts | modify | a944dc7b48047b9b899f047e539bc7270c5368df |
| packages/core/src/review-toolkit/packs/jscpd.ts | modify | 9414869f61fec756d6946f262cb8175eb95312cb |
| packages/core/src/review-toolkit/packs/oxlint-result.ts | modify | a161f23e909d6b49bea6c99285469882d8c16598 |
| packages/core/src/review-toolkit/packs/oxlint.ts | modify | 97de54fdc5f3d6df961a82833e085cf67a513ef2 |
| packages/core/src/review-toolkit/packs/ruff.ts | modify | af0056a4c1b8b73e128ba55155018d7553026be5 |
| packages/core/src/review-toolkit/packs/squawk.ts | modify | b92bf30e8d190e14ec4eacd66c229d7d65e69c6f |
| packages/core/src/review-toolkit/packs/zizmor-result.ts | modify | a253a2bab354a747599112a264558ebcb6077d48 |
| packages/core/src/review-toolkit/packs/zizmor.ts | modify | db82938d198d4f4dec435508438cd86c7e128638 |
| packages/core/src/review-toolkit/syft.ts | modify | 0277bafb90d6d1eb57e8f58045137f1052e9db58 |
| packages/core/src/review-toolkit/type-aware.ts | modify | e17b8c13fc16638b7b59b38946ecbedacf195693 |
| packages/core/src/review/catalog/actionlint.ts | modify | e1f927c34568644de62a49134fb8774053a6ed36 |
| packages/core/src/review/catalog/cargo-audit.ts | modify | 5661171101ebcffcb904302fb26950762ef3091d |
| packages/core/src/review/catalog/entries.ts | modify | b1f2369e53c4004cb91a7526eea26cc9f206b42b |
| packages/core/src/review/catalog/gosec.ts | modify | 5b1d44c301f0a4dbace9ee41d6f8501468c4395b |
| packages/core/src/review/catalog/jscpd.ts | modify | 9056deb7f37a738f9f81b7fc77bc4cc3a19601f9 |
| packages/core/src/review/catalog/local-checks.ts | modify | 5cb0d305436b58f43c2467d1d4b7093dbb709a42 |
| packages/core/src/review/catalog/osv.ts | modify | ab62b3790a94f09f06ded4721711faf89d191d5e |
| packages/core/src/review/catalog/oxlint.ts | modify | c4374d60814ed292b6f6f1b57f6e461175b0b6c0 |
| packages/core/src/review/catalog/phase3.ts | modify | acb36890d97b7d24d96e5d5b9b9d2d17c9a0f747 |
| packages/core/src/review/catalog/phase4.ts | modify | b7099f76e54b7b647212cc4eae1ad25bc4d8b694 |
| packages/core/src/review/catalog/ruff.ts | modify | ba799040d2764949bbe66932b35a63172e8093bc |
| packages/core/src/review/catalog/staticcheck.ts | modify | 6a294248cb38888d9323169237cadb35b6c50f0a |
| packages/core/src/review/catalog/syft.ts | modify | 862b3f5e30db80d81a804e0ddd50c6107592ab51 |
| packages/core/src/review/catalog/type-aware.ts | modify | e4aa8c975cfbb2f3e64a6ae0dd44555d4a5390a0 |
| packages/core/src/review/catalog/zizmor.ts | modify | 1ebf164263ec865785a05aff50524dc7da076074 |
| packages/core/test/review-toolkit/actionlint-pin.test.ts | modify | fe2ab87ef68602a5f453a208f0bac0527980bca8 |
| packages/core/test/review-toolkit/cargo-audit-catalog.test.ts | modify | fa2e3e302aa724deb189d863a136f74b9ce1cd64 |
| packages/core/test/review-toolkit/cargo-audit-conformance.test.ts | modify | cb2d1279cb7f25d959d7069c43fbdcf0dbfab1e9 |
| packages/core/test/review-toolkit/cargo-audit-runtime.test.ts | modify | 81e0d58198b55f369dd6dc4949dd6fff0f1684f3 |
| packages/core/test/review-toolkit/jscpd-conformance.test.ts | modify | 54e8abe9473b71ad46c264d8b5c2086b31a97c1d |
| packages/core/test/review-toolkit/kubeconform-artifacts.test.ts | modify | 4257c9f6f5c1781d304256edbdaad0b8a60fed3e |
| packages/core/test/review-toolkit/local-tools.test.ts | modify | d9d073f32960b170e0a79c441d4b59acd417f3cb |
| packages/core/test/review-toolkit/lucy-c03-native.test.ts | modify | 09b2fe3e2fccfe56204bad99a2c6a50d6e672319 |
| packages/core/test/review-toolkit/native-informational-acceptance.test.ts | modify | 3c032f223a32952d577636e26a1789bed1903100 |
| packages/core/test/review-toolkit/native-input-linux-conformance.test.ts | modify | f63d30a720bb3a018d457053f3d58da01cd24c7c |
| packages/core/test/review-toolkit/native-pack-adapters.test.ts | modify | cffa80fdf3b3bf0bbf490be002c37d367ca7409f |
| packages/core/test/review-toolkit/oxlint-linux-conformance.test.ts | modify | c4b5399941ef4f62ac09584519f51ff0c33cfa79 |
| packages/core/test/review-toolkit/oxlint-pin.test.ts | modify | 3767b7adbe9f63e556d267494244ef81da6fb98f |
| packages/core/test/review-toolkit/rustsec-native-refresh.test.ts | modify | 7b1d0243ab845730a2fb50fa7b11e5bc6b537610 |
| packages/core/test/review-toolkit/squawk.test.ts | modify | 2adcc9810c7eda51c47199ec3b2645165805fa2e |
| packages/core/test/review-toolkit/tsgolint-pin.test.ts | modify | 5e8a423b912b09aa87ad7bf6b888c675fe091aa5 |
| packages/core/test/review-toolkit/zizmor-linux-conformance.test.ts | modify | 679130f7035dd1fdf00f13b3a5ff4ba018ecb18d |
| packages/core/test/review-toolkit/zizmor-pin.test.ts | modify | 78d252ce850f42711e112117d570fb2ae32319dc |
| packages/core/test/review/catalog.test.ts | modify | 6b173aa4e79e6ee9e02b5b943854012731a49c47 |
| packages/core/test/review/local-check-routing.test.ts | modify | c5f5ca4ce5b078ba83cd1025de5ff41410fd65af |
| packages/core/test/review/phase3-acceptance.test.ts | modify | b6e709a2c61afb291fee64cd09f24a4e8b96c730 |
| packages/core/test/review/ruff-catalog.test.ts | modify | c478f279713490390b943be94831a4d8dd9fb9c0 |
| packages/core/test/review/squawk-catalog.test.ts | modify | d70723ea129a0c0b1d8b7a2e9d4518174a4a5603 |
| packages/core/src/backend-toolkit/manifest.ts | modify | c66f148dbd479224344492c766b42c28eb600708 |
| packages/core/src/backend-toolkit/packs/index.ts | modify | 84c4dde6c3c732e62c1f244e7afbbbc7ba0f36f2 |
| packages/core/script/toolkit-pack.ts | modify | c77e95e4fa8228bea806a29f66ed4d28c6abeac3 |
| packages/core/test/backend-toolkit-packs.test.ts | modify | 360bf087226ae3c097917c477da1af1e91c5a388 |
| packages/core/src/backend-toolkit/README.md | modify | ec41a3c5433021c370a750835c01260b2667db01 |
| .orchestra/skills/lucy-maintenance/SKILL.md | modify | d4725a93c9735da8c1db724c88ba04a03f6d03cb |

**Required source review and actual Linux gates.**

1. Re-read frozen MCP input blobs and verify every file transformation and inverse against them.
2. Every one of 19 shared descriptors retains identical runtime body after inverse import rewrites; three notice JSON files byte-identical; all old 22 paths absent and all new 23 paths present.
3. Whole tracked reader inventory including source identity strings and current docs; no physical reader to deleted shared paths. Explicit exact allowlist of 26 active compatibility-ID/expectation occurrences in 23 files, including computed local-check IDs; additional hits require classification, not blanket exemption. Historical refs are separate.
4. TypeScript canonical boundary graph: owner coverage, no cross-package relative edges, no Core-to-product edge, no new exports/dependencies or SCC/regression; shared toolkit already Core capability domain.
5. Linux actual default identity checks: ordered22 Backend keys and the five shared Backend ENGINES objects retain strict identity with their new canonical descriptor modules; direct-reference Review wrappers retain their established identities. Existing Review wrapper spreads/adaptations (including ast-grep, gitleaks and squawk) stay byte-equivalent after import inversions; preserve their targets/artifacts identities and custom fit/shape, do not require wrapper object identity that did not exist before. All17 Backend-exclusive bodies and five runtime bodies remain unchanged.
6. Linux existing Backend pack and family tests plus affected Review catalog/ledger tests; all assertions retained and all catalog ID/expected value bytes unchanged. Runtime catalogDigest, each pack/rule ReviewLedger.generation and representative prior active/demoted/dropped precision histories remain identical across the relocation.
7. Linux isolated generator skills reproduces current entry-skills.gen.ts byte-for-byte; route controls for shared bump and Backend add/bump; no generation or product execution locally.
8. Linux canonical Core typecheck against current staged source; preserve closed EntrySkill rejection (an invalid backend fit skill must fail) and typed pack shape.

Final evidence may be recorded at `docs/architecture/evidence/modularity/toolkit-shared-qualification.json`. Qualification snapshots may add their bounded drivers without changing the frozen product. All product imports, generation, typechecks, tests and gates run only on Linux Actions. This cut alone does not complete 70-D: moving Backend-only ownership into its real product module, composition/default contracts and their lifetime proofs require their own subsequent freeze. Neither ledger zero nor this preparatory move is a claim that all monolith work is complete.

## 2026-12-07 — bounded fixture reconciliation and navigation follow-up

Freeze this follow-up before source authorship. Its parent is `cde90ea05b42b9652ab7b474e4f909bb651fc0a2`,
tree `de17e1d8f2bcadc62af564eb3432c8e486a977c1`, on the isolated modular toolkit working branch. The source
reference for the five adopted fixture files is PR #1924 at
`58c30d9ed4d5f6d292a5a2e66f9ac02c3feb965e`; that branch remains independently owned.
The independent source proposal review has SHA-256
`db3a1060216cdd5c70e5bd3c3b4f7c8be77ace5e3cbac8b895cd69625404ef59`
and records 109 static checks, not runtime qualification.

### Exact write set

Only the following nine source/documentation paths may change after this freeze.
This contract file changes only in the freeze commit.

| Path | Before blob | Authorized after blob or bounded operation |
| --- | --- | --- |
| `packages/core/test/backend-toolkit-hosted.test.ts` | `6c46f1a1df342399afb95c2db68e7e2ad0d14dde` | `8e186c05a7330e0b809eb7e43ce6f734615f0dc0` |
| `packages/core/test/backend-toolkit-source.test.ts` | `7e6d11255bd0c7711b3e50313105229b36e5366f` | `09c29ecc97323e5d7217b2da4f019ba1fb60495d` |
| `packages/core/test/fixture/distribution-bundle.ts` | `a319bf88a51a602836373919d0ed8324263138d7` | `feb63c08e5d27abf53a4341ee007aa7430c0d2cb` |
| `packages/app-shell/e2e/orchestra/chapter-settings.spec.ts` | `7e38f55cfa64bf86156d6a9125e2c05e094df037` | `eaddd884bce46e40e50b7d7e7ac83e436ce2e67b` |
| `native/omni/scripts/artifacts.node-smoke.mjs` | `d742df693d26dace4991388c2b9a5fb66043bdd6` | `81de1cb10c945c8cb10d6233011151a9e20fc03a` |
| `script/module-architecture.json` | `6f476695b6ed14e8cbd8662f433e64cf318543fd` | `84e3431261893c4e0e31a32d607ae2b3b71b473c` |
| `packages/plugin/README.md` | `9ad221cdb96752e2fdcdfd08f13828eb74f599dc` | Complete the explicit seven-entry table with the two already-public V2 Effect subpaths; describe the existing metadata helper; replace the false no-tests claim with the existing package metadata test, Core loader test, typecheck and build ownership. Keep the generated module-contract block exact. |
| `modules/atlas/docs/README.md` | `9de3a1a153cb3b73c8103346fa9932995fa2c96d` | Replace the one handoff date 2026-09-06 with 2026-10-31, as stated by SESSION-STATE.md blob `38f4606614ef398f4fc610ebbdffefa78b5a9ff9`. Preserve its dated-snapshot warning. |
| `docs/architecture/evidence/modularity/cold-human-exercise.md` | absent | Add a concise unexecuted 90-E exercise and blank observation form. A genuinely unfamiliar human starts at the repository README, locates the project-copy owner, adds one minimal public-consumer documentation example in an already-composed Location context, and runs its declared checks on Linux Actions. Do not supply the owner path as a navigation answer, author that consumer example, fabricate a participant, or mark human review complete. |

### Semantics and unchanged contracts

The two Backend fixture changes provide an explicit caller PATH and check the existing
bin-prefix composition in the three affected assertions; all blocked/failure causes remain
exact. Distribution fixture construction copies the two real canonical Script implementations
beside the compatibility facades, using the three reviewed additions only.

The Settings test still requires a real same-origin media response, the exact selected AAC
bytes and digest, playback behavior and persistence. Its production configuration continues
to require the hashed asset URL. The non-hashed development path is accepted only outside
the already-existing production metadata marker; no configuration is changed.

The native smoke fixture canonicalizes its four temporary roots and selects the system tar
only on Darwin. It preserves all controls and deadlines. Linux evidence must not be presented
as Darwin execution.

The architecture change is only the addition of `src/project-copy/strategies.ts` to the existing
canonical source rule that forbids all three old copy facade paths in both type and value
imports. Preserve the SQLite removal, rule order, package registry, boundary ledger and every
other architecture byte. Do not copy the concurrent PR's entire architecture file.

All package manifests, the Linux-generated lock, public exports, application behavior,
native implementation, Turbo inputs, existing compatibility IDs and runtime lifetimes remain
unchanged by this cut. Historical source-bound records remain dated evidence.

### Qualification and stop conditions

Run the four directly affected Core files through the canonical Linux Actions test runner:
the two Backend tests and distribution-bundle execution/boundary consumers. Exercise the
changed Settings file in the actual default development configuration and the actual
production build/serve configuration; retain strict production media matching. Run the
existing `node --test scripts/artifacts.node-smoke.mjs` command with the canonical native
workflow's Linux Node setup, without repeating unrelated native builds.

The combined candidate's full boundary gate must pass. A temporary strategies import through
an old facade must fail R18 in both type and value modes, and restoration must recover clean
bytes. Reuse the required combined Core/App typechecks. Validate the two README edits against
their source manifests, actual tests and dated target. Documentation-only edits do not trigger
another full CI matrix.

The cold human exercise is preparation only. Record the actual source/change SHA, navigation,
assistance, command and Actions URLs, observed results and the human assessment when it happens.
If the human finds a defect, resolve the bounded defect before final candidate freeze and
qualify its affected inputs. Automated or agent review cannot stand in for 90-E.

Stop for any unexpected file, changed baseline, broader assertion, missing actual command,
unresolved source discrepancy or fabricated completion. The final cold Linux and installed
Linux qualifications remain reserved for the completed integrated candidate.

## 70-D-B frozen cut — Backend product ownership and generated compatibility data

**Status:** frozen for bounded source authorship on 2026-12-07. Product postimages,
derived outputs and B runtime qualification are not yet complete.

The source parent is `0ca0b86adbeb55a63b2587c80bb5c57752cef8fa`, tree `d7ef9744f4190011fb3e24df9e16045d71fbbffc`,
with live reconciled base `28158ae2e53ce8533dc802842df97411038d571b`. This parent already preserves
the ten incoming Atlas files exactly, the 70-D-A shared owners, the SQLite removal and
Linux-generated lock, and the separately reviewed fixture/navigation corrections.
The central contract preimage is blob `23a57290ed524804e6e3e65adc28978d734b41e9`,
SHA256 `a9122a348ffaa95c7d37c35e9b22a2e79cf680a52f78020c101c6b628d3e9617`.

### Normative companion and independent review

The complete closed scope, source pins, inverse map, data partition, serializer, provenance,
API and qualification conditions are the byte-exact
[Toolkit product contract](evidence/modularity/toolkit-product-contract.json).
It was reviewed at proposal commit `0e93a454313ed33d89ed390d1eb6eea100a3b43f`,
blob `f78d6e3ce656789357088a890fba7de1264db660`,
SHA256 `ae33ff456d00610709dc86aec5e044523fe53f4eefed1c94b58982d0513f7e7a`
(362235 UTF-8 bytes). This amendment ratifies that exact design before any product
authorship. The companion's DRAFT status and delivery text describe its earlier proposal
commit; they do not mark B source or runtime complete. The source authority is this
central freeze together with the companion's bounded requirements.

Independent review approved the design for this freeze after 948 static checks, including
222 fresh MCP source bodies (3355380 bytes): the 119 existing writer preimages and
103 additional source/control/test paths. The full review receipt has SHA256
`a2a92198b63f09c88c324c09b10890c865a825e7f3e2e7b95dd4bd9335c81b42`;
its compact receipt has SHA256
`c29e467ce24a142b9b8f8d5daea40ca16301457e1cd16a97da8d27856f5d0438`.
Root also revalidated 135 writer/control pins and all 105 proposed additions against
the current parent through nonrecursive Git trees, and matched the before-pin digest
`c300f6aad1d83f279ae0c7add3099fae71e1329d4c7c1b8a58bc709f3362781a`.

One editorial count in the immutable companion needs this explicit interpretation:
`currentParentDelta.readOnlyUniquePaths = 94` denotes the selected union of controls
and preservation records. Five of those records also belong to the writer set; 89 are
strictly outside it. The complete additional union, including governing sources and
retained tests, is 103 paths outside the 119 writer preimages. No source pin is missing,
and neither union overlaps the ten incoming Atlas changes. Do not treat 94 as a count
of strictly read-only paths.

### Closed writer set and phase partition

The companion enumerates exactly **224 unique product/central paths**: 91 deletions,
105 additions, 25 modifications and three regenerations, with 90 explicit renames.
Of its 218 authored paths, this central file is handled by the freeze itself.
Consequently, the next source-authoring phase has **217 paths**, followed by the
**six Actions-generated outputs** listed below. The author must preserve this newly
frozen central document, rather than overwrite it using its old preimage.

Publishing the byte-exact companion alongside this freeze is the contract carrier,
separate from the 224-path product/central set. Temporary qualification drivers or
canonical requests belong only to separately reviewed qualification children. They
are not permission to expand product writers. Any additional product path, public
export, layer, scope reader, token, generated writer or semantic change requires a
new bounded central decision before authorship.

### Ownership, API and behavior

Create the private product workspace `modules/backend-toolkit`, named
`@orchestra/backend-toolkit`, with no product exports. The module owns the 17 exclusive
packs and their five auxiliary inputs, Java/Python/Rust runtime definitions, the
Cassandra authorial constants, the ordered source catalogs and the two existing
producers. Move the complete Backend skill root: 61 exact files, including 60 SKILL.md
files and the 4267-byte continuity asset, totaling 197464 bytes. Preserve every relative
skill key, byte and mode. A single physical root replaces the old Backend root; use
no symlink or overlay.

The existing Core engine, facade, Reference objects, errors, Root, acquisition,
diagnostics, environment handling, caller override precedence and lifetimes remain.
Core alone must still receive all 22 engines, five runtimes and seven entry skills,
in the same order. The five shared pack objects and shared Node/Go runtime objects
are imported by reference from their canonical Core owners. Do not add a second
engine, an empty/partial default, a new provider layer, unmanaged execution fallback
or a Core runtime/type/dev dependency on the product.

Preserve all 545 existing Core export key/value pairs. Add exactly these eight entries,
with no wildcard and no private pinned-artifact export:

| New Core export | Target |
| --- | --- |
| `./toolkit/manifest` | `./src/toolkit/manifest.ts` |
| `./toolkit/packs/actionlint` | `./src/toolkit/packs/actionlint.ts` |
| `./toolkit/packs/ast-grep` | `./src/toolkit/packs/ast-grep.ts` |
| `./toolkit/packs/gitleaks` | `./src/toolkit/packs/gitleaks.ts` |
| `./toolkit/packs/kubeconform` | `./src/toolkit/packs/kubeconform.ts` |
| `./toolkit/packs/squawk` | `./src/toolkit/packs/squawk.ts` |
| `./toolkit/runtimes/node` | `./src/toolkit/runtimes/node.ts` |
| `./toolkit/runtimes/go` | `./src/toolkit/runtimes/go.ts` |

The product-private Artifact type derives from public Toolkit NativeEngine targets.
Preserve the closed EngineId and EntrySkill unions, the current public Runtime types,
namespaces and exported values. The existing Core project-version API reads the
openapi-generator entry from the same generated ENGINES object.

The seat resolver changes only Backend's physical root. Preserve other seats' generic
specialists lookup, source/installed extraction, cache lifetime, grants and containment.
The Backend packaged subtree and digest must be byte-identical. The all-seat aggregate
also contains the separately authorized Maestro team-guide path edit, so aggregate
byte identity is not claimed.

### Sole generated projection and actual input provenance

Only Linux GitHub Actions may execute generators, product code, tests, builds or
typechecks. The six derived files are:

| Derived file | Actual producer |
| --- | --- |
| `packages/core/generated/backend-toolkit/defaults.ts` | modules/backend-toolkit/script/generate.ts |
| `packages/core/generated/backend-toolkit/compatibility.ts` | modules/backend-toolkit/script/generate.ts |
| `packages/core/generated/backend-toolkit/provenance.json` | modules/backend-toolkit/script/generate.ts |
| `packages/core/src/backend-toolkit/entry-skills.gen.ts` | modules/backend-toolkit/script/generate.ts |
| `docs/architecture/skills.md` | script/skill-inventory.ts |
| `bun.lock` | Pinned Bun in GitHub Actions on Linux |

The new workspace lock must be generated with the pinned Bun and reviewed against the
already integrated SQLite lock; preserve unrelated resolutions. Its actual approved
bytes become the projection input. Do not hand-author generated defaults, compatibility
data, provenance or the compatibility tuple.

The projection serializes only the 17 exclusive packs and three exclusive runtimes.
Shared values remain imports. Serialization inspects own descriptors without invoking
accessors, preserves insertion order, emits JSON-quoted computed property names and
rejects the ambiguous/unsupported values listed in the companion. Keep the exact seven
literal entry-skill tuple and 22 literal engine keys; do not widen them into string
unions to pass checks. The producer's permanent rules must allow a future valid add
instead of imposing frozen qualification cardinalities on future source.

Compute hashes over actual input bytes, including the Kubeconform notice data and
notice-source helper closure. Discover declared source roots independent of Git index
status, reject undeclared value/data dependencies and foreign checkout resolution,
exclude all four projection outputs from the input set, and avoid recursive self-hashes.
Generated bytes contain no current time, absolute checkout path, run identity or hidden
process state. Run/job/source identities belong in separate evidence receipts.

Render twice in fresh Bun processes and bootstrap in an independently installed copy
after removing all four projection outputs. Check mode must refuse stale, missing and
extra outputs without repairing them. Publish only the exact bytes returned by the
reviewed Linux generation, then run check mode and frozen install on the complete
published candidate.

### Required qualification and refusal conditions

All eleven B stages in the companion remain required: independent postimage/inverse-map
review; lock generation; rendering; determinism/bootstrap; data/API/type identity;
the 23 retained consumer suites plus new producer tests; real producer controls;
source/installed skills identity; canonical boundary and graph checks; input footprint
sensitivity; and verification of the exact complete published candidate.

Retain the existing test locations, assertions, deadlines and canonical runner behavior.
The real temporary add must create a 23rd catalog entry while preserving the original
22-key prefix. Shared/exclusive bump controls must reach their actual owners, and
source-changing producer commands must use a fresh read of changed data. The earlier
claimed A add defect was retracted after checking the actual post-A producer; no
unrelated insertion hardening is part of this cut.

Compare old and generated Cassandra data bytes, ordered replacements and exported
values; keep patch algorithms, guards, effects and diagnostics exact. Prove caller
overrides and default behavior in the retained Core, API, CLI, Location and background
contexts. Preserve current Review catalog digests, generations and prior histories.
Use physical and provenance-projected graphs together; generated data must not conceal
a new Core-to-product dependency or cycle.

No skipped or zero-job run counts as executed proof. No retry, assertion/deadline
relaxation, fabricated runtime identity, self-approved protected-path label or local
product execution is authorized. Keep first failures and actual toolchain/command
records. Stop for an unexpected writer, mismatched input, unclassified active reader,
broader API, missing runtime observation or unresolved generated output.

This freeze does not complete 90-C, the real cold-human 90-E exercise, protected-path
review or the reserved final full cold and fresh installed Linux qualifications.
Those gates follow the fully authored, generated and scoped-qualified candidate.

### 70-D-B addendum — complete the live Maestro ownership reader

Before authoring this additional source edit, extend the closed B writer set by exactly
one documentation path: `.orchestra/skills/maestro-ownership/SKILL.md`, preimage blob
`9315bd655b389ed506aacda26d07ba148730c417`, SHA256
`5830f53083b26ff6200467bde32ffb8b41c4531f37d2a42e95c4852e6ee2c3a8` (8100 UTF-8 bytes).
The source parent for this addendum is `3294e0bc3a7336668e3e18292ac75a70bc48c5c5`, tree `26578e9303cc84a1980866150e2c488168a46fd2`.

The active `Seat skill trees` row currently describes every seat with
`modules/specialists/<id>/skills`. Amend only that row to state that Backend uses
`modules/backend-toolkit/skills`, the remaining seats retain
`modules/specialists/<id>/skills`, and the shared tree remains
`modules/specialists/team/skills`. Keep both named embedding/lookup consumers and
all other document bytes unchanged. This closes a live ownership instruction found
while reading the required Maestro maintenance guidance; it is not a historical
reference to preserve as an obsolete current instruction.

The resulting closed scope is **225 product/central paths**: the original companion's
224 plus this one reader. The central freeze is already handled; source authorship is
now **218 paths**, and the **six derived outputs** are unchanged. The companion remains
byte-exact at its reviewed digest. Its original 224-path list is extended only by this
explicit addendum. The source-authoring split is 132 skill/reader paths and 86 remaining
product paths. No original source preimage changes as part of this documentation-only
freeze, and no additional public export, producer, data value, runtime behavior or
qualification lane is introduced.

Review the resulting one-row postimage independently and resolve the new Backend path
against the final module tree. Existing scoped runtime results remain tied to their
actual measured commits; this navigation correction does not authorize another heavy
matrix. The final source candidate and reserved global gates retain their existing
requirements.

## Final Linux workflow identity and integration freeze — 7 December 2026

This bounded amendment authorizes source authorship of exactly two new qualification workflows, both mode `100644`:

- `.github/workflows/modular-final-cold-linux.yml`.
- `.github/workflows/modular-final-installed-linux.yml`.

Both paths are absent from the 48-entry workflow directory at `bee0f6fa6c50f75b9fa2f576d60d1de93d79ae07`, tree `400afd228bda3015fe8f54a603682d0ac2f8b3f9`. The central preimage is blob `210b6d5f7cc5863488e40e317e5d3a358385c41e`, SHA-256 `01212ca0b1c57f632aa0a223ed7c1d6e90a89678fccaa0972e30074a46888f16`. The observed integration base is `dev@28158ae2e53ce8533dc802842df97411038d571b`. This amendment adds no Backend product writer and does not change the frozen 218 post-freeze Backend source writers or six derived outputs.

**Why these files must precede the final candidate.** The canonical installed producer and consumer require the real workflow source identity to equal the checked-out product identity. A child qualification commit containing a new workflow cannot be called an execution of its parent. Both reviewed workflows must therefore be integrated before the final candidate P/tree is fixed. Full cold Linux and fresh installed Linux must measure that same P, with no synthetic runtime identity, environment overwrite or parent-as-child claim.

**Closed triggers and admission.** The cold workflow may receive a push only on branch `qualification-cold-linux`; the installed workflow only on `qualification-installed-linux`. Neither branch is created or moved until all product source, generated outputs, source reviews and scoped qualifications are complete and the lead has durably recorded the final P/tree/base and both reviewed workflow blobs. The lead creates both refs at the identical P through GitHub MCP, without a child commit. Each run requires the expected repository, its exact allowed branch, a non-deletion push with event `after` equal to the real `GITHUB_SHA`, checkout HEAD equal to that SHA, the observed commit tree, and the fixed integration base. Ref or base drift fails admission. The lead independently compares run/head/job/artifact receipts to the previously fixed P/tree. An optional future `workflow_dispatch` path must require explicit expected source and tree and verify both against the real event identity; it is not the pre-merge launch mechanism. GitHub documents that dispatch requires a workflow on the default branch, while push can run a workflow before it is merged: https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows .

**Full cold Linux contract.** Derive the workflow from the current canonical test workflow and planner. Preserve every required Linux job/lane selected by the complete planner, canonical toolchains, preloads, selectors, assertions, deadlines and guards. Disable previous-pass and scope-based exclusion, and force required Turbo test tasks. Dependency/build cache is permitted only with proven inputs; cached test results are not. Include the applicable actual Omni release qualification, npm `pack:true` qualification when that package is delivered, and the CLI, staged CLI and Desktop tree-sitter probes and required receipts from 30-F. The aggregate must reject missing, skipped, failed or foreign-source required results; retain original failures and actual command exits.

**Fresh installed Linux contract.** Call the current canonical producer and installed consumer without modifying their wrappers, identity checks or policies. Cover the declared Linux x64 AppImage, deb and rpm formats in their actual VM environments; preserve packaging, fuses, trust, logs, persistence and zero journey retries. Record the actual source, tree, artifact digests and scope, with a strict aggregate. Clean installation and a same-version close/reopen do not establish cross-version upgrade, downgrade or full recovery. Those remaining 90-B scenarios require their own explicit design, artifacts and execution evidence.

**Boundaries and review.** Helpers and receipts created during execution belong in runner temporary directories. No product source, canonical reusable workflow, lockfile, registry, test policy, retry allowance, approval mechanism or user installation/data is changed by these two additions. Exact workflow bodies require independent review before integration. No heavy final run is authorized before the fully composed candidate is ready. A later dev change must be preserved, reviewed and incorporated before a new final identity is fixed. Protected-path review and the real unfamiliar-human 90-E exercise remain distinct requirements.


## 90-C bounded Backend research navigation freeze — 7 December 2026

This amendment authorizes exactly one documentation writer after this freeze:
`docs/specs/backend-specialist/research/README.md`, mode `100644`.
The source parent is `10c9f22a1837c43ab1d931201a3bb770454862fa`, tree
`0178c13c90df7726560b0d7136c6cf5080acd7d8`, with the incoming `dev@4910c1dc029c111edc6bfd91c2c490cef9d4ed74`
changes preserved. The 218 reviewed Backend Toolkit source writers are integrated;
their six derived outputs and Linux scoped qualifications remain pending. This
amendment changes no product writer, generated output, runtime policy or test lane.

The README preimage is Git blob `ca1917ccdcf41fcf901db9a1375d7e2c228c86d1`,
SHA-256 `b810d3212723dec991664ace4209c153a163c7e98b95f48f1941d8831f6e832c`,
36047 UTF-8 bytes. Its numbered research index currently ends at R64, although
the three following reports already exist and are referenced by current charter
work. Insert exactly these three rows immediately after the unique R64 index row:

| R65 | System-prompt practice for an implementation specialist | [65-system-prompt-practice.md](65-system-prompt-practice.md) |
| R66 | Persona evidence and specialist identity design | [66-persona-evidence.md](66-persona-evidence.md) |
| R67 | Runtime composition and charter requirements | [67-backend-prompt-requirements.md](67-backend-prompt-requirements.md) |

Preserve every existing README byte, including the blank line after the index.
The three linked files are inputs only and must remain unchanged:

| Input in the same directory | Git blob | SHA-256 | UTF-8 bytes |
| --- | --- | --- | ---: |
| `65-system-prompt-practice.md` | `f3a5acb638f28fcee7967e9131962264e6b39686` | `13f942c7d64b9282ee2571a388749b5a4ec61641809b022c11be10b7405b0276` | 32774 |
| `66-persona-evidence.md` | `6e3febc7d02bf072d33ca065fa1dd8ae37832909` | `e759e182ed8382212f6ed98e8d8f7b56dc6ee19e821e4919cd147457e2514148` | 33766 |
| `67-backend-prompt-requirements.md` | `97fcf264830aa8564a904166795b577279a6a18c` | `8c484efd9298d04a65ec439d8d0ae63e2fd71cea95f37c6f5f31edff0edb307e` | 32842 |

Independent review must verify the exact three-line insertion, the unique
insertion point, preserved remainder and mode, and that all three relative links
resolve to those existing inputs. This navigation correction warrants no product
test or heavy matrix. It does not convert retained research history into execution
evidence and does not complete the other 90-C history, external recovery,
protected-path review or real unfamiliar-human 90-E requirements. Integrate the
reviewed correction before fixing the candidate for subsequent Linux generation
and qualification.


## Bounded final approval consumption and predecessor data inspection freeze — 7 December 2026

This amendment is frozen before authoring either bounded implementation below.
Its observed product is `0bf8900e2026612cf42c2427d9c3b7b6c0af74a9`, tree
`bcfd22e50597f5a45b85e79867c0a4812cfa08c1`, with the incoming `dev@6fd538bb559c0bbb832065f6e5af94dd8026b09c`
preserved as the second parent. The central preimage is Git blob
`d7ca74ded5bdce7e0ddf738151e13bdea8cc3556`, SHA-256
`5802237cae23904f872bc958027f49b0783d2f3a784469eb939b9a84abb58459`,
432250 UTF-8 bytes. Preserve every preimage byte and append this section only.

### Exact normative companions and independent review

Retain these two historical proposal bodies byte-for-byte in this freeze. Their
observed P/tree/base and draft status describe when they were written. This
amendment ratifies their bounded normative requirements against the refreshed
P/tree/base above; it does not rewrite the historical observations or manufacture
execution evidence.

| Companion under `docs/architecture/evidence/modularity/recovery-2026-12-07/` | Git blob | SHA-256 | UTF-8 bytes |
| --- | --- | --- | ---: |
| `proposal-final-guard-approvals.json` | `fe79605837a1f8f085c605aeff6ec30c969b8644` | `87d337734c01bf3a9522570891693b0320538ceb08562243bdd4f15ed632dd62` | 13928 |
| `proposal-predecessor-artifact-inspection.json` | `15301f5fa54eb30cd6eed6bd9cbcabead4412e7f` | `9f420604671f1e5d62f10ecd498a0a777cbce26d46e8261fce45dd4784f6a878` | 14261 |

Independent normative reviews are the two documents in commit
`95f3754fb78f36916f9e4a74e62b856d6c6594ca`, tree
`7e5504cf9da8384f9e42e6e872be73f668bdffb0`:
guard review blob `a0449f8fb86f58bfdbb7df8e496d178492f7f74b`,
SHA-256 `7e27195ef731047a6dc9ea7443aff733153f8d70a06b97c547f6243bb19d68b5`;
inspection review blob `b75c3b828842d32748ff5d049eb8c1fef7b8496f`,
SHA-256 `8731e61e8c1640f5ceacc150ee86d7898386e64f4ec402e1dda0a4539eb961f2`.
They approve the bounded proposals with explicit refresh and exact-source-review
conditions. Neither is a protected-path approval, an implementation approval or
a runtime pass. Root independently revalidated the eight authority pins, all seven
protected before/after entries, central and AGENTS entries, and live product/base
refs against the refreshed source.

This freeze writes exactly the central append and those two exact companions,
all mode `100644`. It adds no Backend source writer, generated output, API,
public export, dependency, user-data operation or lifecycle qualification.

### Existing approval authority in the final installed instrument

The complete specification in the guard companion is normative. The sole product
writer remains `.github/workflows/modular-final-installed-linux.yml`, whose
already-reviewed preimage is blob `72c198caa0598f485523e48550eb4154242d35e6`,
SHA-256 `f019bb753202b0f3007c1c785e690f4f2e90de7eb0f40cd098b8d7667f86b44a`,
60354 bytes. Permit only its instrument-job read permissions, a temporary reviewed
resolver, complete guard invocation, and strict admission of the guard receipt in
the existing aggregate, plus the incoming-source refresh explicitly bounded below.

Resolve existing approval authority for the actual plan/event/checkout-admitted
P/tree and fixed live dev base. The unique eligible open PR must have that exact
head SHA, that exact dev base SHA, and the actual repository identity on both
sides. Complete bounded associated-PR pagination and an individual PR reread are
mandatory. Current labels, their latest application events, real actor identity
and current write/maintain/admin permission establish grants. Recheck the PR,
labels and application events before return. Missing approval yields no grants.
Malformed, inconsistent, ambiguous, incomplete, redirected or timed-out responses
must never grant authority. Preserve the whole 30-second resolver deadline and
fixed API-origin/repository GET-only transport; never retain credentials or
arbitrary response bodies.

Archive the complete immutable base `script/guards` directory and require its
`--cwd` support. Run that original engine on the real full candidate diff even
when the resolver fails, using an empty grant set on resolution failure. Preserve
separate resolver and engine exits; either failure fails the instrument.
Credentials belong only to the resolver invocation. Grants belong only to the
single engine invocation. No candidate-engine fallback, narrowed rule set,
warning-only mode, arbitrary supplied approvals, approval-environment persistence,
label mutation or automatic approval is permitted. The existing dev-merge approval
helper and official PR guard source/rules remain unchanged.

Use only GitHub-supported job permission keys. Preserve existing contents/actions
reads when adding the required pull-request/issue reads; do not invent a YAML
metadata permission. Retain exact source/tree/base/ref/run/attempt and normalized
PR/label/event/actor/permission observations in the receipt. The strict aggregate
must reject missing, foreign, inconsistent or failed approval/engine evidence.

The scoped Q adds only `.github/workflows/modular-final-approval-check.yml` on
`modular-approval-check`, directly over an admitted P containing the final
resolver. Helpers remain in runner temporary directories. Positive injected
transports exercise only the resolver. They never clear the actual product gate.
The real complete base-engine negative control must retain the actual protected
findings and its failure with no fabricated approvals. Exact helper and wrapper
review must precede the Q ref. The temporary control workflow is not integrated
into product and does not consume a reserved final run.

This is a bounded exception to the earlier final-workflow freeze's prohibition
on changing approval consumption: it consumes the existing reviewer authority
without changing that authority. The concrete final PR still requires an actual
authorized reviewer action. Neither this contract nor an agent review supplies it.

### Incoming canonical-source continuity in both final workflows

Preserve all four incoming dev paths unchanged. Rebind both final workflows to
`6fd538bb559c0bbb832065f6e5af94dd8026b09c` with exact forward/inverse review of
their identity literals and derived helper checksums. In the installed workflow,
update the original journey control pin from
`77cef4e1f294d7297967c84cad1ecc8ce57a4c55` to
`ae3889858f5e8e89e4dd3193415890f956a0e72a` for
`apps/desktop/test/atlas-delivery/journey.ts`, and add its actual imported
`apps/desktop/test/atlas-delivery/map-reading.ts`, blob
`162ea20dc17bf70fb0f3dce1a7b76acc35083e3e`, to the exact read pins.
The original 21 controls therefore become 22; all other control pins remain
unchanged unless a separately reviewed legitimate source change requires rebinding.
Retain the new public Fit/pointer interactions, initial-map observations, original
assertions and original output artifacts. No force-click, camera injection,
journey retry, deadline relaxation or changed installed consumer is authorized.

None of the four incoming paths intersects the cold workflow's 46 direct control
pins. Its unchanged canonical scanner discovers the two new
`@production-channel` cases, while its unchanged default non-production
Playwright selection excludes them. The full cold qualification must preserve
that canonical selection and must not claim those two cases as executed.
Exact refresh review is required; these source-continuity findings are not new
runtime evidence. A later dev change again requires preservation and review.

### Read-only admission of original predecessor artifacts

The inspection companion is normative for exactly one temporary qualification
writer: `.github/workflows/modular-predecessor-inspect.yml`, mode `100644`,
on `modular-predecessor-inspect`, with a single parent P and exactly that
one-file Q delta. Bind real event/ref/HEAD, P/tree/base and this freeze ancestry.
This workflow is not a product integration and may run before final P is fixed.

Use Ubuntu Linux Actions, Node 24.15.0 and independently reviewed system readers
to acquire and inspect the twelve exact public assets in the companion. Require
original annotated tags, source, release IDs, asset IDs, names, byte lengths and
SHA-256 digests, then validate the actual checksum, VALIDATION and model bodies
against the predecessor schemas. The original schema sources are
`release-artifact-identity.ts@3131f5cb0534bf807a3c6f39729c1a2d93408a85`
and `models-snapshot.ts@b5dfa6f5320c1db24d07b21273fcb33c677bae3a`.
The original promotion workflow is blob
`e43994ff61b174edf217b531ac3fd5eb22e22679`. Desktop's published
SHA256SUMS corresponds to `feed/SHA256SUMS` in VALIDATION. The original
source package version is 1.18.27, while the actual release input is 0.3.9;
verify the actual receipt/selected delivered identities rather than guessing
from the source package. Schema inspection does not authorize calling product
verification functions or claiming all-platform release requalification.

Treat every asset as data. Validate bounded, contained archive membership before
extraction, preserving modes, bytes and original evidence. Do not execute the
CLI, AppImage, package scripts, installer, shared library or extracted app.
Do not ask the AppImage itself to extract or report an offset, mount it, install
a package, build product, run dependency scripts, access user data or change
sandbox policy. Use an independent image/filesystem reader for the original
AppImage launcher and retain only the public bytes/hash and relevant static
argument construction required to assess it. A conclusively sandbox-disabling
launcher is a compatibility blocker. Undecidable static behavior is UNRESOLVED.
Neither can be called safe or used to assume that all four future cells work.

Preserve the 20-minute job, 30-second metadata, 12-minute whole acquisition,
5-minute whole reader, 60-second individual reader budgets and zero retries.
Check whole deadlines before and after commands and verdict. Bound member count,
expanded bytes, output and decoded manifests. Keep first failure authoritative
through mandatory cleanup. Strip authorization before public storage redirects.
Retain actual public identities/measurements and small review evidence; remove
owned temporary gigabyte payloads and reader processes. Preserve the tracked
checkout. No tokens, environment dumps or signed storage URLs are retained.

Transport/data-validation success is separate from compatibility supportability.
The full 90-B proposal at blob `88907ab6fff2981145e833e052be2fa238fe3055`
remains unratified; no old/new pair, lifecycle journey, production build or
four-cell pass is authorized by this inspection. Any different predecessor,
packaging correction or eventual pair ratification requires its own concrete
review and freeze. Exact reader/helper/wrapper review precedes the Q ref.

### Remaining gates

Source implementation and its independent review follow this freeze. Scoped
execution retains its own source/run identity and original failures. All product
source, generated outputs, scoped qualification, cache/Nix checks, history and
recovery work, protected-path review and the actual unfamiliar-human 90-E exercise
remain subject to their existing requirements. Integrate reviewed final workflow
sources before fixing final P/tree. Neither this amendment nor the inspection
authorizes launching the reserved full cold and fresh installed runs early.

## 90-C bounded specialist navigation freeze — 7 December 2026

This amendment freezes exactly two navigation writers before source authorship.
The source parent is `35797b320201efbb64230f08e948b61a736e0a21`, tree
`1400fb724b1fe0917e9b8cfa3058a1f9273cd6c3`, with incoming
`dev@7a75643cb3ff364ba846c73a0eff9ffd9237243b` preserved. The exact preimages,
three replacement strings and four unchanged supporting source identities are
recorded in [the specialist navigation companion](evidence/modularity/recovery-2026-12-07/proposal-specialist-navigation.json).
The lead independently read both complete navigation files, both native seat
definitions and both existing skill roots, and verified all six paths at this parent.

- In `modules/specialists/archie/README.md`, name the already-declared `archie-hook`
  beside the other three roots, and change the root count from three to four.
- In `.orchestra/skills/seat-skill-tree-maintenance/SKILL.md`, list `lucy-audit`
  as an existing Lucy root and remove only the obsolete phase-three prediction.
  Preserve the following session-scope and prompt guidance exactly.

Both files remain mode `100644`. Each old literal must occur once; the three
replacements must be the whole source delta. Require exact inverse reconstruction
of both original byte streams and independent review of the postimages. Every
other byte, skill payload, seat definition, runtime permission, generated output,
lock and test policy remains unchanged. This navigation correction requires no
new product test or heavy matrix. It does not close the remaining history census,
external recovery, protected-path review, real human exercise or final Linux gates.
Preserve each prior runtime receipt at its actual source identity. Keep this
source amendment isolated until the current operational publication checks finish.

## 90-C bounded Atlas preview recovery navigation freeze — 7 December 2026

Freeze one documentation writer, `specs/atlas-ui/mock/README.md`, from blob
`d9e1c78058494d400302e472cc6b79caa2f68a55` before authorship. The exact unique
anchor and 467-byte insertion are in [the Atlas preview companion](evidence/modularity/recovery-2026-12-07/proposal-atlas-preview-navigation.json).
The insertion explains that the historical continuity input was removed, links
the existing recovery index and guide, and names the extractor's existing first
argument for a recovered input directory. Preserve every other byte and mode.
The coordinator read the complete README, producer and recovery guide, checked
the archive index and rebound all four paths in this parent. No producer, captured
dataset, recovery index or product logic changes. Do not claim a new external
restore or present availability of the owner's retention directory. Require
independent freeze and postimage review and whole-byte inverse reconstruction;
this documentation correction requires no new product test.

## Bounded preload-cache materialization correction freeze — 7 December 2026

The previously reviewed cache template at blob
`63c64f7263ec811121b30c2636683a8141cea1f1` has one 30,551-character run value,
above the accepted 21,000-character per-step limit. Before authoring the wrapper
correction, freeze the sole writer `.github/workflows/modular-preload-cache-proof.yml`
and the exact scope in [the cache materialization companion](evidence/modularity/recovery-2026-12-07/proposal-cache-materialization.json).
Split only that materialization into three sequential steps: two literal pieces
of the same driver and the unchanged config plus byte/hash validator. Preserve
all helper/config bytes, every other run and workflow value, default failure
propagation and the original final materialize step id. Every run must remain
below 17,000 characters, including after final binding. The existing canonical
setup already requests Node 24.15.0; preserve it and all assertions, budgets,
restoration gates and private-control handling. Reconstruct the old complete
materializer and independently review exact payload hashes before admitting it.

This freeze is based on specialist-navigation candidate
`ef2470a347dea207ef2ce44b966573d8595435c1`, tree
`dbced0850ca83f045d3c46da737afb8fcbdc9bde`. The parent navigation changes have
independent postimage approval. Neither bounded correction creates a runtime ref,
executes code, grants protected-path approval, ratifies 90-B or supplies the real
90-E human exercise. Revalidate final source identities before scoped execution;
full cold and fresh installed runs remain behind their existing gates.


## Recovery — bounded Backend ownership navigation and canonical README production (2026-12-07)

The reviewed composed source `d3e187fdefdd672e3830d716161f477359ccde34` still carries a stale future-move target for the Core Backend domain. Freeze only the literal `target` field at `/packages/core/domains/backend-toolkit/target` in `script/module-architecture.json`: replace `packs move to modules/backend-toolkit after the 70-C' cut` with `Core engine and compatibility facade; Backend product source at modules/backend-toolkit`. No other registry field or byte changes. The current Backend domain README and actual owner metadata already describe that split.

The normative companion `docs/architecture/evidence/modularity/recovery-2026-12-07/freeze-backend-current-ownership-navigation.json` binds the 45 current input entries, 34 workspace aliases, the exact preimages, commit ancestry, execution budgets, evidence and cleanup boundaries. The source correction is a single-path child of this documentary freeze after independent review. Its complete inverse recovers blob `a707e592acb1f951d54e8379c05bfecd874d1c6a`.

The Core README is generated only by the existing `bun run script/module-readme.ts core --write`, then checked with `--check`, on Linux GitHub Actions. Each command has 90 seconds, zero retries; the controller's 360-second absolute bound includes restoration and evidence, within a 15-minute job. The actual producer output must change only the one Backend domain row and invert to complete README blob `301d2caf3a923adab6e2e721da0fcedcfbf3e6c0`. No manual or V8 rendering is authorized.

The temporary workflow is the sole added path in a transport child of the reviewed source correction, on `modular-backend-navigation`. Source and complete controller/wrapper must be independently reviewed before root creates any ref. Bind actual source/tree/run/attempt/job identities and all frozen inputs; use the unchanged canonical frozen-lock Bun setup with Node 24.15.0. Capture bounded public evidence, restore the original checkout and Git metadata, and verify cleanup in an independent process. Only the reviewed exact generated README bytes may later enter source composition. This scope does not run or claim heavy final qualification, actual guard approval, cold-human completion, predecessor lifecycle qualification or external recovery.


## Recovery reconciliation: preserve incoming Atlas states and existing recurring coverage

This documentary amendment freezes `docs/architecture/evidence/modularity/recovery-2026-12-07/freeze-incoming-atlas-reconciliation.json` (Git blob `39ba02971f6d2bc6453a400a0cbcf876da0987f1`, 38610 bytes, SHA-256 `664156060633a62dd912c0af80e596188e28bf546bf31317384041b7342945cf`) before any new source authorship. The actual freeze has sole parent prepared source `a578c8fa11d9d2ad105518c962df1dccfe435f87`, tree `686a33da9ca7c1da252b46db35457b5cb8e53e9f`. Every byte of the 450640-byte central prefix remains unchanged. The incoming source is the exact three-commit `dev` head `e398019da44f20c3ddf8c52b1eed4005244013c1`, tree `b4410637248dbafaf7d670f48011effb56302fa1`, compared with common base `7a75643cb3ff364ba846c73a0eff9ffd9237243b`; these are historical identity bindings, not a claim that live dev cannot move.

The companion enumerates exactly twenty source writers. Seventeen disjoint incoming paths retain their exact incoming blobs and modes. The only source overlap, `packages/app-shell/e2e/orchestra/chapter-atlas.spec.ts`, keeps its entire current 24556-byte prefix and all nine A26 scenarios unchanged, then adds the two incoming Genesis reader-state cases through the current shared fixture. The narrowly extended `chapter-atlas.fixture.ts` accepts the exact closed 404/503 status/body cases, preserves all existing responses and race behavior, and records them through the same observed request/response and teardown path. The incoming UI assertions and messages remain intact; obsolete inline setup is not restored.

The twentieth writer is `.github/workflows/modular-final-cold-linux.yml`. Its exact Atlas identity-set gate must grow from the existing nine titles to those nine plus the two incoming titles. The same expected outcome and one-attempt checks remain mandatory for all eleven. Only the two title additions, the two matching count descriptions, the complete helper digest and the two existing spec/fixture source-pin values may change. The existing helper split remains, every run literal stays below21000 UTF-8 bytes, and all other run bodies, jobs, matrices, permissions, timeouts and failure gates remain unchanged. No stronger source requirement is converted into a subset assertion or an accepted skip.

After independent verification of this concrete two-document freeze, the author may create a bare source child of the actual freeze with exactly those twenty writers. Complete postimages and whole inverses of the two test sources, cold helper/workflow and source tree must be reviewed before any working-source ref moves. The lock remains exactly `b334a7d94326f1b4308fd42d1ddf7f80b1a75aa9`. The actual incoming ancestry is retained at final composition, with fresh live-dev and dependency admission. Backend generated README and other approved source changes stay independently bound.

This source freeze authorizes no host execution, heavy qualification, canonical CI request ref, diagnostic run, new native control, retry, timeout expansion, deletion or external restore. The eleven chapter scenarios require actual Linux Actions evidence on the reconciled source. The independent production selection remains exactly seven cases and must bind its changed visual source after final composition. Existing operational failures, full90-B, protected-path human approval, final-source Nix qualification and the unfamiliar-human exercise remain separate unresolved gates. No global success is inferred from this reconciliation.

## Frangonildo: preserve incoming Genesis project selection

The actual incoming dev commit is `41719f974faa72531e08caffb08496f024b1f189`,
tree `877fd0340840bfa0f15a70f69613eebe0a161367`, with sole parent
`e398019da44f20c3ddf8c52b1eed4005244013c1`. Its complete delta is two
paths. Preserve this incoming work alongside the already reviewed Atlas
reconciliation; do not replace its fixture, eleven-case gate or earlier
source changes. Final composition must retain the actual incoming commit
as an ancestor; copying its blobs alone does not establish that ancestry.

The normative companion is
`docs/architecture/evidence/modularity/recovery-2026-12-07/freeze-incoming-genesis-project-selection.json`,
mode `100644`, blob `5444b0e88af563776489b6853ec875b10a8744ec`, 16665 UTF-8 bytes,
SHA-256 `dfc543201f3c1cfc76430d99b31c9446a32adf8254abdb1c540eddf0ee6e91f2`.
The companion binds both complete old/new source identities, the four
focused incoming tests, actual tree associations and the whole source
inverse. It authorizes preservation of these exact existing incoming
bytes, with no additional source edit.

Let F be the actual documentary freeze whose sole parent is prepared
Atlas source `707e498e46fd05ee446c11a8263e795814fe73b3`, tree
`b1b2c8070cf7b39a28a32172ec2a1ea9e4d48c18`. F changes exactly this
central file by append and adds the exact companion above, both `100644`.
Preserve all 454,200 bytes of central preimage blob
`515e9d847f3f1bdb86da1d102be3dda4085aaf78`, SHA-256
`9059f166fa0c3250fad781e0f847ade2d267d2d4f4277b36745492bf0e288eff`.
Prove companion absence and complete F-to-parent tree recovery. Review
the actual F/tree independently before making the source carrier.

The subsequent source carrier has exactly F as its sole parent and
exactly these two changed paths, both `100644`: replace
`packages/core/src/atlas-genesis.ts` blob
`e24f48e0d43011b29f68bde27ed2cbad4cacbc5e` with incoming blob
`3db5ffa1b52aecf1f3f3cd53efe1a9acb077cc29`, and add
`packages/core/test/atlas-genesis-configuration.test.ts` as incoming blob
`2a1f4a55d07a857119581fc277aae705903219fc`. The test is absent in F.
Verify complete postimages, modes, actual ancestry and a full tree
inverse back to F. Independent source review precedes final composition.

The incoming resolver keeps legacy single-project configuration and
adds the versioned registry of at most 64 entries, selects by real
project path and rejects duplicate selection. The complete readable
configuration is validated before selection; preserve this exact
incoming ordering. The governed generation-read command, executable
checks, request/knowledge validation, five-minute process limit and
output caps stay unchanged. The four incoming test bodies are source
evidence until their exact composed source is actually qualified.

This scope adds no workflow, dependency, lock change, new control,
runtime claim, source repair or protected-path approval. All execution
remains on Linux GitHub Actions. Recheck dev before integration, retain
other approved amendments/companions, and recompute the current-source
inventory, final pins/base, cache/Nix witnesses and protected-path set.
The reserved final cold/fresh runs and the actual unfamiliar-human 90-E
exercise keep their existing prerequisites. Final product identity is
not fixed by this documentary or source carrier.


## Recovery navigation: three current Omni skill locators

Before source editing, this amendment freezes `docs/architecture/evidence/modularity/recovery-2026-12-07/freeze-omni-current-locators.json` (Git blob `3e8c97dc7428bcaafc0ed6fea8651415f6d02791`, 4925 bytes, SHA-256 `bfdc8303132e0808e718b1589f1becca304325a567d28fa1333d8a1f04d6fda4`). The freeze has sole parent prepared source `a578c8fa11d9d2ad105518c962df1dccfe435f87`, tree `686a33da9ca7c1da252b46db35457b5cb8e53e9f`, and preserves every byte of the existing450640-byte central prefix.

The entire authorized source change is one literal `packages/omni` to `native/omni` replacement in each of `native/omni/skills/omni-core-change/SKILL.md` (description), `native/omni/skills/omni-gates/SKILL.md` (current working directory), and `native/omni/skills/omni-migrate/references/orchestra.md` (current module location). Each ordinary100644 source has exactly one such current-root locator. The target source tree and absence of the old root are bound to the prepared tree. All other bytes, relative links, commands, skill semantics and historical mirror references remain exact.

The bounded source commit must be a sole child of this actual documentary freeze and change only those three files. Prove their whole byte/hash inverses and the exact whole-tree inverse, then obtain independent postimage review before final composition or moving the held working ref. This is project documentation maintenance, with no personal skill installation, helper execution, product behavior change, native control, assertion, test timeout or workflow amendment. Any runtime claim remains dependent on actual unchanged canonical Linux qualification; local host execution and a global completion claim are not authorized by this amendment.

### Debian outer AR interpretation and predecessor inspection — frozen correction scope (2026-12-07)

This decision adopts the exact documentary scope `docs/architecture/evidence/modularity/recovery-2026-12-07/proposal-debian-ar-format-correction.json`, Git blob `4041c9e403deb4d909f42a8464b83055ccc71413`, 22739 UTF-8 bytes, SHA-256 `b14b3f9a62cfd9f93f96ca2c7852796461be03370b576f1fadf78233e5f9cd28`. The complete companion is normative for all permitted source regions, framing/type checks, topology, schemas, limits, inverses and review gates. No executable implementation is included. Actual freeze review and retention must precede source authorship.

The baseline is prepared composition `da13ac4657e80ca9a08d1175f00ee639486cfca6`, tree `a8499b6a90a1bb595d5670e29b6906e1c0e90078`, with ordered parents `b9ede585364f331a5dad160b5573205d2096d677`, `2b277dd6974bb320f4c26d6a34a7a35435ed8950`, `41719f974faa72531e08caffb08496f024b1f189`. The real current dev `41719f974faa72531e08caffb08496f024b1f189` is an actual parent. Composition root review `924da943dc23e4c4e4411607536515af78b257b1` and independent review `bdb1e66eb038f522a2c6c12b20c63752bdb753ac` were retained in evidence commit `b43c29a47d906a987bf96e246f1204b7815570ad`; the latter has 28 passing checks and no findings. This baseline preserves the approved Atlas, Genesis and Omni sources. Backend README generation, final inventory, final product qualification and actual human gates remain outstanding.

F_deb has exactly one parent, this composition, and exactly two 100644 documentary writers: preserve all 459324 central bytes (blob `800e1e1a62a9fba42a7b028f3cb9481ea1c04597`, SHA-256 `5b820ba07f80ad70a165bf8f5d4130b877b52f97de6cb9f669f45a7f5e4d0c46`) and append only this decision; add the byte-exact companion above. Verify absence, complete prefix/append and every affected tree inverse. Actual F_deb commit/tree/central/companion identities may enter later CONFIG only after independent freeze approval and retention.

Q_deb will have exactly one parent F_deb and one added 100644 writer, `.github/workflows/modular-predecessor-inspect.yml`. Future branch: `modular-predecessor-format`; existing workflow name `modular-predecessor-inspect`, job `inspect`, push event and ubuntu-24.04 runner. Helpers/config remain authenticated inline payloads under the original temporary layout. No ref or run follows from this decision. Bare Q/source/wrapper/inverse review must precede root's separate decision to launch one Linux Actions run.

Historical predecessor run `47975204553` and Joint diagnostic `48019427405` remain failed. The Joint Debian projection authenticated the selected asset and three concordant raw/native headers; each native filetype was zero, each raw/native mode was 420, and link targets were absent. The original generic guard rejects those observed fields. This proves the new observation's mechanism, not original-binary equivalence or a historical pass. The companion pins upstream v3.7.2 sources that explain how assigning raw mode after regular type replaces the field used by the filetype getter.

Keep all 90610 bytes of Node collector `9f0e0d1bd52e591e3844d5d579786d01299bac94` identical, including ancestry, LIVE_BASE_CHANGED, source admission, bounds, cleanup and final gate. CONFIG changes are limited to actual F_deb product/tree/freeze, actual dev417 base, new branch, central postimage pin and one appended companion pin. All thirteen other historical source pins, both releases, all twelve assets and every other value/limit stay unchanged; source pin count becomes 15. Readmit live dev before launch. A changed dev blocks this admission and requires reviewed composition/rebinding; no guard is bypassed.

Only five Python regions may change: the archive_format binding; one bounded read-only raw AR framing function; optional raw context in Archive construction; scoped header concordance/type interpretation; and context preparation/passing for the two existing inspect_archive readers. Every other source byte and role/operation remains unchanged. The full 28565-byte original `00ebff3255ed1926fe0cdaa4b1ab2a020f738990` must be recovered by the inverse.

For debian-outer alone, validate complete common-AR framing before native classification or extraction. At most 191 extra input bytes may be read: magic, three 60-byte headers and optional single-byte padding; seeks skip payloads. Require strict fields and trailers, safe short names in binary/control/data order, bounded ranges, alignment and exact EOF. Reject extensions, symbol tables, extra members and compressed wrappers. No extra file, asset, process, hash, extraction or synthetic test suite is introduced. The read-only handle must preserve a primary failure if close also fails.

Both original native passes receive the identical ordered three-descriptor context. Require ordinal/count, exact normalized raw name, full mode and size, GNU-AR format, native filetype equal to its mode type bits, and no hardlink/symlink targets. Only equal permission-only raw/native modes with type zero inside this context may be interpreted as a regular content member. Keep the generic SPECIAL_ARCHIVE_ENTRY assertion and rejection in every other context. Do not modify native type state, permission bits or archive bytes. Explicit regular type retains its mapping under this strict profile; incompatible raw/native behavior fails rather than being normalized.

Retain all path, duplicate, link, member/expansion, package/version and content checks, and the same two existing private inner-tar extractions. No application, installer, package script or archive member executes. Added framing work consumes the existing 60-second reader and 300-second aggregate reader bounds. Metadata 30 seconds, acquisition 720 seconds, job 1200 seconds, zero retries, original output caps and cleanup mechanisms remain exact. A real success requires every original asset/schema/CLI/Debian/RPM/AppImage/source/cleanup/gate check. It does not ratify a lifecycle pair or final product.

Workflow changes are restricted to branch, changed Python/CONFIG payload materialization and verifier hashes, with Node exact. Keep all scaffold/actions/conditions/permissions/install arguments and transport. Every payload run.length is at most 15000 characters; every full run literal is strictly below 17000 UTF-8 bytes; materializers remain 3..32 with contiguous parts and exact whole reassembly. The separate public-schema evidence may rebind only implementation.workflowBlob and implementation.qualification after actual Q creation, retaining all other fields and Node identity.

Before any ref/run, retain complete sources and all literal caps, full Python/Node/CONFIG/workflow/schema inverses, exact Q→F→composition tree inverses, and independent/root reviews. Only bounded authenticated public protocol may be retained; no whole log, private output or new private-log digest is copied. Protected-path approval, unfamiliar-human exercise, final inventory and reserved final cold/fresh gates remain separate actual requirements.
