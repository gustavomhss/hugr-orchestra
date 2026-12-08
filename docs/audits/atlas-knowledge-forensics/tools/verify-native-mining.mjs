// Read-only custody proof. Run only with pinned source and checkpoint checkouts in a disposable Linux runner.
// Never publish model responses, CAS bytes, claim strings, credentials, or an activated store.
import { createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { existsSync, lstatSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { resolve, join } from "node:path"
import { pathToFileURL } from "node:url"
import { gunzipSync } from "node:zlib"

const [auditArg, runtimeArg, checkpointArg, scratchArg, receiptArg] = process.argv.slice(2)
const audit = resolve(auditArg)
const runtime = resolve(runtimeArg)
const checkpoints = resolve(checkpointArg)
const scratch = resolve(scratchArg)
const receiptPath = resolve(receiptArg)
const runtimeRef = "c9b8e54cbf2c6c2c4bb59bbda2dc878430a54085"
const checkpointRef = "d17066d00961c523e5da4d41327168d275183e2c"
const expectedTree = "45cce478bf7fa8a0443c9062035be33d4fafe962"
const sourceDir = "runs/42012088507-1"
let stage = "arguments"
const check = (condition, code) => { if (!condition) throw new Error(code) }
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex")
const blob = (bytes) => createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex")
const git = (root, ...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim()
const read = path => {
  const st = lstatSync(path)
  check(st.isFile() && !st.isSymbolicLink(), "non-regular-file")
  return readFileSync(path)
}
const json = path => JSON.parse(read(path))
const pairMap = (snapshot) => {
  const staging = JSON.parse(Buffer.from(snapshot.files.find(f => f.path === "atlas/staging.json").bytes, "base64"))
  const map = new Map()
  for (const [key, row] of staging.current) {
    for (const claim of row.claims) {
      const pair = JSON.stringify([key, claim])
      check(!map.has(pair), "duplicate-node-claim")
      const entry = row.claimEvidenceByClaim?.[claim] ?? { factRef: row.contentHash, answerRef: row.answerRef }
      map.set(pair, [entry.factRef, entry.answerRef ?? null])
    }
  }
  return { places: staging.current.length, pairs: map }
}

try {
  stage = "pin-check"
  check(process.argv.length === 7, "argument-count")
  check(!existsSync(scratch) && !existsSync(receiptPath), "destination-exists")
  check(git(runtime, "rev-parse", "HEAD") === runtimeRef, "runtime-pin")
  check(git(checkpoints, "rev-parse", "HEAD") === checkpointRef, "checkpoint-pin")
  check(git(checkpoints, "rev-parse", "HEAD:" + sourceDir) === expectedTree, "checkpoint-tree")
  const custody = json(join(audit, "inventory/native-mining-checkpoint-custody.json"))
  const source = read(join(runtime, "script/atlas-genesis/checkpoint-replay-source.json"))
  check(blob(source) === custody.sourceProofBlob, "source-receipt-blob")
  const expected = JSON.parse(source)
  const inventory = custody.sequenceInventory
  check(inventory.length === expected.lastSequence && expected.lastSequence === 295, "sequence-count")
  check(custody.ref === checkpointRef && custody.tree === expectedTree, "inventory-pin")
  const dir = join(checkpoints, sourceDir, "production")
  const names = readdirSync(dir).sort()
  check(names.length === inventory.length, "extra-or-missing-envelope")
  stage = "envelope-read"
  const records = inventory.map((item, i) => {
    const name = String(i + 1).padStart(8, "0") + ".json.gz"
    check(names[i] === name && item.path === "production/" + name, "sequence-name")
    const bytes = read(join(dir, name))
    check(bytes.length === item.size && bytes.length <= 20 * 1024 * 1024 && blob(bytes) === item.sha, "git-blob-mismatch")
    return bytes
  })
  check(sha(records[0]) === expected.initialEnvelopeSha256, "first-envelope-digest")
  check(sha(records.at(-1)) === expected.lastEnvelopeSha256, "last-envelope-digest")
  // Independently cross-check chain and event binding, prior to invoking the native reader.
  stage = "independent-chain"
  const envelopeRows = []
  const dispatched = new Map()
  let snapshots = 0, completed = 0, exitZero = 0, snapshotsPayloads = 0
  const known = new Map()
  for (const [i, bytes] of records.entries()) {
    const envelope = JSON.parse(gunzipSync(bytes, { maxOutputLength: 128 * 1024 * 1024 }))
    check(envelope.sequence === i + 1 && envelope.previous === (i === 0 ? null : envelopeRows.at(-1).sha256), "chain-order")
    check(envelope.version === 1 && JSON.stringify(envelope.identity) === JSON.stringify(expected.identity), "identity")
    envelopeRows.push({ sequence: i + 1, sha256: sha(bytes), gitBlob: inventory[i].sha, kind: envelope.kind })
    if (envelope.kind === "snapshot") {
      snapshots++
      const paths = new Set()
      for (const file of envelope.files) {
        check(!paths.has(file.path), "duplicate-snapshot-path")
        paths.add(file.path)
        if (file.bytes !== undefined) {
          const decoded = Buffer.from(file.bytes, "base64")
          check(decoded.toString("base64") === file.bytes && sha(decoded) === file.sha256, "payload-digest")
          const old = known.get(file.sha256)
          check(old === undefined || old === file.bytes, "payload-digest-collision")
          known.set(file.sha256, file.bytes)
          snapshotsPayloads++
        } else check(known.has(file.sha256), "unresolved-payload")
      }
    } else if (envelope.kind === "dispatch") {
      check(!dispatched.has(envelope.request), "duplicate-dispatch")
      dispatched.set(envelope.request, { arm: envelope.arm, promptSha256: envelope.promptSha256, promptBytes: envelope.promptBytes, complete: false })
    } else if (envelope.kind === "completion") {
      const entry = dispatched.get(envelope.request)
      check(entry && !entry.complete && entry.arm === envelope.arm && entry.promptSha256 === envelope.promptSha256 && entry.promptBytes === envelope.promptBytes, "completion-binding")
      for (const value of [envelope.stdout, envelope.stderr]) check(Buffer.from(value, "base64").toString("base64") === value, "completion-base64")
      entry.complete = true
      completed++
      if (envelope.exitCode === 0) exitZero++
    } else throw new Error("unknown-envelope-kind")
  }
  const unresolved = [...dispatched].filter(([, entry]) => !entry.complete)
  check(dispatched.size === expected.dispatches && completed === expected.completions && exitZero === expected.completions, "dispatch-population")
  check(unresolved.length === 1 && unresolved[0][0] === expected.inFlightRequest && unresolved[0][1].promptSha256 === expected.inFlightPromptSha256, "unresolved-identity")
  stage = "native-negative-controls"
  const { decodeChain, restoreChain } = await import(pathToFileURL(join(runtime, "script/atlas-genesis/checkpoint.mjs")).href)
  const { id } = await import(pathToFileURL(join(runtime, "modules/atlas/packages/kernel/dist/src/index.js")).href)
  const negatives = []
  const reject = (name, records, identity) => {
    let refused = false
    try { decodeChain(records, identity) } catch { refused = true }
    check(refused, "negative-accepted-" + name)
    negatives.push(name)
  }
  reject("missing-first", records.slice(1, 3), expected.identity)
  reject("reordered-first", [records[1], records[0]], expected.identity)
  const corrupt = Buffer.from(records[0]); corrupt[corrupt.length - 5] ^= 1
  reject("corrupt-gzip", [corrupt], expected.identity)
  reject("wrong-run-identity", [records[0]], { ...expected.identity, run: "1" })
  stage = "native-restore"
  const chain = restoreChain(records, expected.identity, scratch)
  check(chain.completions.length === completed && chain.inFlight.length === 1, "native-event-population")
  check(chain.inFlight[0].request === expected.inFlightRequest, "native-unresolved")
  const first = chain.envelopes[0]
  const last = chain.envelopes.findLast(e => e.kind === "snapshot")
  check(last.sequence === expected.lastSequence, "native-final-sequence")
  stage = "restored-cas"
  const initial = pairMap(first), final = pairMap(last)
  check(initial.pairs.size === expected.initialClaims && final.pairs.size === 272 && final.places === 91, "claim-population")
  const initialCas = new Map(first.files.filter(f => f.path.startsWith("atlas/cas/")).map(f => [f.path, f.sha256]))
  const finalCas = new Map(last.files.filter(f => f.path.startsWith("atlas/cas/")).map(f => [f.path, f.sha256]))
  for (const [key, refs] of initial.pairs) check(JSON.stringify(final.pairs.get(key)) === JSON.stringify(refs), "original-reference-changed")
  for (const [path, digest] of initialCas) check(finalCas.get(path) === digest, "original-cas-changed")
  const snapshotFiles = last.files.map(file => {
    const bytes = read(join(scratch, file.path))
    check(sha(bytes) === file.sha256 && Buffer.from(file.bytes, "base64").equals(bytes), "restored-file-digest")
    return { path: file.path, bytes: bytes.length, sha256: file.sha256 }
  })
  const casRoot = join(scratch, "atlas/cas")
  const cas = readdirSync(casRoot, { recursive: true }).flatMap(path => {
    const st = lstatSync(join(casRoot, path))
    check(!st.isSymbolicLink(), "cas-symlink")
    if (st.isDirectory()) return []
    check(st.isFile() && /^[0-9a-f]{2}\/[0-9a-f]{64}$/.test(path), "cas-member")
    const bytes = read(join(casRoot, path))
    check(String(id(JSON.parse(bytes))) === path.split("/").at(-1), "cas-semantic-identity")
    return [[path, sha(bytes)]]
  }).sort((a, b) => a[0].localeCompare(b[0]))
  const casHash = sha(JSON.stringify(cas))
  check(cas.length === expected.casFiles && casHash === expected.casInventorySha256, "cas-inventory-hash")
  check(sha(read(join(scratch, "atlas/staging.json"))) === expected.stagingSha256, "final-staging-hash")
  check(sha(Buffer.from(first.files.find(f => f.path === "atlas/staging.json").bytes, "base64")) === expected.initialStagingSha256, "initial-staging-hash")
  check(sha(read(join(scratch, "evidence/plan-advisory.json"))) === expected.planSha256, "plan-hash")
  stage = "restored-responses"
  const responses = readdirSync(join(scratch, "responses")).sort()
  check(responses.length === expected.completions, "response-count")
  const responseHashes = chain.completions.map(record => {
    const path = record.request + ".json"
    const bytes = read(join(scratch, "responses", path))
    check(bytes.equals(Buffer.from(JSON.stringify(record) + "\n")), "response-bytes")
    return { request: record.request, bytes: bytes.length, sha256: sha(bytes), promptSha256: record.promptSha256, exitCode: record.exitCode }
  })
  check(new Set(responseHashes.map(r => r.request)).size === responses.length, "response-duplicates")
  const result = {
    status: "PASS_HISTORICAL_CUSTODY_ONLY",
    runtimeRef, checkpointRef, checkpointTree: expectedTree,
    sourceReceiptGitBlob: blob(source), envelopes: records.length, snapshots,
    dispatched: dispatched.size, completed, exitZero, unresolved: unresolved.length,
    unresolvedRequest: expected.inFlightRequest, uniqueSnapshotPayloads: known.size, embeddedPayloadOccurrences: snapshotsPayloads,
    initialPlaces: initial.places, finalPlaces: final.places, initialClaims: initial.pairs.size, finalClaims: final.pairs.size,
    originalClaimRefsPreserved: initial.pairs.size, originalCASPreserved: initialCas.size,
    casObjects: cas.length, casInventorySha256: casHash, finalStagingSha256: expected.stagingSha256,
    nativeNegativeControls: negatives, modelCalls: 0, activated: false, governedPublication: false,
    envelopeRows, snapshotFiles, responseHashes
  }
  writeFileSync(receiptPath, JSON.stringify(result, null, 2) + "\n", { flag: "wx", mode: 0o600 })
  const { envelopeRows: _e, snapshotFiles: _s, responseHashes: _r, ...summary } = result
  console.log("ATLAS_FORENSICS_MINING=" + JSON.stringify(summary))
} catch (error) {
  // Do not print assertion operands, model text, or underlying payloads.
  console.error("ATLAS_FORENSICS_MINING=FAIL stage=" + stage + " errorType=" + error?.name)
  process.exitCode = 1
}
