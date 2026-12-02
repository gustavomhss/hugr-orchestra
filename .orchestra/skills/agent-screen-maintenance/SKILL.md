---
name: agent-screen-maintenance
description: How the Agents directory and the per-agent profile get their data (agent list, agent detail endpoint, toolkit engines, seat skill trees, Atlas memory) and what must not regress. Use before changing packages/app-shell/src/orchestra/chapters/agents*.tsx, the agent detail route in packages/server/src/handlers/agent.ts, `Agent.Info.toolkit` or `Agent.Info.skills`, or how seat skill trees are described.
---

# Agent screen

User guide: `docs/guides/agent-screen.md`. Avatars: `agent-avatars-maintenance`.

## Where it lives

- Directory: `AgentsRoster` in `agents-view.tsx` is a searchable list of real row links to
  `/orchestra/agents/<key>`. It stays mounted beside the profile on wide windows and hidden when a narrow window opens
  a profile, preserving search on Back. Do not restore card metrics, a slogan or repeated directory headings.
- Profile: `AgentScreen` in `agents-detail.tsx` opens read-first with `AgentProfile` (`agents-profile.tsx`). Main tabs:
  Overview, Configuration, Capabilities. Configuration owns editable defaults plus advanced instructions and permissions.
  Capabilities contains Tools, Toolkit, Skill tree and Memory. One draft/save bar survives tab changes; the chapter
  guards row navigation, Back, Atlas, Open Chat and router departures while dirty. The layout selection guard runs
  before changing project/server; its continuation must resume the whole originating sidebar action. Saving or
  restoring blocks departures until complete. Create agent remains `AgentDialog`.
  Dialog lifecycle, write failures and dismissal: [work-chapters-maintenance](../work-chapters-maintenance/SKILL.md).
- Lifecycle: `Agent.Info.native` is owned by the server, true for core Maestro and installed native seats, false for
  configurable agents (including general/explore), absent on older servers. `normalizeAgentList` and the app's wire
  projection must preserve it and `toolkit`. No native ID list or display-name heuristic in the UI. Native/unknown mode
  and removal are read-only; the server rejects conflicting native mode/removal before writing a file.
- Native specialist permissions are also read-only: their role floor comes after project configuration and can replace
  both allow and deny rules. Show resolved rules from the agent, never a stale file selection as effective policy.
  Maestro and known configurable agents retain project permission edits. Saving other native fields preserves existing
  file rules. The UI does not change runtime policy to make an edit appear effective.
- Detail data: the `AgentDetail` endpoint (`packages/protocol/src/groups/agent.ts`, served by
  `packages/server/src/handlers/agent.ts`) returns tools, skills and `engines`.
- Engines: `Agent.Info.toolkit` (`"backend" | "research"`) is set from the seat in
  `modules/maestro/coordination/src/v2/seats.ts`. The handler lists that toolkit's manifest with each engine's local
  `status()`. An agent without a toolkit gets an empty list.
- Skill tree: `Agent.Info.skills` (`packages/schema/src/agent.ts`) is a flat, depth-first list of
  `{ name, description, when, parent }` built by `describe()` in `seat-skill-content.ts`. It is flat because the client
  codegen has no recursive schemas. `agentSkills` in `agents-capabilities.tsx` rebuilds the tree from `parent` and appends
  catalog skills the seat does not own; `SkillNode` renders a node with children as `<details>`. Tree rules:
  `seat-skill-tree-maintenance`.
- Tool permissions: `AgentToolPermissions` (`agents-view.tsx`) lists `PERMISSION_TOOLS`, then one row per configured MCP server. `agents.tsx` reads
  the servers from the sync child created with `mcp: true`; `mcpPermission` in `agents-roster.ts` names the rule
  `<server>_*`, sanitized the way core names MCP tools (`McpCatalog.toolName`). Client code cannot import core, so keep
  the two in step. `agentFileInput` keeps any file rule the draft does not list. Untouched rules keep their order;
  changed actions go last and `ConfigAgentFile` preserves that submitted order. `permissionChoice` marks a scalar
  potentially overwritten by a later intersecting rule as custom, labelled overridden, until the user explicitly
  chooses an action. `agents-permission-pattern.ts` follows core Wildcard semantics (`*`, `?`, `literal:`, slash
  normalization and the optional bare prefix for a trailing ` *`). It intersects the pattern languages rather than
  matching one pattern as a literal string. Case folding comes from the server file path, never the browser OS; pass
  the same path when seeding a draft, displaying late MCP rows and comparing the save payload.
  Late MCP catalog rows fall back to the file choice without reseeding or dirtying the draft.
- Creation reads the destination before writing. An active existing definition is a duplicate; a disabled definition
  requires the Restore confirmation and uses `restoreInput` with the preserved revision. New writes send revision
  `""` as an absence precondition. Never replace a disabled definition with the create form's defaults.
  `ConfigAgentFile.write` holds `Flock.exclusive` for the physical project across discovery, revision check and rename.
  Keep acquisition interruptible and finish in-flight file operations before releasing the lock. A process-local
  mutex or expiring heartbeat lease does not protect concurrent server instances or a paused owner.
- The modal owns its dirty dismissal confirmation, including its `onLeaveGuard` callback for route/owner navigation.
  Keep editing cancels the pending continuation; successful Save or explicit Discard closes the modal before proceeding.
  Both editor surfaces warn on beforeunload while dirty or saving.

- Loading: the list paints from `agents.list`; only the displayed profile requests `agents.detail`. The Atlas snapshot
  (`[serverSDK().scope, "agent-atlas", directoryKey(directory)]`) is enabled only after Memory is requested, not while
  the directory opens. Detail queries and invalidations share
  `[serverSDK().scope, "agent-detail", directoryKey(directory), id]`; never reuse data across servers with the same path.
  A project skill-catalog error remains visible with Retry even when the bundled skill tree is nonempty.
- Model choices use the canonical `modelSupportsExecution` helper as well as catalog compatibility. A connected catalog
  can identify a configuration issue; it cannot prove session readiness. Omitted model/engine/turn limits stay inherited
  or default, never invented as "Available" or "Unlimited". Activity stays unknown until the source is complete.

## Invariants

- Code, tests and copy refer to a seat by id or role, never a default display name.
- The screen never shows secrets: the prompt is the agent's own text, and engine rows show only manifest fields and
  install status.
- Every label goes through `language.t`; the agent chapter's keys exist in every locale it ships.
- The skill tab count is its top-level row count: roots plus catalog skills, never every nested node.
- Opening a profile focuses its heading; compact Back restores its row. Profile shortcuts focus the destination tab.
  Keep both tab levels' focus outlines within their clipped containers. Mirror directional arrows in RTL while open
  disclosures continue pointing down.
- An absent project prompt override is "Inherited instructions", not necessarily a bundled prompt.
- Native screenshots use stable IDs and official portraits with source-verified role summaries; display labels are illustrative.
- Linux CI: `agents-roster.test.ts`, `agents-permission-pattern.test.ts`, global-sync `utils.test.ts`,
  `chapter-agents.spec.ts`, `agents-design.spec.ts`,
  `agents-adversarial.spec.ts`, `visual-adversarial.spec.ts`, browser `agents-dialog.test.ts`, core `agent-file.test.ts`,
  server `agent-file-http.test.ts`, coordination `v2-seats.test.ts`. Never run tests locally.
- After changing the protocol, run `bun run generate` in `packages/client`.
