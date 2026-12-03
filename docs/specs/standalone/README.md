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
| 1 | Omni: developers using terminals, editors and agents | Install-once discovery and automatic Linux Bash work sessions, plus the existing process SDK | Agent-independent onboarding; verified session ownership and explicit external observed coverage | [Omni plan](omni.md), [usage guide](../../guides/omni-standalone.md) |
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
- Omni has a standalone service guide, a source-based SDK guide, and an explanation of its Orchestra integration.
- The Linux Omni service has an installed-consumer/systemd proof with [retained receipts](../../../native/omni/docs/evidence/service-2026-12-02/README.md).
- The 14 installed Linux Bash session scenarios, including an unmodified public agent, passed at historical source `1a0139b2e87d38dec9f808deb6aa1ea4f3f38510`; [exact receipts](../../../native/omni/docs/evidence/session-2026-12-02/README.md) also preserve the separate mechanism proof and qualify new supported work sessions. The current SDK/release lane does not rerun those scenarios.
- **Omni integration is BLOCKED after r21 formatting:** head `ebf67632c99c3ff8280c5ddafd603f0065138230`, [run 47155910657](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47155910657), stopped at rustfmt, fourth of 51 canonical release stages, on one hunk in `codec/frame_tests.rs`. Clippy, canonical test suites, the five new frame controls, original Rust/Node K4 and later x64 glibc pack/installed SDK/executed-doc stages were NOT_RUN in that lane. The literal CI correction requires a later original gate and establishes no performance result.
- **Retained r20 K4 FAIL:** head `d9df4447a6d07c7193a946df435b7216928590e0`, [run 47150206972](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47150206972), failed original Rust K4 time to PID (505.642 µs against 470.969 µs). Rust round trip and both Node metrics passed. Its x64 glibc pack/installed SDK/executed-doc stages after K4 were NOT_RUN; identical r19 binaries do not override the failure.
- Omni's historical Linux runtime evidence passed at `30b009cae572990ed495694f2a442b30eadec45e`, run `47144708713`: source contracts and installed SDK on four targets, with full QA and original K4 on x64 glibc. The [qualification report](../../../native/omni/docs/evidence/qualification-2026-12-03/README.md) retains exact coverage, artifacts and limitations.
- Each plan distinguishes inspected implementation from a newly installed and tested standalone artifact.
- Follow-on waves have a recorded boundary; they are not dependencies of Omni's release candidate.

The original documentation preparation is carried forward with the approved Omni service and automatic-session implementation.
Their dedicated Linux workflows qualify the observer and the new session boundary separately. The remaining candidates are still preparation only.
No registry upload, release tag, new public repository or direct mirror mutation is part of this work.

## Work packages and completion

| Candidate | Finite tasks | Current state | Candidate completion |
| --- | --- | --- | --- |
| Omni | OMN-01 through OMN-07; bounded SERVICE, SESSION and QUALIFY deliveries | r21 formatting blocks integration, new frame controls/K4 NOT_RUN; r20 K4 FAIL, Linux observer, historical 14-session proof and Linux PASS at `30b009ca` retained; full eight-target release partial | Identified main/native tarballs, matching source/version, applicable platform evidence and a reproducible external install |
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
This campaign packet lives outside the mirrored subtree. The service code and its native documentation live
inside `native/omni` and reach the existing mirror through the canonical automation.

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

Run the base-owned Guardrail workflow for the whole change. Omni's separate Linux service and SDK gates supply
runtime evidence; the documentation check alone does not qualify a standalone artifact.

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

The active candidate remains Omni. The bounded QUALIFY work supplies Linux source-contract and workload
evidence under OMN-02 through OMN-06. Product receipts belong to `30b009ca`; the documentation/evidence head
requires its own applicable Linux checks. Canonical integration and exact mirror comparison are recorded in
[PR #1843](https://github.com/gustavomhss/hugr-orchestra/pull/1843).

Publication still requires the remaining release metadata and platform evidence. Preparing or merging this
work does not execute OMN-07, close the full eight-target candidate or start Relay.
