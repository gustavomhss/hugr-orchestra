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

const server = path.join(import.meta.dir, "fixture", "lsp-symbols-server.js")

async function client<T>(run: (client: LSPClient.Info, file: string) => Promise<T>, args: string[] = []) {
  const tmp = await tmpdir()
  const file = path.join(tmp.path, "sample.ts")
  const child = await spawn(process.execPath, [server, ...args], { cwd: tmp.path })
  const opened = await LSPClient.create({
    serverID: "read-symbols-fixture", server: { process: child }, root: tmp.path, directory: tmp.path, instance: {},
  })
  if (!opened) {
    await stop(child)
    await tmp[Symbol.asyncDispose]()
    throw new Error("fixture did not initialize")
  }
  try {
    return await run(opened, file)
  } finally {
    await opened.shutdown()
    await stop(child)
    await tmp[Symbol.asyncDispose]()
  }
}

describe("read captures through warm language servers", () => {
  test("a symbol snapshot does not discover or start a cold server", async () => {
    const tmp = await tmpdir()
    try {
      const file = path.join(tmp.path, "sample.readsymbols")
      await writeFile(file, "disk")
      const runtime = AppNodeBuilder.build(LSP.node, [
        [Location.node, Layer.succeed(Location.Service, Location.Service.of(location({ directory: AbsolutePath.make(tmp.path) })))],
        [Config.node, Layer.succeed(Config.Service, Config.Service.of({
          entries: () => Effect.succeed([new Config.Document({
            type: "document", info: Schema.decodeUnknownSync(Config.Info)({
              lsp: { fixture: { command: [process.execPath, server], extensions: [".readsymbols"] } },
            }),
          })]),
        }))],
      ])
      await Effect.runPromise(Effect.gen(function* () {
        const lsp = yield* LSP.Service
        expect(yield* lsp.documentSymbolSnapshot({ file, text: "captured" })).toEqual([])
        expect(yield* lsp.status()).toEqual([])
      }).pipe(Effect.provide(runtime), Effect.scoped))
    } finally {
      await tmp[Symbol.asyncDispose]()
    }
  })

  test("the service reuses an active client with the supplied capture", async () => {
    expectSpawn(import.meta.path)
    const tmp = await tmpdir()
    try {
      const file = path.join(tmp.path, "sample.readsymbols")
      await writeFile(file, "disk")
      const runtime = AppNodeBuilder.build(LSP.node, [
        [Location.node, Layer.succeed(Location.Service, Location.Service.of(location({ directory: AbsolutePath.make(tmp.path) })))],
        [Config.node, Layer.succeed(Config.Service, Config.Service.of({
          entries: () => Effect.succeed([new Config.Document({
            type: "document", info: Schema.decodeUnknownSync(Config.Info)({
              lsp: { fixture: { command: [process.execPath, server], extensions: [".readsymbols"] } },
            }),
          })]),
        }))],
      ])
      await Effect.runPromise(Effect.gen(function* () {
        const lsp = yield* LSP.Service
        yield* lsp.touchFile(file)
        expect(yield* lsp.documentSymbolSnapshot({ file, text: "captured" })).toMatchObject([
          { text: "captured", symbols: [{ name: "captured" }] },
        ])
        expect(yield* lsp.status()).toEqual([{ id: "fixture", name: "fixture", root: "", status: "connected" }])
      }).pipe(Effect.provide(runtime), Effect.scoped))
      expect(await Bun.file(file).text()).toBe("disk")
    } finally {
      await tmp[Symbol.asyncDispose]()
    }
  })

  test("the real client requests symbols for supplied text without rereading disk", async () => {
    expectSpawn(import.meta.path)
    await client(async (client, file) => {
      await writeFile(file, "disk")
      expect(await client.connection.sendRequest<boolean>("orchestra/hierarchical")).toBe(true)
      const snapshot = await client.documentSymbolSnapshot({ path: file, text: "captured😀" })
      expect(snapshot).toMatchObject({
        text: "captured😀", symbols: [{ name: "captured😀", range: {
          start: { line: 0, character: 0 }, end: { line: 0, character: 10 },
        } }],
      })
      expect(await Bun.file(file).text()).toBe("disk")
    })
  })

  test("a concurrent diagnostic open cannot change the document under a pending symbol request", async () => {
    expectSpawn(import.meta.path)
    await client(async (client, file) => {
      await writeFile(file, "disk-before")
      const requested = new Promise<void>((resolve) => client.connection.onNotification("orchestra/symbolRequested", () => resolve()))
      const reading = client.documentSymbolSnapshot({ path: file, text: "hold:captured" })
      await requested
      await writeFile(file, "disk-after")
      const opening = client.notify.open({ path: file })
      expect(await client.connection.sendRequest<string | null>("orchestra/current", { uri: pathToFileURL(file).href })).toBe("hold:captured")
      expect(await client.documentSymbolSnapshot({ path: file, text: "another" })).toBeUndefined()
      await client.connection.sendRequest("orchestra/release")
      expect(await reading).toMatchObject({ text: "hold:captured", symbols: [{ name: "hold:captured" }] })
      await opening
      expect(await client.connection.sendRequest<string | null>("orchestra/current", { uri: pathToFileURL(file).href })).toBe("disk-after")
    })
  })

  test("timeout discards the old result and releases the document for later snapshots", async () => {
    expectSpawn(import.meta.path)
    await client(async (client, file) => {
      expect(await client.documentSymbolSnapshot({ path: file, text: "hold:timeout" })).toBeUndefined()
      // A diagnostic open shares the same queue and waits for any cancelled request cleanup.
      await writeFile(file, "current")
      await client.notify.open({ path: file })
      const current = await client.documentSymbolSnapshot({ path: file, text: "current" })
      expect(current).toMatchObject({ text: "current", symbols: [{ name: "current" }] })
      await client.connection.sendRequest("orchestra/release")
      expect(current?.text).toBe("current")
    })
  }, 15_000)

  test("non-UTF16 server coordinates are refused instead of being interpreted as UTF16", async () => {
    expectSpawn(import.meta.path)
    await client(async (client, file) => {
      expect(await client.documentSymbolSnapshot({ path: file, text: "captured😀" })).toBeUndefined()
      expect(await client.connection.sendRequest<string | null>("orchestra/current", { uri: pathToFileURL(file).href })).toBeNull()
    }, ["--utf8"])
  })
  for (const mode of ["--no-sync", "--missing-sync", "--no-open-close"]) {
    test("does not notify a server without source synchronization: " + mode, async () => {
      expectSpawn(import.meta.path)
      await client(async (client, file) => {
        expect(await client.documentSymbolSnapshot({ path: file, text: "unaccepted capture" })).toBeUndefined()
        expect(await client.connection.sendRequest<string | null>("orchestra/current", { uri: pathToFileURL(file).href })).toBeNull()
      }, [mode])
    })
  }

  test("a rejected didOpen disables later snapshot attestation even after an ordinary open succeeds", async () => {
    expectSpawn(import.meta.path)
    await client(async (client, file) => {
      await writeFile(file, "disk")
      const send = client.connection.sendNotification.bind(client.connection)
      const transport = spyOn(client.connection, "sendNotification").mockImplementation(async (...args: unknown[]): Promise<void> => {
        if (args[0] === "textDocument/didOpen") throw new Error("fixture rejected write")
        await Reflect.apply(send, client.connection, args)
      })
      try {
        expect(await client.documentSymbolSnapshot({ path: file, text: "unsent" })).toBeUndefined()
      } finally {
        transport.mockRestore()
      }
      expect(await client.documentSymbolSnapshot({ path: file, text: "retry" })).toBeUndefined()
      await client.notify.open({ path: file })
      expect(await client.connection.sendRequest<string | null>("orchestra/current", { uri: pathToFileURL(file).href })).toBe("disk")
      expect(await client.documentSymbolSnapshot({ path: file, text: "still unverified" })).toBeUndefined()
    })
  })

  test("an ambiguous didChange write failure cannot certify a later captured source", async () => {
    expectSpawn(import.meta.path)
    await client(async (client, file) => {
      await writeFile(file, "disk")
      await client.notify.open({ path: file })
      const send = client.connection.sendNotification.bind(client.connection)
      const transport = spyOn(client.connection, "sendNotification").mockImplementation(async (...args: unknown[]): Promise<void> => {
        await Reflect.apply(send, client.connection, args)
        if (args[0] === "textDocument/didChange") throw new Error("fixture failed after delivery")
      })
      try {
        expect(await client.documentSymbolSnapshot({ path: file, text: "arrived" })).toBeUndefined()
      } finally {
        transport.mockRestore()
      }
      // Observe the actual server, demonstrating why retaining the older local cache cannot prove its state.
      expect(await client.connection.sendRequest<string | null>("orchestra/current", { uri: pathToFileURL(file).href })).toBe("arrived")
      expect(await client.documentSymbolSnapshot({ path: file, text: "new capture" })).toBeUndefined()
    })
  })

})
