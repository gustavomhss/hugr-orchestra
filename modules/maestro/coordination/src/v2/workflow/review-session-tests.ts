export * as ReviewSessionTests from "./review-session-tests"

import path from "node:path"
import { Effect } from "effect"
import { SessionSchema, SessionStore } from "@orchestra/core/session"
import { SessionRecovery } from "@orchestra/core/session/recovery"
import type { SessionMessage } from "@orchestra/schema/session-message"
import type { GovernanceEvidenceV2 } from "../governance/evidence"
import { GovernanceRecordsV2 } from "../governance/records"
import type { ReviewChecksV2 } from "./review-checks"

type Check = ReviewChecksV2.Facts["checks"][number]
type Services = Pick<GovernanceEvidenceV2.Services, "db" | "store" | "atlas">

// Recognize direct foreground test commands only. Never forward shell arguments, logs or model text.
const runners = [
  "python3 -m unittest", "python -m unittest", "python3 -m pytest", "python -m pytest", "pytest",
  "bun test", "bun run test", "node --test", "npm test", "npm run test", "pnpm test", "yarn test",
  "vitest run", "jest", "go test", "cargo test", "dotnet test",
]

function observation(state: SessionMessage.ToolStateCompleted, directory: string, tree: string) {
  const { command, background, workdir } = state.input
  if (background || typeof command !== "string" || !/^[A-Za-z0-9_./:=+,@ -]+$/.test(command)) return
  if (workdir !== undefined && (typeof workdir !== "string" || path.resolve(directory, workdir) !== directory)) return
  const normalized = command.trim().replaceAll(/ +/g, " ")
  const runner = runners.find((name) => normalized === name || normalized.startsWith(name + " "))
  if (!runner || / (?:-h|-V|--help|--version|--list|--collect-only|--no-run|--dry-run)(?: |$)/.test(normalized)) return
  const { exit, timeout, truncated } = state.structured
  const label = `${runner} on tree ${tree}`
  if (timeout === true) return { status: "check-unavailable", reason: `${label}, timed out` } as const
  if (typeof exit !== "number" || !Number.isInteger(exit)) return
  const output = state.content[0]
  const report = runner.endsWith("-m unittest") && output?.type === "text" && truncated === false
    ? /(?:^|\n)Ran (\d{1,9}) tests? in [\d.]+s\s+(?:OK|FAILED)\b/.exec(output.text)?.[1] : undefined
  const detail = truncated ? ", truncated output" : report ? `, runner reported ${report} tests` : ""
  const reason = `${label}, exit ${exit}${detail}`
  if (exit !== 0) return { status: "fail", reason } as const
  if (report === "0" || truncated !== false) return { status: "check-unavailable", reason } as const
  return { status: "pass", reason } as const
}

// Read published tool results, rather than inferring execution from a command in a prompt or a worker's summary.
const calls = Effect.fnUntraced(function* (services: Services, owner: SessionSchema.Info, name: "bash" | "task") {
  const rows = yield* SessionRecovery.recentToolReceipts(services.db, owner.id, name, name === "task" ? 8 : 32)
  const results = []
  for (const row of rows) {
    const stored = yield* services.store.message(row.messageID)
    if (stored?.sessionID !== owner.id) continue
    const message = stored.message
    if (message.type !== "assistant" || message.agent !== owner.agent || message.error || !message.time.completed) continue
    const tool = message.content.find((part) => part.type === "tool" && part.id === row.callID)
    if (tool?.type !== "tool" || tool.name !== name || tool.provider?.executed || tool.state.status !== "completed") continue
    if (name === "bash" && message.content.filter((part) => part.type === "tool").length !== 1) continue
    results.push({ ...row, state: tool.state, snapshot: message.snapshot })
  }
  return results
})

export const collect = Effect.fn("ReviewSessionTests.collect")(function* (
  services: Services, parent: SessionSchema.Info, worktree: string, head: string,
) {
  const checks: Check[] = []
  if (parent.agent !== "maestro" || parent.location.directory !== worktree) return checks
  const seats = new Map([[parent.id, parent]])
  for (const { state } of yield* calls(services, parent, "task")) {
    const child = state.structured
    if (child.parentSessionId !== parent.id || child.agent !== "backend" || child.background ||
      typeof child.sessionID !== "string" || child.sessionID !== child.sessionId || !child.sessionID.startsWith("ses_")) continue
    const session = yield* services.store.get(SessionSchema.ID.make(child.sessionID))
    if (session?.parentID === parent.id && session.agent === "backend" && SessionStore.samePlacement(session, parent))
      seats.set(session.id, session)
  }
  const resolved = yield* services.atlas.git.run(["rev-parse", "--verify", head + "^{tree}"], { cwd: worktree })
  const tree = resolved.text().trim()
  if (resolved.exitCode !== 0 || resolved.truncated || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(tree)) return checks
  for (const owner of seats.values()) {
    for (const { messageID, callID, state, snapshot } of yield* calls(services, owner, "bash")) {
      // A pre-commit run qualifies only if both runtime snapshots match the full reviewed Git tree.
      if (snapshot?.start !== tree || snapshot.end !== tree || snapshot.files?.length) continue
      const result = observation(state, worktree, tree)
      if (!result) continue
      const digest = GovernanceRecordsV2.hash({ session: owner.id, messageID, callID, tree, command: state.input.command })
      checks.push({ id: "local:" + digest, pack: "session-test", lane: owner.agent, workspaceExecuted: true, ...result })
    }
  }
  return checks
})
