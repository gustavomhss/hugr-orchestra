# HuGR standalone preparation

Prepared on 2026-12-02 from Orchestra [`fc8ae331eb481432f70208beb061bcbb63d1776c`](https://github.com/gustavomhss/hugr-orchestra/tree/fc8ae331eb481432f70208beb061bcbb63d1776c).

Tracking issue: [#1828](https://github.com/gustavomhss/hugr-orchestra/issues/1828).

This campaign turns the standalone assessment into bounded release work. The preparation delivers a product
boundary, a dependency cut, an external-consumer scenario and acceptance criteria for each candidate.
Extraction, new artifact qualification and publication are separate milestones and remain open where stated.

## Release order

Lean continues in the owner's existing publication stream. The next candidate is **Omni**, followed by **Relay**
and the **Arsenal/TechLead pure SDK and MCP adapter**. Work on one release candidate at a time; the later waves
are recorded so they do not become implicit requirements of the first launch.

| Order | Candidate and user | Smallest useful standalone | Why this position | Preparation |
| --- | --- | --- | --- | --- |
| 1 | Omni: authors of CLIs, agents, test harnesses and terminals | Existing native process library and Node binding: run, stream, supervise and stop a process tree | Already has a separate mirror, public API and packaging machinery; current work is distribution qualification and clear onboarding | [Omni plan](omni.md), [usage guide](../../guides/omni-standalone.md) |
| 2 | Relay: authors of existing agent workflows | Python LangGraph adapter, integrity CLI and an explicitly separate shell gate/audit bundle | Useful independently of a new orchestration framework; remaining packaging and behavioral boundaries are identifiable | [Relay plan](relay.md) |
| 3 | Arsenal/TechLead: authors and reviewers of multi-agent work plans | SDK and stdio MCP adapter for 15 existing pure plan/contract operations | Small deterministic benefit with no model account, database or process host | [Arsenal plan](arsenal.md) |
| 4 | Continuity: authors of long-running agent hosts | Archive, selective context reduction and recall through explicit host ports | Strong complement to Lean, but requires a real cut through Core/Session/LLM dependencies | [Continuity plan](continuity-atlas.md#continuity-recoverable-context-for-long-agent-tasks) |
| 5 | Atlas: teams maintaining code-grounded project knowledge | A headless CLI/MCP distribution with an explicit supported-surface matrix | Valuable product, with a larger package, persistence and onboarding surface | [Atlas plan](continuity-atlas.md#atlas-a-headless-code-knowledge-product) |
| 6 | Lucy evidence: authors of review and analysis tools | SARIF normalization, base/head comparison, deduplication and retained findings | A bounded library can stand alone; the complete review runtime is a separate product | [Evidence-library plan](lucy-evidence.md) |

These priorities are the campaign's engineering judgment, not measured market demand. Repository and registry
names other than the existing Omni mirror remain working labels until ownership is checked. Arsenal must
reconcile its existing TechLead origin before a second identity is selected.

## What is ready now

- The scope, exclusions, source references and finite tasks are documented for all six candidates.
- Omni has a source-based usage guide with `run()` and `spawn()` examples and an explanation of its Orchestra integration.
- Each plan distinguishes inspected implementation from a newly installed and tested standalone artifact.
- Follow-on waves have a recorded boundary; they are not dependencies of Omni's release candidate.

No extraction or package build was performed by this documentation change. No registry upload, release tag,
new public repository, mirror mutation or operating-system qualification run is part of it.

## Work packages and completion

| Candidate | Finite tasks | Current state | Candidate completion |
| --- | --- | --- | --- |
| Omni | OMN-01 through OMN-07 | Source/manifest inspected; candidate qualification `NOT_RUN` | Identified main/native tarballs, matching source/version, applicable platform evidence and a reproducible external install |
| Relay | REL-01 through REL-08 | REL-01 source scope recorded; new qualification `NOT_RUN` | Identified wheel and shell bundle with separate integrity/acceptance semantics and external Linux receipts |
| Arsenal | ARS-01 through ARS-07 | Extraction and qualification `NOT_RUN` | Exactly the selected SDK/MCP operations installed outside Orchestra, with one shared implementation |
| Continuity | CON-01 through CON-05 | `NOT_STARTED`; qualification `NOT_RUN` | One external host and recoverable archive/recall behavior with preserved Orchestra adapter behavior |
| Atlas | ATL-01 through ATL-06 | `NOT_STARTED`; qualification `NOT_RUN` | Usable headless artifact, supported-command matrix and a cold-repository onboarding example |
| Lucy evidence | LUC-01 through LUC-06 | `NOT_STARTED`; qualification `NOT_RUN` | Pure report-processing artifact with explicit exclusions and retained-item accounting |

Preparation closes with this reviewable packet. A candidate closes only when its listed criteria pass for an
identified artifact. New features do not silently expand these tasks. Assign each demonstrated blocker to an
existing task; create separate work for a later extension.

## Distribution and ownership

Orchestra remains the source of truth during extraction. A future change of ownership must name the canonical
repository and the exact revision consumed by Orchestra. Avoid two hand-maintained implementations.

Omni already has a read-only publication mirror, [hugr-omni](https://github.com/gustavomhss/hugr-omni).
Changes belong in `native/omni` in Orchestra and reach that mirror through the existing workflow.
This packet lives outside the mirrored subtree; it does not change Omni's native code or release automation.

Each candidate must carry the license and attribution of the code it actually ships. Omni declares
`MIT OR Apache-2.0`; Arsenal carries Apache-2.0 and its TechLead adaptation notice; Atlas has its own Apache-2.0
license. Root-level MIT does not replace these module declarations. Resolve the remaining candidates' file and
dependency inventory as part of their named packaging task, without creating an open-ended legal campaign.

## Evidence contract

`SOURCE_VERIFIED` and `EVIDENCED` both mean a source or test file was inspected at the stated SHA.
They do not mean the test was executed. `NOT_RUN` means a new qualification receipt is absent. Historical
evidence retains its original source SHA, artifact and platform scope; it is not silently promoted to a new release.

For each candidate, retain one receipt with:

- Source repository, commit, package identity and version.
- Artifact filename, SHA-256, shipped-file manifest and effective dependency/license inventory.
- Supported runtime/platform and exact CI command, job URL and result.
- A consumer install outside the Orchestra checkout using the same artifact.
- The small public example, observed output and declared limitations.

New verification in this campaign uses **Linux/Azure GitHub Actions**. Do not run local runtime tests or dispatch
Windows/macOS jobs. Omni's current eight-target release contract still applies: missing evidence for other
targets stays open until usable existing receipts are recovered or later work is explicitly authorized. Linux
success does not qualify a macOS or Windows artifact.

For this documentation PR, run the normal base-owned Guardrail workflow and inspect the diff and links.
That result validates the documentation change's repository rules, not any standalone's runtime contract.

## Publication handoff

Before publication, assemble the concrete version, names, tarballs and receipts. For Omni, follow the existing
`omni-release` skill's owner approval step for that exact release. Do not ask for a hypothetical publication
decision while preparation work is still possible. Uploading packages, creating release tags and making a new
repository public are not consequences of merging this documentation.

The public README for each candidate should let a new user answer four questions quickly: what problem it
solves, how to install this artifact, how to run the smallest useful example, and what it does not guarantee.
Keep the first demonstration independent of an Orchestra installation and provider credentials wherever the
product boundary allows it.

## Deferred extractions

CodeMode and the HTTP-recorder/Effect infrastructure are not new HuGR flagship candidates in this campaign:
the assessment found substantial inherited implementations. A future release would need a specific new
contribution, with [upstream attribution](../../../NOTICE) and file-level provenance preserved. Read/App Dock and persona configurations remain outside
this release sequence. No CookieJar implementation was established in the inspected tree, so it has no
implementation task here.

The next executable task is **OMN-01**: reconcile the existing release metadata and recover artifact-specific
evidence, then build and qualify the permitted Linux candidate under OMN-03/OMN-04. Release execution must
respect any instructions scoped to `native/omni`; this docs-only preparation changes none of them.
