import { expect, test } from "bun:test"
import { realpath, readFile, writeFile, readdir, symlink, mkdir, rename, unlink, chmod } from "node:fs/promises"
import path from "node:path"
import { createHash } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import { Effect, Layer } from "effect"
import { AppNodeBuilder } from "../src/effect/app-node-builder"
import { LayerNode } from "../src/effect/layer-node"
import { Config } from "../src/config"
import { FSUtil } from "../src/fs-util"
import { Global } from "../src/global"
import { ToolOutputStore } from "../src/tool-output-store"
import { VerificationContinuation } from "../src/session/runner/verification-continuation"
import { VerificationReadPort } from "../src/session/runner/verification-read-port"
import { VerificationEvidenceReader } from "../src/session/runner/verification-evidence-reader"
import { d1Args, d1Command, maxPageBytes, oracleRef, profile } from "../src/session/runner/verification-p1b-contract"
import type {
  CommittedEvidence, D1Attestation, EvidenceRequest, OwnerScope, PrivateStore,
} from "../src/session/runner/verification-p1b-contract"
import { tmpdir } from "./fixture/tmpdir"

const hash = (str: string) => createHash("sha256").update(str, "utf8").digest("hex")
const file = "file name.txt"
const fingerprint: VerificationContinuation.WorkspaceFingerprint = {
  head: "a".repeat(40), indexTree: "b".repeat(40), candidateTree: "c".repeat(40),
  changedPaths: [file], pathsSha256: "d".repeat(64),
}
const binding = {
  planID: "plan", ownerSession: "session", inputID: "input", seatID: "seat", workspaceID: "workspace",
  canonicalWorktree: path.resolve("synthetic-disposable-worktree"), canonicalRepo: path.resolve("synthetic-disposable-repo"),
  policyRevision: "policy", authorizationRef: "explicit-grant", childReceiptRef: "test-receipt", cardBinding: "card", leaseID: "lease",
}
const owner: OwnerScope = { ownerSession: binding.ownerSession, inputID: binding.inputID, planID: binding.planID,
  parentAttemptID: "parent", leaseID: binding.leaseID, imageDigest: "e".repeat(64), epoch: 1,
  policyRevision: binding.policyRevision, accessRevision: 2, expiresAt: 20_000 }
const intent = (step: VerificationContinuation.ReadStep): VerificationContinuation.ReadIntent => {
  const data = { binding, step, paths: [file], before: fingerprint }
  return { ...data, protocol: VerificationContinuation.protocol, provenance: "host-continuation", authorityRef: "authority",
    attemptID: "attempt-" + step, callID: "call-" + step, inputDigest: VerificationContinuation.readInputDigest(data) }
}
const statusText = " M " + file + "\0"
const diffText = ":100644 100644 " + "a".repeat(40) + " " + "b".repeat(40) + " M\0" + file +
  "\0\0diff --git a/" + file + " b/" + file + "\nindex " + "a".repeat(40) + ".." + "b".repeat(40) + " 100644" +
  "\n--- a/" + file + "\n+++ b/" + file + "\n@@ -1 +1 @@\n-old\n+new λ𐍈\n"
const changes: readonly VerificationReadPort.BlobProof[] = [{ path: file, oldMode: "100644", newMode: "100644",
  oldObject: "a".repeat(40), newObject: "b".repeat(40) }]
const combined = "\ufeffstdout λ𐍈\0\n\r\n" + "a".repeat(maxPageBytes + 2)
const attestation: D1Attestation = {
  profile, scope: owner, messageID: "native-message", callID: "native-bash", processRef: "child-native",
  executable: "/usr/bin/python3", argv: ["-m", "unittest", "orchestra_candidate_json"], runtimeDigest: "f".repeat(64),
  isolated: true, nonInteractive: true, joined: true, exit: 0, capturedSha256: hash(combined),
  capturedBytes: Buffer.byteLength(combined), oracleRef, oracleProofRef: "oracle-proof", executedTests: 1,
  testIDs: ["fixture.test"], before: fingerprint, after: fingerprint,
}
const testReceipt = (evidence: VerificationContinuation.CombinedEvidenceRef): VerificationContinuation.TestReceipt => ({
  protocol: VerificationContinuation.protocol, binding, step: "test", attemptID: owner.parentAttemptID,
  callID: attestation.callID, authorityRef: "test-authority", inputDigest: hash("test-input"), receiptRef: "provider-request:" + owner.parentAttemptID + ":" + hash(attestation.callID),
  provenance: "provider-request", messageID: attestation.messageID, command: d1Command, args: d1Args,
  executor: "orchestra", providerExecuted: false, singleTool: true, tool: "bash", settlementVerified: true,
  oracle: { ref: oracleRef, proofRef: attestation.oracleProofRef, nonzero: true, verified: true, executedTests: 1 },
  before: fingerprint, after: fingerprint, outcome: "succeeded", exit: 0, timeout: false, truncated: false, evidence,
})
function readReceipt(input: VerificationReadPort.RetainInput, retained: VerificationReadPort.Retained): VerificationContinuation.ReadReceipt {
  const { paths, ...identity } = input.intent
  const success = input.outcome === "succeeded"
  return { ...identity, receiptRef: "verification:v1:" + owner.parentAttemptID + ":" + identity.callID, after: fingerprint, outcome: input.outcome,
    exit: success ? 0 : 1, timeout: false, truncated: !input.complete,
    ...(input.failureReason ? { failureReason: input.failureReason } : {}),
    evidence: { ref: retained.ref, channel: "separate", stdoutSha256: hash(input.stdout), stderrSha256: hash(input.stderr),
      stdoutBytes: Buffer.byteLength(input.stdout), stderrBytes: Buffer.byteLength(input.stderr),
      complete: input.complete, available: true, verified: true },
    ...(success ? { observedChangedPaths: paths, ...(identity.step === "diff"
      ? { candidateTree: fingerprint.candidateTree, fullDiffSha256: hash(input.stdout) } : {}) } : {}) }
}
const page = (step: EvidenceRequest["step"], stream: EvidenceRequest["stream"], offset = 0, limit = maxPageBytes): EvidenceRequest =>
  ({ step, stream, offset, limit })

function fixture() {
  let active = true
  let execution = true
  let inspecting = true
  let diagnostics = true
  let revokeOnInspection = false
  let now = 1_000
  // Explicit fixture of the *trusted* B1 port, not evidence of authenticated
  // persistence; B1 owns the real owner/record/reopen tests.
  const committed = new Map<string, CommittedEvidence>()
  const proofs: VerificationEvidenceReader.DiagnosticProof[] = []
  const privateStore: Pick<PrivateStore, "current" | "executionCurrent" | "lookupCommittedEvidence"> = {
    current: (scope) => Effect.sync(() => active && isDeepStrictEqual(scope, owner)),
    executionCurrent: (scope) => Effect.sync(() => active && execution && isDeepStrictEqual(scope, owner)),
    lookupCommittedEvidence: (scope, step) => Effect.sync(() =>
      active && isDeepStrictEqual(scope, owner) ? committed.get(step) : undefined),
  }
  const commit = (receipt: CommittedEvidence["receipt"], receiptDigest = hash(JSON.stringify(receipt))) =>
    committed.set(receipt.step, { scope: owner, receipt, receiptDigest })
  return {
    commit, committed, revoke: () => { active = false }, allow: () => { active = true }, expire: () => { now = owner.expiresAt },
    proofs, denyDiagnostics: () => { diagnostics = false },
    finishExecution: () => { execution = false }, denyInspection: () => { inspecting = false }, revokeOnInspection: () => { revokeOnInspection = true },
    dependencies: { privateStore, now: () => now, inspect: () => Effect.sync(() => {
      if (revokeOnInspection) active = false
      return inspecting
    }), authorizeDiagnostic: (scope: OwnerScope, proof: VerificationEvidenceReader.DiagnosticProof) => Effect.sync(() => {
      proofs.push(proof)
      return diagnostics && isDeepStrictEqual(scope, owner) && proof.original.outcome === "failed" &&
        proof.stdoutSha256 === hash(proof.original.stdout) && proof.stderrSha256 === hash(proof.original.stderr) &&
        proof.stdoutBytes === Buffer.byteLength(proof.original.stdout) && proof.stderrBytes === Buffer.byteLength(proof.original.stderr)
    }) },
  }
}

const withFixture = async (body: (root: string, store: ToolOutputStore.Interface, openAgain: Effect.Effect<ToolOutputStore.Interface>) =>
  Effect.Effect<void>) => {
  const tmp = await tmpdir()
  try {
    const root = await realpath(tmp.path)
    await mkdir(path.join(root, ToolOutputStore.MANAGED_DIRECTORY), { mode: 0o700 })
    const layer = () => AppNodeBuilder.build(LayerNode.group([ToolOutputStore.node, FSUtil.node]), [
      [Global.node, Global.layerWith({ data: root })],
      [Config.node, Layer.succeed(Config.Service, Config.Service.of({ entries: () => Effect.succeed([]) }))],
    ])
    const openAgain = ToolOutputStore.Service.pipe(Effect.provide(layer()), Effect.scoped)
    await Effect.runPromise(Effect.gen(function* () {
      const store = yield* ToolOutputStore.Service
      yield* body(root, store, openAgain)
    }).pipe(Effect.provide(layer()), Effect.scoped))
  } finally { await tmp[Symbol.asyncDispose]() }
}

// Retention requires a real POSIX owner-private directory and files, not a simulated Windows ACL.
test.skipIf(process.platform === "win32")("staging is not authority; committed combined and separate originals roundtrip byte-exact after reopen", async () => {
  await withFixture((root, store, openAgain) => Effect.gen(function* () {
    const fixtureStore = fixture()
    const deps = { ...fixtureStore.dependencies, root: path.join(root, "evidence"), managedRoot: path.join(root, ToolOutputStore.MANAGED_DIRECTORY), store }
    const reader = VerificationEvidenceReader.make(deps)
    const e = yield* reader.retainTest(owner, attestation, combined)
    if (!e) throw new Error("D1 stage unavailable")
    const receipt = testReceipt(e)
    expect(yield* reader.verifyRetained(owner, receipt)).toBe(true)
    expect(yield* reader.read(owner, page("test", "combined"))).toBeUndefined()
    fixtureStore.commit(receipt)

    const readInputs = [
      { step: "status" as const, text: statusText }, { step: "diff" as const, text: diffText },
    ]
    for (const data of readInputs) {
      const input = { intent: intent(data.step), changes, stdout: data.text, stderr: "", outcome: "succeeded" as const, complete: true }
      const retained = yield* reader.retainRead(owner, input)
      if (!retained) throw new Error("read stage unavailable")
      const receipt = readReceipt(input, retained)
      expect(yield* reader.verifyRetained(owner, receipt)).toBe(true)
      expect(yield* reader.read(owner, page(data.step, "stdout"))).toBeUndefined()
      fixtureStore.commit(receipt)
      const malformed = [{ ...receipt, observedChangedPaths: undefined }, { ...receipt, observedChangedPaths: ["elsewhere.txt"] },
        ...(data.step === "diff" ? [{ ...receipt, candidateTree: "a".repeat(40) }, { ...receipt, candidateTree: undefined },
          { ...receipt, fullDiffSha256: "0".repeat(64) }, { ...receipt, fullDiffSha256: undefined }]
          : [{ ...receipt, candidateTree: fingerprint.candidateTree }, { ...receipt, fullDiffSha256: hash(input.stdout) }])]
      for (const forged of malformed) {
        expect(yield* reader.verifyRetained(owner, forged)).toBe(false)
        fixtureStore.commit(forged)
        expect(yield* reader.read(owner, page(data.step, "stdout"))).toBeUndefined()
      }
      fixtureStore.commit(receipt)
    }

    fixtureStore.finishExecution()
    const reopened = VerificationEvidenceReader.make({ ...deps, store: yield* openAgain })
    expect(yield* reopened.retainTest(owner, attestation, combined)).toBeUndefined()
    for (const entry of [
      { step: "test" as const, stream: "combined" as const, original: combined },
      { step: "status" as const, stream: "stdout" as const, original: statusText },
      { step: "diff" as const, stream: "stdout" as const, original: diffText },
      { step: "diff" as const, stream: "stderr" as const, original: "" },
    ]) {
      const want = Buffer.from(entry.original)
      const pieces: Buffer[] = []
      let offset = 0
      while (true) {
        const result = yield* reopened.read(owner, page(entry.step, entry.stream, offset, offset === 0 ? 1 : maxPageBytes))
        if (!result) throw new Error("missing committed page")
        expect(result.offset).toBe(offset)
        expect(result.totalBytes).toBe(want.length)
        expect(result.sha256).toBe(hash(entry.original))
        expect(result.complete).toBe(true)
        expect(JSON.stringify(result)).not.toContain(root)
        const bytes = Buffer.from(result.base64, "base64")
        expect(bytes.length).toBe(result.bytes)
        pieces.push(bytes)
        if (result.nextOffset === undefined) break
        expect(result.nextOffset).toBe(offset + bytes.length)
        offset = result.nextOffset
      }
      expect(Buffer.concat(pieces).equals(want)).toBe(true)
    }
  }))
})

test.skipIf(process.platform === "win32")("foreign scope, expired/revoked access, forged receipt/digest, invalid range and live inspection refuse without page", async () => {
  await withFixture((root, store) => Effect.gen(function* () {
    const state = fixture()
    const reader = VerificationEvidenceReader.make({ ...state.dependencies, root: path.join(root, "evidence"), managedRoot: path.join(root, ToolOutputStore.MANAGED_DIRECTORY), store })
    const e = yield* reader.retainTest(owner, attestation, combined)
    if (!e) throw new Error("D1 stage unavailable")
    const receipt = testReceipt(e)
    state.commit(receipt)
    const request = page("test", "combined")
    expect(yield* reader.read(owner, request)).toBeDefined()
    for (const foreign of [
      { ownerSession: "foreign" }, { inputID: "other" }, { planID: "other" }, { parentAttemptID: "other" },
      { epoch: 42 }, { accessRevision: 42 }, { policyRevision: "other" }, { leaseID: "other" }, { imageDigest: "0".repeat(64) },
    ]) expect(yield* reader.read({ ...owner, ...foreign }, request)).toBeUndefined()

    for (const invalid of [page("test", "stdout"), page("test", "combined", -1), page("test", "combined", 1.5),
      page("test", "combined", Buffer.byteLength(combined) + 1), page("test", "combined", 0, maxPageBytes + 1),
      page("test", "combined", 0, 0), { ...request, ref: receipt.evidence!.ref }, { ...request, path: root }]) {
      expect(yield* reader.read(owner, invalid)).toBeUndefined()
    }
    let invoked = false
    const access = { ...request, get offset() { invoked = true; return 0 } }
    expect(yield* reader.read(owner, access)).toBeUndefined()
    expect(invoked).toBe(false)

    state.commit(receipt, "0".repeat(64))
    expect(yield* reader.read(owner, request)).toBeUndefined()
    state.commit({ ...receipt, receiptRef: "invented" })
    expect(yield* reader.read(owner, request)).toBeUndefined()
    state.commit({ ...receipt, callID: "forged" })
    expect(yield* reader.read(owner, request)).toBeUndefined()
    state.commit({ ...receipt, evidence: { ...e, ref: "ve1:" + "a".repeat(64) } })
    expect(yield* reader.read(owner, request)).toBeUndefined()
    state.commit(receipt)
    state.revokeOnInspection()
    expect(yield* reader.read(owner, request)).toBeUndefined()
    state.allow()
    state.expire()
    expect(yield* reader.read(owner, request)).toBeUndefined()
    expect(yield* reader.verifyRetained(owner, receipt)).toBe(false)
  }))
})

test.skipIf(process.platform === "win32")("altered artifact or manifest and an unsafe symlink do not deliver bytes", async () => {
  await withFixture((root, store) => Effect.gen(function* () {
    const state = fixture()
    const directory = path.join(root, "evidence")
    const reader = VerificationEvidenceReader.make({ ...state.dependencies, root: directory, managedRoot: path.join(root, ToolOutputStore.MANAGED_DIRECTORY), store })
    const e = yield* reader.retainTest(owner, attestation, combined)
    if (!e) throw new Error("D1 stage unavailable")
    const receipt = testReceipt(e)
    state.commit(receipt)
    const request = page("test", "combined")
    const name = path.join(directory, e.ref.slice(4) + ".json")
    const text = yield* Effect.promise(() => readFile(name, "utf8"))
    const handle = JSON.parse(text).artifact as ToolOutputStore.RetainedArtifact
    const payload = yield* store.load(handle).pipe(Effect.orDie)
    yield* Effect.promise(() => writeFile(handle.path, payload.replace("combinedBase64", "alteredBase64X")))
    expect(yield* reader.read(owner, request)).toBeUndefined()
    yield* Effect.promise(() => writeFile(handle.path, payload))
    expect(yield* reader.read(owner, request)).toBeDefined()
    yield* Effect.promise(() => writeFile(name, text.replace('"scope":', '"other":')))
    expect(yield* reader.read(owner, request)).toBeUndefined()
    // Same-content symlinks at the authenticated artifact and manifest leaf
    // must refuse: checking only hashes would accept both.
    yield* Effect.promise(() => writeFile(name, text))
    const rawCopy = path.join(root, "original-artifact")
    yield* Effect.promise(async () => { await rename(handle.path, rawCopy); await symlink(rawCopy, handle.path) })
    expect(yield* reader.read(owner, request)).toBeUndefined()
    yield* Effect.promise(async () => { await unlink(handle.path); await rename(rawCopy, handle.path) })
    const manifestCopy = path.join(root, "original-manifest")
    yield* Effect.promise(async () => { await rename(name, manifestCopy); await symlink(manifestCopy, name) })
    expect(yield* reader.read(owner, request)).toBeUndefined()
    yield* Effect.promise(async () => { await unlink(name); await rename(manifestCopy, name) })
    expect(yield* reader.read(owner, request)).toBeDefined()
    // A new self-hash or a symbolic alias to an original manifest never conveys authority.
    const forged = "ve1:" + hash(text + " ")
    yield* Effect.promise(() => symlink(name, path.join(directory, forged.slice(4) + ".json")))
    state.commit({ ...receipt, evidence: { ...e, ref: forged } })
    expect(yield* reader.read(owner, request)).toBeUndefined()
    state.commit(receipt)
    expect(yield* reader.read(owner, request)).toBeDefined()
  }))
})

test.skipIf(process.platform === "win32")("only independently inspected scoped diagnostics can stage, and they cannot become D2 pages", async () => {
  await withFixture((root, store) => Effect.gen(function* () {
    const state = fixture()
    const deps = { ...state.dependencies, root: path.join(root, "evidence"),
      managedRoot: path.join(root, ToolOutputStore.MANAGED_DIRECTORY), store }
    const reader = VerificationEvidenceReader.make(deps)
    const input: VerificationReadPort.RetainInput = { intent: intent("diff"), changes, stdout: "", stderr: "known diagnostic λ",
      outcome: "failed", complete: false, failureReason: "output-incomplete" }
    // Generic inspection alone cannot write retained raw diagnostic evidence.
    const genericOnly = VerificationEvidenceReader.make({ ...deps, authorizeDiagnostic: undefined })
    expect(yield* genericOnly.retainRead(owner, input)).toBeUndefined()
    expect(yield* Effect.promise(() => readdir(deps.managedRoot))).toEqual([])
    const refused = VerificationEvidenceReader.make({ ...deps, authorizeDiagnostic: () => Effect.succeed(false) })
    expect(yield* refused.retainRead(owner, input)).toBeUndefined()
    expect(yield* Effect.promise(() => readdir(deps.managedRoot))).toEqual([])
    const retained = yield* reader.retainRead(owner, input)
    if (!retained) throw new Error("known diagnostic stage unavailable")
    const receipt = readReceipt(input, retained)
    expect(yield* reader.verifyRetained(owner, receipt)).toBe(true)
    const [staged, reacquired] = state.proofs
    if (!staged || !reacquired) throw new Error("missing independent diagnostic attestations")
    expect(staged.phase).toBe("retain")
    expect(reacquired).toEqual({ ...staged, phase: "revalidate" })
    expect(staged.producer.inputDigest).toBe(input.intent.inputDigest)
    expect(staged.producer.authorityRef).toBe(input.intent.authorityRef)
    expect(staged.receiptRef).toBe(receipt.receiptRef)
    expect(staged.original.stdout).toBe(input.stdout)
    expect(staged.original.stderr).toBe(input.stderr)
    expect(staged.original.failureReason).toBe(input.failureReason)
    expect(yield* genericOnly.verifyRetained(owner, receipt)).toBe(false)
    expect(yield* refused.verifyRetained(owner, receipt)).toBe(false)
    state.commit(receipt)
    expect(yield* reader.read(owner, page("diff", "stderr"))).toBeUndefined()
    expect(yield* reader.verifyRetained(owner, { ...receipt, outcome: "succeeded", exit: 0 })).toBe(false)
    expect(yield* reader.retainRead(owner, { ...input, stdout: "foreign outside scope" })).toBeUndefined()
    expect(yield* reader.retainRead(owner, { ...input, stderr: "-----BEGIN PRIVATE KEY-----" })).toBeUndefined()
    const before = yield* Effect.promise(() => readdir(path.join(root, "evidence")))
    state.denyDiagnostics()
    expect(yield* reader.verifyRetained(owner, receipt)).toBe(false)
    expect(yield* reader.retainRead(owner, input)).toBeUndefined()
    state.denyInspection()
    expect(yield* reader.verifyRetained(owner, receipt)).toBe(false)
    expect(yield* reader.retainRead(owner, input)).toBeUndefined()
    expect(yield* reader.retainTest(owner, attestation, combined)).toBeUndefined()
    expect(yield* Effect.promise(() => readdir(path.join(root, "evidence")))).toEqual(before)
  }))
})


test.skipIf(process.platform === "win32")("a nonprivate or replaced managed output namespace cannot be used for B2 staging or delivery", async () => {
  await withFixture((root, store) => Effect.gen(function* () {
    const state = fixture()
    const managedRoot = path.join(root, ToolOutputStore.MANAGED_DIRECTORY)
    const deps = { ...state.dependencies, root: path.join(root, "evidence"), managedRoot, store }
    const reader = VerificationEvidenceReader.make(deps)
    yield* Effect.promise(() => chmod(managedRoot, 0o755))
    expect(yield* reader.retainTest(owner, attestation, combined)).toBeUndefined()
    expect(yield* Effect.promise(() => readdir(managedRoot))).toEqual([])
    yield* Effect.promise(() => chmod(managedRoot, 0o700))
    const e = yield* reader.retainTest(owner, attestation, combined)
    if (!e) throw new Error("D1 stage unavailable")
    const receipt = testReceipt(e)
    state.commit(receipt)
    const request = page("test", "combined")
    expect(yield* reader.read(owner, request)).toBeDefined()
    const moved = path.join(root, "previous-output-namespace")
    yield* Effect.promise(async () => { await rename(managedRoot, moved); await symlink(moved, managedRoot) })
    expect(yield* reader.read(owner, request)).toBeUndefined()
    yield* Effect.promise(async () => {
      await unlink(managedRoot)
      await mkdir(managedRoot, { mode: 0o700 })
      for (const entry of await readdir(moved)) {
        const bytes = await readFile(path.join(moved, entry))
        await writeFile(path.join(managedRoot, entry), bytes, { mode: 0o600 })
      }
    })
    // Even an identical copied original cannot stand in for the pinned namespace.
    expect(yield* reader.read(owner, request)).toBeUndefined()
    expect(yield* reader.verifyRetained(owner, receipt)).toBe(false)
  }))
})


test.if(process.platform === "win32")("B2 refuses retention and page delivery without a qualified POSIX namespace", async () => {
  await withFixture((root, store, openAgain) => Effect.gen(function* () {
    const state = fixture()
    const deps = { ...state.dependencies, root: path.join(root, "evidence"),
      managedRoot: path.join(root, ToolOutputStore.MANAGED_DIRECTORY), store }
    const reader = VerificationEvidenceReader.make(deps)
    // Exactly the same attestation and read inputs as the supported-host positive cases.
    expect(yield* reader.retainTest(owner, attestation, combined)).toBeUndefined()
    for (const data of [{ step: "status" as const, text: statusText }, { step: "diff" as const, text: diffText }]) {
      expect(yield* reader.retainRead(owner, { intent: intent(data.step), changes, stdout: data.text,
        stderr: "", outcome: "succeeded", complete: true })).toBeUndefined()
    }
    expect(yield* reader.retainRead(owner, { intent: intent("diff"), changes, stdout: "", stderr: "known diagnostic λ",
      outcome: "failed", complete: false, failureReason: "output-incomplete" })).toBeUndefined()
    expect(state.proofs).toEqual([])
    expect(yield* Effect.promise(() => readdir(deps.managedRoot))).toEqual([])
    const manifests = yield* Effect.promise(() => readdir(deps.root).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return []
      throw error
    }))
    expect(manifests).toEqual([])

    state.finishExecution()
    const reopened = VerificationEvidenceReader.make({ ...deps, store: yield* openAgain })
    for (const request of [page("test", "combined"), page("status", "stdout"), page("status", "stderr"),
      page("diff", "stdout"), page("diff", "stderr")]) {
      expect(yield* reader.read(owner, request)).toBeUndefined()
      expect(yield* reopened.read(owner, request)).toBeUndefined()
    }
  }))
})
