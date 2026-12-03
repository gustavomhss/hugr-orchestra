# Arsenal standalone preparation

Status: preparation scope defined; extraction, packaging and independent runtime qualification `NOT_RUN`.

Source baseline: [`fc8ae331eb481432f70208beb061bcbb63d1776c`](https://github.com/gustavomhss/hugr-orchestra/tree/fc8ae331eb481432f70208beb061bcbb63d1776c), inspected on 2026-12-02.

## Product and first release

Working label: **HuGR Arsenal**. Reconcile the existing TechLead identity before selecting the final repository and package names; this document reserves neither.

The first standalone is an SDK plus a stdio MCP adapter for checking a supplied work plan, identifying conflicting work, freezing declared interfaces and producing bounded execution briefs. An external consumer must obtain this benefit without Orchestra, a model account or a database.

The output is advice about the supplied data. It does not authorize execution, approve a change, certify test results or enforce an operating-system sandbox. The host retains those responsibilities.

The first release includes exactly these existing pure operations:

| Group | Operations |
| --- | --- |
| Contracts | `contract-freezer`, `anchor-gen`, `seam-checker`, `stub-gen` |
| Coverage and conflicts | `plan-check`, `conflict-map`, `sliceability` |
| Plan assembly | `plan-compiler`, `enrich-plan`, `plan-to-dag` |
| Projections | `context-packer`, `plan-to-briefs`, `plan-to-barrel`, `plan-to-gates`, `plan-to-policy` |

`plan-compiler` assembles supplied symbols and edges; it does not run a compiler. Generated stubs, gates and policies are returned data, not applied changes. Contract hashes identify declared-surface drift, not a cryptographic proof of correctness.

Repository acquisition, parser workers, native grammars, compiler execution, filesystem state, wave persistence, process runners, `relay-arm` and completion evaluation stay outside this first release. The existing Orchestra catalog keeps its capabilities; this scope only limits the new distribution. A later extension is separate work, not a condition for completing this release.

## Evidence already present

These are source observations, not results of a newly extracted package.

| Observation | Evidence | Status |
| --- | --- | --- |
| Public library seam uses `list`, `describe` and `execute`; descriptors declare effects | [README](https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/maestro/arsenal/README.md), [registry](https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/maestro/arsenal/src/registry.ts) | `SOURCE_VERIFIED` |
| Combined catalog already has a stdio MCP server requiring explicit host roots and authorization | [server.ts](https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/maestro/arsenal/src/server.ts) | `SOURCE_VERIFIED` |
| Package is private, version `0.0.0`, with workspace/catalog dependencies and TypeScript source exports | [package.json](https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/maestro/arsenal/package.json) | `SOURCE_VERIFIED` |
| Focused pure-operation and real MCP transport tests exist | [pure.test.ts](https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/maestro/arsenal/test/pure.test.ts), [stdio.test.ts](https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/maestro/arsenal/test/stdio.test.ts) | `SOURCE_VERIFIED`; new run `NOT_RUN` |
| Arsenal adapts TechLead by HuGR Labs, revision `a68e7af92c7ed5aaf8b6574b7ad2f705fb38eeb5`, under Apache-2.0 | [NOTICE](https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/maestro/arsenal/NOTICE), [LICENSE](https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/maestro/arsenal/LICENSE) | `SOURCE_VERIFIED` |

## Distribution boundary

Keep one implementation of the selected algorithms. The Orchestra integration and the standalone adapter must consume that implementation, rather than maintaining copied forks.

Target a Node.js ESM package with JavaScript output and TypeScript declarations. Pin an exact supported Node version in the candidate CI configuration. Bun may remain an authoring/test dependency; installing and executing the standalone must not require it.

| Current coupling | Required cut for this scope |
| --- | --- |
| Registry also imports acquisition and governance descriptors | Provide an explicit registry containing only the 15 operations above; import and catalog discovery must not load excluded handlers. |
| `@orchestra/schema` uses `workspace:*` in the combined package | Trace the selected dependency closure and remove the unrelated dependency. Any genuinely needed shared validator must ship in the package or resolve to a published dependency. |
| Tree-sitter, grammars, parser worker and TypeScript compiler belong to broader acquisition | Exclude them from the first package's runtime closure; development dependencies do not become required runtime assets. |
| Existing server uses `import.meta.main` and a context for the combined catalog | Add an explicit Node executable entry for the pure adapter, sharing schemas and handlers. Do not require fabricated project roots or silently create state for pure operations. |
| Process fallback uses `Bun.spawn` | Exclude that path from this distribution; do not emulate a process host for a data-only operation. |
| Monorepo `catalog:` and `workspace:` versions | Emit resolvable versions in the packed manifest and verify from outside the workspace. |

The SDK preserves `list()`, `describe(name)` and `execute(name, input)` semantics for the selected operations. Unknown operation names and invalid inputs return explicit failures. JSON schemas must describe the input that the handler actually accepts.

The MCP adapter exposes the same 15 names and schemas. Their effect declarations are empty; the transport performs no project read, write or process execution on their behalf. MCP annotations describe behavior and do not grant authority. Unknown or excluded names fail without invoking a handler, and malformed input must not terminate the server.

No `--allow` flag is needed to use this pure catalog. The existing combined server's `read`, `write` and `process` authorization remains unchanged. Any future adapter that exposes effects must obtain host authorization at each real I/O boundary; that adapter is outside this release.

## Finite implementation work

All tasks below are `NOT_RUN`. They close against the stated outputs; additional features become separate tasks.

| ID | Work | Acceptance |
| --- | --- | --- |
| ARS-01 | Reconcile name, origin and distribution ownership | Record whether the standalone continues TechLead or distributes its Orchestra adaptation; identify one source of truth; select repository/package names after checking existing ownership; preserve Apache-2.0, NOTICE and adaptation headers. |
| ARS-02 | Extract the pure registry and shared implementation | Exactly the 15 listed operations are discoverable; Orchestra consumes the shared code; the built import graph has no Core, Session, Relay, filesystem acquisition, native grammar or process-runner dependency. |
| ARS-03 | Produce the SDK tarball | Packed files contain JavaScript, declarations, license, notice, README and fixtures needed by examples; runtime dependencies resolve outside the monorepo; no `workspace:` or `catalog:` remains; no runtime Bun or Tree-sitter requirement. |
| ARS-04 | Add the Node stdio MCP adapter | A real MCP SDK client initializes the packaged executable, lists the exact SDK schemas and receives equivalent results; excluded tools, unknown tools and malformed inputs fail explicitly; a subsequent valid call still succeeds. |
| ARS-05 | Qualify selected algorithms and boundary behavior in CI | Run the existing relevant pure fixtures against the extracted implementation; check conflicting writes, orphan acceptance, duplicate IDs, unresolved patterns, contract drift, cycles and bounded briefs; confirm unchanged integrated behavior for the selected operations. |
| ARS-06 | Verify an external consumer on Linux/Azure | A job with no Orchestra checkout installs only the candidate tarball and resolvable dependencies, imports the SDK, runs the supplied scenarios and starts the packaged MCP executable under the pinned Node version without Bun. |
| ARS-07 | Assemble a release candidate and evidence receipt | Retain source SHA, package version, tarball SHA-256, file list, effective dependency/license inventory, CI URLs, results and a short example; all first-release checks pass on that artifact; publication remains a separate action. |

ARS-02 follows ARS-01. ARS-03 and ARS-04 follow ARS-02. ARS-05 and ARS-06 qualify the resulting candidate. ARS-07 closes the work once their required results are available.

ARS-01 also reconciles the existing NOTICE's MCP SDK version (`1.29.0`) with the inspected manifest (`1.32.0`) against the dependencies actually shipped. This is a bounded attribution update, not a relicensing exercise.

## External-consumer acceptance

These checks are future CI work and currently `NOT_RUN`. Use Linux/Azure; this preparation does not request macOS or Windows runners or any local test run.

1. Pack the candidate once and record its hash. Supply that exact tarball to a separate consumer job with no source checkout or workspace links.
2. Install it with the package manager documented by the candidate. Import its built ESM entry and compile a small TypeScript consumer against its declarations.
3. Submit a valid two-work-package plan and obtain the expected coverage result; submit shared writes and obtain a conflict; submit a dependency cycle and obtain a cycle diagnostic.
4. Check repeated identical inputs produce identical semantic results. Compare SDK and MCP results for the same inputs.
5. Start the installed executable with a real MCP client. Verify discovery, one successful call, one rejected input and a successful call after rejection.
6. Retain the install log, effective runtime version, test result, package hash and CI job URL. An import failure, missing asset, unresolved dependency or skipped check is not a passing consumer result.

A consumer that still resolves files from the Orchestra checkout does not satisfy ARS-06. This check establishes the declared Linux/Node support only; other runtime or operating-system claims require their own evidence if added later.

## Completion and publication

**Preparation is complete when this scope, the dependency cuts and ARS-01 through ARS-07 are recorded and reviewable.** This document fulfills that planning output; it does not report implementation or qualification as complete.

**The standalone candidate is complete when ARS-01 through ARS-07 meet their acceptance criteria for one identified tarball.** No native acquisition extension, scheduler extension, desktop integration or additional language support is required to close it.

Current outcome: standalone extraction `NOT_RUN`; standalone consumer installation `NOT_RUN`; new SDK/MCP qualification `NOT_RUN`; package/repository publication `NOT_RUN`.

The candidate receipt is the concrete artifact for a later publication decision. This preparation neither publishes a package nor creates a public repository.
