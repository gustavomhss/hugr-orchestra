import { describe, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { lstat, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Effect } from "effect"
import { AtlasNodeRuntime } from "../src/atlas-node-runtime"
import { BackendToolkitManifest } from "../src/backend-toolkit/manifest"
import { BackendToolkitTarget } from "../src/backend-toolkit/target"
import { PinnedArtifact } from "../src/pinned-artifact"
import { ToolkitRuntime } from "../src/toolkit/runtime"
import { it } from "./lib/effect"

const machine: BackendToolkitTarget.Host = {
  platform: "win32", arch: "arm64", musl: false, rosetta: false, avx2: false, kernel: "10.0.26100",
}
const rejected = { unsupported: "cpu-arm64-windows" }

describe("Atlas Node target boundary", () => {
  test("native ARM Node does not qualify backend engines or unrelated runtimes", () => {
    const backend = BackendToolkitTarget.detect(machine)
    expect(backend).toEqual(rejected)
    expect(AtlasNodeRuntime.target(machine, backend)).toEqual({ target: "win32-arm64" })
    expect(BackendToolkitTarget.TARGETS.some((target) => String(target) === "win32-arm64")).toBe(false)
    expect(Object.values(BackendToolkitManifest.RUNTIMES)
      .filter((runtime) => runtime.targets["win32-arm64"]).map((runtime) => runtime.id)).toEqual(["node"])
    expect(Object.values(BackendToolkitManifest.ENGINES)
      .filter((engine) => "targets" in engine && "win32-arm64" in engine.targets)).toEqual([])
  })

  test.each([
    ["10.0.10240", { target: "win32-arm64" }],
    ["6.3.9600", { unsupported: "windows-below-10" }],
    ["", { unsupported: "windows-version-unavailable" }],
    ["unavailable", { unsupported: "windows-version-unavailable" }],
  ] as const)("checks the native Windows version before selecting a pin: %s", (kernel, expected) => {
    expect(AtlasNodeRuntime.target({ ...machine, kernel }, rejected)).toEqual(expected)
  })

  test("preserves supplied targets, independent refusals and mismatched machine descriptions", () => {
    for (const target of BackendToolkitTarget.TARGETS) {
      const supplied = { target }
      expect(AtlasNodeRuntime.target(machine, supplied)).toBe(supplied)
    }
    const denied = { unsupported: "owner-supplied-runtime-denial" }
    expect(AtlasNodeRuntime.target(machine, denied)).toBe(denied)
    expect(AtlasNodeRuntime.target({ ...machine, platform: "linux" }, rejected)).toBe(rejected)
    expect(AtlasNodeRuntime.target({ ...machine, arch: "x64" }, rejected)).toBe(rejected)
  })

  test("a supplied higher Node floor remains meaningful on native Windows ARM64", () => {
    expect(BackendToolkitTarget.below(machine, "win32-arm64", { windows: "10.0.26200" }))
      .toBe("windows-below-10.0.26200")
    expect(BackendToolkitTarget.below(machine, "win32-arm64", { windows: "10.0.26100" })).toBeUndefined()
  })
})

// This small synthetic payload tests acquisition/custody only. Installed native journeys execute the real pinned Node.
const PAYLOAD = "synthetic Windows ARM64 runtime acquisition fixture\n"
const sri = (bytes: string) => `sha256-${createHash("sha256").update(bytes).digest("base64")}` as const
const fixture = Effect.gen(function* () {
  const root = yield* Effect.acquireRelease(
    Effect.promise(async () => realpath(await mkdtemp(path.join(tmpdir(), "atlas arm runtime spaces-")))),
    (root) => Effect.promise(() => rm(root, { recursive: true, force: true })),
  )
  const hits: string[] = []
  const server = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (request) => {
      hits.push(new URL(request.url).pathname)
      return new Response(PAYLOAD)
    } })),
    (server) => Effect.promise(() => server.stop(true)),
  )
  const pin: ToolkitRuntime.Pin = {
    executable: "node.exe",
    artifact: {
      url: `http://127.0.0.1:${server.port}/node.exe`, integrity: sri(PAYLOAD), format: "raw",
      entries: [{ from: "node.exe", to: "node.exe", executable: true }],
    },
  }
  const runtime: ToolkitRuntime.Runtime = {
    id: "node", version: "1.0.0-fixture", license: "MIT", upstream: "fixture/runtime",
    targets: { "win32-arm64": pin, "win32-x64": pin },
  }
  const ensure = (spec = runtime) => ToolkitRuntime.ensure({ root, runtime: spec, target: "win32-arm64" })
  return { root, hits, pin, runtime, ensure }
})

it.live("native ARM acquisition retains its own cache, exact pin receipt and completion marker", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    const ready = yield* f.ensure()
    expect(ready.directory).toBe(path.join(f.root, "runtimes", "node", "1.0.0-fixture-win32-arm64"))
    expect(ready.executable).toBe(path.join(ready.directory, "node.exe"))
    expect(yield* Effect.promise(() => readFile(ready.executable, "utf8"))).toBe(PAYLOAD)
    expect((yield* Effect.promise(() => lstat(path.join(ready.directory, ".complete")))).isFile()).toBe(true)
    expect(JSON.parse(yield* Effect.promise(() => readFile(path.join(ready.directory, ".runtime-pin"), "utf8"))))
      .toEqual({ executable: f.pin.executable, artifact: f.pin.artifact })
    expect(yield* f.ensure()).toEqual(ready)
    expect(f.hits).toEqual(["/node.exe"])

    const x64 = yield* ToolkitRuntime.ensure({ root: f.root, runtime: f.runtime, target: "win32-x64" })
    expect(x64.directory).not.toBe(ready.directory)
    expect(f.hits).toEqual(["/node.exe", "/node.exe"])
  }),
)

it.live("missing native pin cannot fall back to x64; checksum and cache metadata still fail closed", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    const missing = { ...f.runtime, targets: { "win32-x64": f.pin } }
    expect(yield* f.ensure(missing).pipe(Effect.flip)).toMatchObject({ cause: "unsupported-target:win32-arm64" })
    expect(f.hits).toEqual([])
    const corrupt = { ...f.pin, artifact: { ...f.pin.artifact, integrity: sri("different bytes") } }
    const bad = { ...f.runtime, version: "bad-checksum", targets: { "win32-arm64": corrupt } }
    expect(yield* f.ensure(bad).pipe(Effect.flip)).toMatchObject({ cause: "integrity-mismatch" })
    expect(yield* PinnedArtifact.installed(path.join(f.root, "runtimes", "node", "bad-checksum-win32-arm64"))).toBe(false)

    const ready = yield* f.ensure()
    const changed = { ...f.runtime, targets: { "win32-arm64": corrupt } }
    expect(yield* f.ensure(changed).pipe(Effect.flip)).toMatchObject({ cause: "integrity-mismatch" })
    expect(f.hits).toEqual(["/node.exe", "/node.exe"])
    yield* Effect.promise(() => writeFile(ready.executable, ""))
    expect(yield* f.ensure().pipe(Effect.flip)).toMatchObject({ cause: "layout" })
  }),
)
