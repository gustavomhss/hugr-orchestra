# Native capability integration

## Intent and boundary

Bring the useful practices identified in Anthropic's official plugin directory into Orchestra's existing runtime.
The owner's approval covers implementation of the recommended capabilities. It does not require importing the
directory as a runtime dependency, enabling remote services for every project, or replacing Orchestra's execution,
review, permission, skill, or telemetry systems.

Starting revision: `03b2c8e3ee52d21ba9867ed759a3928492c494c7` on `dev`.

## Source record

The implementation is native TypeScript and shipped Orchestra skills. External prompts and scripts are reference
material, not code executed by the host. Any future copied code must retain its own license and attribution.

| Source | Pinned revision | Practices adopted |
| --- | --- | --- |
| [anthropics/claude-plugins-official](https://github.com/anthropics/claude-plugins-official/tree/5b63c100df08a2fc30f728fb908b574416b08499) | `5b63c100df08a2fc30f728fb908b574416b08499` | Modernization rule/evidence linkage, paired skill evaluations, session diagnostics, focused review, interface design, conversational hook authoring |
| [langfuse/claude-observability-plugin](https://github.com/langfuse/claude-observability-plugin/tree/b5211009698fdfe79c6bbe90d6901ad255ea65d3) | `b5211009698fdfe79c6bbe90d6901ad255ea65d3` | Optional trace correlation through the existing OTLP path |
| [MicrosoftDocs/mcp](https://github.com/MicrosoftDocs/mcp/tree/f0a9478a954c9b3a7c6525a5183466902ca60731) | `f0a9478a954c9b3a7c6525a5183466902ca60731` | Official Microsoft Learn MCP connection preset |

The modernization and skill-creator reference packages use Apache-2.0. No code or prompts from `claude-security`
are included: its license does not authorize integrating that product into Orchestra. Serena and replacement agent
loops are out of scope because Orchestra already owns language services and durable agent execution. This campaign
does not import Claude-specific global settings, SDK agents, JSONL readers, or process hooks.

## Architecture decisions

1. Keep one execution plane. Sessions, `task`, the existing review host, Relay, and the merge queue remain the owners
   of execution. Evaluation reads retained native evidence and does not start an alternate scheduler or shell runner.
2. Keep authority in native tool leaves. A tool's advertisement is not permission. Bind calls to the native seat,
   calling Session and current project, and check read permission before loading another Session or artifact.
3. Keep one skill distribution path. Agent behavior belongs in the active seat's shipped tree or Maestro's shipped
   playbooks. No behavior is hidden in maintainer-only documentation or assigned to an unstaffed seat.
4. Preserve uncertainty. Missing usage is unknown, missing evidence is incomplete, and a hash-consistent file bundle
   does not prove that tests ran or that a migration is behaviorally equivalent. No evaluator becomes a release gate
   merely by returning a favorable result.
5. Reuse the existing OTLP exporter. External export is opt-in. New instrumentation contains bounded operational
   metadata, without prompt, response, tool-input, or tool-output content.
6. Keep public Protocol/HttpApi unchanged where the existing tools and MCP editor suffice. Add no global dependency
   on an external marketplace, provider, credentials, or API key.

## Work packages and acceptance

### 1. Modernization evidence

Add `maestro_assess_modernization` and shipped planning/coordination guidance. The assessment binds the requested
baseline and target commits, source rule citations, named assertions, test identities, artifact digests, output
comparisons, and retained fresh-case/canary evidence. Reads are confined to the project, bounded, and reject traversal
or symlink escapes. Duplicate identifiers, mismatched revisions, skipped tests, missing artifacts and contradictory
hashes cannot be reported as success.

Acceptance: the report distinguishes `consistent`, `incomplete`, and `contradictory`; it declares execution provenance
unverified where the input supplies only files. Existing behavioral-evaluation permission policy remains unchanged.
The native safe-file reader currently refuses capture on Windows. Qualification covers Linux acquisition and the
explicit Windows refusal; this campaign does not replace its no-follow policy with weaker filesystem reads.
An actual source-system pilot requires its source, baseline environment, data, and authorized execution; fixture tests
of the assessor do not qualify that pilot.

### 2. Paired skill evaluation

Add `maestro_evaluate_skills` over retained native child Sessions. A versioned suite defines positive and negative
trigger cases, training/holdout membership, expected skill names/content digests, repeated baseline/candidate pairs,
and deterministic assertions on the final response. The evaluator reads the actual completed skill calls and response,
checks paired inputs and provider/model identities, and obtains usage/cost/duration from native session diagnostics.
It never accepts model-supplied token totals or a self-reported assertion pass as measured evidence.

Acceptance: reused Session IDs, mixed prompts/models, incomplete or compacted histories, unexpected skill versions,
and insufficient retained evidence are surfaced. Unknown prices/usage stay unknown. Results report sample counts,
mean/standard deviation, paired deltas, assertion rates, and trigger confusion counts separately for training and
holdout. They do not claim causal attribution, generalization, independent human review, or full program correctness.
Native `task` remains the runner; the shipped evaluation playbook explains how to collect fresh runs and reserve a
holdout before editing the skill.

### 3. Session diagnostics and optional observability

Add `session_diagnostics` using bounded SQL projections of native accounting and tool state. Retain provider and
catalog cost provenance, unknown/missing fields, truncation, and elapsed-time semantics. Child traversal must stay
inside the caller's permitted Session tree and placement. No raw transcript content appears in diagnostics.

Add standard trace-specific OTLP endpoint/header configuration and bounded Session/model/usage/status attributes to
existing spans. A Langfuse guide documents connecting the existing exporter without a separate SDK or transcript
collector. Acceptance includes endpoint precedence, disabled-by-default behavior, and content exclusion.

### 4. Microsoft Learn

Offer the official `https://learn.microsoft.com/api/mcp` endpoint in the existing MCP editor. Selecting the preset
prefills a draft; the existing save, trust, permission, and connection-status flows remain authoritative. Discover
the server's current tools dynamically. Acceptance includes localized UI copy and no automatic global activation.

### 5. Review and interface design

Enrich active `archie` planning skills and existing `lucy` review leaves with concrete visual/interaction criteria,
error and empty states, accessibility, silent failures, type invariants, and test adequacy. Each addition belongs to
its current catalog domain. Acceptance: shipped trees remain valid and reachable; there is no second reviewer fanout,
new catalog taxonomy, wider tool grant, or activation of an unstaffed frontend seat.

### 6. Native hook drafting

Add `archie_draft_hook` using Relay's graph validation, hook compiler, and authoring store. Bind the draft to the calling
project, reject the global project, and normalize activation fields to inactive/unpublished. Return a reviewable draft
identifier. Execution, dry runs, publication and installation remain with the existing Relay UI and authority checks.

Acceptance: unauthorized callers, mismatched projects, malformed graphs and unsupported hooks are refused; a successful
draft has no active version and cannot execute merely because it was created. Add the shipped `archie-hook` root,
prompt routing, and Relay guidance.

## Integration sequence

1. Record this plan and keep work in isolated branches from the same baseline.
2. Implement disjoint work packages; keep the central tool/seat/playbook wiring in the integration branch.
3. Reconcile branches and review cross-cutting authority, accounting, schema and packaging boundaries.
4. Run scoped Linux Actions tests for changed areas, the required guard checks, and the applicable typecheck workflow.
   Never run repository tests locally. A full gate is required before landing the epic through the repository's
   standard workflow. The Linux/Azure-only delivery scope belongs to the separate Orchestra-SF campaign; this change
   adds no optional platform matrix or new delivery obligation.
5. Perform a cold review by a reviewer who did not author that work package, fix findings, and verify the resulting head.
6. Open a concrete PR against `dev` with evidence, remaining qualification limits and source attribution. Land through
   the native queue where available; only use the documented fallback when its host is unavailable. No production
   deployment belongs to this campaign.

## Validation record

The implementation PR records exact test/typecheck run URLs, the tested head, cold-review findings and their fixes.
This plan is a design and acceptance record; checking in this document alone does not mark any capability verified.
