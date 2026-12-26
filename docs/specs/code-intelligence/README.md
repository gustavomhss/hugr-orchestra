# Native code intelligence integration

This campaign incorporates the useful code-navigation and symbol-editing behaviors of Serena and Pantheon into Orchestra's existing tool boundaries. It builds on structural `read` (#1845) and preserves the existing index, language-server, authorization, output, and file-mutation services.

The implementation is native TypeScript/Effect. It does not add either Python application, a parallel agent runtime, a second code index, or package dependencies. No GPL application source is copied. The [source inventory](upstream-inventory.md) pins licenses and records capability gaps rather than treating every upstream tool as already implemented.

The native Core surface is implemented and has passed directed Linux qualification. The broad Linux epic gate remains failed, with unresolved UI/workflow-authoring and module-boundary R5 failures. The subsequent Atlas quality run also reports a reference-model guard failure despite passing typecheck and Vitest. The directed checks do not establish full-repository qualification, complete upstream parity or a collapsible UI.

## Implemented Core surface in this branch

| Surface | Behavior | Ownership |
|---|---|---|
| `read({path,select:{outline:true}})` | Qualified names, kinds, nesting and bounded literal signatures; implementation bodies omitted; explicit truncation/unavailable metadata | Existing structural read, source capture and lazy Tree-sitter |
| `read({path,select:{symbol}})` or supplied `ref` | Expand exact captured source including attached comments, documentation and decorators; ambiguity and revision expiry remain explicit | Existing read references and selection |
| `edit({path,select:{symbol},newString,placement?})` | Replace one exact selected source span or insert before/after it, with a Session revision guard and conditional mutation | Existing `edit`, FileReads, FileMutation and permissions |
| `lsp({operation,path,line,character,limit?})` | Live semantic locations with explicit capability, timeout and partial-result states | Existing LSP clients and native tool registry |

There are no additional fields in `read`; ordinary reads and exact-text edits remain available. `lsp` is one advertised tool, not a hidden on-demand tool without a discovery path. Its guide lists the exact supported operations. The UI can render these structured results as a collapsible outline, but this change does not implement a new modal or claim that visual collapse alone saves model context.

## Boundaries

The source parser is authoritative for full declaration mutation. Read-only LSP fallback can locate code in other languages, but does not invent literal signatures or full documentation boundaries. A symbol is not safely deletable merely because it is selected, and a textual replacement is not a project-wide semantic rename.

Read and edit authorization stay in the existing native paths. Symbol editing and LSP navigation also apply source-read safety policies because both capture code internally. LSP results are live server state; target files must be read before editing.

Existing persistent code-index queries remain in the research/review seats. This patch does not conflate their recorded snapshot with live LSP state. Advanced refactors, provider-specific IDE operations and exact memory CRUD parity remain explicit in the inventory and need their own implementation and qualification.

## Verification

Verification is performed in GitHub Actions on Linux, with the repository's Omni positive control, focused regressions, Core typecheck and repository guardrails. No product tests, build or typecheck are run on the local workstation. Evidence is recorded after the actual run; no performance or token-savings claim is inferred from code review alone.

The [focused correction run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47148727305) and [canonical Atlas generation run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47148737469) both completed successfully for source `3cef9ab730fc293bb30494cc31c010a581c2b05d`. They do not turn the failed [broad Linux epic run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47141707334) into a pass. The [verification record](verification.md) separates the directed evidence, generated-artifact validation and remaining broad-gate failures.

## Guides

- [Symbol editing](../../guides/symbol-editing.md)
- [Live code navigation](../../guides/code-navigation.md)
- [Upstream inventory and licensing](upstream-inventory.md)
- [Verification evidence](verification.md)

The concurrent structural-read campaign owns deltas, adapters and shared presentation work. This branch intentionally does not rewrite those work packages.
