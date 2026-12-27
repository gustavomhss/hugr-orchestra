import { expect, test } from "bun:test"
import path from "node:path"
import { createHash } from "node:crypto"
import { Cause, Effect, Exit, Layer } from "effect"
import { AppNodeBuilder } from "../src/effect/app-node-builder"
import { LayerNode } from "../src/effect/layer-node"
import { Config } from "../src/config"
import { Global } from "../src/global"
import { FSUtil } from "../src/fs-util"
import { ToolOutputStore } from "../src/tool-output-store"
import { tmpdir } from "./fixture/tmpdir"
import { AppProcess, AppProcessError } from "../src/process"
import { VerificationContinuation } from "../src/session/runner/verification-continuation"
import { VerificationReadPort } from "../src/session/runner/verification-read-port"

const file = "file name.txt"
const fingerprint: VerificationContinuation.WorkspaceFingerprint = {
  head: "a".repeat(40), indexTree: "b".repeat(40), candidateTree: "c".repeat(40),
  changedPaths: [file], pathsSha256: "d".repeat(64),
}
const blobProof: readonly VerificationReadPort.BlobProof[] = [{ path: file, oldMode: "100644", newMode: "100644",
  oldObject: "a".repeat(40), newObject: "b".repeat(40) }]
const binding: VerificationContinuation.PlanBinding = {
  planID: "plan", ownerSession: "session", inputID: "input", seatID: "seat", workspaceID: "workspace",
  canonicalWorktree: path.resolve("synthetic-disposable-worktree"), canonicalRepo: path.resolve("synthetic-disposable-repo"),
  policyRevision: "policy", authorizationRef: "explicit-grant", childReceiptRef: "test-receipt", cardBinding: "card", leaseID: "lease",
}
const intent = (step: VerificationContinuation.ReadStep): VerificationContinuation.ReadIntent => {
  const data = { binding, step, paths: [file], before: fingerprint }
  return { ...data, protocol: "candidate-verification/v1", provenance: "host-continuation", authorityRef: "authority",
    attemptID: "attempt", callID: "call-" + step, inputDigest: VerificationContinuation.readInputDigest(data) }
}
const statusText = " M " + file + "\0"
const diffText = ":100644 100644 " + "a".repeat(40) + " " + "b".repeat(40) + " M\0" + file +
  "\0\0diff --git a/" + file + " b/" + file + "\nindex " + "a".repeat(40) + ".." + "b".repeat(40) + " 100644" +
  "\n--- a/" + file + "\n+++ b/" + file + "\n@@ -1 +1 @@\n-old\n+new λ\n"
const processResult = (stdout: string, updates: Partial<AppProcess.RunResult> = {}): AppProcess.RunResult =>
  ({ command: "fixture", exitCode: 0, stdout: Buffer.from(stdout), stderr: Buffer.alloc(0),
    stdoutTruncated: false, stderrTruncated: false, ...updates })
const capture = (state = fingerprint, stdout = statusText, changes = blobProof): VerificationReadPort.Capture =>
  ({ fingerprint: state, changes, status: processResult(stdout) })

// Explicit synthetic authority fixture only. Not an enabled production gate or a real sandbox claim.
const fixture = (step: VerificationContinuation.ReadStep, updates: {
  pre?: VerificationReadPort.Capture
  post?: VerificationReadPort.Capture
  run?: VerificationReadPort.Lease["run"]
  inspect?: VerificationReadPort.Lease["inspectOutput"]
  diagnostic?: VerificationReadPort.Lease["authorizeDiagnostic"]
  evidence?: VerificationReadPort.Lease["retainVerified"]
  binding?: VerificationContinuation.PlanBinding
  repeated?: boolean
} = {}) => {
  const counts = { captures: 0, commands: [] as VerificationReadPort.Command[], retained: 0 }
  const lease: VerificationReadPort.Lease = {
    binding: updates.binding ?? binding, authorityRef: "authority",
    capture: () => Effect.sync(() => ++counts.captures === 1 ? updates.pre ?? capture() : updates.post ?? capture()),
    run: (command) => Effect.suspend(() => {
      counts.commands.push(command)
      return updates.run?.(command) ?? Effect.succeed(processResult(step === "status" ? statusText : diffText))
    }),
    inspectOutput: updates.inspect ?? (() => Effect.succeed(true)),
    authorizeDiagnostic: updates.diagnostic,
    retainVerified: (input) => Effect.suspend(() => {
      counts.retained++
      return updates.evidence?.(input) ?? Effect.succeed({ ref: "retained-fixture", stdout: input.stdout, stderr: input.stderr })
    }),
  }
  const port = VerificationReadPort.make({
    withLease: (_, use) => updates.repeated
      ? Effect.andThen(use(lease), use(lease)) : use(lease),
  })
  return { port, counts }
}

test("disables absent authority, rejects a tampered intent before any capture or process", async () => {
  const value = intent("status")
  const result = await Effect.runPromise(VerificationReadPort.disabled.status(value, Effect.succeed(true)))
  expect(result.observation.outcome).toBe("refused")
  expect(result.observation.evidence).toBeUndefined()
  expect(Object.hasOwn(result.observation, "receiptRef")).toBe(false)
  const { port, counts } = fixture("status")
  for (const denied of [
    { ...value, inputDigest: "0".repeat(64) },
    { ...value, step: "diff" as const },
  ]) expect((await Effect.runPromise(port.status(denied, Effect.succeed(true)))).observation.outcome).toBe("refused")
  // A logically invalid traversal is not a canonical typed identity and must not manufacture a receipt.
  const malformed = await Effect.runPromiseExit(port.status({ ...value, paths: ["../outside"] }, Effect.succeed(true)))
  expect(Exit.isFailure(malformed)).toBe(true)
  if (Exit.isFailure(malformed))
    expect(Cause.hasDies(malformed.cause)).toBe(true)
  expect(counts).toEqual({ captures: 0, commands: [], retained: 0 })
})

test("admitted paths may be a superset, but an actual changed path outside admission refuses before capture", async () => {
  for (const step of ["status", "diff"] as const) {
    const original = intent(step)
    const admitted = { ...original, paths: [file, "unchanged.txt"].sort() }
    const allowed = { ...admitted, inputDigest: VerificationContinuation.readInputDigest(admitted) }
    const good = fixture(step)
    const settled = await Effect.runPromise(good.port[step](allowed, Effect.succeed(true)))
    expect(settled.observation.outcome).toBe("succeeded")
    expect(settled.observation.observedChangedPaths).toEqual([file])
    expect(good.counts.commands).toHaveLength(1)
    const disjoint = { ...original, paths: ["unchanged.txt"] }
    // An actual changed path outside admission is structurally invalid now; do not mint a digest for it.
    expect(VerificationContinuation.tryReadInputDigest(disjoint)).toBeUndefined()
    expect(() => VerificationContinuation.readInputDigest(disjoint)).toThrow()
    const bad = fixture(step)
    const denied = await Effect.runPromiseExit(bad.port[step](disjoint, Effect.succeed(true)))
    expect(Exit.isFailure(denied)).toBe(true)
    if (Exit.isFailure(denied))
      expect(denied.cause.reasons.some((reason) => Cause.isDieReason(reason) &&
        reason.defect instanceof VerificationReadPort.InvalidReadIntent)).toBe(true)
    expect(bad.counts).toEqual({ captures: 0, commands: [], retained: 0 })
  }
})

test("one explicit lease-bound status and diff each preserves exact complete bytes and never creates a provider receipt", async () => {
  for (const step of ["status", "diff"] as const) {
    const { port, counts } = fixture(step)
    const result = await Effect.runPromise(port[step](intent(step), Effect.succeed(true)))
    const stdout = step === "status" ? statusText : diffText
    expect(result.observation.outcome).toBe("succeeded")
    expect(result.observation.before).toEqual(fingerprint)
    expect(result.observation.after).toEqual(fingerprint)
    expect(result.observation.observedChangedPaths).toEqual([file])
    expect(result.stdout).toBe(stdout)
    expect(result.stderr).toBe("")
    expect(result.observation.evidence).toEqual({
      ref: "retained-fixture", channel: "separate", stdoutSha256: createHash("sha256").update(stdout).digest("hex"),
      stderrSha256: createHash("sha256").update("").digest("hex"),
      stdoutBytes: Buffer.byteLength(stdout), stderrBytes: 0, complete: true, verified: true, available: true,
    })
    expect(Object.hasOwn(result.observation, "receiptRef")).toBe(false)
    if (step === "diff") {
      expect(result.observation.candidateTree).toBe(fingerprint.candidateTree)
      expect(result.observation.fullDiffSha256).toBe(result.observation.evidence?.stdoutSha256)
    }
    expect(counts.captures).toBe(2)
    expect(counts.retained).toBe(1)
    expect(counts.commands).toHaveLength(1)
    const command = counts.commands[0]!
    expect(command.cwd).toBe(binding.canonicalWorktree)
    expect(command.argv).toContain("--literal-pathspecs")
    expect(command.argv).toContain("--no-optional-locks")
    expect(command.argv).toContain("core.fsmonitor=false")
    expect(command.argv).not.toContain(file)
    expect(command.argv.at(-1)).toBe("--")
    expect(command.env.GIT_OPTIONAL_LOCKS).toBe("0")
    expect(command.argv).not.toContain("add")
    expect(command.argv).not.toContain("commit")
    if (step === "diff") {
      expect(command.argv).toContain("--no-ext-diff")
      expect(command.argv).toContain("--no-textconv")
      expect(command.argv).toContain(fingerprint.head)
    }
  }
})

test("expired live authority, stale custody, unsupported status or ambiguous state do not yield acceptance", async () => {
  for (const updates of [
    { binding: { ...binding, leaseID: "stale" } },
    { pre: capture({ ...fingerprint, head: "f".repeat(40) }) },
    { pre: capture(fingerprint, "?? " + file + "\0") },
    { pre: capture(fingerprint, statusText + " M extra\0") },
  ]) {
    const { port, counts } = fixture("status", updates)
    const result = await Effect.runPromise(port.status(intent("status"), Effect.succeed(true)))
    expect(result.observation.outcome).toBe("refused")
    expect(counts.commands).toHaveLength(0)
  }
  const stopped = fixture("status")
  expect((await Effect.runPromise(stopped.port.status(intent("status"), Effect.succeed(false)))).observation.outcome).toBe("refused")
  expect(stopped.counts.commands).toHaveLength(0)
  const unstable = fixture("diff", { post: capture({ ...fingerprint, candidateTree: "f".repeat(40) }) })
  const result = await Effect.runPromise(unstable.port.diff(intent("diff"), Effect.succeed(true)))
  expect(result.observation.outcome).toBe("ambiguous")
  expect(result.stdout).toBeUndefined()
  expect(unstable.counts.retained).toBe(0)
})

test("process timeout, truncation, and opaque combined output stay failures; bounded partial diagnostics are retained", async () => {
  const cases = [
    { update: { run: () => Effect.succeed(processResult(diffText, { stdoutTruncated: true })) }, timeout: false, retained: true },
    { update: { run: () => Effect.succeed(processResult(diffText, { stdoutTruncated: undefined })) }, timeout: false, retained: true },
    { update: { run: () => Effect.succeed(processResult(diffText, { stderrTruncated: undefined })) }, timeout: false, retained: true },
    { update: { run: () => Effect.succeed(processResult(diffText, { output: Buffer.from(diffText) })) }, timeout: false, retained: false },
    { update: { run: () => Effect.fail(new AppProcessError({ command: "fixture",
        cause: new AppProcess.TimedOut({ stdoutTruncated: true, stderrTruncated: false }) })) }, timeout: true, retained: false },
  ]
  for (const entry of cases) {
    const { port, counts } = fixture("diff", { ...entry.update, diagnostic: () => Effect.succeed(true) })
    const result = await Effect.runPromise(port.diff(intent("diff"), Effect.succeed(true)))
    expect(result.observation.outcome).toBe("failed")
    expect(result.observation.timeout).toBe(entry.timeout)
    expect(result.observation.truncated).toBe(true)
    expect(result.observation.failureReason).toBe(entry.timeout ? "process-timeout" : entry.retained ? "output-incomplete" : "output-withheld")
    if (entry.retained) {
      expect(result.observation.evidence?.complete).toBe(false)
      expect(result.observation.evidence?.verified).toBe(true)
      expect(result.observation.evidence?.stdoutSha256).toBe(createHash("sha256").update(diffText).digest("hex"))
      expect(result.stdout).toBe(diffText)
      expect(result.stderr).toBe("")
    } else {
      expect(result.observation.evidence).toBeUndefined()
      expect(result.stdout).toBeUndefined()
      expect(result.stderr).toBeUndefined()
    }
    expect(result.observation.candidateTree).toBeUndefined()
    expect(result.observation.fullDiffSha256).toBeUndefined()
    expect(counts.retained).toBe(entry.retained ? 1 : 0)
  }
})

test("known nonzero exit preserves complete verified safe diagnostics without offering a candidate; transient channels verify exact diagnostics", async () => {
  let retained: VerificationReadPort.RetainInput | undefined
  const stdout = ""
  const stderr = "synthetic diagnostic"
  const { port } = fixture("diff", {
    run: () => Effect.succeed(processResult(stdout, { exitCode: 2, stderr: Buffer.from(stderr) })),
    diagnostic: () => Effect.succeed(true),
    evidence: (input) => Effect.sync(() => {
      retained = input
      return { ref: "diagnostic-fixture", stdout: input.stdout, stderr: input.stderr }
    }),
  })
  const result = await Effect.runPromise(port.diff(intent("diff"), Effect.succeed(true)))
  expect(result.observation.outcome).toBe("failed")
  expect(result.observation.failureReason).toBe("process-failed")
  expect(result.observation.exit).toBe(2)
  expect(retained).toMatchObject({ stdout, stderr, outcome: "failed", complete: true, failureReason: "process-failed" })
  expect(result.observation.evidence).toMatchObject({
    ref: "diagnostic-fixture", channel: "separate", complete: true, verified: true,
    stdoutSha256: createHash("sha256").update(stdout).digest("hex"), stderrSha256: createHash("sha256").update(stderr).digest("hex"),
    stdoutBytes: Buffer.byteLength(stdout), stderrBytes: Buffer.byteLength(stderr),
  })
  expect(result.observation.candidateTree).toBeUndefined()
  expect(result.observation.fullDiffSha256).toBeUndefined()
  expect(result.stdout).toBe(stdout)
  expect(result.stderr).toBe(stderr)
})

test("raw path parsing fails closed on rename, untracked, conflict, unsafe paths, malformed UTF8 and submodules", () => {
  for (const invalid of ["?? a\0", " T a\0", "R  a\0b\0", "UU a\0", " M ../escape\0", " M a\\.git\\config\0", " M .git/config\0", " M a"]) {
    expect(VerificationReadPort.statusPaths(Buffer.from(invalid))).toBeUndefined()
  }
  expect(VerificationReadPort.statusPaths(Buffer.from([0xff]))).toBeUndefined()
  expect(VerificationReadPort.diffPaths(Buffer.from(diffText.replace(":100644", ":160000")))).toBeUndefined()
  expect(VerificationReadPort.diffPaths(Buffer.from(diffText.replace(":100644", ":120000")))).toBeUndefined()
  expect(VerificationReadPort.diffPaths(Buffer.from(diffText.replace(":100644", ":000000")))).toBeUndefined()
  expect(VerificationReadPort.diffPaths(Buffer.from(diffText.replace(" M\0", " T\0")))).toBeUndefined()
  expect(VerificationReadPort.diffPaths(Buffer.from(diffText.replace(" b/" + file, " b/other")))).toBeUndefined()
  expect(VerificationReadPort.diffPaths(Buffer.from(diffText.replace("+new λ\n", "")))).toBeUndefined()
  const extraRaw = ":100644 100644 " + "a".repeat(40) + " " + "b".repeat(40) + " M\0extra\0"
  expect(VerificationReadPort.diffPaths(Buffer.from(extraRaw + diffText))).toBeUndefined()
  expect(VerificationReadPort.diffPaths(Buffer.from(diffText + diffText.slice(diffText.indexOf("diff --git "))))).toBeUndefined()
  expect(VerificationReadPort.diffPaths(Buffer.from(diffText.slice(0, diffText.indexOf("\0diff"))))).toBeUndefined()
  expect(VerificationReadPort.diffPaths(Buffer.from(diffText))).toEqual([file])
  const stagedOldWrong = diffText.replace("index " + "a".repeat(40), "index " + "f".repeat(40))
  const stagedNewWrong = diffText.replace(".." + "b".repeat(40), ".." + "f".repeat(40))
  expect(VerificationReadPort.diffPaths(Buffer.from(stagedOldWrong))).toBeUndefined()
  expect(VerificationReadPort.diffPaths(Buffer.from(stagedNewWrong))).toBeUndefined()
  const rawUnstaged = diffText.replace(" " + "b".repeat(40) + " M\0", " " + "0".repeat(40) + " M\0")
  expect(VerificationReadPort.diffPaths(Buffer.from(rawUnstaged))).toEqual([file])
  expect(VerificationReadPort.diffPaths(Buffer.from(diffText.replace(" " + "a".repeat(40) + " ", " " + "0".repeat(40) + " ")))).toBeUndefined()

})

test("readback mismatch, omitted diff path or repeated authority callback cannot settle successful evidence", async () => {
  const tampered = fixture("diff", { evidence: (input) => Effect.succeed({
    ref: "retained-fixture", stdout: input.stdout + "tampered", stderr: input.stderr,
  }) })
  const omitted = fixture("diff", { run: () => Effect.succeed(processResult("")) })
  const duplicate = fixture("status", { repeated: true })
  for (const [step, current] of [["diff", tampered], ["diff", omitted], ["status", duplicate]] as const) {
    const result = await Effect.runPromise(current.port[step](intent(step), Effect.succeed(true)))
    expect(result.observation.outcome).not.toBe("succeeded")
    if (current === omitted) {
      expect(result.observation.failureReason).toBe("unsupported-evidence")
      expect(result.observation.evidence).toBeUndefined()
      expect(current.counts.retained).toBe(0)
    } else expect(result.observation.evidence).toBeUndefined()
    expect(result.stdout).toBeUndefined()
    expect(result.observation.candidateTree).toBeUndefined()
    expect(current.counts.commands).toHaveLength(1)
  }
})

test("managed output stores and re-verifies exact complete bytes before an actual owner binding; unbound artifacts are removed", async () => {
  const tmp = await tmpdir()
  try {
    const layer = AppNodeBuilder.build(LayerNode.group([ToolOutputStore.node, FSUtil.node]), [
      [Global.node, Global.layerWith({ data: tmp.path })],
      [Config.node, Layer.succeed(Config.Service, Config.Service.of({ entries: () => Effect.succeed([]) }))],
    ])
    await Effect.runPromise(Effect.gen(function* () {
      const store = yield* ToolOutputStore.Service
      const fs = yield* FSUtil.Service
      const handles = new Map<string, ToolOutputStore.RetainedArtifact>()
      const retain = VerificationReadPort.retainWithOutputStore(store, () => Effect.succeed(true), (owner, artifact) => Effect.sync(() => {
        // Test's private owner mapping. Production must supply its durable authorized lookup.
        const ref = "fixture:" + owner.callID
        handles.set(ref, artifact)
        return ref
      }))
      const input: VerificationReadPort.RetainInput = { intent: intent("diff"), changes: blobProof, stdout: diffText, stderr: "", outcome: "succeeded", complete: true }
      const result = yield* retain(input)
      expect(result).toEqual({ ref: "fixture:call-diff", stdout: diffText, stderr: "" })
      const handle = handles.get("fixture:call-diff")
      if (!handle) return yield* Effect.die("fixture binder was not called")
      const persisted = JSON.parse(yield* store.load(handle))
      expect(persisted.inputDigest).toBe(input.intent.inputDigest)
      expect(persisted.outcome).toBe("succeeded")
      expect(persisted.complete).toBe(true)
      expect(Buffer.from(persisted.stdoutBase64, "base64").equals(Buffer.from(diffText))).toBe(true)
      expect(persisted.stderrBase64).toBe("")
      let unbound: string | undefined
      const deny = VerificationReadPort.retainWithOutputStore(store, () => Effect.succeed(true), (_, artifact) => Effect.sync(() => {
        unbound = artifact.path
        return undefined
      }))
      expect(yield* deny(input)).toBeUndefined()
      if (!unbound) return yield* Effect.die("fixture refusal binder was not called")
      expect(yield* fs.existsSafe(unbound)).toBe(false)
      const forbidden = VerificationReadPort.retainWithOutputStore(store, () => Effect.succeed(false),
        () => Effect.die("inspection refusal must not acquire a binding"))
      expect(yield* forbidden(input)).toBeUndefined()
      let ambiguousPath: string | undefined
      const malformedRef = VerificationReadPort.retainWithOutputStore(store, () => Effect.succeed(true), (_, artifact) => Effect.sync(() => {
        ambiguousPath = artifact.path
        return ".invalid-ref"
      }))
      expect(yield* malformedRef(input)).toBeUndefined()
      if (!ambiguousPath) return yield* Effect.die("fixture malformed binder was not called")
      // Binding may have committed; keep the bytes for recovery, but never report an available evidence ref.
      expect(yield* fs.existsSafe(ambiguousPath)).toBe(true)
    }).pipe(Effect.provide(layer), Effect.scoped))
  } finally { await tmp[Symbol.asyncDispose]() }
})

test("live policy refusal and recognized secret output are held before retention or delivery", async () => {
  const marker = "-----BEGIN PRIVATE KEY-----" // recognizable shape, not an actual credential
  const denied = fixture("diff", { inspect: () => Effect.succeed(false) })
  const sensitive = fixture("diff", { run: () => Effect.succeed(processResult(diffText.replace("new λ", marker))) })
  for (const current of [denied, sensitive]) {
    const result = await Effect.runPromise(current.port.diff(intent("diff"), Effect.succeed(true)))
    expect(result.observation.outcome).toBe("refused")
    expect(result.observation.evidence).toBeUndefined()
    expect(result.stdout).toBeUndefined()
    expect(result.stderr).toBeUndefined()
    expect(JSON.stringify(result)).not.toContain(marker)
    expect(current.counts.retained).toBe(0)
  }
})

test("binary diff is a P1 manual HOLD before retention even if the lease inspector would permit text", async () => {
  const binary = diffText.slice(0, diffText.indexOf("--- a/")) + "GIT binary patch\nliteral 1\nAc\n\nliteral 0\nAc\n\n"
  expect(VerificationReadPort.diffPaths(Buffer.from(binary))).toBeUndefined()
  const { port, counts } = fixture("diff", { run: () => Effect.succeed(processResult(binary)) })
  const result = await Effect.runPromise(port.diff(intent("diff"), Effect.succeed(true)))
  expect(result.observation.outcome).toBe("failed")
  expect(result.observation.failureReason).toBe("output-withheld")
  expect(result.observation.evidence).toBeUndefined()
  expect(result.stdout).toBeUndefined()
  expect(counts.retained).toBe(0)
})

test("direct retention helper refuses oversized UTF8, lone surrogate, inconsistent evidence metadata and invalid intent before inspecting", async () => {
  let inspected = 0
  const store: Pick<ToolOutputStore.Interface, "retain" | "load" | "remove"> = {
    retain: () => Effect.die("must not retain invalid input"),
    load: () => Effect.die("must not load invalid input"),
    remove: () => Effect.die("must not remove unretained input"),
  }
  const retain = VerificationReadPort.retainWithOutputStore(store, () => Effect.sync(() => { inspected++; return true }),
    () => Effect.die("must not bind invalid input"))
  const valid: VerificationReadPort.RetainInput = {
    intent: intent("diff"), changes: blobProof, stdout: diffText, stderr: "", outcome: "succeeded", complete: true,
  }
  for (const invalid of [
    { ...valid, stdout: "λ".repeat(2 * 1024 * 1024 + 1) },
    { ...valid, stderr: "λ".repeat(128 * 1024 + 1) },
    { ...valid, stdout: "\ud800" },
    { ...valid, stderr: "\udc00" },
    { ...valid, intent: { ...valid.intent, inputDigest: "0".repeat(64) } },
    { ...valid, intent: { ...valid.intent, binding: { ...binding, ownerSession: "" } } },
    { ...valid, complete: false },
    { ...valid, outcome: "failed" as const },
  ]) expect(await Effect.runPromise(retain(invalid))).toBeUndefined()
  expect(inspected).toBe(0)
})

test("malformed accessor, proxy and cyclic intent ingress never invokes getters, constructs a receipt or executes an authority", async () => {
  let accessed = 0
  const original = intent("status")
  const topGetter = Object.defineProperty({ ...original }, "authorityRef", {
    enumerable: true, get() { accessed++; return original.authorityRef },
  })
  const nestedGetter = { ...original, before: Object.defineProperty({ ...original.before }, "head", {
    enumerable: true, get() { accessed++; return fingerprint.head },
  }) }
  const cyclic = { ...original, before: { ...original.before } as VerificationContinuation.WorkspaceFingerprint & { cycle?: unknown } }
  cyclic.before.cycle = cyclic
  const proxy = new Proxy(original, {
    get(target, key) { accessed++; return Reflect.get(target, key) },
    getPrototypeOf(target) { accessed++; return Reflect.getPrototypeOf(target) },
    ownKeys(target) { accessed++; return Reflect.ownKeys(target) },
    getOwnPropertyDescriptor(target, key) { accessed++; return Reflect.getOwnPropertyDescriptor(target, key) },
  })
  const { port, counts } = fixture("status")
  for (const malformed of [topGetter, nestedGetter, cyclic, proxy]) {
    for (const adapter of [port, VerificationReadPort.disabled]) {
      const result = await Effect.runPromiseExit(adapter.status(malformed, Effect.succeed(true)))
      expect(Exit.isFailure(result)).toBe(true)
      if (Exit.isFailure(result)) {
        expect(result.cause.reasons.some((reason) => Cause.isDieReason(reason) &&
          reason.defect instanceof VerificationReadPort.InvalidReadIntent)).toBe(true)
      }
    }
  }
  expect(accessed).toBe(0)
  expect(counts).toEqual({ captures: 0, commands: [], retained: 0 })
})

test("authorized intent is copied before the lease so mutable caller records cannot alter dispatch", async () => {
  const original = intent("status")
  const mutable = { ...original, binding: { ...original.binding }, before: { ...original.before, changedPaths: [...original.before.changedPaths] },
    paths: [...original.paths] }
  let calls = 0
  const outer = VerificationReadPort.make({
    withLease: (safe, use) => {
      mutable.before.changedPaths.push("foreign.txt")
      mutable.paths.push("foreign.txt")
      mutable.binding.canonicalWorktree = path.resolve("foreign-worktree")
      expect(safe.before.changedPaths).toEqual([file])
      expect(safe.paths).toEqual([file])
      expect(safe.binding.canonicalWorktree).toBe(binding.canonicalWorktree)
      expect(Object.isFrozen(safe)).toBe(true)
      expect(Object.isFrozen(safe.binding)).toBe(true)
      expect(Object.isFrozen(safe.before.changedPaths)).toBe(true)
      const lease: VerificationReadPort.Lease = {
        binding, authorityRef: "authority", capture: () => Effect.succeed(capture()),
        run: (command) => Effect.sync(() => {
          calls++
          expect(command.cwd).toBe(binding.canonicalWorktree)
          return processResult(statusText)
        }),
        inspectOutput: () => Effect.succeed(true),
        retainVerified: (input) => Effect.succeed({ ref: "fixture", stdout: input.stdout, stderr: input.stderr }),
      }
      return use(lease)
    },
  })
  expect((await Effect.runPromise(outer.status(mutable, Effect.succeed(true)))).observation.outcome).toBe("succeeded")
  expect(calls).toBe(1)
})

test("direct retention rejects accessor-bearing data before digest, output inspection, or storage", async () => {
  let inspected = 0
  let accessed = 0
  const store: Pick<ToolOutputStore.Interface, "retain" | "load" | "remove"> = {
    retain: () => Effect.die("must not retain invalid input"),
    load: () => Effect.die("must not load invalid input"),
    remove: () => Effect.die("must not remove unretained input"),
  }
  const retain = VerificationReadPort.retainWithOutputStore(store, () => Effect.sync(() => { inspected++; return true }),
    () => Effect.die("must not bind invalid input"))
  const input: VerificationReadPort.RetainInput = {
    intent: intent("diff"), changes: blobProof, stdout: diffText, stderr: "", outcome: "succeeded", complete: true,
  }
  const textGetter = Object.defineProperty({ ...input }, "stdout", { enumerable: true, get() { accessed++; return diffText } })
  const intentGetter = Object.defineProperty({ ...input }, "intent", { enumerable: true, get() { accessed++; return input.intent } })
  const nestedGetter = { ...input, intent: Object.defineProperty({ ...input.intent }, "binding", {
    enumerable: true, get() { accessed++; return binding },
  }) }
  for (const malformed of [textGetter, intentGetter, nestedGetter])
    expect(await Effect.runPromise(retain(malformed))).toBeUndefined()
  expect(accessed).toBe(0)
  expect(inspected).toBe(0)
})


test("missing, malformed or changed independent blob proof refuses before dispatch or holds without output", async () => {
  for (const changes of [
    [],
    [{ ...blobProof[0]!, path: "foreign.txt" }],
    [{ ...blobProof[0]!, newMode: "120000" }],
    [{ ...blobProof[0]!, newObject: "0".repeat(40) }],
    [{ ...blobProof[0]!, newObject: blobProof[0]!.oldObject }],
  ]) {
    const { port, counts } = fixture("status", { pre: capture(fingerprint, statusText, changes) })
    const result = await Effect.runPromise(port.status(intent("status"), Effect.succeed(true)))
    expect(result.observation.outcome).toBe("refused")
    expect(counts.commands).toHaveLength(0)
    expect(counts.retained).toBe(0)
  }
  const changed = fixture("diff", { post: capture(fingerprint, statusText, [{ ...blobProof[0]!, newObject: "f".repeat(40) }]) })
  const result = await Effect.runPromise(changed.port.diff(intent("diff"), Effect.succeed(true)))
  expect(result.observation.outcome).toBe("ambiguous")
  expect(result.observation.failureReason).toBe("stale-boundary")
  expect(result.observation.evidence).toBeUndefined()
  expect(result.stdout).toBeUndefined()
  expect(changed.counts.commands).toHaveLength(1)
  expect(changed.counts.retained).toBe(0)
})

test("patch OIDs are corroborated by the independent blob proof even when unstaged raw new OID is zero", async () => {
  const unstaged = diffText.replace(" " + "b".repeat(40) + " M\0", " " + "0".repeat(40) + " M\0")
  const positive = fixture("diff", { run: () => Effect.succeed(processResult(unstaged)) })
  expect((await Effect.runPromise(positive.port.diff(intent("diff"), Effect.succeed(true)))).observation.outcome).toBe("succeeded")
  const wrong = "f".repeat(40)
  for (const output of [
    unstaged.replace(".." + "b".repeat(40), ".." + wrong),
    diffText.replace(" " + "b".repeat(40) + " M\0", " " + wrong + " M\0").replace(".." + "b".repeat(40), ".." + wrong),
    diffText.replace(" " + "a".repeat(40) + " ", " " + wrong + " ").replace("index " + "a".repeat(40), "index " + wrong),
  ]) {
    // The structural parser alone accepts these internally consistent but uncorroborated Git-like bytes.
    expect(VerificationReadPort.diffPaths(Buffer.from(output))).toEqual([file])
    let inspected = 0
    let authorized = 0
    const { port, counts } = fixture("diff", {
      run: () => Effect.succeed(processResult(output)),
      inspect: () => Effect.sync(() => { inspected++; return true }),
      diagnostic: () => Effect.sync(() => { authorized++; return true }),
    })
    const result = await Effect.runPromise(port.diff(intent("diff"), Effect.succeed(true)))
    expect(result.observation.outcome).toBe("failed")
    expect(result.observation.failureReason).toBe("unsupported-evidence")
    expect(result.observation.evidence).toBeUndefined()
    expect(result.stdout).toBeUndefined()
    expect(result.stderr).toBeUndefined()
    expect(counts.retained).toBe(0)
    expect(inspected).toBe(0)
    expect(authorized).toBe(0)
  }
})

test("foreign candidate content, unsupported or opaque stdout cannot be reclassified as a diagnostic", async () => {
  const marker = "foreign source body NEVER RETAIN"
  const foreign = diffText.replaceAll(file, "foreign.txt").replace("+new λ", "+" + marker)
  for (const [step, bytes, exitCode, truncated] of [
    ["diff", foreign, 0, false], ["diff", foreign, 2, true],
    ["diff", marker, 2, false], ["diff", diffText.slice(0, -9) + marker, 0, true],
    ["status", " M foreign.txt\0", 2, false],
  ] as const) {
    let inspected = 0
    let authorized = 0
    const { port, counts } = fixture(step, {
      run: () => Effect.succeed(processResult(bytes, { exitCode, stdoutTruncated: truncated })),
      inspect: () => Effect.sync(() => { inspected++; return true }),
      diagnostic: () => Effect.sync(() => { authorized++; return true }),
    })
    const result = await Effect.runPromise(port[step](intent(step), Effect.succeed(true)))
    expect(result.observation.outcome).toBe("failed")
    expect(result.observation.failureReason).toBe("unsupported-evidence")
    expect(result.observation.evidence).toBeUndefined()
    expect(result.stdout).toBeUndefined()
    expect(result.stderr).toBeUndefined()
    expect(JSON.stringify(result)).not.toContain(marker)
    expect(JSON.stringify(result)).not.toContain("foreign.txt")
    expect(counts.retained).toBe(0)
    expect(inspected).toBe(0)
    expect(authorized).toBe(0)
  }
})

test("only explicit separate scoped diagnostic authority can retain safe failed or incomplete output", async () => {
  for (const diagnostic of [undefined, () => Effect.succeed(false)] as const) {
    const { port, counts } = fixture("diff", { diagnostic,
      run: () => Effect.succeed(processResult("", { exitCode: 2, stderr: Buffer.from("scoped diagnostic") })),
    })
    const result = await Effect.runPromise(port.diff(intent("diff"), Effect.succeed(true)))
    expect(result.observation.outcome).toBe("failed")
    expect(result.observation.failureReason).toBe("output-withheld")
    expect(result.observation.evidence).toBeUndefined()
    expect(counts.retained).toBe(0)
  }
})

test("direct retention cannot bypass scoped diagnostic authority or foreign/opaque/proof validation", async () => {
  let inspected = 0
  let authorized = 0
  const store: Pick<ToolOutputStore.Interface, "retain" | "load" | "remove"> = {
    retain: () => Effect.die("must not retain denied input"),
    load: () => Effect.die("must not load denied input"),
    remove: () => Effect.die("must not remove unretained input"),
  }
  const inspect = () => Effect.sync(() => { inspected++; return true })
  const bind = () => Effect.die("must not bind denied input")
  const retain = VerificationReadPort.retainWithOutputStore(store, inspect, bind,
    () => Effect.sync(() => { authorized++; return true }))
  const valid: VerificationReadPort.RetainInput = {
    intent: intent("diff"), changes: blobProof, stdout: "", stderr: "scoped diagnostic", outcome: "failed", complete: true,
    failureReason: "process-failed",
  }
  const noAuthority = VerificationReadPort.retainWithOutputStore(store, inspect, bind)
  expect(await Effect.runPromise(noAuthority(valid))).toBeUndefined()
  const changed = { ...valid, changes: [{ ...blobProof[0]!, newObject: "0".repeat(40) }] }
  const foreign = { ...valid, stdout: diffText.replaceAll(file, "foreign.txt") }
  const badOid = { ...valid, stdout: diffText.replace(" " + "b".repeat(40) + " M\0", " " + "0".repeat(40) + " M\0")
    .replace(".." + "b".repeat(40), ".." + "f".repeat(40)) }
  let accessed = 0
  const getter = { ...valid, changes: [Object.defineProperty({ ...blobProof[0]! }, "newObject", {
    enumerable: true, get() { accessed++; return blobProof[0]!.newObject },
  })] }
  for (const input of [changed, foreign, badOid, getter, { ...valid, stdout: "opaque stdout" },
    { ...valid, failureReason: "unsupported-evidence" as const }])
    expect(await Effect.runPromise(retain(input))).toBeUndefined()
  expect(inspected).toBe(0)
  expect(authorized).toBe(0)
  expect(accessed).toBe(0)
})

test("patch mode metadata is exactly the independent regular-file mode change, with a mode-only positive", async () => {
  const proof = [{ ...blobProof[0]!, newMode: "100755", newObject: blobProof[0]!.oldObject }]
  const modeOnly = ":100644 100755 " + "a".repeat(40) + " " + "0".repeat(40) + " M\0" + file +
    "\0\0diff --git a/" + file + " b/" + file + "\nold mode 100644\nnew mode 100755\n"
  const positive = fixture("diff", { pre: capture(fingerprint, statusText, proof), post: capture(fingerprint, statusText, proof),
    run: () => Effect.succeed(processResult(modeOnly)) })
  expect((await Effect.runPromise(positive.port.diff(intent("diff"), Effect.succeed(true)))).observation.outcome).toBe("succeeded")
  const contradictory = diffText.replace("\nindex ", "\nnew mode 120000\nindex ")
  const wrongMode = modeOnly.replace("new mode 100755", "new mode 120000")
  expect(VerificationReadPort.diffPaths(Buffer.from(contradictory))).toBeUndefined()
  expect(VerificationReadPort.diffPaths(Buffer.from(wrongMode))).toBeUndefined()
})


test("retention refs must obey the shared opaque grammar and the local 256 character bound", async () => {
  for (const ref of ["", ".path", ":token", "_prefix", "-prefix", "a".repeat(257)]) {
    const { port } = fixture("status", { evidence: (input) => Effect.succeed({ ref, stdout: input.stdout, stderr: input.stderr }) })
    const result = await Effect.runPromise(port.status(intent("status"), Effect.succeed(true)))
    expect(result.observation.outcome).toBe("ambiguous")
    expect(result.observation.failureReason).toBe("retention-unavailable")
    expect(result.observation.evidence).toBeUndefined()
    expect(result.stdout).toBeUndefined()
    expect(result.stderr).toBeUndefined()
  }
  const limit = "a".repeat(256)
  const { port } = fixture("status", { evidence: (input) => Effect.succeed({ ref: limit, stdout: input.stdout, stderr: input.stderr }) })
  const accepted = await Effect.runPromise(port.status(intent("status"), Effect.succeed(true)))
  expect(accepted.observation.outcome).toBe("succeeded")
  expect(accepted.observation.evidence?.ref).toBe(limit)
})
