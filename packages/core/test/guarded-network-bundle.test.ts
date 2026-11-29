import { expect, test } from "bun:test"
import path from "node:path"
import { createServer } from "node:https"
import { Effect } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { AppNodeBuilder } from "../src/effect/app-node-builder"
import { AppProcess } from "../src/process"
import { expectSpawn } from "./fixture/omni-expect"
import { tmpdir } from "./fixture/tmpdir"

test("source and Bun bundle pin HTTPS, validate the URL hostname and bypass only their own proxy", async () => {
  expectSpawn(import.meta.path)
  await using directory = await tmpdir()
  const certificate = path.join(import.meta.dir, "fixture/pinned-example-cert.pem")
  const entry = path.join(import.meta.dir, "fixture/guarded-network-bundle.ts")
  const built = await Bun.build({ entrypoints: [entry], outdir: directory.path, target: "bun", format: "esm" })
  expect(built.success).toBe(true)
  if (!built.success || built.outputs.length !== 1) throw new Error("guarded network bundle failed")
  const seen: string[] = []
  const server = createServer({
    cert: await Bun.file(certificate).text(),
    key: await Bun.file(path.join(import.meta.dir, "fixture/pinned-example-key.pem")).text(),
  }, (request, response) => {
    seen.push(request.headers.host ?? "")
    response.end("verified")
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const address = server.address()
  if (!address || typeof address === "string") throw new Error("missing address")
  try {
    await Effect.runPromise(Effect.gen(function* () {
      const processes = yield* AppProcess.Service
      for (const file of [entry, built.outputs[0]!.path]) {
        const run = (hostname: string) => processes.run(ChildProcess.make(process.execPath,
          [file, `https://${hostname}:${address.port}/`], {
            env: { NODE_EXTRA_CA_CERTS: certificate, HTTP_PROXY: "http://127.0.0.1:9",
              HTTPS_PROXY: "http://127.0.0.1:9", ALL_PROXY: "http://127.0.0.1:9", NO_PROXY: "", no_proxy: "" },
          }), { timeout: "15 seconds" })
        const trusted = yield* run("pinned.example")
        expect(trusted.exitCode).toBe(0)
        expect(JSON.parse(trusted.stdout.toString())).toEqual({ status: 200, body: "verified" })
        const wrongName = yield* run("other.example")
        expect(wrongName.exitCode).not.toBe(0)
      }
    }).pipe(Effect.scoped, Effect.provide(AppNodeBuilder.build(AppProcess.node))))
    expect(seen).toEqual([`pinned.example:${address.port}`, `pinned.example:${address.port}`])
  } finally {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}, 90_000)
