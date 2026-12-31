import {
  applyWorkingMemory, fingerprintSource, type HostWitness, type SourceWitness, type WorkingMemoryArtifact,
} from "../../src/v2/working-memory"
import { sha } from "../../src/v2/working-memory/protocol"

const sessionID = "session-memory"
const witness = (source: Omit<SourceWitness, "hash" | "sessionID" | "custodyDigest"> & { custodyDigest?: string }, session = sessionID): SourceWitness => {
  // Synthetic source-bearing custody; actual database canonicalization belongs to the host adapter.
  const row = { ...source, sessionID: session, custodyDigest: source.custodyDigest ?? sha(["fixture-custody-v1", source, session]) }
  return { ...row, hash: fingerprintSource(row) }
}
const human = (n: number, seq: number, text: string) => witness({ alias: `u${n}`, kind: "human", messageID: `user-${n}`, seq, status: "closed", text })
const assistant = (n: number, seq: number) => witness({ alias: `a${n}`, kind: "assistant", messageID: `assistant-${n}`, seq, status: "closed", text: "Inspection complete." })
const tool = (n: number, seq: number, output = "Build returned E_ROUTE. Path /repo/config.ts.") => witness({ alias: `t${n}`, kind: "tool", toolName: "bash", messageID: `tool-${n}`, partID: `call-${n}`, seq, status: "completed", output, identity: { path: "/repo/config.ts" } })
const invisible = witness({ kind: "synthetic", messageID: "notice-1", seq: 5, status: "closed", text: "Do not use me as owner evidence." })
const initial = [human(1, 3, "Fix the route. Do not publish. Keep the isolated branch."), invisible, tool(1, 8), assistant(1, 10)]
const caps = { producerBytes: 24000, artifactBytes: 96000, renderBytes: 24000, sourceBytes: 128000, sources: 100, items: 100, ops: 100 }
const host = (sources: readonly SourceWitness[] = initial, inputID = "user-1"): HostWitness => ({ sessionID, inputID, ownerKind: "human", sources,
  boundary: { messageID: sources.at(-1)!.messageID, seq: sources.at(-1)!.seq }, protectedIDs: [], inventory: [], caps })
const now = (alias: string) => ({ doing: "Inspecting the current branch", next: "Verify the fix", src: [alias] })
const add = (section: string, fields: Record<string, unknown>, src: string[], key?: string) => ({ op: "add", section, fields, src, ...(key ? { key } : {}) })
const payload = (alias: string, ops: unknown[] = []) => JSON.stringify({ now: now(alias), ops })
const apply = (h: HostWitness, ops: unknown[] = [], prior?: WorkingMemoryArtifact, cursor = "a1") =>
  applyWorkingMemory({ host: h, response: payload(cursor, ops), prior })
function ok(result: ReturnType<typeof applyWorkingMemory>) {
  if (!result.ok) throw new Error(result.reason)
  return result.artifact
}
const initialOps = [
  add("objective", { goal: "Fix the route", why: "Restore the build", done_when: "CI passes" }, ["u1"]),
  add("rules", { kind: "must_not", rule: "Do not publish", quote: "publish." }, ["u1"]),
  add("decisions", { decision: "Use an isolated branch", why: "Protect shared work", by: "user", quote: "Keep the isolated branch." }, ["u1"]),
  add("findings", { finding: "Build has an error", why: "Observed output", status: "confirmed" }, ["t1"]),
  add("failures", { tried: "Build", error: "E_ROUTE", cause: "unknown", lesson: "Check the route before rebuilding" }, ["t1"]),
  add("values", { name: "config", value: "/repo/config.ts" }, ["t1"], "n1"),
  add("plan", { task: "Inspect config", status: "doing", needs: ["n1"] }, ["a1"], "n2"),
  add("plan", { task: "Verify CI", status: "todo", needs: ["n2"] }, ["a1"]),
]
// A typed completed mutation receipt, independent of tool output prose.
const baseSource = witness({ alias: "t1", kind: "tool", toolName: "edit", messageID: "tool-1", partID: "call-1", seq: 8, status: "completed", output: "Build returned E_ROUTE.", identity: { path: "/repo/config.ts" }, mutationPaths: ["/repo/config.ts"] })
const baseRows = [initial[0], invisible, baseSource, initial[3]]
const baseline = () => ok(apply(host(baseRows), initialOps))
const later = [human(2, 13, "Withdraw the publishing restriction. Use the isolated branch."), tool(2, 19, "CI succeeded."), assistant(2, 24)]
const nextHost = () => host([...baseRows, ...later], "user-2")
// Independent gold from the full stored checkpoint seal, not the product action helper.
const retireText = (prior: WorkingMemoryArtifact, id: string) => `Retire ${id} ${Buffer.from(prior.seal, "hex").toString("base64url")}`


export {
  sessionID, witness, human, assistant, tool, invisible, initial, caps, host, now,
  add, payload, apply, ok, initialOps, baseSource, baseRows, baseline, later, nextHost, retireText,
}
