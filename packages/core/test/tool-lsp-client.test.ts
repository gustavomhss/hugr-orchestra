import path from "path"
import { pathToFileURL } from "url"
import { writeFile } from "fs/promises"
import { describe, expect, spyOn, test } from "bun:test"
import { Effect, Layer, Schema } from "effect"
import { Config } from "../src/config"
import { AppNodeBuilder } from "../src/effect/app-node-builder"
import { Location } from "../src/location"
import { LSP } from "../src/lsp"
import { LSPClient } from "../src/lsp/client"
import { spawn, stop } from "../src/lsp/launch"
import { AbsolutePath } from "../src/schema"
import { expectSpawn } from "./fixture/omni-expect"
import { location } from "./fixture/location"
import { tmpdir } from "./fixture/tmpdir"

const server = path.join(import.meta.dir, "fixture", "lsp-navigation-server.js")
async function client<T>(run: (client: LSPClient.Info, file: string) => Promise<T>, args: string[] = []) {
  await using tmp = await tmpdir()
  const file = path.join(tmp.path, "sample.ts")
  const child = await spawn(process.execPath, [server, ...args], { cwd: tmp.path })
  const opened = await LSPClient.create({
    serverID: "navigation-fixture", server: { process: child }, root: tmp.path, directory: tmp.path, instance: {},
  })
  if (!opened) {
    await stop(child)
    throw new Error("navigation fixture did not initialize")
  }
  try {
    return await run(opened, file)
  } finally {
    await opened.shutdown()
    await stop(child)
  }
}
const request = (file: string, text = "captured"): LSP.NavigationRequest => ({
  path: file, text, operation: "definition", line: 0, character: 0,
})

describe("live LSP navigation transport", () => {
  test("explicit service navigation starts its configured server and synchronizes the supplied capture", async () => {
    expectSpawn(import.meta.path)
    await using tmp = await tmpdir()
    const file = path.join(tmp.path, "sample.navigationfixture")
    await writeFile(file, "disk")
    const runtime = AppNodeBuilder.build(LSP.node, [
      [Location.node, Layer.succeed(Location.Service, Location.Service.of(location({ directory: AbsolutePath.make(tmp.path) })))],
      [Config.node, Layer.succeed(Config.Service, Config.Service.of({
        entries: () => Effect.succeed([new Config.Document({
          type: "document", info: Schema.decodeUnknownSync(Config.Info)({
            lsp: { fixture: { command: [process.execPath, server], extensions: [".navigationfixture"] } },
          }),
        })]),
      }))],
    ])
    await Effect.runPromise(Effect.gen(function* () {
      const lsp = yield* LSP.Service
      expect(yield* lsp.status()).toEqual([])
      expect(yield* lsp.navigate(request(file))).toMatchObject([{
        status: "ok", result: [{ targetUri: pathToFileURL(file).href,
          targetSelectionRange: { end: { character: 8 } } }],
      }])
      expect(yield* lsp.status()).toMatchObject([{ id: "fixture", status: "connected" }])
    }).pipe(Effect.provide(runtime), Effect.scoped))
    expect(await Bun.file(file).text()).toBe("disk")
  })

  test("all five operations use the synchronized source and complete call hierarchy requests", async () => {
    expectSpawn(import.meta.path)
    await client(async (opened, file) => {
      await writeFile(file, "disk")
      for (const operation of ["definition", "references", "implementation", "callers", "callees"] as const) {
        const result = await opened.navigate({ ...request(file, "captured😀"), operation })
        expect(result.status).toBe("ok")
        if (result.status !== "ok") throw new Error("fixture did not return locations")
        expect(JSON.stringify(result.result)).toContain('"character":10')
        expect(JSON.stringify(result.result)).toContain(pathToFileURL(file).href)
      }
      expect(await Bun.file(file).text()).toBe("disk")
    })
  })

  test("a false capability is unsupported, while an advertised operation can succeed with no matches", async () => {
    expectSpawn(import.meta.path)
    await client(async (opened, file) => {
      expect(await opened.navigate(request(file))).toEqual({ status: "unsupported", reason: "server-capability" })
      expect(await opened.connection.sendRequest<string | null>("orchestra/current", { uri: pathToFileURL(file).href })).toBeNull()
    }, ["--unsupported"])
    await client(async (opened, file) => {
      expect(await opened.navigate(request(file, "empty"))).toEqual({ status: "ok", result: [], truncated: false })
    })
  })

  test("non-UTF16 and unsynchronized servers fail without sending source text", async () => {
    expectSpawn(import.meta.path)
    for (const mode of ["--utf8", "--no-sync"]) await client(async (opened, file) => {
      expect(await opened.navigate(request(file))).toEqual({ status: "unsupported", reason: "source-synchronization" })
      expect(await opened.connection.sendRequest<string | null>("orchestra/current", { uri: pathToFileURL(file).href })).toBeNull()
    }, [mode])
  })

  test("navigation holds the existing document lock while a concurrent diagnostic open waits", async () => {
    expectSpawn(import.meta.path)
    await client(async (opened, file) => {
      await writeFile(file, "disk-before")
      const requested = new Promise<void>((resolve) => opened.connection.onNotification("orchestra/navigationRequested", () => resolve()))
      const navigating = opened.navigate(request(file, "hold:captured"))
      await requested
      await writeFile(file, "disk-after")
      const opening = opened.notify.open({ path: file })
      expect(await opened.navigate(request(file, "another"))).toMatchObject({ status: "unavailable" })
      expect(await opened.connection.sendRequest<string | null>("orchestra/current", { uri: pathToFileURL(file).href })).toBe("hold:captured")
      await opened.connection.sendRequest("orchestra/release")
      expect(await navigating).toMatchObject({ status: "ok" })
      await opening
      expect(await opened.connection.sendRequest<string | null>("orchestra/current", { uri: pathToFileURL(file).href })).toBe("disk-after")
    })
  })

  test("a deadline is reported and an ignored cancellation cannot keep the document locked indefinitely", async () => {
    expectSpawn(import.meta.path)
    await client(async (opened, file) => {
      expect(await opened.navigate(request(file, "hold:timeout"))).toEqual({ status: "timeout", reason: "request-deadline" })
      await writeFile(file, "current")
      await opened.notify.open({ path: file })
      expect(await opened.navigate(request(file, "current"))).toMatchObject({ status: "ok" })
      await opened.connection.sendRequest("orchestra/release")
    })
  }, 15_000)

  for (const first of ["request", "task", "hierarchy-prepare", "hierarchy-calls"] as const) {
    test(`the ${first} deadline wins without misclassifying an ignored cancellation`, async () => {
      expectSpawn(import.meta.path)
      await client(async (opened, file) => {
        const timers: Array<() => void> = []
        const original = globalThis.setTimeout
        const spy = spyOn(globalThis, "setTimeout").mockImplementation(new Proxy(original, {
          apply(target, thisArg, args) {
            const [callback, delay, ...rest] = args
            // Capture only the navigation's actual timeout callbacks; keep real timers and transport.
            const stack = new Error().stack ?? ""
            if (typeof callback === "function" && typeof delay === "number" && delay > 0 && delay <= 3000 &&
              stack.includes("client.ts") && (stack.includes("withTimeout") || stack.includes("navigationTimeout")))
              timers.push(() => callback(...rest))
            return Reflect.apply(target, thisArg, args)
          },
        }))
        try {
          const requested = new Promise<void>((resolve) => opened.connection.onNotification("orchestra/navigationRequested", () => resolve()))
          const hierarchy = first.startsWith("hierarchy")
          const navigating = opened.navigate({ ...request(file, "hold:timer-order"), operation: hierarchy ? "callers" : "definition" })
          await requested
          // Outer task, completed synchronization, and pending real RPC, in registration order.
          expect(timers).toHaveLength(3)
          if (first === "hierarchy-calls") {
            const second = new Promise<void>((resolve) => opened.connection.onNotification("orchestra/navigationRequested", () => resolve()))
            await opened.connection.sendRequest("orchestra/release")
            await second
            expect(timers).toHaveLength(4)
            timers[3]()
          } else if (first === "task") timers[0]()
          else timers[2]()
          expect(await navigating).toEqual({ status: "timeout", reason: "request-deadline" })
          if (first === "task") timers[2]()
          await writeFile(file, "new capture")
          await opened.notify.open({ path: file })
          expect(await opened.navigate(request(file, "new capture"))).toMatchObject({ status: "ok" })
          await opened.connection.sendRequest("orchestra/release")
          expect(await opened.connection.sendRequest<string>("orchestra/current", { uri: pathToFileURL(file).href })).toBe("new capture")
        } finally {
          spy.mockRestore()
        }
      })
    }, 15_000)
  }

  test("a held call hierarchy answer reports the local deadline and releases the document lock", async () => {
    expectSpawn(import.meta.path)
    await client(async (opened, file) => {
      expect(await opened.navigate({ ...request(file, "hold:hierarchy"), operation: "callers" })).toEqual({
        status: "timeout", reason: "request-deadline",
      })
      await writeFile(file, "current")
      await opened.notify.open({ path: file })
      expect(await opened.navigate({ ...request(file, "current"), operation: "callers" })).toMatchObject({ status: "ok" })
      await opened.connection.sendRequest("orchestra/release")
    }, ["--hold-hierarchy-answer"])
  }, 15_000)

  test("request errors do not become successful empty results or expose server error messages", async () => {
    expectSpawn(import.meta.path)
    await client(async (opened, file) => {
      const result = await opened.navigate(request(file))
      expect(result).toEqual({ status: "unavailable", reason: "request-failed" })
      expect(JSON.stringify(result)).not.toContain("private diagnostic")
    }, ["--request-error"])
  })

  test("call hierarchy refuses a prepared target outside the authorized source", async () => {
    expectSpawn(import.meta.path)
    await client(async (opened, file) => {
      expect(await opened.navigate({ ...request(file), operation: "callers" })).toEqual({
        status: "unavailable", reason: "invalid-call-target",
      })
    }, ["--wrong-target"])
  })

  test("an aborted request discards a later response", async () => {
    expectSpawn(import.meta.path)
    await client(async (opened, file) => {
      const controller = new AbortController()
      const requested = new Promise<void>((resolve) => opened.connection.onNotification("orchestra/navigationRequested", () => resolve()))
      const navigating = opened.navigate(request(file, "hold:cancelled"), controller.signal)
      await requested
      controller.abort()
      await opened.connection.sendRequest("orchestra/release")
      expect(await navigating).toMatchObject({ status: "unavailable" })
    })
  })
})
