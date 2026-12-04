import { lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs"
import path from "node:path"
import { Effect, Layer, Schema } from "effect"
import { LedgerRead } from "@orchestra/relay/ledger/read"
import { Config } from "../../packages/core/src/config"
import { AppNodeBuilder } from "../../packages/core/src/effect/app-node-builder"
import { LayerNode } from "../../packages/core/src/effect/layer-node"
import { Global } from "../../packages/core/src/global"
import { Location } from "../../packages/core/src/location"
import { Project } from "../../packages/core/src/project"
import { Relay } from "../../packages/core/src/relay"
import { AbsolutePath } from "../../packages/core/src/schema"
import { ToolSafety } from "../../packages/core/src/tool-safety"
import { ToolSafetySandboxRuntime } from "../../packages/core/src/tool-safety-sandbox-runtime"
import { WriteRootsV2 } from "../../modules/maestro/coordination/src/v2/governance/write-roots"

// This harness uses real Relay.verify ports and the supplied synthetic owner watcher.
// It does not create, settle or authorize a native Task.
const fixture = JSON.parse(process.env.SOL_GATE_FIXTURE ?? "{}") as {
  worktree: string; owner: string; baseline: string; state: string; driftPath: string; command: string; writePaths: string[]
}
for (const value of [fixture.worktree, fixture.owner, fixture.baseline, fixture.state, fixture.driftPath, fixture.command])
  if (typeof value !== "string" || !value) throw new Error("fixture missing")
const expectedPaths = [path.join(fixture.worktree, "tracked.txt"), path.join(fixture.worktree, ".gitignore")]
if (!Array.isArray(fixture.writePaths) || JSON.stringify(fixture.writePaths) !== JSON.stringify(expectedPaths) ||
    fixture.writePaths.some((item) => !lstatSync(item).isFile() || realpathSync(item) !== item))
  throw new Error("fixture must bind exactly the two existing physical files")
const data = path.join(fixture.owner, "relay-data")
const home = path.join(fixture.owner, "relay-home")
mkdirSync(data)
mkdirSync(home)
const directory = AbsolutePath.make(fixture.worktree)
const layer = AppNodeBuilder.build(LayerNode.group([Relay.node]), [
  [Global.node, Global.layerWith({ data, home })],
  [Location.node, Layer.succeed(Location.Service, Location.Service.of({ directory,
    project: { id: Project.ID.make("control-host-qualification"), directory } }))],
  [Config.node, Layer.succeed(Config.Service, Config.Service.of({ entries: () => Effect.succeed([new Config.Document({ type: "document", info: Schema.decodeUnknownSync(Config.Info)({ trusted_projects: [fixture.worktree] }) })]) }))],
])
const worker = WriteRootsV2.profile(undefined, fixture.writePaths, fixture.worktree)
const check = (relay: Relay.Interface, id: string, cmd: string, profile: ToolSafety.Profile | undefined) =>
  Effect.gen(function* () {
    const installID = `control-host-${id}`
    const graded = yield* relay.verify({ installID, nodeID: id, message: id, check: cmd, workdir: fixture.worktree }).pipe(
      Effect.provideService(ToolSafety.RuntimeProfile, profile),
      Effect.provideService(ToolSafety.NativeContext, { directory: fixture.worktree }),
    )
    console.log("gate-check-graded", JSON.stringify({ id, graded }))
    const entries = yield* LedgerRead.entries(path.join(relay.paths.hooks, installID, "ledger.jsonl"))
    console.log("gate-check-ledger", JSON.stringify({ id, entries }))
    if (entries.length !== 1 || entries[0]?.item !== id || entries[0]?.event !== "checklist-item" ||
        entries[0]?.graded_by !== "deterministic" || entries[0]?.verdict !== graded.verdict ||
        entries[0]?.seq !== graded.ledgerSeq) throw new Error(`invalid Relay verdict for ${id}`)
    return { verdict: graded.verdict, ledgerSeq: graded.ledgerSeq, entry: entries[0] }
  })

const result = await Effect.runPromise(Effect.gen(function* () {
  const relay = yield* Relay.Service
  const plain = yield* check(relay, "default-guard", fixture.command, undefined)
  console.log("watch-state-after-default", readFileSync(fixture.state, "utf8"))
  const ready = yield* ToolSafetySandboxRuntime.ready()
  console.log("gate-sandbox-ready", JSON.stringify(ready))
  if (!("directory" in ready) || !ready.directory) throw new Error(`sandbox not ready: ${ready.reason ?? "missing directory"}`)
  console.log("watch-state-after-ready", readFileSync(fixture.state, "utf8"))
  const scoped = yield* check(relay, "scoped-guard", fixture.command, worker)
  console.log("watch-state-after-scoped", readFileSync(fixture.state, "utf8"))
  if (scoped.verdict !== "pass") {
    // Synthetic fixture only: separate diagnostic, does not replace the recorded failed verdict.
    const diagnostic = yield* relay.trial({ command: fixture.command }).pipe(
      Effect.provideService(ToolSafety.RuntimeProfile, worker),
      Effect.provideService(ToolSafety.NativeContext, { directory: fixture.worktree }),
      Effect.result,
    )
    console.log("scoped-guard-diagnostic", JSON.stringify(diagnostic))
  }
  const baseline = JSON.stringify(fixture.baseline)
  const fresh = JSON.stringify(path.join(fixture.owner, "forbidden"))
  const outsideScope = JSON.stringify(path.join(fixture.worktree, "forbidden-sibling"))
  const probe = `if ( : > ${baseline} ); then exit 1; fi; if ( : > ${fresh} ); then exit 1; fi; if chmod 600 ${baseline}; then exit 1; fi; if ( : > ${outsideScope} ); then exit 1; fi`
  const denied = yield* check(relay, "owner-denied", probe, worker)
  const original = readFileSync(fixture.driftPath)
  writeFileSync(fixture.driftPath, Buffer.from("synthetic transient drift"))
  writeFileSync(fixture.driftPath, original)
  const limit = Date.now() + 10000
  while (Date.now() < limit) {
    const state = JSON.parse(readFileSync(fixture.state, "utf8")) as { dirty?: boolean }
    if (state.dirty === true) break
    yield* Effect.sleep("50 millis")
  }
  const drift = yield* check(relay, "drift-must-hold", fixture.command, undefined)
  return { plain, scoped, denied, drift }
}).pipe(Effect.provide(layer)))
console.log(JSON.stringify({ schema: "sol-control-host-gateshell-r15", ...result }))
if (result.plain.verdict !== "pass" || result.scoped.verdict !== "pass" || result.denied.verdict !== "pass" || result.drift.verdict !== "fail")
  process.exitCode = 1
