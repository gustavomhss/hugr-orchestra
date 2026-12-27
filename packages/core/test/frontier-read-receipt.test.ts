import fs from "node:fs/promises"
import path from "node:path"
import { createHash } from "node:crypto"
import { describe, expect } from "bun:test"
import { Effect, Layer, Schema } from "effect"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Image } from "@orchestra/core/image"
import { Location } from "@orchestra/core/location"
import { LocationMutation } from "@orchestra/core/location-mutation"
import { PermissionV2 } from "@orchestra/core/permission"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionV2 } from "@orchestra/core/session"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { Tool } from "@orchestra/core/tool/tool"
import { ReadTool } from "@orchestra/core/tool/read"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { FrontierRead } from "../src/tool/frontier-read"
import type { FrontierContract } from "../src/session/frontier-contract"
import { location } from "./fixture/location"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"
import { settleTool, toolIdentity } from "./lib/tool"

const it = testEffect(Layer.empty)
const sessionID = SessionV2.ID.make("ses_frontier_read")
const content = "alpha\ncafé 🐾\n"
const temporary = () => Effect.acquireRelease(Effect.promise(() => tmpdir()),
  (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()))
const call = (input: unknown, id: string) => ({
  sessionID, ...toolIdentity, call: { type: "tool-call" as const, id, name: "read", input },
})
const permission = Layer.succeed(PermissionV2.Service, PermissionV2.Service.of({
  evaluate: () => Effect.succeed("allow" as const),
  authorize: () => Effect.die("unused"),
  askExplicit: () => Effect.die("unused"),
  assert: () => Effect.void, ask: () => Effect.die("unused"),
  reply: () => Effect.die("unused"), cancelSession: () => Effect.void,
  get: () => Effect.die("unused"), forSession: () => Effect.die("unused"), list: () => Effect.die("unused"),
}))
function withTools<A, E, R>(directory: string, body: (registry: ToolRegistry.Interface) => Effect.Effect<A, E, R>) {
  return Effect.gen(function* () { return yield* body(yield* ToolRegistry.Service) }).pipe(
    Effect.provide(AppNodeBuilder.build(
      LayerNode.group([ToolRegistry.node, ToolRegistry.toolsNode, LocationMutation.node, ReadTool.node]),
      [
        [Location.node, Layer.succeed(Location.Service, Location.Service.of(location({ directory: AbsolutePath.make(directory) })))],
        [PermissionV2.node, permission],
        [ToolOutputStore.node, LayerNode.compile(ToolOutputStore.nodeWithoutConfig)],
        [Image.node, Layer.succeed(Image.Service, Image.Service.of({
          normalize: (_, value) => Effect.succeed(value),
        }))],
      ],
    )),
  )
}

describe("Frontier native read issuer", () => {
  it.live("attests actual settled local UTF8 bytes without altering output or publishing a new record", () =>
    Effect.gen(function* () {
      const tmp = yield* temporary()
      yield* Effect.promise(() => fs.writeFile(path.join(tmp.path, "original.txt"), content))
      yield* withTools(tmp.path, (registry) => Effect.gen(function* () {
        const proofs: FrontierContract.ReadProof[] = []
        const result = yield* settleTool(registry, call({ path: "original.txt" }, "original")).pipe(
          Effect.provideService(FrontierRead.Current, (proof) => { proofs.push(proof) }),
        )
        expect(result.result.type).toBe("text")
        expect(String(result.result.value).endsWith(content)).toBe(true)
        expect(proofs).toHaveLength(1)
        const digest = FrontierRead.resultDigest(result.result)!
        expect(proofs[0]).toMatchObject({
          sessionID, agentID: toolIdentity.agent, assistantMessageID: toolIdentity.assistantMessageID, callID: "original",
          kind: "original", resource: "original.txt", canonical: path.join(tmp.path, "original.txt"),
          revision: createHash("sha256").update(content).digest("hex"), resultBytes: digest.bytes, resultSHA256: digest.sha256,
        })
        expect(proofs[0]?.registration === registry.currentRegistrationIdentity("read")).toBe(true)
        expect(FrontierRead.canonical(proofs[0]?.registration)).toBe(true)
        expect(Object.isFrozen(proofs[0])).toBe(true)
        expect(JSON.stringify(proofs[0])).not.toContain(content)
        expect(result.output?.structured).not.toHaveProperty("frontier")
        const disabled = yield* settleTool(registry, call({ path: "original.txt" }, "disabled"))
        expect(disabled.result.type).toBe("text")
        expect(proofs).toHaveLength(1)
      }))
    }),
  )
  it.live("does not attest external, alias, selection, fake registration or failed read", () =>
    Effect.gen(function* () {
      const tmp = yield* temporary(), external = yield* temporary()
      const file = path.join(tmp.path, "original.txt")
      const outside = path.join(external.path, "outside.txt")
      yield* Effect.promise(() => Promise.all([fs.writeFile(file, content), fs.writeFile(outside, content)]))
      if (process.platform !== "win32")
        yield* Effect.promise(() => fs.symlink(file, path.join(tmp.path, "alias.txt")))
      yield* withTools(tmp.path, (registry) => Effect.gen(function* () {
        const proofs: FrontierContract.ReadProof[] = []
        const run = (input: unknown, id: string) => settleTool(registry, call(input, id)).pipe(
          Effect.provideService(FrontierRead.Current, (proof) => { proofs.push(proof) }),
        )
        expect((yield* run({ path: outside }, "external")).result.type).not.toBe("error")
        if (process.platform !== "win32")
          expect((yield* run({ path: "alias.txt" }, "alias")).result.type).not.toBe("error")
        expect((yield* run({ path: "original.txt", offset: 1 }, "explicit")).result.type).not.toBe("error")
        expect((yield* run({ path: "missing.txt" }, "missing")).result.type).toBe("error")
        yield* Effect.scoped(Effect.gen(function* () {
          yield* registry.register({ read: Tool.make({
            description: "Not the native reader", input: Schema.Unknown, output: Schema.String,
            execute: () => Effect.succeed(content),
          }) })
          expect(FrontierRead.canonical(registry.currentRegistrationIdentity("read"))).toBe(false)
          expect((yield* run({ path: "original.txt" }, "override")).result.type).toBe("text")
        }))
        expect(proofs).toHaveLength(0)
        expect(FrontierRead.canonical(registry.currentRegistrationIdentity("read"))).toBe(true)
      }))
    }),
  )
})
