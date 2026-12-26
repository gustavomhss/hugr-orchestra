import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { MAX_NATIVE_TASK_LOG_BYTES, nativeTaskShardPath, readNativeTaskFold, type MemoryRecord } from "@orchestra/atlas-boundary/native-memory"
import { inspectCapturedMemoryRecord } from "@orchestra/atlas-boundary/surface"
import { Effect, Stream } from "effect"
import { GitCli } from "../src/git-cli"
import { LayerNode } from "../src/effect/layer-node"
import { RivetAtlas } from "../src/rivet-atlas"
import { expectSpawn } from "./fixture/omni-expect"
import { tmpdir } from "./fixture/tmpdir"

const grant: RivetAtlas.Grant = { projectId: "fixture-project", repo: "fixture/private", taskId: "R-1",
  attempt: 1, member: "backend", sessionId: "ses_landed_fixture" }
const label = "R-B1"
const event = (lesson: string, owner = grant.member, taskId = grant.taskId) => {
  const record: MemoryRecord = { owner, kind: "task", entry: { taskId, attempted: ["fixture"], failedWith: [],
    stoppedAt: "checkpoint", lesson } }
  const found = inspectCapturedMemoryRecord(record)
  if (!found) throw new Error("invalid synthetic record")
  const ref = { eventId: found.eventId, contentHash: found.contentHash }
  const json = JSON.stringify({ id: ref.eventId, seq: 0, contentHash: ref.contentHash, fresh: true, supersedes: [], payload: record }) + "\n"
  return { json, witness: { ref, record } satisfies RivetAtlas.CheckpointWitness }
}
const fileProof = (name: string, text: string): RivetAtlas.FileProof => {
  const bytes = Buffer.byteLength(text)
  const oid = (hash: "sha1" | "sha256") => createHash(hash).update(`blob ${bytes}\0`).update(text).digest("hex")
  return { path: name, bytes, gitSHA1: oid("sha1"), gitSHA256: oid("sha256") }
}
test.skipIf(process.platform === "win32")("exact marked bare Git checkpoint membership, not later-only or corrupt local history", async () => {
  expectSpawn(import.meta.path)
  await using dir = await tmpdir()
  const previous = process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT
  process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT = JSON.stringify(grant)
  try {
    await Effect.runPromise(Effect.gen(function* () {
      const git = yield* GitCli.Service
      const env = { GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", GIT_AUTHOR_NAME: "Fixture",
        GIT_AUTHOR_EMAIL: "fixture@example.invalid", GIT_COMMITTER_NAME: "Fixture", GIT_COMMITTER_EMAIL: "fixture@example.invalid" }
      const run = Effect.fnUntraced(function* (args: string[], body?: string | Uint8Array) {
        const result = yield* git.run(args, { cwd: dir.path, env,
          stdin: body === undefined ? undefined : Stream.make(typeof body === "string" ? Buffer.from(body) : body),
          maxOutputBytes: 64 * 1024, timeout: "10 seconds" })
        if (result.exitCode !== 0 || result.truncated) return yield* Effect.die(new Error("fixture Git failed: " + args[0]))
        return result.text().trim()
      })
      yield* run(["init", "--bare", "--quiet", "--object-format=sha1"])
      const emptyTree = yield* run(["mktree"], "")
      const parent = yield* run(["commit-tree", emptyTree, "-m", "fixture base"])
      const shard = nativeTaskShardPath(grant.member, grant.taskId)!
      const context = [
        fileProof(".atlas/members/backend/context/ses_landed_fixture.jsonl", "inert context index"),
        fileProof(".atlas/blobs/aa/" + "a".repeat(64), "inert context blob"),
      ]
      const add = Effect.fnUntraced(function* (name: string, contents: string | Uint8Array, mode = "100644") {
        const hash = yield* run(["hash-object", "-w", "--stdin"], contents)
        yield* run(["update-index", "--add", "--cacheinfo", `${mode},${hash},${name}`])
        return hash
      })
      const marked = Effect.fnUntraced(function* (contents?: string | Uint8Array, mode = "100644", otherPath = shard) {
        yield* run(["read-tree", "--empty"])
        yield* add(context[0].path, "inert context index")
        yield* add(context[1].path, "inert context blob")
        if (contents !== undefined) yield* add(otherPath, contents, mode)
        const tree = yield* run(["write-tree"])
        return yield* run(["commit-tree", tree, "-p", parent,
          "-m", `chore(queue): record ${label}`, "-m", `Rivet-Atlas-Context: v1:${RivetAtlas.grantDigest(grant)}`])
      })
      const chosen = event("café"), later = event("new valid append")
      const decomposed = event("cafe\u0301")
      expect(decomposed.witness.ref).toEqual(chosen.witness.ref)
      expect(decomposed.witness.record).not.toEqual(chosen.witness.record)
      const good = yield* marked(chosen.json)
      const missing = yield* marked()
      const laterOnly = yield* marked(later.json)
      // The current shard contains the old selected record plus a later valid append. Never compare whole files.
      yield* Effect.promise(async () => {
        await mkdir(path.dirname(path.join(dir.path, shard)), { recursive: true })
        await writeFile(path.join(dir.path, shard), chosen.json + later.json)
      })
      const current = readNativeTaskFold(dir.path, grant.member, grant.taskId, chosen.witness.ref)
      if (!current.ok) return yield* Effect.die("fixture current fold unavailable")
      const witness = { ref: current.ref, record: current.record }
      const verify = (head: string, selected: RivetAtlas.CheckpointWitness = witness, port: Pick<GitCli.Interface, "run"> = git) =>
        RivetAtlas.verifyMarkedCheckpointFiles(port, dir.path, { head, label }, grant, context, selected)
      expect(yield* verify(good)).toBe(true)
      expect(yield* verify(missing)).toBe(false)
      expect(yield* verify(laterOnly)).toBe(false)
      expect(yield* verify(good, later.witness)).toBe(false)
      expect(yield* verify(good, { ...witness, ref: { ...witness.ref, contentHash: "f".repeat(64) } })).toBe(false)
      expect(yield* verify(good, { ...witness, record: later.witness.record })).toBe(false)
      const decomposedMark = yield* marked(decomposed.json)
      expect(yield* verify(decomposedMark)).toBe(false)
      yield* Effect.promise(() => writeFile(path.join(dir.path, shard), decomposed.json + event("later cafe\u0301").json))
      const decomposedCurrent = readNativeTaskFold(dir.path, grant.member, grant.taskId, decomposed.witness.ref)
      if (!decomposedCurrent.ok) return yield* Effect.die("genuine decomposed checkpoint unavailable")
      expect(decomposedCurrent.record).toEqual(decomposed.witness.record)
      expect(yield* verify(decomposedMark, { ref: decomposedCurrent.ref, record: decomposedCurrent.record })).toBe(true)
      expect(yield* verify(good, { ref: decomposedCurrent.ref, record: decomposedCurrent.record })).toBe(false)
      expect(yield* verify(yield* marked(chosen.json + decomposed.json))).toBe(false)
      yield* Effect.promise(() => writeFile(path.join(dir.path, shard), chosen.json + later.json))
      for (const content of [
        chosen.json.slice(0, -1), chosen.json + "{torn\n",
        chosen.json.replace("café", "forged"), chosen.json.replace("café", "cafe\u0301"),
        chosen.json + event("foreign", "lucy").json,
        chosen.json + event("cross-task", grant.member, "R-2").json,
        Buffer.concat([Buffer.from(chosen.json), Buffer.from([0xff, 10])]),
        Buffer.alloc(MAX_NATIVE_TASK_LOG_BYTES + 1, 0x20),
        chosen.json.repeat(1025),
      ]) expect(yield* verify(yield* marked(content))).toBe(false)
      expect(yield* verify(yield* marked(chosen.json, "100755"))).toBe(false)
      expect(yield* verify(yield* marked(chosen.json, "120000"))).toBe(false)
      expect(yield* verify(yield* marked(chosen.json, "100644", nativeTaskShardPath(grant.member, "R-2")!))).toBe(false)
      // Replacement objects must not turn a later-only/missing mark into an apparently valid one.
      yield* run(["replace", missing, good])
      expect(yield* verify(missing)).toBe(false)
      const truncated = { run: (args: string[], options: GitCli.Options) => git.run(args, options).pipe(
        Effect.map((result) => args[0] === "cat-file" && args[1] === "blob" ? { ...result, truncated: true } : result)) }
      expect(yield* verify(good, witness, truncated)).toBe(false)
      const revoked = { run: (args: string[], options: GitCli.Options) => git.run(args, options).pipe(Effect.tap(() => Effect.sync(() => {
        if (args[0] === "cat-file" && args[1] === "blob") delete process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT
      }))) }
      expect(yield* verify(good, witness, revoked)).toBe(false)
    }).pipe(Effect.provide(LayerNode.compile(GitCli.node))))
  } finally {
    if (previous === undefined) delete process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT
    else process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT = previous
  }
}, 120_000)
