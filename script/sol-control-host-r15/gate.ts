import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { Effect, Layer } from "effect"
import { Config } from "../../packages/core/src/config"
import { AppNodeBuilder } from "../../packages/core/src/effect/app-node-builder"
import { LayerNode } from "../../packages/core/src/effect/layer-node"
import { Global } from "../../packages/core/src/global"
import { Location } from "../../packages/core/src/location"
import { Project } from "../../packages/core/src/project"
import { Relay } from "../../packages/core/src/relay"
import { AbsolutePath } from "../../packages/core/src/schema"
import { ToolSafety } from "../../packages/core/src/tool-safety"
import { WriteRootsV2 } from "../../modules/maestro/coordination/src/v2/governance/write-roots"

// This harness uses real Relay.check ports and the supplied synthetic owner watcher.
// It does not create, settle or authorize a native Task.
const fixture = JSON.parse(process.env.SOL_GATE_FIXTURE ?? "{}") as {
  worktree: string; owner: string; baseline: string; state: string; driftPath: string; command: string
}
for (const value of Object.values(fixture)) if (typeof value !== "string" || !value) throw new Error("fixture missing")
const data = path.join(fixture.owner, "relay-data")
const home = path.join(fixture.owner, "relay-home")
mkdirSync(data)
mkdirSync(home)
const directory = AbsolutePath.make(fixture.worktree)
const layer = AppNodeBuilder.build(LayerNode.group([Relay.node]), [
  [Global.node, Global.layerWith({ data, home })],
  [Location.node, Layer.succeed(Location.Service, Location.Service.of({ directory,
    project: { id: Project.ID.make("control-host-qualification"), directory } }))],
  [Config.node, Layer.succeed(Config.Service, Config.Service.of({ entries: () => Effect.succeed([]) }))],
])
const control = (id: string, cmd: string) => ({ sprint: { work_packages: [{ id: "guard", checklist: [{ id, cmd }] }] },
  workdir: fixture.worktree, params: {} })
const worker = WriteRootsV2.profile(undefined, [fixture.worktree], fixture.worktree)
const check = (relay: Relay.Interface, id: string, cmd: string, profile: ToolSafety.Profile | undefined) =>
  relay.check(control(id, cmd)).pipe(Effect.provideService(ToolSafety.RuntimeProfile, profile),
    Effect.provideService(ToolSafety.NativeContext, { directory: fixture.worktree }))

const result = await Effect.runPromise(Effect.gen(function* () {
  const relay = yield* Relay.Service
  const plain = yield* check(relay, "default-guard", fixture.command, undefined)
  const scoped = yield* check(relay, "scoped-guard", fixture.command, worker)
  const baseline = JSON.stringify(fixture.baseline)
  const fresh = JSON.stringify(path.join(fixture.owner, "forbidden"))
  const probe = `if ( : > ${baseline} ); then exit 1; fi; if ( : > ${fresh} ); then exit 1; fi; if chmod 600 ${baseline}; then exit 1; fi`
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
if (result.plain.failing.length || result.scoped.failing.length || result.denied.failing.length || !result.drift.failing.length)
  process.exitCode = 1
