import { createHash } from "node:crypto"
import { existsSync, lstatSync, readFileSync, writeFileSync, unlinkSync } from "node:fs"
import { join } from "node:path"
import { createDiskStore } from "/private/tmp/orchestra-s5-runtime-prepare/modules/atlas/packages/adapter-io/src/store.ts"
import { observeOwnershipInput } from "/private/tmp/orchestra-s5-runtime-prepare/modules/atlas/packages/adapter-io/src/ownership-input.ts"
import { planOwnershipUpdate } from "/private/tmp/orchestra-s5-runtime-prepare/modules/atlas/packages/knowledge/src/ownership/update-plan.ts"
import { id } from "/private/tmp/orchestra-s5-runtime-prepare/modules/atlas/packages/kernel/src/index.ts"

const lane = process.argv[2]
if (!["S2"].includes(lane)) throw new Error("Unsupported scope")
const scratch = import.meta.dir
const corpus = lane === "S3" ? join(scratch, lane, "source") : join(scratch, lane)
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex")
const oracleFile = readFileSync(join(scratch, "oracle-frozen.json"))
const oracle = JSON.parse(oracleFile.toString())
const laneSpec = oracle.scopes[lane]
const prepared = readFileSync(laneSpec.prepared)
if (digest(prepared) !== laneSpec.prepared_sha256) throw new Error("Prepared record changed")
const record = JSON.parse(prepared.toString()).candidate
const store = createDiskStore(join(corpus, ".atlas", "cas"))
const manifest = store.get(laneSpec.manifest)
if (!manifest || id(manifest) !== laneSpec.manifest || manifest.scope !== laneSpec.scope) throw new Error("Frozen manifest unavailable")

const projectionFiles = [join(corpus, ".atlas", "projection.json"), join(corpus, ".atlas", "projection.1.json")].filter(existsSync)
const projectionsBefore = Object.fromEntries(projectionFiles.map((file) => [file, digest(readFileSync(file))]))
const actual = new Map()
const compare = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const versions = new Map(record.observations.map(({ key, version }) => [key, version]))
const baselineMistakes = []
for (const [key, version] of versions) {
  const value = observeOwnershipInput(corpus, key)
  if (value.kind !== "present" || value.version !== version) baselineMistakes.push({ key, version, value })
  actual.set(key, value)
}
if (baselineMistakes.length) {
  writeFileSync(join(scratch, lane + "-baseline-problems.json"), JSON.stringify(baselineMistakes, null, 2))
  throw new Error(lane + " frozen inputs unavailable: " + JSON.stringify(baselineMistakes.slice(0, 8)))
}
const observeBaseline = (key) => actual.get(key) ?? { kind: "unavailable" }
const result = planOwnershipUpdate(store, laneSpec.manifest, laneSpec.scope, observeBaseline)
if (result.kind !== "ownership-update-plan" || result.affected.length !== 0 || result.unaffected.length !== manifest.entries.length)
  throw new Error(lane + " unexpected baseline plan")
const outcomes = {}
for (const [caseId, scenario] of Object.entries(oracle.cases)) {
  const expected = scenario.expected[lane]
  const filepath = join(corpus, scenario.file)
  const watched = scenario.inputs.filter((key) => versions.has(key))
  let saved: Buffer | undefined
  const changed = {}
  let liveObservation = false
  try {
    if (watched.length) {
      if (scenario.action === "add") {
        if (existsSync(filepath)) throw new Error("Unexpected fixture collision at " + filepath)
        writeFileSync(filepath, "Disposable Genesis ROOT membership addition.\n", { flag: "wx" })
      } else {
        if (!lstatSync(filepath).isFile() || lstatSync(filepath).isSymbolicLink()) throw new Error("Unsafe fixture path")
        saved = readFileSync(filepath)
        if (scenario.action === "remove") unlinkSync(filepath)
        else {
          const note = filepath.endsWith(".md") ? "\n<!-- Disposable Genesis ROOT intent input. -->\n" : "\n// Disposable Genesis ROOT input observation.\n"
          writeFileSync(filepath, Buffer.concat([saved, Buffer.from(note)]))
        }
      }
      liveObservation = true
      for (const key of watched) {
        const v = observeOwnershipInput(corpus, key)
        if (compare(v, actual.get(key)) || v.kind === "unavailable") throw new Error("Changed input was not observed: " + key)
        if (key.startsWith("file:") && scenario.action === "remove" && v.kind !== "absent")
          throw new Error("Removals must be proven absent")
        changed[key] = v
      }
    }
    const plan = planOwnershipUpdate(store, laneSpec.manifest, laneSpec.scope, (key) => changed[key] ?? observeBaseline(key))
    if (plan.kind !== "ownership-update-plan") throw new Error(caseId + " " + JSON.stringify(plan))
    const direct = plan.changes.map(({ artifact, input }) => ({ artifact, input }))
    if (!compare(direct, expected.direct_changes) || !compare([...plan.affected].sort(), expected.affected) || !compare(plan.unaffected, expected.unaffected))
      throw new Error(caseId + " unexpected changed bindings or dependency closure")
    outcomes[caseId] = { live_host_mutation: liveObservation, changed, direct_changes: plan.changes, affected_in_dependency_order: plan.affected,
      unaffected: plan.unaffected, frontier: plan.frontier, production_approvals_requested: 0 }
  } finally {
    if (saved !== undefined) writeFileSync(filepath, saved)
    else if (liveObservation && scenario.action === "add") unlinkSync(filepath)
  }
  for (const key of watched)
    if (!compare(observeOwnershipInput(corpus, key), actual.get(key))) throw new Error("Original input version not restored " + key)
}

for (const file of projectionFiles) if (digest(readFileSync(file)) !== projectionsBefore[file]) throw new Error("Projection moved during live input observation")
writeFileSync(join(scratch, "g2-s2-observer-receipt.json"), JSON.stringify({
  scope:laneSpec.scope, manifest:laneSpec.manifest, artifact_count:manifest.entries.length,
  native_observations:actual.size, oracle_sha256:digest(oracleFile), cases:outcomes,
  projections_unchanged:true, product_test_suite_run:false, model_calls:0,
  reused_earlier_real_changed_rebuild:true, reused_earlier_noop_rebuild:true,
}, null, 2) + "\n")
console.log("PASS 5 missing S2 planner controls; all borrowed rebuild results retained")
