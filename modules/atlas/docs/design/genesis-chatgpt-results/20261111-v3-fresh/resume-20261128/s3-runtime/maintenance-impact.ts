import { deepStrictEqual, equal, ok } from "node:assert/strict"
import { resolve } from "node:path"
import { asHash } from "../packages/kernel/src/brand.js"
import { planOwnershipUpdate } from "../packages/knowledge/src/ownership/update-plan.js"
import { composeRuntime } from "../packages/adapter-io/src/compose.js"
import { nativeCasDirectory } from "../packages/adapter-io/src/genesis-native-io.js"
import { observeOwnershipInput } from "../packages/adapter-io/src/ownership-input.js"
import { createDiskStore } from "../packages/adapter-io/src/store.js"

const [, , root, oraclePath] = process.argv
if (!root || !oraclePath) throw new Error("The isolated root and pinned oracle are required.")
const oracle = await Bun.file(oraclePath).json()
const scope = "orchestra.s3.agents"
equal(oracle.scope, scope)
const source = resolve(root, oracle.source_path)
ok(source.startsWith(root + "/"))
const baseline = await Bun.file(source).bytes()
const sha = (bytes: Uint8Array) => new Bun.CryptoHasher("sha256").update(bytes).digest("hex")
equal(sha(baseline), oracle.source_sha256)

const manifest = asHash(oracle.manifest)
const store = createDiskStore(nativeCasDirectory(root))
const observe = (key: string) => observeOwnershipInput(root, key)
const plan = () => planOwnershipUpdate(store, manifest, scope, observe)
const read = (key: string, historical?: true) =>
  composeRuntime(root).ownership.read({ scope, key, historical, maxBytes: Number.MAX_SAFE_INTEGER })
const summarize = (result: ReturnType<typeof read>) => {
  if (result.kind === "hold") return result
  equal(result.manifest, manifest)
  return { kind: result.kind, manifest: result.manifest, result: result.result, historical: result.historical }
}

const noChange = plan()
ok(noChange.kind === "ownership-update-plan")
deepStrictEqual(noChange.affected, oracle.expected_no_change)
deepStrictEqual(noChange.changes, [])
const before = summarize(read("s3-l1-maestro"))
const entryBefore = summarize(read("s3-l4-entry"))
ok(before.kind === "ready" && entryBefore.kind === "ready")

const mutated = Buffer.concat([baseline, Buffer.from(oracle.mutation_append_utf8, "utf8")])
equal(sha(mutated), oracle.mutated_sha256)
const probe = await (async () => {
  await Bun.write(source, mutated)
  try {
    const impact = plan()
    ok(impact.kind === "ownership-update-plan")
    deepStrictEqual(impact.frontier, oracle.expected_direct)
    deepStrictEqual(impact.affected, oracle.expected_affected)
    deepStrictEqual(impact.unaffected, oracle.expected_independent)
    deepStrictEqual(impact.changes.map(({ artifact, input }) => [artifact, input]), [
      [oracle.expected_direct[0], "file:" + oracle.source_path],
    ])
    const entry = summarize(read("s3-l4-entry"))
    ok(entry.kind === "hold")
    equal(entry.reason, oracle.expected_changed_reader)
    const independent = summarize(read("s3-l1-maestro"))
    deepStrictEqual(independent, before)
    const historical = summarize(read("s3-l4-entry", true))
    deepStrictEqual(historical, { ...entryBefore, historical: true })
    return { impact, entry, independent, historical }
  } finally {
    await Bun.write(source, baseline)
  }
})()
equal(sha(await Bun.file(source).bytes()), oracle.source_sha256)
const restored = summarize(read("s3-l4-entry"))
deepStrictEqual(restored, entryBefore)
console.log(JSON.stringify({
  schema: "s3-close-maintenance-impact-receipt/v1",
  case: oracle.case,
  candidate_id: oracle.candidate_id,
  manifest,
  source: oracle.source_path,
  baseline_sha256: oracle.source_sha256,
  changed_sha256: oracle.mutated_sha256,
  noChange,
  ...probe,
  restored,
  producerCalls: 0,
  rebuildAttempted: false,
}))
