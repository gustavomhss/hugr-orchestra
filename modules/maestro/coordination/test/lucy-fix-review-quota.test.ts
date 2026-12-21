import { expect, test } from "bun:test"
import path from "node:path"
import { Effect, Schema } from "effect"
import { BackendToolkit } from "@orchestra/core/backend-toolkit"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { run, sourcePath, stage, type Controls } from "./fixture/lucy-engagement"
import { canonical, decoded, manifest, nativeCode, readAll, Receipt, request } from "./fixture/lucy-engagement-artifacts"
import { calls, commit } from "./fixture/lucy-engagement-artifact-limits"
import { fixedText, fixRequest, fixScript } from "./fixture/lucy-fix-review"
import { saved, stoppedFix } from "./fixture/lucy-fix-review-evidence"
import { limits } from "./fixture/lucy-fix-review-schema"
import { strict } from "./fixture/lucy-variant-schema"
import { variantScript } from "./fixture/lucy-variants"

test("F6 importing real predecessor bodies shares the 256-descriptor quota instead of opening a second evidence allowance", () => {
  expectSpawn(import.meta.path)
  return Effect.runPromise(run((root) => Effect.gen(function* () {
    const filename = "src/prior-regions.txt"
    const markers = Array.from({ length: 125 }, (_, index) => `PRIOR_REGION_${String(index + 1).padStart(3, "0")}`)
    const revision = yield* commit(root, { [filename]: markers.map((marker) => marker + "\n\n\n\n\n\n\n").join("") })
    const base = variantScript()
    const started = new Set<string>()
    const lenses: string[] = []
    let lead: string | undefined
    const locates = (first: number, count: number) => Array.from({ length: count }, (_, offset) => ({
      id: `prior_locate_${first + offset}`, name: "code_locate",
      input: { terms: [markers[first + offset - 1]], paths: [filename], limit: 1 },
    }))
    const priorStream: NonNullable<Controls["stream"]> = (log, modelRequest) => {
      const current = stage(log.text)
      if (current === "entry" && !started.has(log.sessionID)) {
        lead = log.sessionID
        started.add(log.sessionID)
        return calls(locates(1, 45))
      }
      if (current === "lens" && !started.has(log.sessionID) && lenses.length < 2) {
        const slot = lenses.length
        lenses.push(log.sessionID)
        started.add(log.sessionID)
        return calls(slot === 0 ? locates(46, 42) : locates(88, 38))
      }
      return base.stream(log, modelRequest)
    }
    const provider = fixScript({ prior: priorStream })
    yield* root.open((host) => Effect.gen(function* () {
      const input = { ...request("quota-prior", "diligence"), revision }
      const output = yield* host.invoke(input)
      const prior = decoded(output)
      expect(prior.status).toBe("completed")
      expect(prior.report?.findings).toHaveLength(1)
      if (!lead || lenses.length !== 2) return yield* Effect.die("three real native CODE producers missing")
      const native = (yield* Effect.forEach([lead, ...lenses], (id) => nativeCode(host, id))).flat()
      expect(native).toHaveLength(125)
      expect(native.every((call) => call.status === "completed" && call.name === "code_locate" && call.providerExecuted !== true)).toBe(true)
      // Manifest and each page already validate the entire retained closure.
      // Only receipt bytes are needed for the count check and the post-refusal comparison.
      const index = (yield* manifest(host, prior.reportID)).value
      const evidence = yield* readAll(host, index, index.manifest)
      const retained = Schema.decodeUnknownSync(Receipt)(JSON.parse(evidence.bytes.toString("utf8")), strict)
      expect(evidence.bytes.toString("utf8")).toBe(canonical(retained))
      expect(retained.operations.filter((operation) => operation.kind === "code")).toHaveLength(125)
      expect(retained.operations.filter((operation) => operation.kind === "analysis")).toHaveLength(1)
      expect(retained.artifacts.filter((artifact) => artifact.kind === "code-result")).toHaveLength(125)
      expect(retained.artifacts.filter((artifact) => artifact.kind === "code-snapshot")).toHaveLength(125)
      expect(retained.artifacts).toHaveLength(254)
      expect(retained.hostProofs).toEqual([])
      const wrapperSizes = [Buffer.byteLength(output.text), evidence.bytes.byteLength,
        Buffer.byteLength(canonical((yield* saved(host, prior.sessionID)).raw))]
      const sizes = [...retained.artifacts.map((artifact) => artifact.bytes), ...wrapperSizes]
      expect(Math.max(...sizes)).toBeLessThan(limits.body)
      expect(sizes.reduce((sum, bytes) => sum + bytes, 0)).toBeLessThan(limits.total)
      expect(sizes).toHaveLength(limits.artifacts + 1)
      const changed = yield* commit(root, { [sourcePath]: fixedText })
      const fix = fixRequest(prior, "quota-fix", changed)
      const before = root.requests.length
      const refusedFix = yield* host.invoke(fix)
      expect(refusedFix.text).toContain("engagement-evidence-bound-exceeded: artifacts")
      yield* stoppedFix(root, host, fix, refusedFix, "engagement-evidence-bound-exceeded")
      expect(root.requests.length).toBe(before)
      expect(provider.turns).toEqual([])
      expect((yield* host.invoke(input)).text).toBe(output.text)
      const replay = (yield* manifest(host, prior.reportID)).value
      expect(replay).toEqual(index)
      expect((yield* readAll(host, replay, replay.manifest)).bytes).toEqual(evidence.bytes)
    }), { stream: provider.stream }).pipe(
      Effect.provideService(BackendToolkit.Root, path.join(root.global.cache, "fix-prior-empty-toolkit")),
    )
  })))
}, 300_000)
