import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { materialize, sha256 } from "../src/session/runner/verification-custody-image"
import { classifyLaunchFailure, diagnosticPhases, normalizePins, exactControlFrames, knownJoinedGitExit } from "../src/session/runner/verification-custody-launcher"
import { readMatches, statusMatches } from "../src/session/runner/verification-custody-runtime"
import { VerificationContinuation as P0 } from "../src/session/runner/verification-continuation"
import { imageProtocol, type ImageInput } from "../src/session/runner/verification-p1b-contract"

const blob = (value: string) => createHash("sha1").update("blob " + Buffer.byteLength(value) + "\0" + value).digest()
const treeBody = Buffer.concat([Buffer.from("100644 data.json\0"), blob("{}\n")])
const tree = createHash("sha1").update("tree " + treeBody.length + "\0").update(treeBody).digest("hex")
const commit = Buffer.from("tree " + tree + "\nauthor Fixture <fixture@example.invalid> 1 +0000\ncommitter Fixture <fixture@example.invalid> 1 +0000\n\nfixture\n")
const fixture = (): ImageInput => {
  const file = (s: string) => ({ path: "data.json", mode: "100644" as const, bytesBase64: Buffer.from(s).toString("base64") })
  return { protocol: imageProtocol, baseCommitBodyBase64: commit.toString("base64"), base: [file("{}\n")],
    index: [file('{"a":1}\n')], worktree: [file('{"a":2}\n')] }
}
test("sealed image independently binds HEAD/index/actual candidate and is immune to mutation of input", () => {
  const input = fixture()
  const before = materialize(input)!
  expect(before.image.fingerprint.head).toBe(createHash("sha1").update("commit " + commit.length + "\0").update(commit).digest("hex"))
  expect(before.image.fingerprint.indexTree).not.toBe(before.image.fingerprint.candidateTree)
  expect(before.image.changes[0]?.newObject).toBe(blob('{"a":2}\n').toString("hex"))
  expect(before.files.find(([p]) => p === "data.json")?.[1]).toBe(input.worktree[0]?.bytesBase64)
  const clone = structuredClone(input)
  Object.assign(input.worktree[0]!, { bytesBase64: Buffer.from("changed").toString("base64") })
  const unchanged = materialize(clone)
  if (!unchanged) throw new Error("fixture unchanged image unavailable")
  expect(before.image.imageDigest).toBe(unchanged.image.imageDigest)
  const changed = materialize(input)
  if (!changed) throw new Error("fixture changed image unavailable")
  expect(before.image.imageDigest).not.toBe(changed.image.imageDigest)
  expect(Object.isFrozen(before.image.fingerprint.changedPaths)).toBe(true)
})
test("refuses alternate metadata, traversal, helpers, forged base, untracked, reverted index and hostile getters", () => {
  const baseline = fixture()
  const file = baseline.worktree[0]!
  for (const candidate of [
    { ...baseline, worktree: [{ ...file, path: "../data.json" }] },
    { ...baseline, worktree: [{ ...file, path: ".git/config" }] },
    { ...baseline, worktree: [{ ...file, path: ".gitattributes" }] },
    { ...baseline, worktree: [{ ...file, mode: "120000" }] },
    { ...baseline, worktree: [{ ...file, bytesBase64: "eA" }] },
    { ...baseline, worktree: [...baseline.worktree, { ...file, path: "extra.json" }] },
    { ...baseline, baseCommitBodyBase64: Buffer.from("wrong").toString("base64") },
    { ...baseline, worktree: baseline.base },
    { ...baseline, gitConfig: "[core]\nfsmonitor=evil" },
  ]) expect(materialize(candidate)).toBeUndefined()
  let called = false
  const hostile = { ...baseline, get worktree() { called = true; return baseline.worktree } }
  expect(materialize(hostile)).toBeUndefined()
  expect(called).toBe(false)
})

test("runtime pins require exact own lowercase digests, never absent, inherited or getter-backed fields", () => {
  const valid = { python3:"1".repeat(64), bwrap:"2".repeat(64), git:"a".repeat(64) }
  expect(normalizePins(valid)).toEqual(valid)
  const normalized = normalizePins(valid)!
  expect(Object.isFrozen(normalized)).toBe(true)
  valid.git = "b".repeat(64)
  expect(normalized.git).toBe("a".repeat(64))
  let called = false
  const getter = { ...valid, get git() { called = true; return valid.git } }
  for (const malformed of [undefined, {}, { python3:valid.python3, bwrap:valid.bwrap }, { ...valid, git:undefined },
      { ...valid, git:"A".repeat(64) }, { ...valid, extra:true }, Object.create(valid), getter, new Proxy(valid,{})])
    expect(normalizePins(malformed)).toBeUndefined()
  expect(called).toBe(false)
})

test("launch diagnostics classify only bounded known phases and discard arbitrary content", () => {
  for (const [raw,expected] of [
    ["CUSTODY_FAIL:probe-env\nprivate unrelated bytes","probe-env"],
    ["CUSTODY_FAIL:probe-write-existing-opened\nprivate-path","probe-write-existing-opened"],
    ["CUSTODY_FAIL:probe-write-create-appeared\nprivate-path","probe-write-create-appeared"],
    ["bwrap: cannot remount /private/source","bwrap-remount"],
    ["bwrap: Creating new namespace failed: private detail","bwrap-namespace"],
    ["ModuleNotFoundError: private-module-name","interpreter-start"],
    ["unrelated secret candidate payload\nCUSTODY_FAIL:very-secret-not-a-phase","monitor-framing"],
  ] as const) {
    const actual = classifyLaunchFailure(raw)
    expect(actual).toBe(expected)
    expect(diagnosticPhases).toContain(actual)
  }
})

test("unit only: clean joined Git exit classification and exact control framing, not live authority", () => {
  for (const code of [0,1,2,128]) expect(knownJoinedGitExit(code)).toBe(true)
  for (const code of [-1,1.5,129,130,255,undefined,null,"1",NaN]) expect(knownJoinedGitExit(code)).toBe(false)
  const frames = '{"child-pid":10}\n{"kind":"probe"}\n{"exit-code":1}\n'
  expect(exactControlFrames(Buffer.from(frames),3)?.length).toBe(3)
  for (const mixed of [frames+"\n",frames+" ",frames.slice(0,-1),frames.replace('{"exit-code"',' {"exit-code"'),
      frames.replace('{"exit-code"','diagnostic\n{"exit-code"'),frames.replace('1}\n','1} \n')])
    expect(exactControlFrames(Buffer.from(mixed),3)).toBeUndefined()
  expect(exactControlFrames(Buffer.concat([Buffer.from(frames),Buffer.from([0xff])]),3)).toBeUndefined()
})
test("unit only: real-join downstream status/receipt guards never promote nonzero Git", () => {
  // No fake live process proof: fixed data exercise only the post-join predicates used by the real launcher.
  const image = materialize(fixture())!.image
  const stdout = Buffer.from("MM data.json\0"), stderr = Buffer.alloc(0)
  const run = (exitCode: number) => ({ processRef:"fixture:unit",runtimeDigest:"0".repeat(64),
    result:{ command:"status",exitCode,stdout,stderr,stdoutTruncated:false,stderrTruncated:false } })
  expect(statusMatches(run(0),image)).toBe(true)
  expect(statusMatches(run(1),image)).toBe(false)
  expect(statusMatches(run(128),image)).toBe(false)
  expect(statusMatches({ ...run(0),result:{ ...run(0).result,stdoutTruncated:true } },image)).toBe(false)
  const binding: P0.PlanBinding = { planID:"p",ownerSession:"owner",inputID:"input",seatID:"seat",workspaceID:"workspace",
    canonicalWorktree:"/fixture",canonicalRepo:"/fixture/.git",policyRevision:"policy",authorizationRef:"authorization",
    childReceiptRef:"child",cardBinding:"card",leaseID:"lease" }
  const input = { binding,step:"status" as const, before:image.fingerprint,paths:image.fingerprint.changedPaths }
  const intent: P0.ReadIntent = { ...input, protocol:"candidate-verification/v1",provenance:"host-continuation",
    attemptID:"attempt",callID:"call",authorityRef:"lease",inputDigest:P0.readInputDigest(input) }
  const { paths:_paths,...identity } = intent
  const metadata = { ...identity,after:image.fingerprint,timeout:false,truncated:false }
  const evidence = { ref:"fixture:unit",channel:"separate" as const,complete:true,available:true,verified:true,
    stdoutBytes:stdout.length,stderrBytes:0,stdoutSha256:sha256(stdout),stderrSha256:sha256(stderr) }
  const success = { observation:{ ...metadata,outcome:"succeeded" as const,exit:0,evidence,
      observedChangedPaths:image.fingerprint.changedPaths },stdout:stdout.toString(),stderr:"" }
  expect(readMatches(success,intent,image,{exit:0,stdout,stderr})).toBe(true)
  expect(readMatches(success,intent,image,{exit:1,stdout,stderr})).toBe(false)
  expect(readMatches({ ...success,observation:{ ...success.observation,exit:1 } },intent,image,{exit:1,stdout,stderr})).toBe(false)
  const failed = { observation:{ ...metadata,exit:1,outcome:"failed" as const,failureReason:"process-failed" as const } }
  expect(readMatches(failed,intent,image,{exit:1,stdout,stderr})).toBe(true)
  expect(readMatches({ observation:{...failed.observation,failureReason:"output-withheld" as const} },
    intent,image,{exit:1,stdout,stderr})).toBe(true)
  expect(readMatches({ ...failed,stdout:"invented diagnostic" },intent,image,{exit:1,stdout,stderr})).toBe(false)
})
