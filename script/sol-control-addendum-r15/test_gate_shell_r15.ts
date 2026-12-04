import { expect } from "bun:test"
import { mkdirSync, writeFileSync } from "node:fs"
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
import { tmpdir } from "../../packages/core/test/fixture/tmpdir"
import { testEffect } from "../../packages/core/test/lib/effect"
import { WriteRootsV2 } from "../../modules/maestro/coordination/src/v2/governance/write-roots"

// Runs the real Relay.check -> GateControl -> GateShell -> ToolSafetySandbox path.
// This is a synthetic qualification fixture, not a live Task or native approval.
const it = testEffect(Layer.empty)
it.live("Linux GateShell read-only watcher state and scoped worker write isolation", () =>
  Effect.gen(function* () {
    if (process.platform !== "linux") throw new Error("Linux hosted qualification required")
    const temp = yield* Effect.acquireRelease(Effect.promise(() => tmpdir()), (item) => Effect.promise(() => item[Symbol.asyncDispose]()))
    const work = path.join(temp.path, "work")
    const data = path.join(temp.path, "data")
    const home = path.join(temp.path, "home")
    const owner = path.join(temp.path, "owner")
    for (const directory of [work, data, home, owner]) mkdirSync(directory)
    const state = path.join(owner, "watch.json")
    writeFileSync(state, JSON.stringify({ sequence: 7, drainedMonotonicNS: 123, dirty: false }))
    const directory = AbsolutePath.make(work)
    const layer = AppNodeBuilder.build(LayerNode.group([Relay.node]), [
      [Global.node, Global.layerWith({ data, home })],
      [Location.node, Layer.succeed(Location.Service, Location.Service.of({ directory,
        project: { id: Project.ID.make("gate-shell-socket-fixture"), directory } }))],
      [Config.node, Layer.succeed(Config.Service, Config.Service.of({ entries: () => Effect.succeed([]) }))],
    ])
    const client = `import json;v=json.load(open(${JSON.stringify(state)}));assert v['sequence']==7 and v['dirty'] is False`
    const flags = "--unshare-all --unshare-user --disable-userns --die-with-parent --new-session --cap-drop ALL --ro-bind / / --dev /dev --proc /proc --perms 1777 --tmpfs /dev/shm --clearenv --setenv PATH /usr/bin:/bin --setenv TMPDIR /dev/shm --chdir /dev/shm"
    const command = `/usr/bin/bwrap ${flags} -- /usr/bin/python3 -I -c ${JSON.stringify(client)}`
    const testCommand = (id: string, cmd: string) => ({ sprint: { work_packages: [{ id: "guard", checklist: [{ id, cmd }] }] }, workdir: work, params: {} })
    yield* Effect.gen(function* () {
      const relay = yield* Relay.Service
      const plain = yield* relay.check(testCommand("watch-read", command)).pipe(
        Effect.provideService(ToolSafety.RuntimeProfile, undefined),
        Effect.provideService(ToolSafety.NativeContext, { directory: work }),
      )
      console.log("gate-shell-default-watch-read", JSON.stringify(plain))
      expect(plain.failing).toEqual([])
      const worker = WriteRootsV2.profile(undefined, [work], work)
      const denial = `if printf x > ${JSON.stringify(path.join(owner, "must-not-exist"))}; then exit 1; fi`
      const denied = yield* relay.check(testCommand("worker-denial", denial)).pipe(
        Effect.provideService(ToolSafety.RuntimeProfile, worker),
        Effect.provideService(ToolSafety.NativeContext, { directory: work }),
      )
      console.log("gate-shell-worker-write-denial", JSON.stringify(denied))
      expect(denied.failing).toEqual([])
      const scoped = yield* relay.check(testCommand("watch-read", command)).pipe(
        Effect.provideService(ToolSafety.RuntimeProfile, worker),
        Effect.provideService(ToolSafety.NativeContext, { directory: work }),
      )
      console.log("gate-shell-worker-watch-read", JSON.stringify(scoped))
      // A failed result is an explicit HOLD; no socket access is required.
      expect(scoped.failing).toEqual([])
    }).pipe(Effect.provide(layer))
  }), 120_000,
)
