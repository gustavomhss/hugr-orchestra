import { expect } from "bun:test"
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs"
import path from "node:path"
import { Effect, Exit, Fiber } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { LayerNode } from "../src/effect/layer-node"
import { filesystem, path as pathNode } from "../src/effect/app-node-files"
import { AppProcess } from "../src/process"
import { FSUtil } from "../src/fs-util"
import { VerificationContinuation } from "../src/session/runner/verification-continuation"
import { VerificationReadPort } from "../src/session/runner/verification-read-port"
import * as Contract from "../src/session/runner/verification-p1b-contract"
import { make, disabled } from "../src/session/runner/verification-custody-runtime"
import { sha256 } from "../src/session/runner/verification-custody-image"
import { gitArgs, type DiagnosticPhase } from "../src/session/runner/verification-custody-launcher"
import { ActivityMonitor } from "../src/activity-monitor"
import { Omni } from "../src/omni"
import { ProcessProvenance } from "../src/process-provenance"
import { testEffect } from "./lib/effect"
import { expectSpawn } from "./fixture/omni-expect"

const it = testEffect(LayerNode.compile(LayerNode.group([filesystem, pathNode, FSUtil.node, AppProcess.node])))
const current = Effect.succeed(true)
const registration = {}
const pins = () => ({ python3: sha256(readFileSync("/usr/bin/python3")), git: sha256(readFileSync("/usr/bin/git")),
  bwrap: sha256(readFileSync("/usr/bin/bwrap")) })
const recipe = Effect.fnUntraced(function* (bad = false) {
  const fs = yield* FSUtil.Service
  const proc = yield* AppProcess.Service
  const root = yield* fs.makeTempDirectoryScoped({ prefix: "custody-real-" })
  const home = path.join(root, "home")
  const repo = path.join(root, "repo")
  mkdirSync(home); mkdirSync(repo)
  const hostEnv = { PATH: "/usr/bin:/bin", HOME: home, LC_ALL: "C", GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "Fixture", GIT_AUTHOR_EMAIL: "fixture@example.invalid",
    GIT_COMMITTER_NAME: "Fixture", GIT_COMMITTER_EMAIL: "fixture@example.invalid" }
  const git = (args: readonly string[], index?: string) => proc.run(ChildProcess.make("/usr/bin/git", args,
    { cwd: repo, extendEnv: false, env: { ...hostEnv, ...(index ? { GIT_INDEX_FILE: index } : {}) }, shell: false })).pipe(
      Effect.flatMap(AppProcess.requireSuccess))
  const file = (name: string, content: string) => ({ path: name, mode: "100644" as const, bytesBase64: Buffer.from(content).toString("base64") })
  const base = [file("a.json", "{}\n"), file("b.json", "[]\n")]
  const index = [file("a.json", '{"staged":1}\n'), base[1]!]
  const worktree = [index[0]!, file("b.json", bad ? '{"duplicate":1,"duplicate":2}\n' : '[2]\n')]
  const write = (entries: readonly Contract.ImageFile[]) => {
    for (const entry of entries) writeFileSync(path.join(repo, entry.path), Buffer.from(entry.bytesBase64, "base64"))
  }
  yield* git(["init", "--object-format=sha1", "--initial-branch=main"])
  write(base); yield* git(["add", "--", "a.json", "b.json"]); yield* git(["commit", "-m", "base"])
  const head = (yield* git(["rev-parse", "HEAD"])).stdout.toString().trim()
  const baseCommitBodyBase64 = (yield* git(["cat-file", "commit", head])).stdout.toString("base64")
  write(index); yield* git(["add", "--", "a.json", "b.json"])
  const indexTree = (yield* git(["write-tree"])).stdout.toString().trim()
  write(worktree)
  const oracleIndex = path.join(root, "oracle-index")
  yield* git(["read-tree", head], oracleIndex)
  yield* git(["add", "--", "a.json", "b.json"], oracleIndex)
  const candidateTree = (yield* git(["write-tree"], oracleIndex)).stdout.toString().trim()
  const expectedStatus = (yield* git(["status", "--porcelain=v1", "-z", "--untracked-files=all", "--ignore-submodules=none", "--no-renames", "--"])).stdout.toString()
  const expectedDiff = (yield* git(["diff", "--raw", "-z", "--patch", "--binary", "--full-index", "--no-abbrev", "--no-renames",
    "--no-ext-diff", "--no-textconv", "--ignore-submodules=none", head, "--"])).stdout.toString()
  // Fresh Git object identities independent of the custodian's image/object builder and stat cache.
  const expectedBlobs: VerificationReadPort.BlobProof[] = []
  for (const entry of worktree) {
    const old = (yield* git(["rev-parse", head + ":" + entry.path])).stdout.toString().trim()
    const actual = (yield* git(["hash-object", "--", entry.path])).stdout.toString().trim()
    expectedBlobs.push({ path:entry.path, oldMode:"100644", newMode:entry.mode, oldObject:old, newObject:actual })
  }
  const input: Contract.ImageInput = { protocol: Contract.imageProtocol, baseCommitBodyBase64, base, index, worktree }
  const phases: DiagnosticPhase[] = []
  const runtime = yield* make({ pins: pins(), registration, onDiagnostic: (phase) => { phases.push(phase) } })
  expect(yield* runtime.available).toBe(true)
  // Deny a malformed fixture before any launch; diagnostic is a fixed category, not its contents.
  expect(yield* runtime.seal({ ...input, baseCommitBodyBase64:"invalid-private-input" })).toBeUndefined()
  expect(phases.pop()).toBe("image-admission")
  const image = yield* runtime.seal(input)
  if (!image) throw new Error("BLOCKED: Linux immutable sandbox preflight phase=" + (phases.at(-1) ?? "unknown"))
  expect(image.fingerprint.head).toBe(head)
  expect(image.fingerprint.indexTree).toBe(indexTree)
  expect(image.fingerprint.candidateTree).toBe(candidateTree)
  const binding: VerificationContinuation.PlanBinding = { planID:"plan", ownerSession:"owner", inputID:"input", seatID:"seat",
    workspaceID:"workspace", canonicalWorktree:repo, canonicalRepo:repo + "/.git", policyRevision:"policy",
    authorizationRef:"approval", childReceiptRef:"child", cardBinding:"card", leaseID:"lease" }
  const enrollment: Contract.Enrollment = { profile: Contract.profile, binding, imageDigest:image.imageDigest,
    fingerprint:image.fingerprint, epoch:1, accessRevision:1, expiresAt:Date.now()+120000 }
  expect(yield* runtime.verifyImage(enrollment,structuredClone(image))).toBe(false)
  expect(yield* runtime.verifyImage(enrollment,image)).toBe(true)
  expect(yield* runtime.verifyImage({ ...enrollment,binding:{ ...enrollment.binding,cardBinding:"other" } },image)).toBe(false)
  expect(yield* runtime.verifyImage({ ...enrollment,imageDigest:"0".repeat(64) },image)).toBe(false)
  expect(yield* runtime.verifyIssuedD1({processRef:"invented"} as unknown as Contract.D1Attestation)).toBe(false)
  const scope: Contract.OwnerScope = { ownerSession:"owner", inputID:"input", planID:"plan", parentAttemptID:"parent",
    leaseID:"lease", imageDigest:image.imageDigest, epoch:1, policyRevision:"policy", accessRevision:1, expiresAt:enrollment.expiresAt }
  const request: Contract.D1Request = { parentAttemptID:"parent", messageID:"message", callID:"d1", registration,
    command:Contract.d1Command, args:Contract.d1Args }
  const intent = (step: VerificationContinuation.ReadStep): VerificationContinuation.ReadIntent => {
    const p = { binding, step, before:image.fingerprint, paths:image.fingerprint.changedPaths }
    return { ...p, protocol:"candidate-verification/v1", provenance:"host-continuation", attemptID:"attempt-"+step,
      callID:"call-"+step, authorityRef:"lease", inputDigest:VerificationContinuation.readInputDigest(p) }
  }
  return { runtime,image,scope,enrollment,request,intent,expectedStatus,expectedDiff,expectedBlobs,root,repo,proc,input }
})
// Git's raw worktree record may use a zero destination OID when the index/stat data is
// out of sync. The deterministic sealed Git index has zero timestamps, while the host
// index has cached stats. Compare the whole patch exactly and corroborate raw OIDs with
// independent Git blob IDs; never normalize or rewrite the read/retained bytes.
function splitRawDiff(value: string) {
  const boundary = value.indexOf("\0\0diff --git ")
  if (boundary < 0) throw new Error("expected exact raw+patch Git framing")
  const fields = value.slice(0,boundary).split("\0")
  if (fields.length % 2 !== 0) throw new Error("malformed raw Git records")
  const records = []
  for (let i=0; i<fields.length; i+=2) {
    const match = /^:([0-7]{6}) ([0-7]{6}) ([a-f0-9]{40}) ([a-f0-9]{40}) (M)$/.exec(fields[i]!)
    if (!match) throw new Error("unexpected raw Git record")
    records.push({ path:fields[i+1], oldMode:match[1], newMode:match[2], oldObject:match[3], newObject:match[4], status:match[5] })
  }
  return { records, patch:value.slice(boundary+2) }
}
it.live.skipIf(process.platform !== "linux")("Linux real isolated image, sibling source writer, canonical D1 oracle, staged/unstaged Git and owner exclusion",
  () => Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const f = yield* recipe()
    const { runtime, image, enrollment, scope, request } = f
    const sourceHead = readFileSync(path.join(f.repo,".git","HEAD"))
    expect(existsSync(path.join(f.repo,".orchestra-custody-probe"))).toBe(false)
    expect((yield* runtime.executeD1(scope,enrollment,image,{...request,registration:{}},current)).type).toBe("refused")
    expect((yield* runtime.executeD1(scope,enrollment,image,request,Effect.succeed(false))).type).toBe("refused")
    expect((yield* runtime.executeD1(scope,enrollment,structuredClone(image),request,current)).type).toBe("refused")
    // A separate supervised host child continually mutates the disposable source fixture;
    // timestamped successful writes must actually overlap D1 AND both read operations.
    const writer = yield* f.proc.run(ChildProcess.make("/usr/bin/python3",["-I","-S","-c",
      "from pathlib import Path\nimport time\nn=0\nwith open('writer.log','w',buffering=1) as log:\n while not Path('writer.stop').exists():\n  n+=1\n  Path('repo/a.json').write_text('not the candidate '+str(n))\n  log.write(str(time.time_ns()//1000000)+'\\n')\n  time.sleep(0.002)"],
      { cwd:f.root, extendEnv:false,env:{},shell:false }),{timeout:"60 seconds"})
      .pipe(Effect.flatMap(AppProcess.requireSuccess),Effect.forkScoped)
    const logPath = path.join(f.root,"writer.log")
    for (let tries=0; tries<200 && (!existsSync(logPath) || !readFileSync(logPath,"utf8").includes("\n")); tries++)
      yield* Effect.sleep("10 millis")
    expect(readFileSync(logPath,"utf8")).toMatch(/^\d+\n/)
    const d1Start = Date.now()
    const d1 = yield* runtime.executeD1(scope,enrollment,image,request,current)
    const d1End = Date.now()
    expect(d1.type).toBe("settled")
    if(d1.type !== "settled" || !d1.attestation) throw new Error("missing actual D1")
    const proof = d1.attestation
    expect(yield* runtime.verifyIssuedD1(proof)).toBe(true)
    expect(yield* runtime.verifyIssuedD1(structuredClone(proof))).toBe(true)
    expect(yield* runtime.verifyIssuedD1({ ...proof,processRef:"custody:invented" })).toBe(false)
    expect(yield* runtime.verifyIssuedD1({ ...proof,capturedSha256:"0".repeat(64) })).toBe(false)
    expect(yield* runtime.verifyIssuedD1({ ...proof,scope:{...proof.scope,ownerSession:"foreign"} })).toBe(false)
    expect(d1.attestation.joined).toBe(true)
    expect(d1.attestation.nonInteractive).toBe(true)
    expect(d1.attestation.isolated).toBe(true)
    expect(d1.attestation.testIDs).toEqual(["json:" + sha256("a.json"),"json:" + sha256("b.json")])
    expect(d1.attestation.executedTests).toBe(2)
    expect(d1.attestation.capturedSha256).toBe(sha256(d1.output.output))
    expect(d1.output.output).toContain("Ran 2 tests")
    expect(d1.output.output).not.toContain("child-pid")
    const foreign = { ...scope, ownerSession:"foreign" }
    expect((yield* runtime.executeD1(foreign,{...enrollment,binding:{...enrollment.binding,ownerSession:"foreign"}},image,request,current)).type).toBe("refused")
    expect((yield* runtime.executeD1(scope,enrollment,image,request,current)).type).toBe("refused")
    const forgedBinding = { ...enrollment.binding, cardBinding:"foreign-card" }
    const forgedIntent = { ...f.intent("status"), binding:forgedBinding }
    expect(yield* runtime.withReadLease(scope,{ ...enrollment, binding:forgedBinding },image,
      { ...forgedIntent, inputDigest:VerificationContinuation.readInputDigest(forgedIntent) },current,() => Effect.die("foreign binding executed"))).toBeUndefined()
    const rawRetained = new Map<string,{stdout:string;stderr:string}>()
    const port = VerificationReadPort.make({
      withLease: (intent,use) => runtime.withReadLease(scope,enrollment,image,intent,current,(io) => use({
        ...io, binding:enrollment.binding, authorityRef:"lease", inspectOutput:() => Effect.succeed(true),
        retainVerified: (input) => Effect.sync(() => {
          const retained = {ref:"fixture:"+intent.step,stdout:input.stdout,stderr:input.stderr}
          rawRetained.set(intent.step,retained)
          return retained
        }),
      }))
    })
    const statusStart = Date.now()
    const status = yield* port.status(f.intent("status"),current)
    const statusEnd = Date.now()
    expect(status.observation.outcome).toBe("succeeded")
    expect(status.stdout).toBe(f.expectedStatus)
    expect(status.stderr).toBe("")
    expect(yield* runtime.withReadLease(scope,enrollment,image,{ ...f.intent("status"), attemptID:"new-status-attempt" },current,
      () => Effect.die("duplicate step executed"))).toBeUndefined()
    const diffStart = Date.now()
    const diff = yield* port.diff(f.intent("diff"),current)
    const diffEnd = Date.now()
    expect(diff.observation.outcome).toBe("succeeded")
    const bytes = diff.stdout
    if (typeof bytes !== "string") throw new Error("exact raw+patch bytes unavailable")
    const actual = splitRawDiff(bytes), host = splitRawDiff(f.expectedDiff)
    expect(actual.patch).toBe(host.patch)
    expect(actual.records).toHaveLength(f.expectedBlobs.length)
    expect(host.records).toHaveLength(f.expectedBlobs.length)
    expect(image.changes).toEqual(f.expectedBlobs)
    for (const [i,blob] of f.expectedBlobs.entries()) {
      const expectedHeader = "diff --git a/"+blob.path+" b/"+blob.path+"\nindex "+blob.oldObject+".."+blob.newObject+" "+blob.newMode+"\n"
      expect(actual.patch).toContain(expectedHeader)
      for (const raw of [actual.records[i]!,host.records[i]!]) {
        expect(raw.path).toBe(blob.path)
        expect(raw.status).toBe("M")
        expect(raw.oldMode).toBe(blob.oldMode)
        expect(raw.newMode).toBe(blob.newMode)
        expect(raw.oldObject).toBe(blob.oldObject)
        expect(raw.newObject === blob.newObject || raw.newObject === "0".repeat(40)).toBe(true)
      }
    }
    expect(rawRetained.get("diff")?.stdout).toBe(bytes)
    expect(diff.observation.evidence?.stdoutSha256).toBe(sha256(bytes))
    expect(diff.observation.evidence?.stdoutBytes).toBe(Buffer.byteLength(bytes))
    expect(diff.observation.fullDiffSha256).toBe(sha256(bytes))
    expect(diff.stderr).toBe("")
    writeFileSync(path.join(f.root,"writer.stop"),"stop")
    yield* Fiber.join(writer)
    const writes = readFileSync(logPath,"utf8").trim().split("\n").map(Number)
    for (const [start,end] of [[d1Start,d1End],[statusStart,statusEnd],[diffStart,diffEnd]] as const)
      expect(writes.some((at) => at > start && at < end)).toBe(true)
    expect(readFileSync(path.join(f.repo,"a.json"),"utf8")).toMatch(/^not the candidate \d+$/)
    expect(readFileSync(path.join(f.repo,".git","HEAD")).equals(sourceHead)).toBe(true)
    expect(existsSync(path.join(f.repo,".orchestra-custody-probe"))).toBe(false)
    expect(image.fingerprint.pathsSha256).toBe(sha256(JSON.stringify(image.fingerprint.changedPaths.map((p) => {
      const file = f.input.worktree.find((entry) => entry.path === p)!
      return [p,file.mode,sha256(Buffer.from(file.bytesBase64,"base64"))]
    }))))
  }), 120_000)
it.live.skipIf(process.platform !== "linux")("strict JSON duplicate-key failure is real and never promotes or allows reads", () =>
  Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const f = yield* recipe(true)
    const d1 = yield* f.runtime.executeD1(f.scope,f.enrollment,f.image,f.request,current)
    expect(d1.type).toBe("settled")
    if(d1.type !== "settled") throw new Error("missing actual test failure")
    expect(d1.output.exit).toBe(1)
    expect(d1.attestation).toBeUndefined()
    expect(d1.output.output).toContain("Invalid strict JSON")
    let called = false
    expect(yield* f.runtime.withReadLease(f.scope,f.enrollment,f.image,f.intent("status"),current,() => {
      called=true; return Effect.die("unreachable")
    })).toBeUndefined()
    expect(called).toBe(false)
    expect(yield* disabled.available).toBe(false)
    expect(yield* disabled.verifyImage(f.enrollment,f.image)).toBe(false)
    expect(yield* disabled.verifyIssuedD1({processRef:"invented"} as unknown as Contract.D1Attestation)).toBe(false)
    expect(yield* (yield* make({pins:{python3:"invalid",bwrap:"invalid",git:"invalid"},registration})).available).toBe(false)
  }), 120_000)

const commandFor = (f: { enrollment: Contract.Enrollment; image: Contract.SealedImage }): VerificationReadPort.Command => ({
  cwd:f.enrollment.binding.canonicalWorktree, argv:gitArgs("status", f.image.fingerprint.head),
  env:{ GIT_OPTIONAL_LOCKS:"0", GIT_CONFIG_NOSYSTEM:"1", GIT_TERMINAL_PROMPT:"0", GIT_NO_REPLACE_OBJECTS:"1", LC_ALL:"C" },
  limits:{ maxOutputBytes:VerificationReadPort.maxOutputBytes, maxErrorBytes:VerificationReadPort.maxErrorBytes,timeout:"15 seconds" },
})
for (const kind of ["zero", "one", "early-post", "wrong-bytes", "mutated-buffer", "extra", "wrong-binding"] as const) {
  it.live.skipIf(process.platform !== "linux")("read lease rejects forged completion: "+kind, () => Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const f = yield* recipe()
    const d1 = yield* f.runtime.executeD1(f.scope,f.enrollment,f.image,f.request,current)
    if (d1.type !== "settled" || !d1.attestation) throw new Error("real D1 missing")
    const intent = f.intent("status")
    const stdout = kind === "wrong-bytes" || kind === "mutated-buffer" ? "forged\n" : f.expectedStatus
    const evidence = { ref:"fixture:forged", channel:"separate" as const, complete:true, verified:true, available:true,
      stdoutSha256:sha256(stdout), stderrSha256:sha256(""), stdoutBytes:Buffer.byteLength(stdout), stderrBytes:0 }
    const { paths: _paths, ...identity } = intent
    const fake = { observation:{ ...identity, binding:kind === "wrong-binding" ? { ...identity.binding,cardBinding:"wrong" } : identity.binding,
      after:f.image.fingerprint, outcome:"succeeded" as const, exit:0, timeout:false,truncated:false,
      observedChangedPaths:f.image.fingerprint.changedPaths,evidence },stdout,stderr:"" }
    const result = yield* f.runtime.withReadLease(f.scope,f.enrollment,f.image,intent,current,(io) => Effect.gen(function* () {
      if (kind !== "zero") {
        expect(yield* io.capture()).toBeDefined()
        if (kind === "early-post") expect(yield* io.capture()).toBeUndefined()
        else if (kind !== "one") {
          const actual = yield* io.run(commandFor(f)).pipe(Effect.orDie)
          if (kind === "mutated-buffer") actual.stdout.fill(0)
          expect(yield* io.capture()).toBeDefined()
          if (kind === "extra") expect(yield* io.capture()).toBeUndefined()
        }
      }
      return fake
    }))
    expect(result).toBeUndefined()
    expect(yield* f.runtime.verifyIssuedD1(d1.attestation)).toBe(false)
    expect(yield* f.runtime.verifyImage(f.enrollment,f.image)).toBe(false)
    // Ambiguous/incomplete lease is sticky; even a different attempt or later step cannot run.
    expect(yield* f.runtime.withReadLease(f.scope,f.enrollment,f.image,f.intent("diff"),current,() => Effect.die("poisoned lease executed"))).toBeUndefined()
  }),120_000)
}

function inFlight(callID: string, owner: string) {
  const observed: { pid?: number } = {}
  const active = Effect.sync(() => {
    if (observed.pid !== undefined) return false
    const records = ActivityMonitor.snapshot().records.filter((entry) => entry.sessionID === owner && entry.callID === callID)
    // In this call the first child is pre-capture, the second is the actual D1/fixed read.
    if (records.length >= 2) {
      const found = records.findLast((entry) => entry.state === "alive" && existsSync("/proc/"+entry.pid))
      if (found) { observed.pid=found.pid; return false }
    }
    return true
  })
  return { active, observed, provenance: { sessionID:owner, assistantMessageID:"fixture-message",tool:"bash",agentID:"seat",callID } }
}
for (const step of ["D1", "read"] as const) {
  it.live.skipIf(process.platform !== "linux")("revocation observes active actual "+step+" child and never promotes or retries", () => Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const f = yield* recipe()
    const watch = inFlight("fixture-revoke-"+step, f.scope.ownerSession)
    if (step === "D1") {
      const aborted = yield* f.runtime.executeD1(f.scope,f.enrollment,f.image,f.request,watch.active)
        .pipe(Effect.provideService(ProcessProvenance.Current, watch.provenance))
      expect(aborted.type).toBe("unknown")
    } else {
      const d1 = yield* f.runtime.executeD1(f.scope,f.enrollment,f.image,f.request,current)
      if (d1.type !== "settled" || !d1.attestation) throw new Error("real D1 missing")
      const port = VerificationReadPort.make({
        withLease: (intent,use) => f.runtime.withReadLease(f.scope,f.enrollment,f.image,intent,watch.active,(io) => use({
          ...io,binding:f.enrollment.binding,authorityRef:"lease",inspectOutput:() => Effect.succeed(true),
          retainVerified:(input) => Effect.succeed({ref:"fixture:revoked",stdout:input.stdout,stderr:input.stderr}),
        })),
      })
      const result = yield* port.status(f.intent("status"),watch.active)
        .pipe(Effect.provideService(ProcessProvenance.Current,watch.provenance))
      expect(result.observation.outcome).not.toBe("succeeded")
      expect(result.observation.evidence).toBeUndefined()
    }
    // A timeout or revocation before the actual child would not pass: require real spawned PID evidence.
    const pid = watch.observed.pid
    if (pid === undefined) throw new Error("BLOCKED: actual in-flight child was never observed")
    for (let i=0; i<200 && existsSync("/proc/"+pid); i++) yield* Effect.sleep("10 millis")
    expect(existsSync("/proc/"+pid)).toBe(false)
    expect((yield* f.runtime.executeD1(f.scope,f.enrollment,f.image,f.request,current)).type).toBe("refused")
    expect(yield* f.runtime.withReadLease(f.scope,f.enrollment,f.image,f.intent("diff"),current,() => Effect.die("revoked lease executed"))).toBeUndefined()
  }),120_000)
}

for (const mutation of ["request", "scope-enrollment"] as const) {
  it.live.skipIf(process.platform !== "linux")("D1 copies exact caller data before current callback mutation: "+mutation, () => Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const f = yield* recipe()
    const scope = structuredClone(f.scope), enrollment = structuredClone(f.enrollment)
    const request: Contract.D1Request = { ...f.request, args:[Contract.d1Args[0]] }
    let mutated = false
    const mutateCurrent = Effect.sync(() => {
      if (!mutated) {
        mutated = true
        Object.assign(request,{messageID:"swapped-message",callID:"swapped-call"})
        Object.assign(request.args,{0:"swapped-module"})
        if (mutation === "scope-enrollment") {
          Object.assign(request,{parentAttemptID:"foreign-parent"})
          Object.assign(scope,{ownerSession:"foreign",parentAttemptID:"foreign-parent"})
          Object.assign(enrollment.binding,{ownerSession:"foreign",cardBinding:"foreign-card"})
        }
      }
      return true
    })
    const ran = yield* f.runtime.executeD1(scope,enrollment,f.image,request,mutateCurrent)
    expect(mutated).toBe(true)
    if (ran.type !== "settled" || !ran.attestation) throw new Error("original frozen D1 was not executed")
    expect(ran.attestation.messageID).toBe(f.request.messageID)
    expect(ran.attestation.callID).toBe(f.request.callID)
    expect(ran.attestation.scope).toEqual(f.scope)
    expect(yield* f.runtime.verifyIssuedD1(ran.attestation)).toBe(true)
    expect(yield* f.runtime.verifyIssuedD1({ ...ran.attestation,callID:"swapped-call" })).toBe(false)
    expect((yield* f.runtime.executeD1(scope,enrollment,f.image,request,current)).type).toBe("refused")
  }),120_000)
}
for (const mutation of ["step", "receipt-identity"] as const) {
  it.live.skipIf(process.platform !== "linux")("read lease pins intent, scope and enrollment across caller mutation: "+mutation, () => Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const f = yield* recipe()
    const d1 = yield* f.runtime.executeD1(f.scope,f.enrollment,f.image,f.request,current)
    if(d1.type !== "settled" || !d1.attestation) throw new Error("real D1 missing")
    const intent = structuredClone(f.intent("status"))
    const enrollment = structuredClone(f.enrollment)
    const scope = structuredClone(f.scope)
    const out = yield* f.runtime.withReadLease(scope,enrollment,f.image,intent,current,(io) => Effect.gen(function* () {
      expect(yield* io.capture()).toBeDefined()
      if (mutation === "step") {
        Object.assign(intent,{step:"diff"})
        Object.assign(intent.binding,{canonicalWorktree:f.root})
        Object.assign(enrollment.binding,{canonicalWorktree:f.root})
        Object.assign(intent,{inputDigest:VerificationContinuation.readInputDigest(intent)})
        Object.assign(scope,{ownerSession:"foreign"})
        const before = Omni.snapshot().spawns
        const attempted = yield* io.run({ ...commandFor({enrollment,image:f.image}), argv:gitArgs("diff",f.image.fingerprint.head) }).pipe(Effect.exit)
        expect(Exit.isFailure(attempted)).toBe(true)
        expect(Omni.snapshot().spawns).toBe(before)
      } else {
        const original = yield* io.run(commandFor({enrollment,image:f.image})).pipe(Effect.orDie)
        expect(original.stdout.toString()).toBe(f.expectedStatus)
        expect(yield* io.capture()).toBeDefined()
        // The real operation completed, but the caller now aliases identity to a different attempt.
        Object.assign(intent,{attemptID:"different-attempt",callID:"different-call",authorityRef:"different-lease"})
        Object.assign(intent.binding,{cardBinding:"different-card"})
        Object.assign(enrollment.binding,{cardBinding:"different-card"})
        Object.assign(intent,{inputDigest:VerificationContinuation.readInputDigest(intent)})
        Object.assign(scope,{ownerSession:"foreign"})
      }
      const stdout = mutation === "step" ? f.expectedDiff : f.expectedStatus
      const { paths: _paths, ...identity } = intent
      const evidence = { ref:"fixture:alias", channel:"separate" as const, complete:true, verified:true,available:true,
        stdoutSha256:sha256(stdout),stderrSha256:sha256(""),stdoutBytes:Buffer.byteLength(stdout),stderrBytes:0 }
      return { observation:{ ...identity, outcome:"succeeded" as const,exit:0,timeout:false,truncated:false,after:f.image.fingerprint,
        observedChangedPaths:f.image.fingerprint.changedPaths,evidence,
        ...(mutation === "step" ? { candidateTree:f.image.fingerprint.candidateTree,fullDiffSha256:sha256(stdout) } : {}) },
        stdout,stderr:"" }
    }))
    expect(out).toBeUndefined()
    expect(yield* f.runtime.verifyIssuedD1(d1.attestation)).toBe(false)
    expect(yield* f.runtime.withReadLease(f.scope,f.enrollment,f.image,f.intent("diff"),current,() => Effect.die("aliased step executed"))).toBeUndefined()
  }),120_000)
}
