# Continuity and Atlas: subsequent standalone waves

Status: **planned; extraction NOT_STARTED; qualification NOT_RUN**. Source baseline: `fc8ae331eb481432f70208beb061bcbb63d1776c` (2026-12-02).

These are bounded follow-on waves after the first standalone candidates have reviewable distributions and a named maintainer. This document does not start two parallel product launches. Lean stays in the owner's existing publication stream. `EVIDENCED` below means inspected source, not executed tests or proven external adoption.

## Continuity: recoverable context for long agent tasks

The product promise is to reduce active context while preserving a usable route back to archived material. It complements Lean's output reduction. It must not promise perfect memory, lossless summarization or guaranteed task success.

### Evidence and extraction boundary

| Source observation | Consequence for extraction | Status |
| --- | --- | --- |
| `@orchestra/continuity` is private `0.0.0`; dependencies are `@orchestra/atlas-boundary`, `@orchestra/core`, `@orchestra/llm`, `@orchestra/schema`, Effect and `jsonc-parser` `3.3.1` [C1]. | Current engine neutrality does not establish independence from the Orchestra host. | EVIDENCED |
| Strategy uses Config, EventV2, SessionStore, SessionCompaction, SessionSubagentModels and Location services [C2]. | Replace host coupling with explicit history/revision, policy, summary and event ports; keep the Orchestra adapter outside the public kernel. | EVIDENCED |
| Archive uses Global paths, KeyedMutex and Atlas export/read/scrub [C3]. | Public archive storage, identity, locking and redaction contracts must be supplied without Core or the Atlas bundle. Preserve archive-before-mask ordering and verified content lookup. | EVIDENCED |
| Tools use Database, Permission, Location, SessionHistory and ToolRegistry [C4]. | Provide an external recall API/tool adapter; host permissions remain the host's responsibility. A request lacking recall must retain full outputs. | EVIDENCED |
| Tests cover masking/recall, failed summaries, concurrent session changes and committed-archive retrieval [C5], [C6], [C7]. | Reuse behavioral fixtures, then run the same cases through an external host; existing test source is not standalone qualification. | EVIDENCED |

Minimal public ports: a normalized message/result input; a revisioned history reader; an archive `put/get/list`; a token estimator/budget; an optional summarizer; a recall interface; and host policy for protected results/redaction. Names describe proposed responsibilities, not an API already shipped. The standalone kernel must not discover Orchestra's global data directory or assume `ses*`/`msg*` identities.

The first demonstration uses one external host with local archive storage. Atlas export and Orchestra Session integration remain adapters. It excludes a UI, universal memory, multiple new host integrations and a new workflow engine.

### Finite worklist

| ID | Deliverable and acceptance | Status |
| --- | --- | --- |
| CON-01 | Freeze the smallest API and source manifest for archive, selection/masking and recall. Map every Core/LLM/schema/Atlas import to a retained adapter or a named neutral contract. Choose one external host and a named maintainer. | NOT_RUN |
| CON-02 | Package the kernel and local archive adapter with explicit dependency versions. Install the artifact in a clean external Linux directory; import and use it with no Orchestra checkout, global directory or service. Archive corruption/missing chunks produce named failures. | NOT_RUN |
| CON-03 | Run behavioral fixtures through the public API: archive commits before masking; protected/error outputs remain available; recall-disabled input stays whole; stale summaries do not replace changed history; failed summaries use the documented fallback; raw stored history stays unchanged. Reuse [C5], [C6], [C7] rather than duplicating their implementation in tests. | NOT_RUN |
| CON-04 | Demonstrate one task spanning a process restart with archived detail recalled correctly. Use a fixed task and model/configuration, record the questions and exact expected source details, and compare against the same host without the adapter. Report measured tokens and misses without a universal savings claim. Synthetic fixtures cover correctness without provider calls. | NOT_RUN |
| CON-05 | Run Orchestra's adapter against the same candidate artifact; record scoped Linux CI receipts and a cold review of the frozen API/artifact. Deliver README, external example, limitations, source mapping and hashes. Publication is a later action. | NOT_RUN |

Order: CON-01 -> CON-02 -> CON-03 -> CON-04 -> CON-05. Completion means one reproducible external consumer and preserved Orchestra behavior, not integration with every agent framework.

## Atlas: a headless code-knowledge product

The initial product answers which recorded facts apply to a code scope, what they are grounded in, and whether those anchors changed. Keep the distinction between project knowledge and per-seat memory. `FRESH` is a structural observation; it is not proof that an arbitrary natural-language assertion is true [A5].

### Evidence and extraction boundary

| Source observation | Consequence for extraction | Status |
| --- | --- | --- |
| Independent npm workspace, Node `>=20`, 15 packages, CLI and MCP entrypoints; packages are private `0.0.0` [A1], [A2], [A3]. | Headless distribution is plausible, but external installation and release compatibility remain unqualified. | EVIDENCED |
| CLI declares `atlas`; MCP declares `atlas-mcp` and depends on MCP SDK `1.32.0` [A2], [A3]. | Ship one documented headless bundle or closed package set with both entrypoints; no requirement to install the Orchestra UI. | EVIDENCED |
| Root declares `@noble/hashes ^1.8.0`; kernel imports it without declaring it locally [A1], [A6]. Adapter I/O declares `@c4312/scip ^0.1.0`, `tree-sitter-typescript ^0.23.2`, `web-tree-sitter ^0.23.2` [A7]. | Audit actual import closure and declare dependencies in the artifact that uses them. Resolve wildcard `@atlas/*` dependencies within the chosen distribution. | EVIDENCED |
| README advertises 45 CLI commands and 18 MCP tools; surface parity is intentionally incomplete [A4]. | Publish an explicit supported-command/tool matrix. Do not advertise CLI-only functions as MCP tools. | EVIDENCED |
| Own source returns zero hits/PPR, an empty forward-dependencies band and a null memory pointer [A8]. | Describe these specific briefing limits; do not claim Atlas has no memory. The first release need not implement new ranking features to be honest. | EVIDENCED |
| Atlas has its own Apache-2.0 license [A9]. | Preserve the local license and applicable notices in its distribution; do not inherit the root MIT label blindly. | EVIDENCED |

First scope: initialize/index a repository, inspect anchors, emit/check one grounded fact, query a scope, inspect declared impact, observe drift, and run documented CLI/MCP reads. Reuse existing implemented doors. A UI, full Genesis campaign, enterprise identity, all seat workflows and an independently marketed CAS/graph package are outside this wave.

The whole headless dependency closure may ship as one bundle even when only a smaller command set is supported. Avoid stripping packages merely to achieve an arbitrary package count. A kernel-only release is not a prerequisite: its canonicalization and content identity serve Atlas-specific contracts.

### Finite worklist

| ID | Deliverable and acceptance | Status |
| --- | --- | --- |
| ATL-01 | Freeze the headless distribution manifest, supported CLI/MCP matrix, local licenses and dependency graph. Classify each present command as supported, experimental or excluded from launch promises. No silently missing package or undeclared runtime import. | NOT_RUN |
| ATL-02 | Build the candidate in Linux CI and install it in a clean external directory with no Orchestra workspace. Run `atlas` and `atlas-mcp` entrypoints; record artifact hashes, Node version, resolved dependency set and process outcomes. Verify parser/WASM assets from the artifact, not source-relative paths. | NOT_RUN |
| ATL-03 | On a small external repository, initialize/index, enumerate anchors, check and emit one admissible fact, query it, change its anchored source and observe the documented drift/refusal. Restore the source and verify recovery through existing doors. Save input source commits, commands and outputs. | NOT_RUN |
| ATL-04 | Prove persistence and transport limits: restart the CLI/MCP host and retrieve the same fact; test one shared operation through both transports; exercise an MCP-unsupported command as a documented limit. Test export/import only to its stated CAS-only boundary, without claiming governed-projection restoration. | NOT_RUN |
| ATL-05 | Complete one clean-repository onboarding example using newly generated, inspectable data and one representative repository trial. Keep absent historical Atlas stores marked unavailable; do not fabricate old projections or turn missing historical data into an endless launch prerequisite. Record structural coverage and explicit unknowns. | NOT_RUN |
| ATL-06 | Run scoped Orchestra boundary consumption against the same frozen candidate; review documentation against actual supported surfaces, record Linux receipts and cold review, and deliver a reviewable release candidate. Publication is a later action. | NOT_RUN |

Order: ATL-01 -> ATL-02 -> ATL-03 -> ATL-04 -> ATL-05 -> ATL-06. Acceptance requires a usable headless product with stated limits; new ranking, UI and Genesis features do not expand this wave.

## Shared execution and evidence rule

Both waves remain **NOT_STARTED** until scheduled after the first distributions. All new test jobs use Linux/Azure GitHub Actions; no Windows/macOS dispatch is part of this plan. Each receipt names source SHA, artifact hash, environment, exact invocation and result. A source file, test name, screenshot or earlier campaign's green result cannot substitute for a run against the new artifact. Keep failures under the finite IDs above and repair only the demonstrated blocker.

## Pinned sources

[C1]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/continuity/package.json
[C2]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/continuity/src/v2/strategy.ts
[C3]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/continuity/src/v2/archive.ts
[C4]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/continuity/src/v2/tools.ts
[C5]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/continuity/test/v2-strategy.test.ts
[C6]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/continuity/test/v2-maintenance.test.ts
[C7]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/continuity/test/v2-tools.test.ts
[A1]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/atlas/package.json
[A2]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/atlas/packages/cli/package.json
[A3]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/atlas/packages/mcp-server/package.json
[A4]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/atlas/README.md
[A5]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/atlas/packages/grounding/src/gate.ts
[A6]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/atlas/packages/kernel/src/encoder.ts
[A7]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/atlas/packages/adapter-io/package.json
[A8]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/atlas/packages/adapter-io/src/own-source.ts
[A9]: https://github.com/gustavomhss/hugr-orchestra/blob/fc8ae331eb481432f70208beb061bcbb63d1776c/modules/atlas/LICENSE
