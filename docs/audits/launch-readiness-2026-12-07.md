# Launch readiness — remediation ledger

Baseline: `df35be4d8466db9eca2dec566b91456891145d2f` (dev, 2026-12-07 São Paulo).
This campaign covers launch remediation, not a new feature program. Sandbox architecture is explicitly deferred to a separate owner-approved campaign. Existing safety boundaries remain unchanged.

## Evidence contract

A source observation, a fixture run, an installed journey and a signed release are distinct evidence classes. Only a passing applicable installed journey on the exact release candidate qualifies a customer-facing claim. Record source/tree, artifact identity, OS/architecture, scenario, raw result/run and remaining limitations. Never count skipped, historical, simulated or unrelated evidence as a new pass. A failure remains open until a scoped repair and positive/negative controls pass. An unavailable capability must be documented and excluded from the launch claim, or implemented and qualified before it is claimed. Do not change the advertised scope silently.

Statuses: SOURCE_CONFIRMED, FIX_COMMITTED, IN_OTHER_CAMPAIGN, NEEDS_PROOF, BLOCKED, NOT_RUN, PASS. PASS requires evidence under the contract above; historical evidence is noted separately.

## First pass

| ID | Observation / ownership | Status | Closure evidence |
| --- | --- | --- | --- |
| LR-01 | Code review is staffed and declares three native roots plus team-stack; README and limits falsely said no tree. Backend is the stable id, not its configurable display label. Four other definitions (patty, billy, rosie, frankie) are explicitly unstaffed. | FIX_COMMITTED (docs only) | Enumerate packaged roots and descendants per staffed seat, effective skill permissions, actual dispatch and tool capability. Confirm unstaffed roles are not presented as runnable. |
| LR-02 | Jimmy declares exactly two native roots, not the totality of its native research tools. Live seat declares no skills and is direct-only. Inventory shared trees, upstream arsenal, MCP and native tools separately. | SOURCE_CONFIRMED | Reconcile release artifact manifests, seat runtime catalogs, tools and UI; no dummy skill inflation. Verify at least one representative journey per advertised capability. |
| LR-03 | Native session routing has three branches, while model-layer adapters cover more protocols. The limits guide is correct in substance. | SOURCE_CONFIRMED | Test advertised provider/engine combinations through session model selection, streamed turn, tool call/result, error and cancellation. Unrouted protocols must remain explicitly unavailable; implementation requires real auth/framing support, not a flag change. |
| LR-04 | Relay authoring admission rejects human work packages with 409 step-unsupported; binding also holds them. | SOURCE_CONFIRMED | If included in launch scope, implement durable human wait, authenticated decisions, stale/duplicate decision rejection, restart/resume, cancel and negative controls. Until then, remove runnable claims and make the refusal clear before execution. |
| LR-05 | Relay/Maestro guarantees are broader than admission. PR #1802 addresses tool continuation; PR #1924 may touch shared execution ownership. | NEEDS_PROOF | Verify contract enforcement, per-step skills, evaluators, telemetry, persisted checkpoint, recovery and escalation without skipping or duplicate settlement. Coordinate with existing work before editing common runner files. |
| LR-06 | Atlas reader verifies the selected Genesis generation and mounted artifacts; evaluation configs explicitly did not recover the historical store. Not evidence of loss. Existing PRs #1291 and #1779 and workflow genesis-knowledge-recovery.yml are relevant; #1931 records nine-format installed Atlas UI qualification, not historical corpus completeness. | IN_OTHER_CAMPAIGN | Recover authoritative corpus or document exact unrecoverable scope; manifest and digests, per-type counts, index/read parity, source citations, ownership skill generation/discovery, actual consumption in a fresh installed session. Keep fixtures separate. |
| LR-07 | Omni final-head r23 integration was blocked at K4; candidate Darwin/Windows qualification remains incomplete in GUARANTEES.md. | NEEDS_PROOF | Separate standalone and embedded contracts; require candidate-specific spawn/stop/cancel/restart, PTY where supported, installation and native conformance evidence for each advertised target. Never inherit stale performance results. |
| LR-08 | Electron windows have context isolation, sandbox and no Node integration; privileged renderer origin checked. Full CSP is report-only. | SOURCE_CONFIRMED | Inspect all privileged IPC/preload/navigation/dock boundaries, demonstrate packaged application behavior with CSP enforcement, prove negative controls and no feature regression. Do not modify sandbox architecture here. |
| LR-09 | First-run project/trust/model onboarding exists, distinct from a product account signup journey. Desktop startup work overlaps PRs #1812, #1824, #1834. | NEEDS_PROOF | Clean installation, first start, project trust, model connection, real session, error recovery and update. Product account registration only if required for the approved beta; no fabricated authentication flow or claim. |
| LR-10 | Desktop 0.3.9 macOS both architectures were signed and notarized; Windows signing steps were skipped. README and limits were stale. | FIX_COMMITTED (docs only) | Preserve original release receipts; qualify exact new candidate signing, installation and updates. Windows signing is an external prerequisite if required, not a source-only fix. |
| LR-11 | Remaining advertised surfaces: Composer, Dock, Activity Monitor, Live, continuity, Lean integration, distribution and updates. Existing UX PR #1769 and Atlas PR #1784 overlap. | NOT_RUN | Map each advertised journey to installed positive/negative controls, artifacts, and an owner. No blanket PASS from the existing suite. |
| LR-12 | User-facing documentation and release claims must agree with effective runtime. | FIX_COMMITTED (initial corrections) | Reconcile README, guides, release notes and external launch material against final evidence; no undocumented limitation or unsupported marketing claim. |

## Source and historical receipts

- `modules/maestro/coordination/src/seats/{index,lucy,jimmy,live,patty,billy,rosie,frankie}.ts`; `seat-skills-module.ts` and `seat-skill-content.ts` in the parent directory; `packages/core/src/skill.ts` filters available skills by permission and session scope.
- `packages/core/src/session/runner/model.ts` lines 155–199 and `docs/guides/models.md`: actual native routes.
- `packages/core/src/relay-workflow-binding.ts` lines 76–78 and 153–162.
- `packages/core/src/atlas-genesis.ts` lines 41–114; `.atlas-knowledge-run.json`, `.atlas-usage-run.json`; [Atlas installed qualification #1931](https://github.com/gustavomhss/hugr-orchestra/pull/1931).
- `native/omni/GUARANTEES.md`: r23 [run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47202778615), historical results preserved.
- `apps/desktop/src/main/windows.ts` lines 225–230 and 277–282; `renderer-origin.ts` lines 45–72; `ipc-trusted-sender.ts`.
- [Public Desktop 0.3.9](https://github.com/gustavomhss/hugr-orchestra/releases/tag/desktop-v0.3.9) and [producer run 46486365294](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46486365294): original source d56b6c5bb401785814fb3a07ee9cb9687afe0263; mac-arm64 and mac-x64 signature/Gatekeeper/notarization steps successful; Windows signing steps skipped. [Draft 0.3.10 receipt](https://github.com/gustavomhss/hugr-orchestra/releases/tag/release-candidate-v0.3.10) is not a public release.

## Execution and integration

Use isolated branches, read AGENTS.md and applicable ownership skills before touching code, and avoid competing writes to another campaign's owned paths. Scope each fix and its negative controls; use GitHub Actions for tests, full epic suite once after integration, and review the final candidate against the actual artifact bytes. Existing native platform receipts can establish historical facts; do not initiate new Windows/macOS runners under this campaign without explicit authority. If Linux-only testing cannot establish a native claim, mark it NOT_RUN or BLOCKED, not PASS. Do not waive Guardrail findings or relax tests. Do not promote or publish a release from this ledger.

Initial commits change only documentation. No production runtime fix, current candidate qualification or release approval is claimed.
