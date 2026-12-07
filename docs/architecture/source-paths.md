# Repository map

Choose what you want to change below. Each module README describes its responsibility, public entry points and dependencies. [Build and contribute](../../CONTRIBUTING.md) · [Skill catalog](skills.md) · [Repository rules](../../AGENTS.md).

## Product implementation

| I want to work on… | Start here |
| --- | --- |
| Desktop startup, windows, IPC or packaging | [Desktop](../../apps/desktop/README.md) |
| App screens, navigation or client state | [App shell](../../packages/app-shell/README.md); shared [UI components](../../packages/ui/README.md) |
| Browser bootstrap or the terminal interface | [Web](../../apps/web/README.md); [TUI](../../packages/tui/README.md) |
| Command-line commands or the daemon | [CLI](../../apps/cli/README.md) |
| Sessions, tools, permissions, configuration or storage | [Core](../../packages/core/README.md) and its domain ownership map |
| Skill discovery, scoped access or skill-file edits | Core's [Skill entry](../../packages/core/src/skill.ts) and [implementation](../../packages/core/src/skill/) |
| Backend toolkit packs, recipes or generators | [Backend toolkit](../../modules/backend-toolkit/README.md) |
| Data contracts or HTTP endpoints | [Schema](../../packages/schema/README.md) → [Protocol](../../packages/protocol/README.md) → [Server](../../packages/server/README.md); generated [Client](../../packages/client/README.md) |
| Maestro, seat definitions, board or merge queue | [Coordination](../../modules/maestro/coordination/README.md) |
| Workflows, step checks or ledger | [Relay](../../modules/relay/README.md) |
| Project knowledge, provenance or memory | [Atlas](../../modules/atlas/README.md) |
| Context summaries, masking or recall | [Continuity](../../modules/continuity/README.md) |
| MCP Dock, embedded browser or Linux workspace | [App dock](../../modules/app-dock/README.md) |
| Claude Code execution | [Claude Code host](../../modules/engine-adapters/claude-code/README.md) |
| Native process supervision or terminals | [Omni](../../native/omni/README.md) |
| Embedded hosts or plugins | [SDK](../../packages/sdk-next/README.md); [Plugin API](../../packages/plugin/README.md) |
| Builds, CI or repository checks | [Repository tooling](../../script/README.md); [Guardrails](../../script/guards/README.md) |

## Skills and contributor guidance

The [skill catalog](skills.md) lists every tracked skill source by owner, purpose and lifecycle. Start there to distinguish instructions shipped with Orchestra from instructions for working on this repository.

| I need… | Authored source |
| --- | --- |
| A specialist's shipped skills | [Specialists](../../modules/specialists/): [backend](../../modules/backend-toolkit/skills/), [archie](../../modules/specialists/archie/skills/), [jimmy](../../modules/specialists/jimmy/skills/), [lucy](../../modules/specialists/lucy/skills/); shared [team](../../modules/specialists/team/skills/) |
| Maestro's shipped playbooks | [Coordination playbooks](../../modules/maestro/coordination/playbooks/) |
| Maintenance, ownership or contributor usage instructions | [Repository skills](../../.orchestra/skills/); for seat trees, [seat-skill-tree-maintenance](../../.orchestra/skills/seat-skill-tree-maintenance/SKILL.md) |
| Claude-specific contributor instructions | [Root Claude skills](../../.claude/skills/) and [Atlas Claude skills](../../modules/atlas/.claude/skills/), classified separately in the catalog |
| Module-specific skills, proposals or skill fixtures | [Skill catalog](skills.md), including each source's runtime availability |

The [seat definitions](../../modules/maestro/coordination/src/seats/) declare shipped root grants. A directory's presence alone does not grant a skill to a seat. Keep contributor documentation beside `skills/`: every file inside a shipped tree becomes part of its payload.

## Guides, tests and retained evidence

| Material | Where to read it |
| --- | --- |
| How to use the product | [User guides](../guides/README.md) |
| Design decisions and historical implementation plans | [Specs](../specs/) and each module's documentation; use the product table above for current code |
| Frozen Relay parity fixtures | [Golden format and oracle](../../modules/relay/test/golden/FORMAT.md) |
| Atlas campaign receipts and original archives | [Atlas execution evidence](../specs/atlas-2/execution/evidence/); example [R36 performance receipt](../specs/atlas-2/execution/evidence/r36/performance/README.md) |
| Omni qualification and release receipts | [Omni evidence](../../native/omni/docs/evidence/); example [qualification record](../../native/omni/docs/evidence/qualification-2026-12-03/README.md) |
| Retention ownership and externally stored recovery copies | [Evidence and recovery index](../archives/README.md) |

## Reading an older path

Historical plans, research reports and qualification records keep the paths, revisions and claims they inspected. Use this translation to locate current implementation; keep the original anchors when citing or updating a historical record.

| Historical prefix | Current location |
| --- | --- |
| `packages/orchestra/` | Split among the owning packages in the product table; look up the symbol in its current domain |
| `foundation/atlas/` | [modules/atlas](../../modules/atlas/) |
| `packages/jimmy-specialist/` | [modules/specialists/jimmy](../../modules/specialists/jimmy/) |
| `packages/lucy-specialist/` | [modules/specialists/lucy](../../modules/specialists/lucy/) |

The [Omni handoff](../../native/omni/HANDOFF.md), [integration plan](../../native/omni/docs/ux/WP10-orchestra-integration.md), [migration reference](../../native/omni/skills/omni-migrate/references/orchestra.md) and [Nix readiness record](../../nix/W5-readiness.md) retain their original source citations. Current code and tests do not replace the run receipt and SHA that support a historical result.

## Boundaries still to improve

Core still owns sessions, tools, permissions, configuration and storage across its [declared domains](../../packages/core/README.md#domains). The [boundary ledger](../../script/boundary-ledger.json) is the current source for accepted exceptions; the [architecture registry](../../script/module-architecture.json) records ownership. Run the existing `bun run check:boundaries --base origin/dev` gate to check the candidate against those declarations, including new or stale exceptions. The [PR #1900 qualification](https://github.com/gustavomhss/hugr-orchestra/blob/87ab0f0db5214102d1ad29cd30026d63caee0142/docs/architecture/evidence/modularity/qualification.md) records the measured improvement and remaining debt at that reviewed revision, not a live count for later checkouts.
