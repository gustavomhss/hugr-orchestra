import { expect } from "bun:test"
import path from "node:path"
import { createServer, type Socket } from "node:net"
import { networkInterfaces } from "node:os"
import { Effect } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { LayerNode } from "../src/effect/layer-node"
import { FSUtil } from "../src/fs-util"
import { AppProcess } from "../src/process"
import { ToolSafety } from "../src/tool-safety"
import { ToolSafetySandbox } from "../src/tool-safety-sandbox"
import { ToolSafetySandboxRuntime } from "../src/tool-safety-sandbox-runtime"
import { TcpProxy } from "../src/tcp-proxy"
import { BackendToolkit } from "../src/backend-toolkit"
import { BackendToolkitManifest } from "../src/backend-toolkit/manifest"
import { testEffect } from "./lib/effect"

const pack = BackendToolkitManifest.ENGINES["gocqlx-schemagen"]
const it = testEffect(LayerNode.compile(LayerNode.group([FSUtil.node, AppProcess.node])))
const fixture = Effect.gen(function* () {
  const fs = yield* FSUtil.Service
  const processes = yield* AppProcess.Service
  const directory = yield* fs.makeTempDirectoryScoped({ prefix: "le-" }).pipe(Effect.flatMap(fs.realPath))
  const node = yield* ToolSafetySandbox.available("node")
  if (!node) throw new Error("BLOCKED: Node unavailable")
  const wrap = (script: string, profile?: ToolSafety.Profile, native = directory, env?: Record<string, string>) =>
    ToolSafetySandbox.wrap(ChildProcess.make(node, ["-e", script], { cwd: directory, env })).pipe(
      Effect.provideService(ToolSafety.RuntimeProfile, profile),
      Effect.provideService(ToolSafety.NativeContext, { directory: native }),
    )
  return { fs, processes, directory, node, wrap }
})

const accepted = new WeakMap<ReturnType<typeof createServer>, Set<Socket>>()

const listen = (host = "127.0.0.1", port = 0) => Effect.acquireRelease(
  Effect.promise(() => new Promise<ReturnType<typeof createServer>>((resolve, reject) => {
    const sockets = new Set<Socket>()
    const server = createServer((socket) => {
      sockets.add(socket)
      socket.unref()
      socket.on("close", () => sockets.delete(socket))
      socket.end(host)
    })
    accepted.set(server, sockets)
    server.once("error", reject)
    server.listen({ host, port, ipv6Only: true }, () => {
      server.unref()
      resolve(server)
    })
  })),
  // close() on a timed-out client deadlocks the Windows thread, so a timer never fires and the file
  // holds the step (runs 43225486925 and 43232120353). Drop the handles. Do not wait for close.
  (server) => Effect.sync(() => {
    server.unref()
    for (const socket of accepted.get(server) ?? []) {
      socket.unref()
      socket.destroy()
    }
  }),
)

it.live("host service grants keep generic TCP and bind denied; Darwin supplies an exact Unix route, Linux never falls back", () =>
  Effect.gen(function* () {
    // Scope cleanup does not return on Windows after this proof (runs 43232120353 and 43237306628).
    // The file runs alone there, so this exit does not skip another file. A hang still fails the step.
    if (process.platform === "win32") setTimeout(() => process.exit(1), 20_000)
    const f = yield* fixture
    const one = yield* listen()
    const two = yield* listen()
    const first = one.address()
    const second = two.address()
    if (!first || typeof first === "string" || !second || typeof second === "string") throw new Error("TCP controls unavailable")
    const endpoints = [{ host: "127.0.0.1", port: first.port }, { host: "127.0.0.1", port: second.port }]
    if (process.platform === "darwin") {
      const addresses = Object.values(networkInterfaces()).flatMap((entries) => entries ?? [])
        .filter((entry) => entry.family === "IPv4" && entry.address !== "127.0.0.1")
      const other = addresses.find((entry) => entry.address === "127.0.0.2") ?? addresses[0]
      if (!other) throw new Error("BLOCKED: macOS other working IPv4 address unavailable")
      yield* listen(other.address, first.port)
      endpoints.push({ host: other.address, port: first.port })
      yield* listen("::1", first.port)
      endpoints.push({ host: "::1", port: first.port }, { host: "::ffff:127.0.0.1", port: first.port })
      console.info(`macOS: working other IPv4 ${other.address} on the granted port is a positive control`)
    }
    const script = `Promise.all(${JSON.stringify(endpoints)}.map(p=>new Promise(r=>{const c=require('net').connect(p);let out='',done=false;const finish=v=>{if(done)return;done=true;r(v)};c.on('data',d=>{out+=d;if(out)finish(out)});c.on('end',()=>finish(out));c.on('error',e=>finish(e.code));c.setTimeout(3000,()=>{c.destroy();finish(out||'TIMEOUT')})}))).then(r=>console.log(JSON.stringify(r)))`
    const baseline = yield* f.processes.run(yield* f.wrap(script), { timeout: "8 seconds" })
    expect(baseline.exitCode).toBe(0)
    expect(JSON.parse(baseline.stdout.toString())).toEqual(endpoints.map((entry) => entry.host === "::ffff:127.0.0.1" ? "127.0.0.1" : entry.host))
    const grants = [{ directory: f.directory, host: "127.0.0.1" as const, port: first.port }]
    const profile = { requireSandbox: true, writeRoots: ["must/not/out"], sandbox: { enabled: true, scratch: true, unconfinedFallback: true,
      allowedLoopbackEndpoints: grants } } satisfies ToolSafety.Profile
    if (process.platform !== "darwin") {
      // Linux without a ready srt, and Windows for a program its AppContainer launcher cannot run (here node), must
      // refuse even though the profile allows an unconfined fallback.
      const held = yield* Effect.flip(f.wrap(script, profile).pipe(Effect.provideService(ToolSafetySandboxRuntime.Source, {
        directory: path.join(f.directory, "absent-runtime"), dependencies: ["orchestra-missing-sandbox-dependency"], artifacts: [],
      })))
      expect(held.reason).toBe("sandbox-loopback-endpoint-backend-unavailable")
      expect(yield* f.fs.exists(path.join(f.directory, "must"))).toBe(false)
      console.info(`${process.platform}: working TCP controls and exact loopback HOLD without a ready sandbox measured`)
      if (process.platform === "win32") process.exit(0)
      return
    }
    const bridged = yield* f.processes.run(yield* f.wrap(script, profile), { timeout: "5 seconds" })
    expect(bridged.exitCode).toBe(0)
    expect(JSON.parse(bridged.stdout.toString())).toEqual(endpoints.map(() => "EPERM"))
    expect(yield* f.fs.exists(path.join(f.directory, "must"))).toBe(false)
    const unix = "const map=process.env.ORCHESTRA_TCP_PROXY_ROUTES;const c=require('net').connect({path:Buffer.from(map.split(':')[1],'hex').toString('utf8')});" +
      "let out='';c.on('data',d=>out+=d);c.on('end',()=>console.log(JSON.stringify({out,map,safe:process.env.SAFE,dyld:Object.keys(process.env).filter(k=>k.startsWith('DYLD_'))})));c.on('error',e=>{throw e})"
    const command = yield* f.wrap(unix, profile, f.directory, { ORCHESTRA_TCP_PROXY_ROUTES: "caller-map", SAFE: "kept" })
    if (command._tag !== "StandardCommand") throw new Error("unexpected pipeline")
    expect(command.args.slice(-3)).toEqual([f.node, "-e", unix])
    expect(command.options.env?.ORCHESTRA_TCP_PROXY_ROUTES).not.toBe("caller-map")
    expect(Object.keys(command.options.env ?? {}).some((key) => key.startsWith("DYLD_"))).toBe(false)
    const routed = yield* f.processes.run(command, { timeout: "5 seconds" })
    expect(routed.exitCode).toBe(0)
    expect(JSON.parse(routed.stdout.toString())).toMatchObject({ out: "127.0.0.1", safe: "kept", dyld: [] })
    const elsewhere = path.join(f.directory, "elsewhere")
    yield* f.fs.makeDirectory(elsewhere)
    const mismatch = yield* f.processes.run(yield* f.wrap(script, { ...profile, writeRoots: [] }, elsewhere), { timeout: "5 seconds" })
    expect(JSON.parse(mismatch.stdout.toString())).toEqual(endpoints.map(() => "EPERM"))
    const denied = yield* f.processes.run(yield* f.wrap(script, { requireSandbox: true, writeRoots: [] }), { timeout: "5 seconds" })
    expect(JSON.parse(denied.stdout.toString())).toEqual(endpoints.map(() => "EPERM"))
    const bind = "const s=require('net').createServer();s.on('error',e=>console.log(e.code));s.listen({host:'127.0.0.1',port:0},()=>s.close(()=>console.log('BOUND')))"
    const bindControl = yield* f.processes.run(yield* f.wrap(bind), { timeout: "5 seconds" })
    expect(bindControl.stdout.toString().trim()).toBe("BOUND")
    const bound = yield* f.processes.run(yield* f.wrap(bind, { ...profile, writeRoots: [] }), { timeout: "5 seconds" })
    expect(bound.stdout.toString().trim()).toBe("EPERM")
  }), 30_000,
)

// The adapter owner supplies cassandra4; this branch must not substitute upstream or invent its parser.
const adapted = String(pack.version).includes("+orchestra.cassandra4") && process.platform !== "win32" ? it.live : it.live.skip
adapted("owned cassandra4 parser consumes real broker routes and rejects malformed map, undeclared port and foreign addresses", () => Effect.gen(function* () {
  const f = yield* fixture
  const root = yield* Effect.acquireRelease(f.fs.makeTempDirectory({ prefix: "loopback-owned-adapter-" }), (root) => Effect.gen(function* () {
    yield* AppProcess.requireSuccess(yield* f.processes.run(ChildProcess.make("chmod", ["-R", "u+w", root])))
    yield* f.fs.remove(root, { recursive: true, force: true })
  }).pipe(Effect.orDie))
  const owned = yield* BackendToolkit.ensure("gocqlx-schemagen").pipe(Effect.provideService(BackendToolkit.Root, root))
  expect(path.dirname(owned.executable)).toContain("+orchestra.cassandra4-")
  const counters = [0, 0]
  const targets = yield* Effect.forEach([0, 1], (index) => Effect.gen(function* () {
    const clients = new Set<Socket>()
    const server = yield* Effect.acquireRelease(Effect.sync(() => createServer((socket) => {
      counters[index]++
      clients.add(socket)
      socket.on("error", () => socket.destroy())
      socket.on("close", () => clients.delete(socket))
      socket.pipe(socket)
    })), (server) => Effect.promise(() => new Promise<void>((resolve) => {
      clients.forEach((socket) => socket.destroy())
      server.close(() => resolve())
    })))
    yield* Effect.promise(() => new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve())))
    const address = server.address()
    if (!address || typeof address === "string") throw new Error("owned adapter TCP target unavailable")
    return address.port
  }))
  const sockets = yield* TcpProxy.listen(targets)
  const map = `${targets[0]}:${Buffer.from(sockets[0], "utf8").toString("hex")}`
  const invoke = (address: string, routes: string) => f.processes.run(ChildProcess.make(owned.executable, [
    "-cluster", address, "-keyspace", "owned_absent", "-output", path.join(f.directory, "output"), "-connection-timeout", "500ms", "-query-timeout", "500ms",
  ], { cwd: f.directory, env: { ORCHESTRA_TCP_PROXY_ROUTES: routes }, extendEnv: false }), { timeout: "10 seconds" })
  const positive = yield* invoke(`127.0.0.1:${targets[0]}`, map)
  expect(positive.stderr.toString()).toContain("got a request frame from server")
  expect(counters[0]).toBeGreaterThan(0)
  const accepted = counters.slice()
  yield* Effect.forEach([
    { address: `127.0.0.1:${targets[0]}`, routes: "", reason: "invalid-routes" },
    { address: `127.0.0.1:${targets[0]}`, routes: `${targets[0]}:ff`, reason: "invalid-routes" },
    { address: `127.0.0.1:${targets[1]}`, routes: map, reason: "undeclared-port" },
    { address: `127.0.0.2:${targets[0]}`, routes: map, reason: "invalid-address" },
    { address: `[::1]:${targets[0]}`, routes: map, reason: "invalid-address" },
  ], (entry) => Effect.gen(function* () {
    const rejected = yield* invoke(entry.address, entry.routes)
    expect(rejected.exitCode).not.toBe(0)
    expect(rejected.stderr.toString()).toContain(`orchestra-cassandra-dialer:${entry.reason}`)
    expect(counters).toEqual(accepted)
  }), { discard: true })
}), 5 * 60_000)

it.live("invalid loopback IP, port, directory and grant shapes HOLD before output parent mkdir on every host", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    yield* Effect.forEach([
      ...[0, -1, 65536, 1.5, NaN, Infinity, "9042", "*", "9000-9100", undefined].map((value) => ({ field: "port", value, reason: "invalid-port" })),
      ...["localhost", "127.0.0.2", "::1", "0.0.0.0", "1.1.1.1", "*", "http://127.0.0.1:9042", undefined].map((value) => ({ field: "host", value, reason: "invalid-host" })),
      ...["", ".", "*", undefined].map((value) => ({ field: "directory", value, reason: "invalid-directory" })),
      { field: "directory", value: path.join(f.directory, "missing"), reason: "directory-acquisition" },
    ], (entry) => Effect.gen(function* () {
      const grant = { directory: f.directory, host: "127.0.0.1" as const, port: 9042 }
      Reflect.set(grant, entry.field, entry.value)
      const held = yield* Effect.flip(f.wrap("", { requireSandbox: true, writeRoots: ["must/not/out"], sandbox: {
        enabled: true, scratch: true, unconfinedFallback: true, allowedLoopbackEndpoints: [grant],
      } }))
      // Unsupported hosts cannot canonicalize placement, but still HOLD before filesystem effects.
      expect(held.reason).toBe(!["darwin", "linux", "win32"].includes(process.platform) && entry.reason === "directory-acquisition"
        ? "sandbox-loopback-endpoint-exact-policy-unsupported" : `sandbox-loopback-endpoint-${entry.reason}`)
      expect(yield* f.fs.exists(path.join(f.directory, "must"))).toBe(false)
    }), { discard: true })
    yield* Effect.forEach([{}, null, [null], ["127.0.0.1:9042"], Array.from({ length: 33 }, () => ({ directory: f.directory, host: "127.0.0.1", port: 9042 }))], (value) => Effect.gen(function* () {
      const profile = { requireSandbox: true, writeRoots: ["must/not/out"], sandbox: { enabled: true, unconfinedFallback: true,
        allowedLoopbackEndpoints: [{ directory: f.directory, host: "127.0.0.1" as const, port: 9042 }] } }
      Reflect.set(profile.sandbox, "allowedLoopbackEndpoints", value)
      const held = yield* Effect.flip(f.wrap("", profile))
      expect(held.reason).toBe(Array.isArray(value)
        ? value.length > 32 ? "sandbox-loopback-endpoint-resource-limit" : "sandbox-loopback-endpoint-invalid-directory"
        : "sandbox-loopback-endpoint-invalid-grants")
      expect(yield* f.fs.exists(path.join(f.directory, "must"))).toBe(false)
    }), { discard: true })
  }),
)
