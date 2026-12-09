# WP01 — pinned tracked-file consumer inventory

Baseline: `718c8c971e25d254f6f04ebe783048750b8ff6ba`. Temporary CI snapshot: `db113378b5072df1df1371c10c8003cdb46c16d2`. [Linux receipt](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48362038939), job `148510918924`: 1 pass, 0 fail, Omni positive control pass (5 spawns, 0 delegated). The snapshot added only the inventory test and CI request to the baseline; the temporary branch was cleaned by CI.

Method: tracked-file `git grep -l -I -E` over TypeScript, JavaScript, JSON/JSONC, Markdown, text, YAML and TOML files for five symbol families. The temporary inventory test path itself is excluded. All listed paths are literal matches, not automatically changed files. An inventory cannot prove absence of computed names, non-text consumers or code generated outside the checkout; compilation and conformance guard those boundaries. Relevant integration sources were inspected separately in [review-wp01.md](review-wp01.md).

| Family | Matched paths |
| --- | ---: |
| host-port | 60 |
| host-composition | 45 |
| engine-identity | 214 |
| account-ui | 49 |
| capabilities | 16 |
| Unique | 277 |

Five family counts overlap. Ownership assignment is a review queue, not a declaration of defects. Existing editor integration is explicitly out of scope: no provider IDE is required or integrated by Plugin Mode.

| Review ownership | Paths |
| --- | ---: |
| Existing IDE integration; out of scope | 1 |
| WP02/08: conformance and existing regression | 56 |
| WP03/04: composition, policy or runtime regression | 41 |
| WP03/04: extraction and Claude compatibility | 33 |
| WP03/04/08: historical provenance and metering | 13 |
| WP03/08: canonical contract and compatibility | 5 |
| WP03/08: regenerate canonical contracts | 4 |
| WP03/08: workspace, CI and architecture controls | 6 |
| WP04/06/08: deployment compatibility | 9 |
| WP05/06: shared ACP and Gemini qualification | 5 |
| WP08: docs/ownership; preserve historical evidence | 84 |
| WP08: generic consumer and UX compatibility | 18 |
| WP08: inspect compatibility; no automatic change | 2 |

## Full candidate ledger

| Path | Symbol families | Review owner |
| --- | --- | --- |
| `.github/workflows/atlas-genesis.yml` | engine-identity | WP03/08: workspace, CI and architecture controls |
| `.orchestra/skills/claude-code-maintenance/SKILL.md` | engine-identity, account-ui | WP08: docs/ownership; preserve historical evidence |
| `.orchestra/skills/claude-mode-maintenance/SKILL.md` | engine-identity, account-ui | WP08: docs/ownership; preserve historical evidence |
| `.orchestra/skills/cli-acp-maintenance/SKILL.md` | host-composition, engine-identity | WP08: docs/ownership; preserve historical evidence |
| `.orchestra/skills/conveyor-usage/SKILL.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `.orchestra/skills/maestro-maintenance/SKILL.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `.orchestra/skills/maestro-ownership/SKILL.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `.orchestra/skills/maestro-usage/SKILL.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `.orchestra/skills/server-maintenance/SKILL.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `.orchestra/skills/session-core-maintenance/SKILL.md` | host-port | WP08: docs/ownership; preserve historical evidence |
| `.orchestra/skills/system-context-maintenance/SKILL.md` | capabilities | WP08: docs/ownership; preserve historical evidence |
| `.orchestra/skills/terminal-maintenance/SKILL.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `AGENTS.md` | host-port, engine-identity | WP08: docs/ownership; preserve historical evidence |
| `apps/cli/package.json` | engine-identity | WP03/04: composition, policy or runtime regression |
| `apps/cli/src/commands/handlers/serve-runtime.ts` | host-composition, engine-identity, account-ui | WP03/04: composition, policy or runtime regression |
| `apps/cli/src/host.ts` | host-port, host-composition, engine-identity | WP03/04: composition, policy or runtime regression |
| `apps/cli/test/fixture/product-host.ts` | host-composition | WP02/08: conformance and existing regression |
| `apps/cli/test/product-host.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `apps/desktop/electron-builder.config.test.ts` | engine-identity | WP04/06/08: deployment compatibility |
| `apps/desktop/electron-builder.config.ts` | engine-identity | WP04/06/08: deployment compatibility |
| `apps/desktop/scripts/prebuild.ts` | engine-identity | WP04/06/08: deployment compatibility |
| `apps/desktop/scripts/predev.ts` | engine-identity | WP04/06/08: deployment compatibility |
| `apps/desktop/scripts/resource-paths.test.ts` | engine-identity | WP04/06/08: deployment compatibility |
| `apps/desktop/scripts/resource-paths.ts` | engine-identity | WP04/06/08: deployment compatibility |
| `apps/desktop/scripts/stage-claude.test.ts` | engine-identity | WP04/06/08: deployment compatibility |
| `apps/desktop/scripts/stage-claude.ts` | engine-identity | WP04/06/08: deployment compatibility |
| `apps/desktop/src/main/server.ts` | engine-identity | WP04/06/08: deployment compatibility |
| `apps/storybook/.storybook/mocks/app/context/language.ts` | account-ui | WP08: generic consumer and UX compatibility |
| `CONTEXT.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/architecture/evidence/modularity/linux-recovery.json` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/architecture/monolith-map.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/architecture/phase-plans/70-80-source.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/architecture/phase-plans/70-90-briefs/RD-CLAUDE.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/architecture/phase-plans/70-90-briefs/RD-CONTINUITY.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/architecture/phase-plans/70-90-briefs/RD-MAESTRO.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/architecture/phase-plans/70-90.md` | host-composition, engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/architecture/phase-plans/70c/plan-b1c.md` | host-port, host-composition, engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/architecture/phase-plans/70c/plan.md` | host-port, host-composition, engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/architecture/phase-plans/70c/r11-map.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/architecture/phase-plans/70c/w1-rules.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/architecture/phase-plans/80-90-source.md` | host-composition, engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/architecture/phase-plans/convergence.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/architecture/restructure-plan.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/architecture/source-paths.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/audits/2026-11-11-four-sol.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/audits/evidence/browser-and-claude-final-controls.json` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/audits/evidence/fourth-cold-atlas-libraries.json` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/audits/evidence/independent-review-integration.json` | host-port, engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/audits/evidence/third-cold-atlas-libraries.json` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/audits/remediation-complex-contracts.md` | host-port, host-composition, engine-identity, account-ui | WP08: docs/ownership; preserve historical evidence |
| `docs/guides/claude-mode.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/qa/engineering-audit-20261128/audit-data.json` | host-port, engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/qa/engineering-audit-20261128/evidence/integration-qualification.json` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/qa/engineering-audit-20261128/evidence/qualification-runs.json` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/qa/engineering-audit-20261128/evidence/ui-performance-r22.json` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/qa/engineering-audit-20261128/README.md` | host-port, engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/backend-specialist/research/02-claude.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/backend-specialist/research/15-community.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/backend-specialist/research/61-matt-pocock-skills.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/backend-specialist/research/63-github-plugins.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/backend-specialist/research/README.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/backend-specialist/research/skill-variants-plan.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/claude-mode-onboarding/UI-MAP.md` | host-composition, engine-identity, account-ui | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/claude-mode/meta-harness.md` | host-port, engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/lucy/build-plan.md` | host-port, engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/lucy/research/answers/15-ai-agent-artifacts.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/lucy/research/answers/19-integrations-review.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/lucy/research/answers/24-runtime-surfaces.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/lucy/research/answers/8-skills-protocols.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/lucy/research/questions/15-ai-agent-artifacts.txt` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/lucy/research/questions/19-integrations-review.txt` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/lucy/research/questions/24-runtime-surfaces.txt` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/maestro-lead/merge-queue-spike.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/maestro-lead/README.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/maestro-lead/research/01-prompt-anatomy.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/maestro-lead/research/03-board-dispatch.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/maestro-lead/research/05-production-orchestrators.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/maestro-lead/research/09-orchestration-skills.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/maestro-lead/research/10-frameworks-build-vs-adopt.md` | host-port, engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/maestro-lead/research/13-oss-orchestrator-code.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/maestro-lead/research/14-products-primary.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/plugin-mode/contract.md` | host-port, engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/terminal/agent-terminal-approval.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/terminal/agent-terminal.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/terminal/plan.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/terminal/status.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/upstream-specialist/EVIDENCE-2026-10-11.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `docs/specs/v2/session-history-benchmarks.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `modules/app-dock/src/application-tools.ts` | host-composition | WP03/04: composition, policy or runtime regression |
| `modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s4/judgments/l1-boundary/part-02.txt` | host-port | WP03/04/08: historical provenance and metering |
| `modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s4/judgments/l1-boundary/part-v2-02.txt` | host-port | WP03/04/08: historical provenance and metering |
| `modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s4/producers/l1a/protocol-source/parallel-partition.json` | engine-identity | WP03/04/08: historical provenance and metering |
| `modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s4/producers/l1a/protocol-source/references/parallel-partition.json` | engine-identity | WP03/04/08: historical provenance and metering |
| `modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s4/producers/l2b/parallel-partition.json` | engine-identity | WP03/04/08: historical provenance and metering |
| `modules/atlas/docs/design/repo-layout.md` | engine-identity | WP03/04/08: historical provenance and metering |
| `modules/atlas/packages/adapter-io/test/card-log.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `modules/atlas/packages/adapter-io/test/respawn-brief.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `modules/atlas/packages/cli/test/respawn-cli.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `modules/atlas/packages/persist/src/types.ts` | engine-identity | WP03/04/08: historical provenance and metering |
| `modules/continuity/src/v2/index.ts` | host-composition | WP03/04: composition, policy or runtime regression |
| `modules/engine-adapters/claude-code/package.json` | engine-identity | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/README.md` | host-port, host-composition, engine-identity | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/script/benchmark-delivery.ts` | host-port, engine-identity, account-ui | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/src/executable.ts` | engine-identity | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/src/sdk.ts` | engine-identity | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/src/v2/account.ts` | engine-identity, account-ui | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/src/v2/catalog.ts` | host-composition, engine-identity, account-ui | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/src/v2/context.ts` | host-port | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/src/v2/delivery.ts` | host-port | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/src/v2/host.ts` | host-port, host-composition, engine-identity, account-ui | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/src/v2/login.ts` | engine-identity, account-ui | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/src/v2/output.ts` | host-port | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/src/v2/tool-hooks.ts` | host-port | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/test/credential-access.test.ts` | engine-identity | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/test/fixture/account.ts` | engine-identity, account-ui | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/test/fixture/host-filesystem.ts` | host-port, host-composition, engine-identity, account-ui | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/test/fixture/model-eligibility.ts` | host-port, host-composition, engine-identity, account-ui | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/test/fixture/tmpdir.ts` | engine-identity | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/test/sdk-lifecycle.test.ts` | engine-identity | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/test/spawn-environment.test.ts` | engine-identity | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/test/v2-account.test.ts` | engine-identity, account-ui | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/test/v2-catalog.test.ts` | host-composition, engine-identity, account-ui | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/test/v2-context.test.ts` | host-port, host-composition, engine-identity, account-ui | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/test/v2-delivery.test.ts` | host-port | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/test/v2-host-after.test.ts` | host-port, host-composition, account-ui | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/test/v2-host-delivery.test.ts` | host-port, host-composition, account-ui | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/test/v2-host-gate.test.ts` | host-port, host-composition, account-ui | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/test/v2-host-scope.test.ts` | host-port, host-composition, account-ui | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/test/v2-host-seats.test.ts` | host-port, host-composition, account-ui | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/test/v2-host-toolkit.test.ts` | host-port, host-composition, account-ui | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/test/v2-host.fixture.ts` | host-port | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/test/v2-host.test.ts` | host-port, host-composition, account-ui | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/claude-code/test/v2-model-execution.test.ts` | host-port, engine-identity | WP03/04: extraction and Claude compatibility |
| `modules/engine-adapters/gemini/README.md` | host-port | WP05/06: shared ACP and Gemini qualification |
| `modules/engine-adapters/gemini/src/process.ts` | host-port, capabilities | WP05/06: shared ACP and Gemini qualification |
| `modules/engine-adapters/gemini/src/session.ts` | host-port, capabilities | WP05/06: shared ACP and Gemini qualification |
| `modules/engine-adapters/gemini/test/process.test.ts` | capabilities | WP05/06: shared ACP and Gemini qualification |
| `modules/engine-adapters/gemini/test/session.test.ts` | capabilities | WP05/06: shared ACP and Gemini qualification |
| `modules/maestro/coordination/package.json` | engine-identity | WP03/04: composition, policy or runtime regression |
| `modules/maestro/coordination/playbooks/maestro-orchestra/agents/custom/SKILL.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `modules/maestro/coordination/playbooks/maestro-orchestra/engines/claude-mode/SKILL.md` | host-port, engine-identity | WP08: docs/ownership; preserve historical evidence |
| `modules/maestro/coordination/playbooks/maestro-orchestra/setup/config/SKILL.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `modules/maestro/coordination/playbooks/maestro-orchestra/start/architecture/SKILL.md` | host-composition | WP08: docs/ownership; preserve historical evidence |
| `modules/maestro/coordination/src/arsenal-native.ts` | host-composition | WP03/04: composition, policy or runtime regression |
| `modules/maestro/coordination/src/v2/atlas-header-source.ts` | capabilities | WP03/04: composition, policy or runtime regression |
| `modules/maestro/coordination/src/v2/atlas-restore.ts` | capabilities | WP03/04: composition, policy or runtime regression |
| `modules/maestro/coordination/src/v2/board-drift-source.ts` | capabilities | WP03/04: composition, policy or runtime regression |
| `modules/maestro/coordination/src/v2/guide-index-source.ts` | capabilities | WP03/04: composition, policy or runtime regression |
| `modules/maestro/coordination/src/v2/research-inquiry-source.ts` | capabilities | WP03/04: composition, policy or runtime regression |
| `modules/maestro/coordination/src/v2/seats.ts` | host-composition | WP03/04: composition, policy or runtime regression |
| `modules/maestro/coordination/src/v2/team-source.ts` | capabilities | WP03/04: composition, policy or runtime regression |
| `modules/maestro/coordination/src/v2/tools/planning.ts` | engine-identity | WP03/04/08: historical provenance and metering |
| `modules/maestro/coordination/src/v2/workflow/upstream-provenance.ts` | engine-identity | WP03/04/08: historical provenance and metering |
| `modules/maestro/coordination/test/fixture/workflow-transfer.ts` | host-port, engine-identity | WP02/08: conformance and existing regression |
| `modules/maestro/coordination/test/orchestra-map.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `modules/maestro/coordination/test/v2-atlas-header.test.ts` | capabilities | WP02/08: conformance and existing regression |
| `modules/maestro/coordination/test/v2-guide.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `modules/maestro/coordination/test/v2-upstream-provenance.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `modules/specialists/jimmy/HANDOFF.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `modules/specialists/jimmy/QUALITY-PILOT-CLAUDE.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `modules/specialists/jimmy/SWE-QA-PRO.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `native/omni/docs/orchestra-integration.md` | engine-identity | WP08: inspect compatibility; no automatic change |
| `native/omni/docs/research/pain.md` | engine-identity | WP08: inspect compatibility; no automatic change |
| `package.json` | engine-identity | WP03/08: workspace, CI and architecture controls |
| `packages/app-shell/e2e/orchestra/atlas-ownership-native.runtime.ts` | engine-identity, account-ui | WP02/08: conformance and existing regression |
| `packages/app-shell/e2e/orchestra/chapter-agents.fixture.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/app-shell/e2e/orchestra/chapter-providers.spec.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/app-shell/e2e/performance/atlas/atlas-native.runtime.ts` | engine-identity, account-ui | WP02/08: conformance and existing regression |
| `packages/app-shell/src/components/dialog-connect-provider.tsx` | account-ui | WP08: generic consumer and UX compatibility |
| `packages/app-shell/src/components/dialog-select-model-unpaid-v2.tsx` | account-ui | WP08: generic consumer and UX compatibility |
| `packages/app-shell/src/components/session/session-context-metrics.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/app-shell/src/components/session/session-context-metrics.ts` | engine-identity | WP08: generic consumer and UX compatibility |
| `packages/app-shell/src/context/global-sync/utils.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/app-shell/src/context/global-sync/utils.ts` | engine-identity | WP08: generic consumer and UX compatibility |
| `packages/app-shell/src/hooks/model-execution.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/app-shell/src/hooks/model-execution.ts` | engine-identity | WP08: generic consumer and UX compatibility |
| `packages/app-shell/src/i18n/orchestra-chapters/providers.ts` | engine-identity, account-ui | WP08: generic consumer and UX compatibility |
| `packages/app-shell/src/orchestra/chapters/agents-profile.tsx` | engine-identity | WP08: generic consumer and UX compatibility |
| `packages/app-shell/src/orchestra/chapters/agents-roster.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/app-shell/src/orchestra/chapters/atlas/v2/original-content-translation-data.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/app-shell/src/orchestra/chapters/claude-mode-account.ts` | engine-identity, account-ui | WP08: generic consumer and UX compatibility |
| `packages/app-shell/src/orchestra/chapters/claude-mode.test.ts` | engine-identity, account-ui | WP02/08: conformance and existing regression |
| `packages/app-shell/src/orchestra/chapters/claude-mode.tsx` | engine-identity, account-ui | WP08: generic consumer and UX compatibility |
| `packages/app-shell/src/orchestra/chapters/providers-list.tsx` | account-ui | WP08: generic consumer and UX compatibility |
| `packages/app-shell/src/orchestra/chapters/providers.tsx` | account-ui | WP08: generic consumer and UX compatibility |
| `packages/app-shell/src/orchestra/claude-mode-entry.ts` | engine-identity, account-ui | WP08: generic consumer and UX compatibility |
| `packages/app-shell/src/orchestra/use-claude-mode.ts` | account-ui | WP08: generic consumer and UX compatibility |
| `packages/app-shell/src/pages/new-session/new-session-view.tsx` | account-ui | WP08: generic consumer and UX compatibility |
| `packages/app-shell/src/pages/session/composer/prompt-model-selection.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/app-shell/src/pages/session/orchestra-governance-contract.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/app-shell/src/pages/session/tasks-data.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/app-shell/src/testing/model-execution-fixture.ts` | engine-identity | WP08: generic consumer and UX compatibility |
| `packages/app-shell/src/v2-wire/config.ts` | engine-identity | WP08: generic consumer and UX compatibility |
| `packages/app-shell/src/v2-wire/maestro.ts` | engine-identity | WP08: generic consumer and UX compatibility |
| `packages/app-shell/test-browser/model-execution-context.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/app-shell/test-browser/model-execution-selection.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/client/src/contract.ts` | engine-identity, account-ui | WP03/08: canonical contract and compatibility |
| `packages/client/src/generated-effect/client.ts` | engine-identity, account-ui | WP03/08: regenerate canonical contracts |
| `packages/client/src/generated/client.ts` | engine-identity, account-ui | WP03/08: regenerate canonical contracts |
| `packages/client/src/generated/types.ts` | engine-identity, account-ui | WP03/08: regenerate canonical contracts |
| `packages/core/package.json` | engine-identity | WP03/04: composition, policy or runtime regression |
| `packages/core/README.md` | host-composition, engine-identity | WP08: docs/ownership; preserve historical evidence |
| `packages/core/src/board/execution.ts` | engine-identity | WP03/04/08: historical provenance and metering |
| `packages/core/src/board/spend.ts` | engine-identity | WP03/04/08: historical provenance and metering |
| `packages/core/src/claude-code-account.ts` | host-composition, engine-identity, account-ui | WP03/04: composition, policy or runtime regression |
| `packages/core/src/config.ts` | engine-identity | WP03/04: composition, policy or runtime regression |
| `packages/core/src/config/agent.ts` | engine-identity | WP03/04: composition, policy or runtime regression |
| `packages/core/src/config/upgrade/agent.ts` | engine-identity | WP03/04: composition, policy or runtime regression |
| `packages/core/src/effect/app-node-builder.ts` | host-composition | WP03/04: composition, policy or runtime regression |
| `packages/core/src/host.ts` | engine-identity, account-ui | WP03/04: composition, policy or runtime regression |
| `packages/core/src/host/catalog-availability.ts` | host-composition | WP03/04: composition, policy or runtime regression |
| `packages/core/src/instruction-context.ts` | capabilities | WP03/04: composition, policy or runtime regression |
| `packages/core/src/location-services.ts` | host-composition | WP03/04: composition, policy or runtime regression |
| `packages/core/src/mcp/provided.ts` | host-composition | WP03/04: composition, policy or runtime regression |
| `packages/core/src/model-execution.ts` | host-port | WP03/04: composition, policy or runtime regression |
| `packages/core/src/research/seat-tools.ts` | engine-identity | WP03/04: composition, policy or runtime regression |
| `packages/core/src/review/seat-tools.ts` | engine-identity | WP03/04: composition, policy or runtime regression |
| `packages/core/src/session/README.md` | host-port, engine-identity | WP08: docs/ownership; preserve historical evidence |
| `packages/core/src/session/runner/execution-host.ts` | host-port, host-composition, engine-identity | WP03/04: composition, policy or runtime regression |
| `packages/core/src/session/runner/host-authorization.ts` | host-port | WP03/04: composition, policy or runtime regression |
| `packages/core/src/session/runner/host-memory.ts` | host-port | WP03/04: composition, policy or runtime regression |
| `packages/core/src/session/runner/hosted-call.ts` | host-port | WP03/04: composition, policy or runtime regression |
| `packages/core/src/session/runner/index.ts` | host-port | WP03/04: composition, policy or runtime regression |
| `packages/core/src/session/runner/llm.ts` | host-port, engine-identity | WP03/04: composition, policy or runtime regression |
| `packages/core/src/system-context/builtins.ts` | capabilities | WP03/04: composition, policy or runtime regression |
| `packages/core/src/system-context/registry.ts` | capabilities | WP03/04: composition, policy or runtime regression |
| `packages/core/src/tool/task.ts` | host-port | WP03/04: composition, policy or runtime regression |
| `packages/core/src/util/task-tool.ts` | engine-identity | WP03/04/08: historical provenance and metering |
| `packages/core/test/board-execution.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/core/test/board-spend.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/core/test/config/agent.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/core/test/config/config-global.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/core/test/fixture/capability-schedule-authority.ts` | host-port, engine-identity | WP02/08: conformance and existing regression |
| `packages/core/test/fixture/tool-task.ts` | host-port, engine-identity | WP02/08: conformance and existing regression |
| `packages/core/test/hosted-toolkit.test.ts` | host-port, engine-identity | WP02/08: conformance and existing regression |
| `packages/core/test/session-runner-execution-host-mcp.test.ts` | host-port, engine-identity | WP02/08: conformance and existing regression |
| `packages/core/test/session-runner-execution-host-ports.test.ts` | host-port, engine-identity | WP02/08: conformance and existing regression |
| `packages/core/test/session-runner-execution-host.test.ts` | host-port, engine-identity | WP02/08: conformance and existing regression |
| `packages/core/test/session-runner-harness.ts` | host-port | WP02/08: conformance and existing regression |
| `packages/core/test/session-runner-snapshot-overlap.test.ts` | host-port, engine-identity | WP02/08: conformance and existing regression |
| `packages/core/test/session-runner-tool-registry.test.ts` | host-port, engine-identity | WP02/08: conformance and existing regression |
| `packages/core/test/session-scope.test.ts` | host-port, engine-identity | WP02/08: conformance and existing regression |
| `packages/core/test/tool-task-cold.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/core/test/tool-task-plugin-routing.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/core/test/tool-task.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/plugin/src/wire.ts` | engine-identity | WP03/08: canonical contract and compatibility |
| `packages/protocol/src/groups/config.ts` | engine-identity | WP03/08: canonical contract and compatibility |
| `packages/protocol/src/groups/provider.ts` | engine-identity, account-ui | WP03/08: canonical contract and compatibility |
| `packages/schema/src/agent.ts` | engine-identity | WP03/08: canonical contract and compatibility |
| `packages/schema/src/upstream-attribution.ts` | engine-identity | WP03/04/08: historical provenance and metering |
| `packages/schema/test/model-execution.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/schema/test/upstream-attribution.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/script/test/test-plan.test.ts` | capabilities | WP02/08: conformance and existing regression |
| `packages/sdk-next/README.md` | host-composition | WP08: docs/ownership; preserve historical evidence |
| `packages/sdk-next/src/orchestra.ts` | host-composition, engine-identity, account-ui | WP03/04: composition, policy or runtime regression |
| `packages/sdk-next/test/embedded-custody-options.test.ts` | host-composition | WP02/08: conformance and existing regression |
| `packages/sdk-next/test/fixture/embedded-custody.ts` | host-composition | WP02/08: conformance and existing regression |
| `packages/server/README.md` | host-composition | WP08: docs/ownership; preserve historical evidence |
| `packages/server/src/handlers/model.ts` | host-composition | WP03/04: composition, policy or runtime regression |
| `packages/server/src/handlers/provider.ts` | host-composition, engine-identity, account-ui | WP03/04: composition, policy or runtime regression |
| `packages/server/src/routes.ts` | host-composition, engine-identity, account-ui | WP03/04: composition, policy or runtime regression |
| `packages/server/test/account-mcp-http.test.ts` | engine-identity, account-ui | WP02/08: conformance and existing regression |
| `packages/server/test/config-project-http.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/server/test/http-extensions.test.ts` | engine-identity, account-ui | WP02/08: conformance and existing regression |
| `packages/server/test/httpapi-exercise/catalog.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/server/test/httpapi-exercise/environment.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/server/test/httpapi-exercise/recovery-fixture.ts` | host-composition | WP02/08: conformance and existing regression |
| `packages/server/test/model-execution-fixture.ts` | host-port, engine-identity | WP02/08: conformance and existing regression |
| `packages/server/test/model-execution-http.test.ts` | engine-identity | WP02/08: conformance and existing regression |
| `packages/tui/src/context/editor.ts` | engine-identity | Existing IDE integration; out of scope |
| `packages/tui/test/cli/cmd/tui/model-execution-context.test.tsx` | engine-identity | WP02/08: conformance and existing regression |
| `perf/weight-hunt.md` | engine-identity | WP08: docs/ownership; preserve historical evidence |
| `schema/config.json` | engine-identity | WP03/08: regenerate canonical contracts |
| `script/module-architecture.json` | engine-identity | WP03/08: workspace, CI and architecture controls |
| `script/module-registry.json` | engine-identity | WP03/08: workspace, CI and architecture controls |
| `script/spawn-allowlist.json` | engine-identity | WP03/08: workspace, CI and architecture controls |
| `turbo.json` | engine-identity | WP03/08: workspace, CI and architecture controls |
