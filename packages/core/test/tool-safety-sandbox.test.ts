import { expect, test } from "bun:test"
import os from "os"
import path from "path"
import { createServer } from "node:net"
import { Effect } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { LayerNode } from "../src/effect/layer-node"
import { FSUtil } from "../src/fs-util"
import { AppProcess } from "../src/process"
import { ToolSafety } from "../src/tool-safety"
import { ToolSafetySandbox } from "../src/tool-safety-sandbox"
import { testEffect } from "./lib/effect"
import { jail } from "./lib/sandbox-host"

const it = testEffect(LayerNode.compile(LayerNode.group([FSUtil.node, AppProcess.node])))
const backend = jail
// Live confinement is measured with the host's real jail (seatbelt, or srt where bubblewrap is present); the
// absent-backend HOLD case always runs below.
const live = backend ? it.live : it.live.skip
// Fast refusal control: a host-pinned profile must never turn into an ordinary command.
it.live("pinned host sandbox refuses fallback and unbound read policy before any process",()=>Effect.gen(function*(){
 const f=yield* fixture
 const command=ChildProcess.make(f.node,["-e","require('fs').writeFileSync('must-not-run','x')"],{cwd:f.root})
 for(const profile of [{sandbox:{enabled:true,readyPinned:true}},{requireSandbox:true,sandbox:{enabled:true,readyPinned:true,readRoots:[f.root],unconfinedFallback:true}}]){
  const denied=yield* Effect.flip(ToolSafetySandbox.wrap(command).pipe(Effect.provideService(ToolSafety.RuntimeProfile,profile),Effect.provideService(ToolSafety.NativeContext,{directory:f.root})))
  expect(denied.reason).toBe("sandbox-pinned-policy-invalid")
 }
 expect(yield* f.fs.exists(path.join(f.root,"must-not-run"))).toBe(false)
}))

const fixture = Effect.gen(function* () {
  const fs = yield* FSUtil.Service
  const processes = yield* AppProcess.Service
  const directory = yield* fs.makeTempDirectoryScoped({ prefix: "sandbox-real-" })
  const root = path.join(directory, process.platform === "win32" ? "root spaced literal" : 'root "quoted" literal')
  yield* fs.makeDirectory(root)
  const physical = yield* fs.realPath(root)
  const node = yield* ToolSafetySandbox.available("node")
  if (!node) throw new Error("BLOCKED: real Node runtime unavailable")
  const run = (script: string, profile?: ToolSafety.Profile, cwd = root) => Effect.gen(function* () {
    const command = yield* ToolSafetySandbox.wrap(ChildProcess.make(node, ["-e", script], { cwd })).pipe(
      Effect.provideService(ToolSafety.RuntimeProfile, profile),
      Effect.provideService(ToolSafety.NativeContext, { directory: root }),
    )
    return yield* processes.run(command, { timeout: "5 seconds" })
  })
  return { fs, processes, directory, root, physical, node, run }
})

live("real backend permits physical cwd writes, dependency reads and child-only environment scrub", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    const alias = path.join(f.directory, "cwd-alias")
    yield* f.fs.symlink(f.root, alias)
    const inherited = { PATH: process.env.PATH, FIXTURE_SECRET_TOKEN: "private", SAFE: "ordinary" }
    const script = "require('fs').writeFileSync('allowed','written');process.stdout.write(JSON.stringify({cwd:process.cwd(),safe:process.env.SAFE,secret:process.env.FIXTURE_SECRET_TOKEN,dependency:require('fs').readFileSync(process.execPath).length>0}));process.stderr.write('stderr-preserved')"
    const input = ChildProcess.make(f.node, ["-e", script], { cwd: alias, env: inherited, extendEnv: true })
    const ordinary = yield* ToolSafetySandbox.wrap(input).pipe(Effect.provideService(ToolSafety.RuntimeProfile, undefined))
    expect(ordinary._tag === "StandardCommand" && ordinary.command).toBe(f.node)
    expect(yield* f.fs.exists(path.join(f.root, "allowed"))).toBe(false)
    const baseline = yield* f.processes.run(ordinary)
    expect(baseline.exitCode).toBe(0)
    yield* f.fs.remove(path.join(f.root, "allowed"))
    const wrapped = yield* ToolSafetySandbox.wrap(input).pipe(Effect.provideService(ToolSafety.RuntimeProfile, {
      requireSandbox: true, writeRoots: [alias], environment: { inherit: ["SAFE"] },
    }),
      Effect.provideService(ToolSafety.NativeContext, { directory: f.root }))
    expect(yield* f.fs.exists(path.join(f.root, "allowed"))).toBe(false)
    const result = yield* f.processes.run(wrapped, { timeout: "5 seconds" })
    if (result.exitCode !== 0) throw new Error(`BLOCKED: real sandbox launch/allow control: ${result.stderr.toString()}`)
    expect(JSON.parse(result.stdout.toString())).toEqual({ cwd: f.physical, safe: "ordinary", dependency: true })
    expect(result.stderr.toString()).toBe("stderr-preserved")
    expect(yield* f.fs.readFileString(path.join(f.root, "allowed"))).toBe("written")
    expect(inherited.FIXTURE_SECRET_TOKEN).toBe("private")
  }), 30_000,
)

live("real descendants and shell redirection cannot write outside roots, through symlinks or directly in /tmp", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    const outside = path.join(f.directory, "outside")
    const direct = yield* f.fs.makeTempDirectoryScoped({ directory: "/tmp", prefix: "sandbox-direct-" })
    yield* f.fs.makeDirectory(outside)
    yield* f.fs.symlink(outside, path.join(f.root, "escape"))
    const targets = [path.join(outside, "denied"), path.join(f.root, "escape", "symlink-denied"), path.join(direct, "denied")]
    const script = `const fs=require('fs');fs.writeFileSync('allowed','written');const codes=${JSON.stringify(targets)}.map(target=>require('child_process').spawnSync('/bin/sh',['-c','printf changed > "$1"','fixture',target]).status);process.stdout.write(JSON.stringify(codes));process.exitCode=codes.some(code=>code!==0)?7:0`
    const baseline = yield* f.run(script)
    expect(baseline.exitCode).toBe(0)
    expect(JSON.parse(baseline.stdout.toString())).toEqual([0, 0, 0])
    yield* Effect.forEach(targets, (target) => f.fs.remove(target), { discard: true })
    const result = yield* f.run(script, { requireSandbox: true, writeRoots: [f.root] })
    expect(result.exitCode).toBe(7)
    expect(JSON.parse(result.stdout.toString()).every((code: number) => code > 0)).toBe(true)
    expect(yield* f.fs.readFileString(path.join(f.root, "allowed"))).toBe("written")
    yield* Effect.forEach(targets, (target) => Effect.gen(function* () { expect(yield* f.fs.exists(target)).toBe(false) }), { discard: true })
    const shell = yield* ToolSafetySandbox.wrap(ChildProcess.make('printf changed > "$OUTSIDE"', [], {
      cwd: f.root, shell: true, env: { OUTSIDE: targets[0] }, extendEnv: true,
    })).pipe(Effect.provideService(ToolSafety.RuntimeProfile, {
      sandbox: { enabled: true }, writeRoots: [f.root], environment: { inherit: ["OUTSIDE"] },
    }),
      Effect.provideService(ToolSafety.NativeContext, { directory: f.root }))
    expect((yield* f.processes.run(shell, { timeout: "5 seconds" })).exitCode).not.toBe(0)
    expect(yield* f.fs.exists(targets[0])).toBe(false)
  }), 30_000,
)

live("real read denials and protected writes use captured physical policy, while dependencies remain readable", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    const names = ["managed", "denied", "never"]
    yield* Effect.forEach(names, (name) => f.fs.writeFileString(path.join(f.root, name), "private"), { discard: true })
    const protectedFile = path.join(f.root, "instructions")
    yield* f.fs.writeFileString(protectedFile, "protected")
    const alias = path.join(f.directory, "managed-alias")
    yield* f.fs.symlink(path.join(f.root, "managed"), alias)
    const managed = [alias]
    const profile = { requireSandbox: true, writeRoots: [f.root], managedPaths: managed, neverTouch: ["never/**"],
      sandbox: { enabled: true, denyPaths: ["denied"] }, protectedWrites: ["instructions"] }
    const script = `const fs=require('fs');const denied=${JSON.stringify(names)}.map(name=>{try{fs.readFileSync(name);return false}catch(e){if(!['EPERM','EACCES'].includes(e.code))throw e;return true}});let writeDenied=false;try{fs.writeFileSync('instructions','changed')}catch(e){if(!['EPERM','EACCES','EROFS'].includes(e.code))throw e;writeDenied=true}process.stdout.write(JSON.stringify({denied,writeDenied,protectedRead:fs.readFileSync('instructions','utf8'),dependency:fs.readFileSync(process.execPath).length>0}))`
    const baseline = yield* f.run(script)
    expect(baseline.exitCode).toBe(0)
    expect(JSON.parse(baseline.stdout.toString()).denied).toEqual([false, false, false])
    yield* f.fs.writeFileString(protectedFile, "protected")
    const command = yield* ToolSafetySandbox.wrap(ChildProcess.make(f.node, ["-e", script], { cwd: f.root })).pipe(Effect.provideService(ToolSafety.RuntimeProfile, profile),
      Effect.provideService(ToolSafety.NativeContext, { directory: f.root }))
    managed.length = 0
    const result = yield* f.processes.run(command, { timeout: "5 seconds" })
    expect(result.exitCode).toBe(0)
    expect(JSON.parse(result.stdout.toString())).toEqual({ denied: [true, true, true], writeDenied: true, protectedRead: "protected", dependency: true })
    expect(yield* f.fs.readFileString(protectedFile)).toBe("protected")
  }), 30_000,
)

live("real network denial blocks loopback TCP against a working local server", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    const connections: string[] = []
    const server = yield* Effect.acquireRelease(Effect.promise(() => new Promise<ReturnType<typeof createServer>>((resolve, reject) => {
      const server = createServer((socket) => { connections.push("connected"); socket.end("fixture") })
      server.once("error", reject)
      server.listen(0, "127.0.0.1", () => resolve(server))
    })), (server) => Effect.promise(() => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))))
    const address = server.address()
    if (!address || typeof address === "string") throw new Error("local server address unavailable")
    const script = `const socket=require('net').connect({host:'127.0.0.1',port:${address.port}});socket.on('data',data=>process.stdout.write(data));socket.on('error',error=>{process.stderr.write(error.code);process.exitCode=3});socket.setTimeout(1000,()=>{socket.destroy();process.exitCode=4})`
    const baseline = yield* f.run(script)
    expect(baseline.exitCode).toBe(0)
    expect(baseline.stdout.toString()).toBe("fixture")
    expect(connections).toEqual(["connected"])
    const result = yield* f.run(script, { requireSandbox: true, writeRoots: [f.root] })
    expect(result.exitCode).toBe(3)
    // Seatbelt denies the connect; srt's network namespace has nothing listening on the host's port.
    expect(result.stderr.toString()).toMatch(backend === "seatbelt" ? /EPERM|EACCES/ : /ECONNREFUSED/)
    expect(connections).toEqual(["connected"])
  }), 30_000,
)

it.live("unbound pipelines and invalid physical roots HOLD before side effects; unavailable backend stays HOLD", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    expect(yield* ToolSafetySandbox.available(f.node)).toBe(f.node)
    expect(yield* ToolSafetySandbox.available(path.join(f.directory, "missing-binary"))).toBeNull()
    const command = ChildProcess.make(f.node, ["-e", "require('fs').writeFileSync('must-not-run','changed')"], { cwd: f.root })
    if (!backend) {
      const hold = yield* Effect.flip(ToolSafetySandbox.wrap(command).pipe(Effect.provideService(ToolSafety.RuntimeProfile, { requireSandbox: true })))
      expect(hold.reason).toBe(process.platform === "darwin" || process.platform === "linux"
        ? "required-process-sandbox-unavailable" : "sandbox-platform-unavailable")
      expect(yield* f.fs.exists(path.join(f.root, "must-not-run"))).toBe(false)
      return // This passes the absence/HOLD contract, not a live-confinement claim.
    }
    // A root not created yet resolves through its nearest existing ancestor, as in ToolSafety.before.
    const missing = yield* ToolSafetySandbox.wrap(command).pipe(Effect.provideService(ToolSafety.RuntimeProfile, {
      requireSandbox: true, writeRoots: [path.join(f.root, "missing-root")],
    }), Effect.provideService(ToolSafety.NativeContext, { directory: f.root }))
    expect(missing._tag).toBe("StandardCommand")
    const pipeline = yield* Effect.flip(ToolSafetySandbox.wrap(ChildProcess.pipeTo(command, command)).pipe(
      Effect.provideService(ToolSafety.RuntimeProfile, { requireSandbox: true }),
    ))
    expect(pipeline.reason).toBe("sandbox-pipeline-unbound")
    if (backend === "seatbelt") {
      const domains = yield* Effect.flip(ToolSafetySandbox.wrap(command).pipe(Effect.provideService(ToolSafety.RuntimeProfile, {
        requireSandbox: true, sandbox: { enabled: true, allowedDomains: ["example.invalid"] },
      })))
      expect(domains.reason).toBe("sandbox-seatbelt-domain-policy-unenforceable")
      const glob = yield* Effect.flip(ToolSafetySandbox.wrap(command).pipe(Effect.provideService(ToolSafety.RuntimeProfile, {
        requireSandbox: true, neverTouch: ["**/secrets"],
      }), Effect.provideService(ToolSafety.NativeContext, { directory: f.root })))
      expect(glob.reason).toBe("sandbox-seatbelt-glob-policy-unenforceable")
    }
    expect(yield* f.fs.exists(path.join(f.root, "must-not-run"))).toBe(false)
  }), 30_000,
)

live("scratch gives each confined command a private TMPDIR; read-only roots still allow /dev/null", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    const script = "const fs=require('fs');const p=require('path');const out={};" +
      "fs.writeFileSync(p.join(process.env.TMPDIR,'probe'),'t');out.tmp=process.env.TMPDIR;" +
      "fs.writeFileSync('/dev/null','x');" +
      "try{fs.writeFileSync('denied','x');out.root='written'}catch{out.root='denied'}" +
      "process.stdout.write(JSON.stringify(out))"
    const result = yield* Effect.scoped(f.run(script, { requireSandbox: true, writeRoots: [], sandbox: { enabled: true, scratch: true } }))
    if (result.exitCode !== 0) throw new Error(`BLOCKED: scratch control: ${result.stderr.toString()}`)
    const out = JSON.parse(result.stdout.toString())
    expect(out.root).toBe("denied")
    expect(yield* f.fs.exists(path.join(f.root, "denied"))).toBe(false)
    expect(out.tmp.startsWith(f.root)).toBe(false)
    // The scratch directory lives only as long as the command's scope.
    expect(yield* f.fs.exists(out.tmp)).toBe(false)
  }), 30_000,
)

live("a confined-read command's TMPDIR is its own scratch, where it can create a temporary directory", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    // srt otherwise hands the child TMPDIR=/tmp/claude, which does not exist in the jail (go: creating work dir).
    const script = "const fs=require('fs'),os=require('os'),p=require('path');const made=fs.mkdtempSync(p.join(os.tmpdir(),'probe-'));" +
      "fs.writeFileSync(p.join(made,'file'),'t');" +
      "process.stdout.write(JSON.stringify({tmp:process.env.TMPDIR,tmpdir:os.tmpdir(),made,read:fs.readFileSync(p.join(made,'file'),'utf8')}))"
    const profile = { requireSandbox: true, writeRoots: [f.root], sandbox: { enabled: true, scratch: true, readRoots: [f.root] } }
    const result = yield* Effect.scoped(f.run(script, profile))
    expect(result.exitCode, result.stderr.toString()).toBe(0)
    const out = JSON.parse(result.stdout.toString())
    expect(path.basename(out.tmp)).toStartWith("orchestra-tool-scratch-")
    expect(out.tmpdir).toBe(out.tmp)
    expect(path.dirname(out.made)).toBe(out.tmp)
    expect(out.read).toBe("t")
    // The scratch directory, and the temporary directory made in it, live only as long as the command's scope.
    expect(yield* f.fs.exists(out.tmp)).toBe(false)
  }), 30_000,
)

live("credential names absent at policy allocation stay denied after creation under a readable parent", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    const cargo = path.join(f.directory, "cargo")
    const alias = path.join(f.directory, "cargo-alias")
    yield* f.fs.makeDirectory(path.join(cargo, "bin"), { recursive: true })
    yield* f.fs.makeDirectory(path.join(cargo, "xdg", "git"), { recursive: true })
    yield* f.fs.symlink(cargo, alias)
    const allowed = path.join(cargo, "public")
    yield* f.fs.writeFileString(allowed, "public-control")
    const names = ["credentials", "credentials.toml", "config", "config.toml", path.join("git", "db", "probe"),
      path.join("xdg", "git", "credentials")]
    // A whole-root alias can be unreadable without any credential deny; probe physical paths as well.
    const files = names.flatMap((name) => [path.join(cargo, name), path.join(alias, name)])
    yield* Effect.forEach(files, (file) => Effect.gen(function* () {
      expect(yield* f.fs.exists(file)).toBe(false)
    }), { discard: true })
    const script = `const fs=require('fs');process.stdout.write(JSON.stringify(${JSON.stringify([allowed, ...files])}.map(file=>{try{return fs.readFileSync(file,'utf8').length>0}catch{return false}})))`
    const input = ChildProcess.make(f.node, ["-e", script], { cwd: f.root, env: {
      CARGO_HOME: alias, XDG_CONFIG_HOME: path.join(alias, "xdg"),
      PATH: [path.join(cargo, "bin"), process.env.PATH].join(path.delimiter),
    } })
    const wrapped = yield* ToolSafetySandbox.wrap(input).pipe(
      Effect.provideService(ToolSafety.RuntimeProfile, {
        requireSandbox: true, writeRoots: [], sandbox: { enabled: true, readRoots: [f.root] },
      }),
      Effect.provideService(ToolSafety.NativeContext, { directory: f.root }),
    )
    // Allocate the OS policy first, then create only synthetic secrets on the host.
    yield* Effect.forEach(files, (file) => f.fs.writeWithDirs(file, "synthetic-late-secret"), { discard: true })
    const control = yield* f.processes.run(input, { timeout: "5 seconds" })
    expect(control.exitCode, control.stderr.toString()).toBe(0)
    expect(JSON.parse(control.stdout.toString())).toEqual([true, ...files.map(() => true)])
    const result = yield* f.processes.run(wrapped, { timeout: "5 seconds" })
    expect(result.exitCode, result.stderr.toString()).toBe(0)
    expect(JSON.parse(result.stdout.toString())).toEqual([true, ...files.map(() => false)])
    expect(result.stdout.toString()).not.toContain("synthetic-late-secret")
  }), 30_000,
)

live("physical XDG home aliases cannot turn the account home into a config grant", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    const home = path.join(f.directory, "home")
    const alias = path.join(f.directory, "xdg-alias")
    const files = ["config", "ignore", "attributes"].map((name) => path.join(home, "git", name))
    yield* Effect.forEach(files, (file) => f.fs.writeWithDirs(file, "synthetic config"), { discard: true })
    yield* f.fs.symlink(home, alias)
    yield* Effect.acquireRelease(Effect.sync(() => {
      const previous = process.env.ORCHESTRA_TEST_HOME
      process.env.ORCHESTRA_TEST_HOME = home
      return previous
    }), (previous) => Effect.sync(() => {
      if (previous === undefined) delete process.env.ORCHESTRA_TEST_HOME
      if (previous !== undefined) process.env.ORCHESTRA_TEST_HOME = previous
    }))
    const script = `const fs=require('fs');console.log(JSON.stringify(${JSON.stringify(files)}.map(file=>{try{return fs.readFileSync(file).length>0}catch{return false}})))`
    const input = ChildProcess.make(f.node, ["-e", script], { cwd: f.root, env: { XDG_CONFIG_HOME: alias } })
    const control = yield* f.processes.run(input)
    expect(control.exitCode, control.stderr.toString()).toBe(0)
    expect(JSON.parse(control.stdout.toString())).toEqual([true, true, true])
    const wrapped = yield* ToolSafetySandbox.wrap(input).pipe(
      Effect.provideService(ToolSafety.RuntimeProfile, { requireSandbox: true, writeRoots: [], sandbox: { enabled: true, readRoots: [f.root] } }),
      Effect.provideService(ToolSafety.NativeContext, { directory: f.root }),
    )
    const result = yield* f.processes.run(wrapped)
    expect(result.exitCode, result.stderr.toString()).toBe(0)
    expect(JSON.parse(result.stdout.toString())).toEqual([false, false, false])
  }), 30_000,
)

live("physical install prefixes directly under home stay private while their precise bin stays readable", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    const home = path.join(f.directory, "home")
    const prefix = path.join(home, ".vault")
    const alias = path.join(f.directory, "install")
    const bin = path.join(prefix, "bin", "public")
    const privateFile = path.join(prefix, "private")
    yield* f.fs.writeWithDirs(bin, "synthetic public")
    yield* f.fs.writeFileString(privateFile, "synthetic private")
    yield* f.fs.symlink(prefix, alias)
    yield* Effect.acquireRelease(Effect.sync(() => {
      const previous = process.env.ORCHESTRA_TEST_HOME
      process.env.ORCHESTRA_TEST_HOME = home
      return previous
    }), (previous) => Effect.sync(() => {
      if (previous === undefined) delete process.env.ORCHESTRA_TEST_HOME
      if (previous !== undefined) process.env.ORCHESTRA_TEST_HOME = previous
    }))
    const script = `const fs=require('fs');console.log(JSON.stringify(${JSON.stringify([bin, privateFile])}.map(file=>{try{return fs.readFileSync(file).length>0}catch{return false}})))`
    const input = ChildProcess.make(f.node, ["-e", script], { cwd: f.root, env: { PATH: [path.join(alias, "bin"), process.env.PATH].join(path.delimiter) } })
    const control = yield* f.processes.run(input)
    expect(control.exitCode, control.stderr.toString()).toBe(0)
    expect(JSON.parse(control.stdout.toString())).toEqual([true, true])
    const wrapped = yield* ToolSafetySandbox.wrap(input).pipe(
      Effect.provideService(ToolSafety.RuntimeProfile, { requireSandbox: true, writeRoots: [], sandbox: { enabled: true, readRoots: [f.root] } }),
      Effect.provideService(ToolSafety.NativeContext, { directory: f.root }),
    )
    const result = yield* f.processes.run(wrapped)
    expect(result.exitCode, result.stderr.toString()).toBe(0)
    expect(JSON.parse(result.stdout.toString())).toEqual([true, false])
  }), 30_000,
)

test("home grants name exactly git's config files and what a rustup-proxied cargo needs, never a credential store", () => {
  const base = path.join(path.parse(process.cwd()).root, "toolchain-probe")
  const [rustup, cargo, xdg] = ["rustup", "cargo", "xdg"].map((name) => path.join(base, name))
  const listed = ToolSafetySandbox.toolchain({ PATH: "", RUSTUP_HOME: rustup, CARGO_HOME: cargo, XDG_CONFIG_HOME: xdg })
  expect(listed.filter((entry) => entry.startsWith(base)).sort()).toEqual([
    path.join(cargo, "bin"), path.join(cargo, "registry", "cache"), path.join(cargo, "registry", "index"),
    path.join(cargo, "registry", "src"), path.join(rustup, "settings.toml"), path.join(rustup, "toolchains"),
    path.join(xdg, "git", "attributes"), path.join(xdg, "git", "config"), path.join(xdg, "git", "ignore"),
  ].sort())
  // Unset, the same entries come from each home, with ~/.gitconfig the only one directly in it. The test home is pinned
  // so the expected paths are concrete, not recomputed from the implementation's own home list.
  const known = path.join(base, "home")
  const previous = process.env.ORCHESTRA_TEST_HOME
  process.env.ORCHESTRA_TEST_HOME = known
  const defaults = ToolSafetySandbox.homeGrants({}).map((grant) => grant.entry)
  if (previous === undefined) delete process.env.ORCHESTRA_TEST_HOME
  if (previous !== undefined) process.env.ORCHESTRA_TEST_HOME = previous
  const relative = [".gitconfig", path.join(".config", "git", "config"), path.join(".config", "git", "ignore"),
    path.join(".config", "git", "attributes"), path.join(".rustup", "settings.toml"), path.join(".rustup", "toolchains"),
    path.join(".cargo", "bin"), path.join(".cargo", "registry", "index"), path.join(".cargo", "registry", "cache"),
    path.join(".cargo", "registry", "src")]
  expect(defaults.filter((entry) => entry.startsWith(known + path.sep)).sort()).toEqual(relative.map((entry) => path.join(known, entry)).sort())
  expect(defaults.filter((entry) => !entry.startsWith(known + path.sep)).sort()).toEqual(relative.map((entry) => path.join(os.homedir(), entry)).sort())
})

test("an environment home that is relative, a home or above one grants nothing", () => {
  const home = os.homedir()
  for (const value of ["relative/cargo", home, path.dirname(home), path.parse(home).root]) {
    const grants = ToolSafetySandbox.homeGrants({ CARGO_HOME: value, RUSTUP_HOME: value, XDG_CONFIG_HOME: value })
    // Only ~/.gitconfig and ~/.config/git remain, which no variable names.
    expect(grants.map((grant) => grant.entry).filter((entry) => !/[\\/](?:\.gitconfig|\.config[\\/]git[\\/]\w+)$/.test(entry))).toEqual([])
    expect(grants.some((grant) => [path.join(home, "bin"), path.join(home, "registry"), path.join(home, "git")]
      .some((entry) => grant.entry.startsWith(entry)))).toBe(false)
  }
})
