# Upstream code intelligence inventory

## Status and purpose

Research baseline: 2026-12-03. The native Core integration on `code-symbols` is implemented and has passed directed Linux qualification. The latest focused correction run and canonical Atlas generation run succeeded for source `3cef9ab730fc293bb30494cc31c010a581c2b05d`; the broad Linux epic gate remains failed. See the [verification record](verification.md) for the separate evidence, unresolved UI/workflow-authoring and module-boundary R5 failures, and the subsequent Atlas reference-model guard failure. A collapsible UI is not implemented.

This inventory records source capabilities, immutable references, licensing boundaries, reuse routes and implementation status. It does not establish complete parity or production qualification. No row claims runtime equivalence or an implemented feature solely because upstream supplies it. Unimplemented capability rows remain pending until a native patch and its validation evidence exist. This inventory does not authorize installing providers, purchasing IDE plugins, or changing runtime permissions.

The source investigation used GitHub repository contents and source code at the revisions below. It did not install or execute either upstream application. Local changes for this inventory are documentation only; tests and qualification belong to the integration work and CI.

## Immutable sources and licenses

| Source | Revision | Verified license and scope |
|---|---|---|
| Serena current application | `46f5dca7a0847be965bee988b4efa3ca14cedb3b` | GPL-3.0-or-later for `src/serena/`, `src/interprompt/`, scripts, docs and other non-excepted components. |
| Serena current SolidLSP | Same revision | MIT for `src/solidlsp/`, `test/solidlsp/` and `test/resources/`; the root license expressly permits separate extraction. |
| Serena last MIT application commit | `74c38a65f03fc0764d7ee4b3016ef6a07572ed64` | MIT. The root license names this cutoff and the `mit-final` marker. |
| PantheonOS | `cc36d060e9885003950a4b3d0d530b76845b1953` | Root `LICENSE` is BSD-2-Clause; package metadata says MIT. Preserve and resolve this discrepancy explicitly rather than relabeling source as MIT. |

Serena's inspected current commit is dated 2026-11-27 and declares `serena-agent 2.1.1.dev0`. The current root license identifies `v1.7.0` as the last MIT release. The last MIT **commit** declares `1.7.1.dev0`; these are distinct references.

Evidence:

- [Serena component licensing](https://github.com/oraios/serena/blob/46f5dca7a0847be965bee988b4efa3ca14cedb3b/LICENSE)
- [Serena MIT-final license](https://github.com/oraios/serena/blob/74c38a65f03fc0764d7ee4b3016ef6a07572ed64/LICENSE)
- [Serena current package metadata](https://github.com/oraios/serena/blob/46f5dca7a0847be965bee988b4efa3ca14cedb3b/pyproject.toml)
- [Serena MIT-final package metadata](https://github.com/oraios/serena/blob/74c38a65f03fc0764d7ee4b3016ef6a07572ed64/pyproject.toml)
- [Pantheon root license](https://github.com/aristoteleo/PantheonOS/blob/cc36d060e9885003950a4b3d0d530b76845b1953/LICENSE)
- [Pantheon package metadata](https://github.com/aristoteleo/PantheonOS/blob/cc36d060e9885003950a4b3d0d530b76845b1953/pyproject.toml)

Do not copy GPL-only application code into a permissive/native port on the assumption that attribution alone satisfies its license. Direct application-code reuse in this campaign must come from the verified MIT cutoff, or follow a separately explicit compatible licensing decision. No GPL code was copied into this inventory or integration by its author.

For actual adapted source, record original project, path, revision, license and changes; retain copyright/permission notices. SolidLSP protocol files also retain notices for MIT-derived OLSP code. Pantheon reuse must retain its root BSD notices, including the required notices in source/binary distributions.

## Disposition vocabulary

- **native**: use Orchestra's existing operation/service; this is a routing decision, not an assertion of parameter-for-parameter upstream parity.
- **adapt**: bring a relevant behavior into the existing native tool/provider surface. Implementation and qualification status are recorded in the coverage audit below; the disposition alone does not establish delivery.
- **optional**: expose only when the required provider is installed, available and authorized. Do not make it a dependency of ordinary file reading.
- **defer**: do not import a duplicate application/runtime just to reproduce this upstream surface. Route to existing ownership where appropriate; otherwise keep the capability explicitly pending.
- Combined labels mean reuse native infrastructure while adapting only a missing behavior. They do not mean the entire upstream feature is already delivered.

The model-facing design should remain small. Capability coverage does not require exporting each upstream tool under its own new Orchestra name.

## Serena tool inventory: 52 MIT tools

The inventory below comes from concrete classes in the eight MIT-final tool modules. The current application exposes the same 52 names plus one additional REPL tool. Name parity does not prove implementation or bug-fix parity.

### Symbol navigation, analysis and editing (13)

Source: [symbol_tools.py at MIT final](https://github.com/oraios/serena/blob/74c38a65f03fc0764d7ee4b3016ef6a07572ed64/src/serena/tools/symbol_tools.py).

| Tool | Capability | Proposed route | MIT-final flags |
|---|---|---|---|
| `restart_language_server` | Restart language servers. | optional | optional |
| `get_symbols_overview` | File symbol outline and descendant depth. | adapt | ordinary |
| `find_symbol` | Scoped/qualified lookup, optional body and additional symbol information. | adapt | ordinary |
| `find_referencing_symbols` | References grouped by containing symbol with context. | adapt | ordinary |
| `find_implementations` | Implementation lookup. | adapt | ordinary |
| `find_declaration` | Declaration/definition lookup from a source occurrence. | adapt | ordinary |
| `get_diagnostics_for_file` | File diagnostics grouped by symbol and severity. | native/adapt | ordinary |
| `get_diagnostics_for_symbol` | Symbol diagnostics and optional referencing-symbol diagnostics. | adapt | optional |
| `replace_symbol_body` | Replace one complete selected definition. | adapt | ordinary |
| `insert_after_symbol` | Insert after one selected definition. | adapt | ordinary |
| `insert_before_symbol` | Insert before one selected definition. | adapt | ordinary |
| `rename_symbol` | Language-server rename across the codebase. | optional/adapt | ordinary |
| `safe_delete_symbol` | Delete when the provider reports no remaining references; otherwise return references. | optional/adapt | ordinary |

### JetBrains provider (13)

Source: [jetbrains_tools.py at MIT final](https://github.com/oraios/serena/blob/74c38a65f03fc0764d7ee4b3016ef6a07572ed64/src/serena/tools/jetbrains_tools.py).

| Tool | Capability | Proposed route | MIT-final flags |
|---|---|---|---|
| `jet_brains_find_symbol` | IDE symbol lookup including optional dependency search. | optional | optional |
| `jet_brains_move` | IDE-assisted symbol/file/directory move and reference updates. | optional | optional, beta |
| `jet_brains_safe_delete` | IDE-assisted usage checks and deletion, with propagation options. | optional | optional, beta |
| `jet_brains_inline_symbol` | IDE-assisted inlining at call sites. | optional | optional, beta |
| `jet_brains_find_referencing_symbols` | IDE reference search. | optional | optional |
| `jet_brains_get_symbols_overview` | IDE file outline and optional file documentation. | optional | optional |
| `jet_brains_type_hierarchy` | Supertype/subtype hierarchy with depth control. | optional | optional |
| `jet_brains_find_declaration` | IDE declaration lookup. | optional | optional |
| `jet_brains_find_implementations` | IDE implementation lookup. | optional | optional |
| `jet_brains_rename` | IDE symbol/file/directory rename, with comment/text options. | optional | optional |
| `jet_brains_debug` | Stateful debugging: run configurations, breakpoints, stepping, inspection and expression evaluation. | optional/defer | optional, beta |
| `jet_brains_run_inspections` | Run selected IDE inspections on a file/range. | optional | optional |
| `jet_brains_list_inspections` | Discover IDE inspections by language/group. | optional | optional |

### Files and text edits (10)

Source: [file_tools.py at MIT final](https://github.com/oraios/serena/blob/74c38a65f03fc0764d7ee4b3016ef6a07572ed64/src/serena/tools/file_tools.py).

| Tool | Capability | Proposed route | MIT-final flags |
|---|---|---|---|
| `read_file` | Bounded file/range reading. | native | ordinary |
| `create_text_file` | Create/overwrite a text file. | native | ordinary |
| `list_dir` | Directory listing and recursion. | native | ordinary |
| `find_file` | Filename-mask search. | native | ordinary |
| `replace_content` | Literal or regex replacement with occurrence controls. | native/adapt | ordinary |
| `replace_in_files` | Multi-file replacement with preview, occurrence selection and expected count. | adapt | ordinary |
| `delete_lines` | Delete a line range. | native/defer | optional |
| `replace_lines` | Replace a line range. | native/defer | optional |
| `insert_at_line` | Insert at a line. | native/defer | optional |
| `search_for_pattern` | Regex search, context windows, include/exclude globs and multiline mode. | native/adapt | ordinary |

### Memory (6)

Source: [memory_tools.py at MIT final](https://github.com/oraios/serena/blob/74c38a65f03fc0764d7ee4b3016ef6a07572ed64/src/serena/tools/memory_tools.py).

| Tool | Capability | Proposed route | MIT-final flags |
|---|---|---|---|
| `write_memory` | Write a named memory. | native/defer | ordinary |
| `read_memory` | Read a named memory. | native/defer | ordinary |
| `list_memories` | List named memories. | native/defer | ordinary |
| `delete_memory` | Delete a named memory. | native/defer | ordinary |
| `rename_memory` | Rename a named memory. | native/defer | ordinary |
| `edit_memory` | Edit memory content. | native/defer | ordinary |

### Shell (1)

Source: [cmd_tools.py at MIT final](https://github.com/oraios/serena/blob/74c38a65f03fc0764d7ee4b3016ef6a07572ed64/src/serena/tools/cmd_tools.py).

| Tool | Capability | Proposed route | MIT-final flags |
|---|---|---|---|
| `execute_shell_command` | Execute a shell command. | native/defer | ordinary |

### Runtime configuration and projects (4)

Source: [config_tools.py at MIT final](https://github.com/oraios/serena/blob/74c38a65f03fc0764d7ee4b3016ef6a07572ed64/src/serena/tools/config_tools.py).

| Tool | Capability | Proposed route | MIT-final flags |
|---|---|---|---|
| `open_dashboard` | Open the Serena dashboard. | defer | optional |
| `activate_project` | Activate a configured project in the Serena runtime. | native/defer | ordinary |
| `remove_project` | Remove a registered Serena project. | native/defer | optional |
| `get_current_config` | Describe current Serena configuration. | native/defer | ordinary |

### Cross-project queries (2)

Source: [query_project_tools.py at MIT final](https://github.com/oraios/serena/blob/74c38a65f03fc0764d7ee4b3016ef6a07572ed64/src/serena/tools/query_project_tools.py).

| Tool | Capability | Proposed route | MIT-final flags |
|---|---|---|---|
| `list_queryable_projects` | List projects available for external queries. | native/adapt | optional |
| `query_project` | Run a read-only tool in another registered project. | native/adapt | optional |

### Workflow and documentation (3)

Source: [workflow_tools.py at MIT final](https://github.com/oraios/serena/blob/74c38a65f03fc0764d7ee4b3016ef6a07572ed64/src/serena/tools/workflow_tools.py).

| Tool | Capability | Proposed route | MIT-final flags |
|---|---|---|---|
| `onboarding` | Provide onboarding instructions and record project knowledge via memories. | native/defer | ordinary |
| `initial_instructions` | Provide the tool/runtime usage manual. | native/adapt | ordinary |
| `serena_info` | Provide detailed topic documentation on demand. | native/adapt | optional |

### Additional current-application tool (GPL-only baseline)

| Tool | Capability | Proposed route | Current flags |
|---|---|---|---|
| `serena_repl` | Persistent Python sessions, programmatic facade calls, result filtering/composition and selective documentation. | native/adapt concept; defer importing the application REPL | optional, beta |

Source: [current repl_tools.py](https://github.com/oraios/serena/blob/46f5dca7a0847be965bee988b4efa3ca14cedb3b/src/serena/tools/repl_tools.py). It is absent from the inspected MIT-final tree.

The v2 REPL groups functionality behind `lsp`, `ide`, `fs`, `edit`, `mem`, `shell`, `cfg` and `ext` facades. It adds session variables, result rendering and documentation discovery, rather than making every underlying operation newly available. The external-project facade also distinguishes read-only contexts from writable project contexts. These capabilities must not be inferred to be read-only simply because they are callable through a common REPL.

Source: [current facade directory](https://github.com/oraios/serena/tree/46f5dca7a0847be965bee988b4efa3ca14cedb3b/src/serena/repl/api).

## Orchestra source coverage and remaining gaps

This source audit distinguishes implementation coverage from complete upstream parity. **Existing** identifies code that was already owned by the native stack. **Implemented** identifies the native Core behavior delivered in this branch and exercised by the directed Linux checks in the [verification record](verification.md); it does not mean the broad gate passed or every external provider was qualified. **Pending** means the named upstream behavior has not been demonstrated by an equivalent native path. Provider-specific operations also depend on the configured server actually supporting them. The source paths below are repository-relative.

The native tool registration is [builtins.ts](../../../packages/core/src/tool/builtins.ts). Research and review tools are separate, authorized seat surfaces; their existence does not make them available to every ordinary coding session.

### Navigation, analysis and mutation coverage

| Upstream tools | Observed native source | Coverage and actual gap |
|---|---|---|
| get_symbols_overview | [read.ts](../../../packages/core/src/tool/read.ts), [read-symbols.ts](../../../packages/core/src/tool/read-symbols.ts), [read-structure.ts](../../../packages/core/src/tool/read-structure.ts), [tree-sitter.ts](../../../packages/core/src/research-toolkit/code-index/tree-sitter.ts) | **Implemented:** read with outline selects bounded names, literal signatures and expansion references from a captured source. Directed CI covers the documented grammar and pagination cases; this is not all-provider Serena parity. |
| find_symbol | Same read sources; existing [code-index query](../../../packages/core/src/research-toolkit/code-index/query.ts) and [research tool registration](../../../modules/maestro/coordination/src/v2/tools/research.ts) | **Implemented:** known-file qualified selection with ambiguity handling and source expansion. **Existing, restricted surface:** indexed symbol/name queries for research/review. A generic, all-project find-symbol API with every upstream matcher option, overload indexing and provider metadata remains **pending**. |
| find_referencing_symbols | [lsp.ts tool](../../../packages/core/src/tool/lsp.ts), [LSP service](../../../packages/core/src/lsp/lsp.ts), [client.ts](../../../packages/core/src/lsp/client.ts); existing [code-index query](../../../packages/core/src/research-toolkit/code-index/query.ts), [enclosing.ts](../../../packages/core/src/research-toolkit/code-index/enclosing.ts) and research registration above | **Implemented:** explicit live references return bounded authorized locations. **Existing, restricted surface:** indexed references and enclosing-symbol relationships. Automatically returning reference hits grouped by enclosing symbol with source bodies/context is **pending**; a location list alone does not establish that parity. |
| find_implementations | LSP tool/service/client and indexed query above; operation schema in [code-index types](../../../packages/core/src/research-toolkit/code-index/types.ts) | **Implemented:** live implementation navigation. **Existing, restricted surface:** indexed implementations. Completeness remains provider/index specific. |
| find_declaration | LSP tool/service/client above and indexed definition query | **Implemented:** position-based definition navigation. **Existing:** core definition service and indexed definitions. Do not infer support for every provider's declaration-vs-definition distinction or alternate upstream selector form from this one operation. |
| get_diagnostics_for_file | [lsp/read-diagnostics.ts](../../../packages/core/src/lsp/read-diagnostics.ts), [lsp/diagnostic.ts](../../../packages/core/src/lsp/diagnostic.ts), [edit.ts](../../../packages/core/src/tool/edit.ts), [write.ts](../../../packages/core/src/tool/write.ts), [apply-patch.ts](../../../packages/core/src/tool/apply-patch.ts) | **Existing:** diagnostics service and post-mutation diagnostics. A read-only file-diagnostics tool with Serena's grouping/severity-filter surface is **pending**; post-edit feedback is not the same API. |
| get_diagnostics_for_symbol | Same diagnostic services plus captured symbol ranges in read-symbols.ts | **Pending:** no inspected native operation slices diagnostics to a selected symbol and optionally expands diagnostics from referencing symbols. These services are ingredients, not completed coverage. |
| replace_symbol_body; insert_before_symbol; insert_after_symbol | [edit.ts](../../../packages/core/src/tool/edit.ts), [edit-symbol.ts](../../../packages/core/src/tool/edit-symbol.ts), [file-reads.ts](../../../packages/core/src/tool/file-reads.ts), [file-mutation.ts](../../../packages/core/src/file-mutation.ts) | **Implemented:** existing edit input accepts a symbol selector; the source must match a revision observed by read or a successful native write in the same session, the captured AST must be complete, selection unique, and commit conditional on unchanged bytes. Insertions are literal and need caller-supplied separators. No Serena whitespace-normalization parity is claimed. |
| restart_language_server | Lifecycle/clients owned by [lsp/lsp.ts](../../../packages/core/src/lsp/lsp.ts) and [client-liveness.ts](../../../packages/core/src/lsp/client-liveness.ts) | **Pending:** the inspected service/tool interface does not expose a caller-triggered restart operation. Existing startup/liveness is not restart coverage. |
| rename_symbol | [LSP interface](../../../packages/core/src/lsp/lsp.ts), [LSP tool operation schema](../../../packages/core/src/tool/lsp.ts), [file-mutation.ts](../../../packages/core/src/file-mutation.ts) | **Pending:** no semantic rename or workspace-edit application is exposed in the inspected native LSP interface. Requires provider capability checks, per-target authorization and revision-safe application across all touched files. Regex/text replacement does not satisfy this operation. |
| safe_delete_symbol | Same LSP and mutation owners | **Pending:** no selected-symbol deletion operation verifies references with explicit provider coverage and then conditionally commits the deletion. An empty reference list or generic patch alone is insufficient. |

### File, memory and runtime coverage

| Upstream tools | Observed native source | Coverage and actual gap |
|---|---|---|
| read_file | [read.ts](../../../packages/core/src/tool/read.ts), [read-filesystem.ts](../../../packages/core/src/tool/read-filesystem.ts), [read-references.ts](../../../packages/core/src/tool/read-references.ts) | **Existing:** bounded file/range reading and continuations; structural selection is **implemented** and covered by directed Linux CI. These owners remain responsible for permission, UTF-8, acquisition and output limits. |
| create_text_file | [write.ts](../../../packages/core/src/tool/write.ts), [file-mutation.ts](../../../packages/core/src/file-mutation.ts) | **Existing:** native create/overwrite behavior with native write permissions and mutation safeguards. Do not import a second writer. |
| list_dir | Directory branch of read-filesystem.ts; [glob.ts](../../../packages/core/src/tool/glob.ts) | **Existing:** one-level paginated directory listing and recursive path-pattern discovery. A single recursive listing operation with all Serena filters is **pending**; the read tool explicitly lists one level. |
| find_file | [glob.ts](../../../packages/core/src/tool/glob.ts) | **Existing:** recursive filename/path glob matching with limits. Upstream-specific exclusion defaults and exact mask semantics are not asserted. |
| replace_content | [edit.ts](../../../packages/core/src/tool/edit.ts), [apply-patch.ts](../../../packages/core/src/tool/apply-patch.ts) | **Existing:** exact text replacement with explicit all-occurrences control, plus patches. Regex replacement and the full upstream occurrence-control contract are **pending**. |
| replace_in_files | Same edit/patch owners | **Pending:** no inspected native surface provides the complete dry-run preview, stable occurrence selection and expected-count contract. A multi-file patch can apply chosen edits but does not implement that discovery/preview protocol. |
| delete_lines; replace_lines; insert_at_line | edit.ts, apply-patch.ts and read.ts above | **Existing alternative:** read exact text and apply an explicit edit/patch. The three line-coordinate mutation APIs are **not implemented as equivalent tools**; they are deferred to avoid another stale-coordinate mutation path. |
| search_for_pattern | [grep.ts](../../../packages/core/src/tool/grep.ts), [research search engine](../../../packages/core/src/research-toolkit/search.ts), [research tool registration](../../../modules/maestro/coordination/src/v2/tools/research.ts) | **Existing:** ordinary regex grep with include glob and limits; separate authorized research search supplies context and enclosing-symbol metadata. Ordinary grep explicitly searches line by line; full multiline, exclude-glob and all upstream context options remain **pending** where that ordinary surface lacks them. |
| write_memory; read_memory | [native Atlas memory tools](../../../modules/maestro/coordination/src/v2/tools/atlas-memory.ts), [Atlas surface](../../../packages/core/src/atlas.ts) | **Existing alternative:** owner-bound Atlas task/PR memory emit and recall; project rules go through a proposal workflow. This is deliberately a different memory model. Arbitrary named Serena memory files and their overwrite/read API are **not demonstrated as equivalent**. |
| list_memories; delete_memory; rename_memory; edit_memory | Native Atlas memory tools and Atlas surface above; [host-memory.ts](../../../packages/core/src/session/runner/host-memory.ts) | **Pending/deferred:** the inspected model surface exposes recall/emit, not arbitrary named-memory list/delete/rename/edit. Host compaction summary/todo restoration also does not supply these APIs. Preserve native ownership rather than claiming complete CRUD coverage. |
| execute_shell_command | [bash.ts](../../../packages/core/src/tool/bash.ts), [process.ts tool](../../../packages/core/src/tool/process.ts), [process.ts service](../../../packages/core/src/process.ts) | **Existing:** authorized shell execution, bounded capture and process follow-up/cancel. Backend/platform behavior remains the native implementation's; a parallel Serena shell runtime is unnecessary. |
| activate_project | [project.ts](../../../packages/core/src/project.ts), [location.ts](../../../packages/core/src/location.ts) | **Existing alternative:** host resolves a project and binds each Location/session to it. A mutable global active-project switch is deliberately **deferred**; do not add one that changes another agent's workspace. |
| remove_project | Project/Location owners above | **Pending/deferred:** native project listing/resolution is not a registered-project removal operation. Removal needs its own host-owned lifecycle and persistence semantics if required. |
| get_current_config | [config.ts](../../../packages/core/src/config.ts), Location binding above, [lsp/lsp.ts](../../../packages/core/src/lsp/lsp.ts) | **Existing owners:** resolved configuration and LSP status. A redacted, consolidated model-facing configuration report matching Serena's runtime report is **pending**; do not dump configuration containing credentials. |
| open_dashboard | [Atlas surface](../../../packages/core/src/atlas.ts), native application UI | **Deferred:** a Serena-specific runtime dashboard would require importing/hosting that runtime. Existing native screens are not claimed to reproduce Serena's dashboard controls or state. |
| list_queryable_projects | Project.list/directories in [project.ts](../../../packages/core/src/project.ts) | **Existing ingredient:** host can list known projects/directories. A model-facing catalog restricted to projects explicitly authorized for cross-project query is **pending**. Known-project listing is not query authorization. |
| query_project | Location binding above; authorized research/review worktree bindings in [research.ts](../../../modules/maestro/coordination/src/v2/tools/research.ts) and [review/tools.ts](../../../packages/core/src/review/tools.ts) | **Pending:** no inspected generic model operation dispatches arbitrary read-only tools to another registered project under a separately bound scope. Existing project-scoped sessions are useful infrastructure, not equivalent dispatch coverage. |
| onboarding | [atlas-genesis.ts](../../../packages/core/src/atlas-genesis.ts), Atlas surface and Atlas memory tools above | **Existing alternative:** native project-knowledge setup and Atlas memory ownership. A Serena-style onboarding instruction/completion workflow is **deferred**, not silently claimed as covered. |
| initial_instructions; serena_info | Tool descriptions in read.ts/edit.ts/lsp.ts; [skill.ts](../../../packages/core/src/tool/skill.ts), [tool.ts](../../../packages/core/src/tool/tool.ts), [maestro-arsenal.ts](../../../packages/core/src/tool/maestro-arsenal.ts) | **Existing:** native tool descriptions, on-demand skill loading and an owner-scoped catalog/describe example. Code-intelligence tool descriptions and the [symbol-editing](../../guides/symbol-editing.md) and [navigation](../../guides/code-navigation.md) guides are **delivered**. A general Serena topic-documentation service is **pending/deferred**; the Arsenal catalog describes its own capabilities only. |
| serena_repl (GPL-only extra) | [builtins.ts](../../../packages/core/src/tool/builtins.ts), native tool registration and output owners | **Pending/deferred:** core's built-in list explicitly leaves Rune/code mode as a TODO; no native persistent Python REPL parity is established. Small source operations do not require importing this GPL application/runtime. Programmatic composition remains a separate capability decision. |

### JetBrains-specific coverage

All 13 JetBrains tool names in the inventory remain **optional and pending**. The inspected native LSP tool/service has no Serena JetBrains plugin client or transport. Existing definition/reference/implementation and outline operations cover some generic navigation concepts, but they do not prove IDE-specific search, dependency search or file documentation parity.

The concrete missing boundaries are an explicitly configured IDE/plugin connection, provider capability discovery, project identity binding and qualification of each operation. Move/rename/safe-delete/inline additionally require semantic workspace edits under native per-file permission and revision guards. Type hierarchy and inspection enumeration/execution require their provider APIs. Debugging requires a separately controlled stateful debug session, including breakpoint/process/evaluation permissions. No inspected implementation or test evidence establishes those paths. These gaps apply individually to jet_brains_find_symbol, jet_brains_move, jet_brains_safe_delete, jet_brains_inline_symbol, jet_brains_find_referencing_symbols, jet_brains_get_symbols_overview, jet_brains_type_hierarchy, jet_brains_find_declaration, jet_brains_find_implementations, jet_brains_rename, jet_brains_debug, jet_brains_run_inspections and jet_brains_list_inspections.

This campaign has implemented native outline/selection/edit/navigation integration using existing owners and validated it in directed Linux checks. The broad Linux gate remains failed, and no collapsible UI is delivered. It cannot honestly report all 52 upstream tools, all provider backends, complete memory CRUD or the additional REPL as delivered merely because every item has a disposition in this document.

## Relevant implementation choices from the MIT baseline

### Symbol selection and ambiguity

The MIT `NamePathMatcher` supports simple names, relative/absolute hierarchy paths, and explicit overload indexes. It distinguishes identifying a declaration from merely locating a matching text string. Orchestra should preserve refusal on ambiguity; adding overload selectors would be a separate contract decision, not an implicit first-match fallback.

Source: [MIT symbol.py](https://github.com/oraios/serena/blob/74c38a65f03fc0764d7ee4b3016ef6a07572ed64/src/serena/symbol.py).

### Symbol editing and whitespace

The MIT `CodeEditor` is not a literal splice API:

- `replace_body` strips leading/trailing whitespace from replacement text before replacing the symbol span.
- `insert_before_symbol` inserts at column zero of the symbol's starting line, ensures a terminal newline, and chooses blank-line separation based on the symbol kind and caller input.
- `insert_after_symbol` inserts at column zero of the next line after the symbol end, ensures a terminal newline, and applies kind-dependent blank-line separation.
- Insertion ranges derive from the provider's symbol boundaries; this code alone does not establish uniform inclusion of decorators or documentation across every language backend.

Source: [MIT code_editor.py](https://github.com/oraios/serena/blob/74c38a65f03fc0764d7ee4b3016ef6a07572ed64/src/serena/code_editor.py).

The native implementation uses exact captured spans and literal replacement/insertion, apart from the existing file line-ending behavior. The [guide](../../guides/symbol-editing.md) requires callers to supply indentation/separators. Regression requirements still include nested methods, attached documentation, decorators, CRLF, BOM, one-line declarations and adjacent trailing comments; the [verification record](verification.md) states the coverage actually exercised. A multi-binding statement is a material boundary: selecting `a` in `const a = 1, b = 2;` returns only the `a = 1` declarator, so replacement must fit that selected span and preserve the neighboring binding. Do not describe every selected span as a complete enclosing declaration, silently widen it to consume other bindings, or claim Serena whitespace parity. Do not implement rename as unrestricted regex replacement.

### Multi-file replacement is a substantive remaining candidate

The MIT `replace_in_files` surface has dry-run previews, per-occurrence selection and expected match counts. This is useful independently of the outline work and should stay visible as a pending adaptation until actually implemented and qualified. Existing single-file exact replacement or an arbitrary patch tool is not evidence of equivalent preview/selection semantics.

Source: [MIT file_tools.py](https://github.com/oraios/serena/blob/74c38a65f03fc0764d7ee4b3016ef6a07572ed64/src/serena/tools/file_tools.py).

### Diagnostics and references have provider limits

Symbol diagnostics and diagnostics for referencing symbols are distinct from a general post-edit diagnostics report. Reference-free deletion depends on what the provider can resolve; it is not proof that dynamically computed or external uses do not exist. Keep capability/coverage information attached to semantic operations.

## Backend and dependency inventory

### Complete application cost

The inspected current Serena `pyproject.toml` has 36 required dependency entries, including pinned transitive dependencies. Python is constrained to `>=3.11,<3.15`. The package includes MCP/Pydantic/HTTP libraries; Flask; pywebview/pystray/Pillow; YAML/Jinja/pathspec/psutil/joblib; tiktoken and the Anthropic SDK; pygls/lsprotocol; and platform-specific dependencies.

Turning off a dashboard does not remove unconditional package dependencies. Installing the whole application solely for file outline and symbol extraction would add an operational runtime and dependency chain that those two features do not inherently require.

### SolidLSP

The current source enum contains 80 backend identifiers, including alternatives for one language and experimental integrations; this is not 80 distinct languages and not uniform support for all operations.

Current enum values:

`csharp`, `vbnet`, `python`, `rust`, `java`, `kotlin`, `typescript`, `go`, `ruby`, `dart`, `cpp`, `cpp_ccls`, `php`, `php_devsense`, `r`, `perl`, `clojure`, `elixir`, `elm`, `terraform`, `swift`, `bash`, `crystal`, `cue`, `zig`, `lua`, `lua_emmylua`, `luau`, `nix`, `erlang`, `ocaml`, `al`, `fsharp`, `rego`, `scala`, `julia`, `fortran`, `haskell`, `haxe`, `lean4`, `groovy`, `vue`, `svelte`, `astro`, `powershell`, `pascal`, `matlab`, `msl`, `bsl`, `ada`, `gdscript`, `qml`, `gleam`, `nextflow`, `wolfram`, `typescript_vts`, `typescript_tsgo`, `python_jedi`, `python_ty`, `python_pyrefly`, `python_basedpyright`, `csharp_omnisharp`, `ruby_solargraph`, `php_phpactor`, `php_phpantom`, `julia_fatou`, `markdown`, `latex`, `yaml`, `json`, `toml`, `hlsl`, `systemverilog`, `solidity`, `ansible`, `html`, `scss`, `angular`, `deno`, `graphql`

Important families include TypeScript/JavaScript with TypeScript Language Server, VTS or TSGo; Python with Pyright, BasedPyright, Jedi, ty or pyrefly; C# with Roslyn or OmniSharp; C/C++ with clangd or ccls; Ruby LSP/Solargraph; and multiple PHP backends. Other integrations cover Java/Kotlin, Rust, Go, Dart, Swift, F#/VB.NET, Scala, Vue/Svelte/Astro/Angular, configuration files and domain-specific languages.

Provider prerequisites vary: Node/npm, .NET, Java, rustup, Go/gopls, a local toolchain, or an already running application. Some integrations auto-download dependencies on activation; some require explicit configuration or a prepared build/schema. An unsupported reference query must not be rendered as an authoritative empty result.

Sources: [backend enum](https://github.com/oraios/serena/blob/46f5dca7a0847be965bee988b4efa3ca14cedb3b/src/solidlsp/ls_config.py), [language/provider requirements](https://github.com/oraios/serena/blob/46f5dca7a0847be965bee988b4efa3ca14cedb3b/docs/01-about/020_programming-languages.md), [dependency provider implementation](https://github.com/oraios/serena/blob/46f5dca7a0847be965bee988b4efa3ca14cedb3b/src/solidlsp/dependency_provider.py).

### Current SolidLSP is MIT but not a drop-in isolated package

Verified current imports cross from MIT SolidLSP into GPL-marked application utilities:

| MIT file | Application import |
|---|---|
| `src/solidlsp/ls.py` | `serena.util.file_system.match_path`; `serena.util.text_utils.MatchedConsecutiveLines` |
| C# backend | `serena.util.dotnet.DotNETUtil`; `match_path` |
| VB.NET backend | `DotNETUtil` |
| F# backend | `DotNETUtil` |

A permissive extraction must close this dependency graph using compatible MIT-final utilities or independently implemented contracts. Installing the complete current application to satisfy imports would undo the intended component-only separation.

Sources: [SolidLSP core](https://github.com/oraios/serena/blob/46f5dca7a0847be965bee988b4efa3ca14cedb3b/src/solidlsp/ls.py), [C# backend](https://github.com/oraios/serena/blob/46f5dca7a0847be965bee988b4efa3ca14cedb3b/src/solidlsp/language_servers/csharp_language_server.py), [current filesystem utility](https://github.com/oraios/serena/blob/46f5dca7a0847be965bee988b4efa3ca14cedb3b/src/serena/util/file_system.py), [current text utility](https://github.com/oraios/serena/blob/46f5dca7a0847be965bee988b4efa3ca14cedb3b/src/serena/util/text_utils.py).

### JetBrains provider

The IDE must be installed, the Serena plugin available, and the project opened/configured. The upstream documentation describes plugin purchases; the plugin/IDE are external dependencies with their own terms. The MIT license of the historical Python client is not a license grant for the plugin implementation.

A running IDE can supply richer indexing, type hierarchy, move/inline refactors, inspections and debugging. These are optional provider capabilities, not baseline guarantees for headless Linux or a machine without that IDE.

Source: [JetBrains backend documentation](https://github.com/oraios/serena/blob/46f5dca7a0847be965bee988b4efa3ca14cedb3b/docs/02-usage/025_jetbrains_plugin.md).

### Runtime sharing

Serena's documented server is stateful and has one active project. Shared use is appropriate only with coherent project state. An Orchestra integration must isolate workspace/worktree state and concurrent writes; it must not share a mutable active-project switch across unrelated agents.

Source: [running and transport documentation](https://github.com/oraios/serena/blob/46f5dca7a0847be965bee988b4efa3ca14cedb3b/docs/02-usage/020_running.md).

## Pantheon: current code, not only historical documentation

At the pinned Pantheon revision, the concrete APIs are:

| Current location | API | Behavior |
|---|---|---|
| `apps/file/file_manager.py` | `view_file_outline(file_path)` | Delegates to the tree-sitter parser for structure. |
| `apps/file/file_manager.py` | `read_file(..., symbol=...)` | Symbol-selection mode delegates to `get_code_item`. |
| `apps/file/tree_sitter_parser.py` | `get_file_outline`, `get_code_item` | Builds names/signatures/line ranges and extracts selected source. |

The published `CodeToolSet` documentation still illustrates `view_code_item` and an older package surface. It is evidence of the intended interaction, not proof of the current callable API names.

Sources: [file manager](https://github.com/aristoteleo/PantheonOS/blob/cc36d060e9885003950a4b3d0d530b76845b1953/apps/file/file_manager.py), [parser](https://github.com/aristoteleo/PantheonOS/blob/cc36d060e9885003950a4b3d0d530b76845b1953/apps/file/tree_sitter_parser.py), [older CodeToolSet documentation](https://github.com/aristoteleo/PantheonOS/blob/cc36d060e9885003950a4b3d0d530b76845b1953/docs/source/toolsets/code_toolset.rst).

### Confirmed limitations in the pinned implementation

These are source-level findings, not benchmark results:

1. **TypeScript grammar mismatch:** both JavaScript and TypeScript route to `tree_sitter_javascript`; TS/TSX-specific syntax is not backed by a proper TS/TSX grammar in this parser.
2. **Decorators/documentation boundaries:** Python decorated definitions are reduced to the inner class/function node, so extraction starts after the decorators. Preceding documentation comments are not attached generally. Signature strings are reconstructed and omit details such as some return annotations/modifiers.
3. **Two-read race:** `get_code_item` first obtains an outline by reading/parsing the file, then reopens the path and uses those line ranges on the new read. A changed file can produce a selection from a different revision.
4. **Limit bypass:** the `read_file(symbol=...)` branch returns before the ordinary bounded-read path and its line/character limits. The parser uses whole-file reads.
5. **Duplicate names:** traversal chooses the first matching name rather than returning an explicit ambiguity result.

The useful reuse target is the small interaction pattern: outline, qualified selector, exact source on demand, lazy parser initialization. The native Core implements that pattern with bounded, permission-checked source acquisition, real per-language grammars, explicit ambiguity and revision-aware reads/writes. The identified shortcuts should not be copied into Orchestra.

## Integration contracts and remaining qualification

The contracts below govern the implementation and its further qualification. The implemented Core paths have directed Linux evidence in the [verification record](verification.md); the broad Linux gate is still failed. Optional operations and unmeasured performance claims remain outside that qualified scope.

- Existing `read`, `edit`/patch, LSP, permission, ToolSafety, output-bounding, FileReads and FileMutation ownership remains authoritative.
- An outline omits bodies from the model payload and preserves visibility/access to non-function code.
- Expansion uses the captured revision and exact source spans, including the promised attached comments/decorators.
- Symbol edits preserve legacy exact-text calls, require the intended session observation, refuse stale/ambiguous/incomplete ranges, and commit with a conditional write.
- Any internal full-source read must respect relevant read policy, not only edit permission. LSP result-count limits do not bound source lines and cannot satisfy a corpus line-read restriction.
- A file digest is a stale-write guard; by itself it is not evidence that a specific symbol body reached the model.
- Names and signatures do not establish behavioral correctness. Required helpers/callers remain readable.
- Provider capability failures and incomplete coverage must stay explicit.
- Optional semantic refactors and IDE features require implementation and provider qualification before being advertised.
- Claims about token savings, latency, startup overhead or memory require measurements; none were performed for this inventory.

## Reuse decision

Prefer native adaptation of the MIT-final behaviors and selective permissive components. Keep language servers and IDE integration behind explicit capability discovery. Reuse Atlas and the existing process/project runtime instead of installing parallel memory, shell, dashboard and agent orchestration systems.

This inventory deliberately leaves missing operations visible. A documented upstream feature is not an Orchestra feature until its implementation, authorization path and validation evidence exist.

