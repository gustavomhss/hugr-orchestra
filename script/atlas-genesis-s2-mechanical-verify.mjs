#!/usr/bin/env node
import { createHash } from "node:crypto"
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs"
import { resolve, relative, sep } from "node:path"
import { pathToFileURL } from "node:url"

const args = new Map()
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i], process.argv[i + 1])
const packet = resolve(String(args.get("--packet") ?? ""))
const sourceRoot = resolve(String(args.get("--source-root") ?? ""))
const atlasRuntime = resolve(String(args.get("--atlas-runtime") ?? ""))
const output = resolve(String(args.get("--out") ?? ""))
if ([packet, sourceRoot, atlasRuntime, output].some((value) => !value)) throw new Error("missing arguments")

const kernel = await import(pathToFileURL(resolve(atlasRuntime, "packages/kernel/dist/src/index.js")).href)
const adapter = await import(pathToFileURL(resolve(atlasRuntime, "packages/adapter-io/dist/src/ownership-input.js")).href)
const { id } = kernel
const { ownershipInput } = adapter

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex")
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"))
const stable = (value) => JSON.stringify(value)
const failures = []
const check = (ok, code, detail = undefined) => {
  if (!ok) failures.push(detail === undefined ? { code } : { code, detail })
}
const walk = (root) => {
  const out = []
  const visit = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      const path = resolve(dir, name)
      const st = statSync(path)
      if (st.isDirectory()) visit(path)
      else if (st.isFile()) out.push(path)
    }
  }
  visit(root)
  return out
}
const rel = (path) => relative(packet, path).split(sep).join("/")

const packetReceipt = readJson(resolve(packet, "packet-receipt.json"))
const declared = new Map(packetReceipt.files.map((row) => [row.path, row]))
const actualPaths = walk(packet).map(rel)
const expectedPaths = new Set([...declared.keys(), "packet-receipt.json"])
check(actualPaths.length === expectedPaths.size, "packet-file-count", { actual: actualPaths.length, expected: expectedPaths.size })
check(actualPaths.every((path) => expectedPaths.has(path)), "packet-unexpected-file")
for (const [path, row] of declared) {
  const bytes = readFileSync(resolve(packet, path))
  check(bytes.length === row.bytes, "packet-byte-count", path)
  check(sha256(bytes) === row.sha256, "packet-digest", path)
}

const casRoot = resolve(packet, "cas")
const casFiles = walk(casRoot)
check(casFiles.length === 69, "cas-count", casFiles.length)
const casObjects = new Map()
for (const path of casFiles) {
  const objectId = path.split(sep).at(-1)
  const object = readJson(path)
  const computed = String(id(object))
  check(computed === objectId, "cas-address", { objectId, computed })
  casObjects.set(objectId, object)
}

const preparedBytes = readFileSync(resolve(packet, "current-prepared.json"))
const prepared = JSON.parse(preparedBytes)
const candidate = prepared.candidate
check(String(id(candidate)) === prepared.candidate_id, "candidate-address")
check(prepared.candidate_id === "a1f16226037ad4446b6f960fb022deb8113ce2a76f203396d7d443e58b95d3e5", "candidate-identity")
check(candidate.contract === "9f3829c9ebdd70aa303b9eb1f167bda77adf2f3b1988e98a973205d712ddfce2", "contract-identity")
const contract = casObjects.get(candidate.contract)
check(contract !== undefined && String(id(contract)) === candidate.contract, "contract-object")

const matrix = readJson(resolve(packet, "review-matrix.json"))
const matrixByKey = new Map(matrix.entries.map((row) => [row.key, row]))
const nativePackage = readJson(resolve(packet, "native-package.json"))
const packageByKey = new Map(nativePackage.artifacts.map((row) => [row.key, row]))
const candidateByKey = new Map(candidate.entries.map((row) => [row.key, row]))
check(candidateByKey.size === 13 && matrixByKey.size === 13 && packageByKey.size === 13, "entry-count")
check([...candidateByKey.keys()].every((key) => matrixByKey.has(key) && packageByKey.has(key)), "entry-key-set")

let inputReferences = 0
const uniqueInputs = new Map()
let payloadReferences = 0
let sourceReferences = 0
let bodiesVerified = 0
let resultsVerified = 0
const entryReceipts = []

const verifyPayloadRef = (ref, entryKey) => {
  const path = resolve(sourceRoot, ref.payload_path)
  const bytes = readFileSync(path)
  payloadReferences += 1
  check(sha256(bytes) === ref.sha256, "payload-ref", { entryKey, path: ref.payload_path })
}
const collectPayloadRefs = (value, entryKey) => {
  if (Array.isArray(value)) {
    for (const item of value) collectPayloadRefs(item, entryKey)
    return
  }
  if (value === null || typeof value !== "object") return
  if (typeof value.payload_path === "string" && typeof value.sha256 === "string") verifyPayloadRef(value, entryKey)
  for (const nested of Object.values(value)) collectPayloadRefs(nested, entryKey)
}

for (const [key, entry] of [...candidateByKey.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  const spec = packageByKey.get(key)
  const matrixRow = matrixByKey.get(key)
  const inputDoc = readJson(resolve(packet, matrixRow.evidence_files.inputs))
  const artifact = entry.artifact
  const result = casObjects.get(artifact.result)
  check(result !== undefined && String(id(result)) === artifact.result, "result-object", key)
  const body = result === undefined ? undefined : casObjects.get(result.body)
  check(body !== undefined && String(id(body)) === result?.body, "body-object", key)

  const packageBodyPath = resolve(sourceRoot, "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s2", spec.body.path)
  const packageBody = readFileSync(packageBodyPath)
  const casBody = body === undefined ? Buffer.alloc(0) : Buffer.from(body.bytes)
  check(packageBody.length === spec.body.byte_length, "package-body-bytes", key)
  check(sha256(packageBody) === spec.body.sha256, "package-body-digest", key)
  check(packageBody.equals(casBody), "package-cas-body-equality", key)
  bodiesVerified += 1

  check(result?.authority !== undefined && stable(result.authority) === stable(spec.authority), "result-authority", key)
  check(result?.validity === spec.validity, "result-validity", key)
  check(stable(result?.gaps) === stable(spec.gaps), "result-gaps", key)
  check(stable(result?.evidence) === stable(spec.evidence), "result-evidence", key)
  resultsVerified += 1

  check(artifact.key === spec.key, "artifact-key", key)
  check(artifact.scope === spec.scope, "artifact-scope", key)
  check(artifact.title === spec.title, "artifact-title", key)
  check(artifact.layer === spec.layer, "artifact-layer", key)
  check(artifact.need === spec.need, "artifact-need", key)
  check(stable(artifact.navigation) === stable(spec.navigation), "artifact-navigation", key)

  collectPayloadRefs(spec, key)
  for (const ref of spec.source_refs ?? []) {
    const bytes = readFileSync(resolve(sourceRoot, ref.path))
    sourceReferences += 1
    check(sha256(bytes) === ref.sha256, "source-ref", { entryKey: key, path: ref.path })
  }

  check(inputDoc.current_inputs_id === entry.inputs_id, "input-document-id", key)
  check(stable(inputDoc.current_inputs) === stable(entry.inputs), "input-document-vector", key)
  for (const input of entry.inputs) {
    inputReferences += 1
    check(input.key.startsWith("file:"), "input-kind", { entryKey: key, input: input.key })
    const observed = ownershipInput(sourceRoot, input.key)
    check(observed === input.version, "input-version", { entryKey: key, input: input.key, expected: input.version, observed })
    const previous = uniqueInputs.get(input.key)
    check(previous === undefined || previous === input.version, "input-version-conflict", input.key)
    uniqueInputs.set(input.key, input.version)
  }

  entryReceipts.push({
    key,
    classification: matrixRow.classification,
    inputs: entry.inputs.length,
    inputs_id: entry.inputs_id,
    result_id: artifact.result,
    body_id: result?.body,
    body_bytes: packageBody.length,
    mechanically_bound: true,
  })
}

check(inputReferences === 818, "input-reference-count", inputReferences)
check(uniqueInputs.size === 626, "unique-input-count", uniqueInputs.size)
check(bodiesVerified === 13, "body-count", bodiesVerified)
check(resultsVerified === 13, "result-count", resultsVerified)
check(matrix.classification_counts.CARRY_FORWARD_EXACT_VECTOR === 5, "classification-exact")
check(matrix.classification_counts.CARRY_FORWARD_SEMANTIC_ONLY === 5, "classification-carry")
check(matrix.classification_counts.FRESH_SEMANTIC_AND_BINDING_REVIEW === 3, "classification-fresh")

const receipt = {
  schema: "atlas-genesis-s2-mechanical-binding/v1",
  status: failures.length === 0 ? "PASS_MECHANICALLY_BOUND_PENDING_INDEPENDENT_REVIEW" : "FAIL_MECHANICAL_BINDING",
  runtime_revision: "34da8aa2aa2685324894aa3f8c52cfcf6d525b12",
  candidate_id: prepared.candidate_id,
  prepared_sha256: sha256(preparedBytes),
  contract: candidate.contract,
  counts: {
    packet_declared_files: declared.size,
    packet_actual_files: actualPaths.length,
    cas_objects: casFiles.length,
    entries: candidateByKey.size,
    input_references: inputReferences,
    unique_input_files: uniqueInputs.size,
    package_payload_references: payloadReferences,
    package_source_references: sourceReferences,
    bodies_verified: bodiesVerified,
    results_verified: resultsVerified,
  },
  classification_counts: matrix.classification_counts,
  entry_receipts: entryReceipts,
  failures,
  historical_search_closed: true,
  independent_review_pending: true,
  model_calls: 0,
  published: false,
  activated: false,
}
writeFileSync(output, JSON.stringify(receipt, null, 2) + "\n")
console.log("ATLAS_GENESIS_S2_MECHANICAL_BINDING=" + JSON.stringify({
  status: receipt.status,
  candidate_id: receipt.candidate_id,
  counts: receipt.counts,
  failures: failures.length,
}))
if (failures.length > 0) process.exit(1)
