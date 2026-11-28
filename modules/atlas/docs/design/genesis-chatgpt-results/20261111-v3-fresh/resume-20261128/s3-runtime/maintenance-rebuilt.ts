import { deepStrictEqual, equal, ok } from "node:assert/strict"
import { existsSync, readFileSync, renameSync } from "node:fs"
import { join } from "node:path"
import { asHash, asNodeKey } from "../packages/kernel/src/brand.js"
import { id } from "../packages/kernel/src/canonical.js"
import { planOwnershipUpdate, readOwnership } from "@atlas/knowledge"
import { isOwnershipArtifact, isOwnershipBody, isOwnershipContract, isOwnershipManifest, isOwnershipReceipt, isOwnershipResult } from "../packages/knowledge/src/ownership/shape.js"
import type { GroundedFact } from "@atlas/knowledge"
import { composeRuntime } from "../packages/adapter-io/src/compose.js"
import { decodeNativeUtf8, nativeCasDirectory, nativePut } from "../packages/adapter-io/src/genesis-native-io.js"
import { ownershipClaim } from "../packages/adapter-io/src/ownership-access.js"
import { ownershipAttachmentRefusal } from "../packages/adapter-io/src/ownership-attachment.js"
import { observeOwnershipInput, ownershipInput } from "../packages/adapter-io/src/ownership-input.js"
import { rebuildOwnershipUpdate } from "../packages/adapter-io/src/ownership-rebuild.js"
import type { OwnershipRecipe, OwnershipRebuildRequest } from "../packages/adapter-io/src/ownership-rebuild.js"
import { runGitStrict } from "../packages/adapter-io/src/run-git.js"
import { createDiskStore } from "../packages/adapter-io/src/store.js"
import type { NativeCandidate } from "../packages/adapter-io/src/genesis-native.js"

const [, , which, root, oraclePath, preparedPath, approvalPath, successorPath, expandedPath] = process.argv
ok(root && oraclePath && preparedPath && approvalPath && successorPath && expandedPath && ["M0", "M1", "M2", "M3"].includes(which ?? ""))
const output = (value: object) => console.log(JSON.stringify({ case: which, status: "PASS", ...value }))
const sha = (bytes: Uint8Array) => new Bun.CryptoHasher("sha256").update(bytes).digest("hex")
const oracleBytes = await Bun.file(oraclePath).bytes()
const oracle = JSON.parse(new TextDecoder().decode(oracleBytes))
const approved = await Bun.file(approvalPath).json()
const prepared = await Bun.file(preparedPath).json() as { candidate_id: string; candidate: NativeCandidate }
const expandedBytes = await Bun.file(expandedPath).bytes()
equal(sha(expandedBytes), oracle.fixture.expanded_members_sha256)
const expanded = JSON.parse(new TextDecoder().decode(expandedBytes)) as {
  entries: { key: string; result: string; original_inputs_id: string; complete_inputs_id: string; additions: { key: string; version: string }[] }[]
}
deepStrictEqual(expanded.entries.map((entry) => entry.key), oracle.fixture.changed_receipts)
const baseline = oracle.baseline
const { scope } = baseline
equal(oracle.kind, "NEW_CASES")
equal(scope, "orchestra.s3.agents")
equal(prepared.candidate_id, baseline.candidate)
equal(prepared.candidate.contract, baseline.contract)
const manifest = asHash(baseline.manifest)
const contract = asHash(baseline.contract)
const store = createDiskStore(nativeCasDirectory(root))
const observe = (key: string) => observeOwnershipInput(root, key)
const current = (key: string) => ownershipInput(root, key)
const sourcePath = oracle.mutation.source_path
equal(sourcePath, "modules/relay/docs/control-plane.md")
const source = join(root, sourcePath)
const sourceKey = "file:" + sourcePath
const original = await Bun.file(source).bytes()
equal(sha(original), oracle.mutation.source_sha256)
const target = Buffer.concat([original, Buffer.from(oracle.mutation.append_utf8, "utf8")])
equal(sha(target), oracle.mutation.target_sha256)
const mutatedKey = oracle.closure.direct as string
const frozenM1 = oracle.expected.M1
const membership = oracle.mutation.membership as string
const memberDir = membership.slice("members:".length)
const expectedNew = oracle.mutation.new_path as string
equal(expectedNew, "modules/relay/docs/control-plane-s3-maintenance-fixture.md")
const verdicts = store.get(contract)
ok(isOwnershipContract(verdicts))
deepStrictEqual(verdicts.criteria, prepared.candidate.criteria)
const originalManifest = store.get(manifest)
ok(isOwnershipManifest(originalManifest))
deepStrictEqual(originalManifest.entries.map((e) => e.key), prepared.candidate.entries.map((e) => e.key))

function details(ref: ReturnType<typeof asHash>) {
  const active = store.get(ref)
  ok(isOwnershipManifest(active))
  return active.entries.map((entry) => {
    const artifact = store.get(entry.artifact)
    ok(isOwnershipArtifact(artifact))
    return { key: entry.key, artifact: entry.artifact, receipt: artifact.receipt, result: artifact.result }
  })
}

function listMembers(dir: string): readonly string[] {
  const listing = runGitStrict(root, ["ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", `:(literal)${dir}`])
  ok(!listing.truncated && !listing.stderr && (!listing.stdout || listing.stdout.endsWith("\0")))
  const paths = [...new Set(listing.stdout.split("\0").filter((name) => name && existsSync(join(root, name))))].sort()
  const version = id({ kind: "ownership-membership", version: 2, bytes: Array.from(new TextEncoder().encode(paths.join("\0"))) })
  deepStrictEqual(observe("members:" + dir), { kind: "present", version })
  return paths
}

const before = details(manifest)
const baseEntry = before.find((row) => row.key === mutatedKey)
ok(baseEntry)
const baseResult = store.get(baseEntry.result)
ok(isOwnershipResult(baseResult) && baseResult.validity === "supported")
const body = store.get(baseResult.body)
ok(isOwnershipBody(body))
const bodyBytes = Uint8Array.from(body.bytes)
equal(sha(bodyBytes), frozenM1.body_sha256)
equal(baseEntry.result, frozenM1.result)
const beforeMembership = observe(membership)
ok(beforeMembership.kind === "present")

function issueReviews(entry: { key: string; inputs: ReturnType<typeof asHash>; result: ReturnType<typeof asHash> }) {
  deepStrictEqual(approved.map((decision: { reviewer: string }) => decision.reviewer), ["/root/s3_close_j1", "/root/s3_close_j2"])
  return approved.map((decision: { [key: string]: unknown }) => {
    equal(decision.verdict, "CONDITIONAL_PASS")
    equal(decision.purpose, "s3-private-f1-complete-members")
    equal(decision.oracle_sha256, sha(oracleBytes))
    equal(decision.expanded_members_sha256, sha(expandedBytes))
    equal(decision.contract, contract)
    equal(decision.scope, scope)
    equal(decision.all_four_exact_entries, true)
    equal(decision.all_frozen_contract_criteria_apply, true)
    const evidence = nativePut(store, { kind: "ownership-body", version: 1, bytes: Array.from(new TextEncoder().encode(JSON.stringify(decision))) })
    return nativePut(store, { kind: "ownership-review", version: 1, reviewer: String(decision.reviewer), contract,
      inputs: entry.inputs, result: entry.result, criteria: verdicts.criteria, verdict: "pass",
      provenance: `Verified exact private F1 input binding for ${entry.key}. Oracle ${sha(oracleBytes)}. Decision CAS ${evidence}.` })
  })
}

const privateEntries = originalManifest.entries.map((publishedEntry, i) => {
  const row = before[i]!
  const expansion = expanded.entries.find((entry) => entry.key === row.key)
  if (!expansion) return publishedEntry
  const artifact = store.get(publishedEntry.artifact)
  const receipt = store.get(row.receipt)
  ok(isOwnershipArtifact(artifact) && isOwnershipReceipt(receipt))
  const preparedEntry = prepared.candidate.entries[i]!
  equal(artifact.result, expansion.result)
  equal(preparedEntry.inputs_id, expansion.original_inputs_id)
  deepStrictEqual(receipt.inputs, preparedEntry.inputs)
  deepStrictEqual(receipt.dependencies, preparedEntry.dependencies)
  equal(receipt.contract, contract)
  const bound = new Set(receipt.inputs.map((input) => input.key))
  const additions = new Set(receipt.inputs.filter((input) => input.key.startsWith("members:"))
    .flatMap((input) => listMembers(input.key.slice("members:".length)).map((path) => "file:" + path))
    .filter((key) => !bound.has(key)))
  deepStrictEqual([...additions].sort(), expansion.additions.map((item) => item.key))
  for (const item of expansion.additions) deepStrictEqual(observe(item.key), { kind: "present", version: item.version })
  const inputs = [...receipt.inputs, ...expansion.additions].sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
  const inputsId = id({ inputs, dependencies: receipt.dependencies })
  equal(inputsId, expansion.complete_inputs_id)
  const reviews = issueReviews({ key: row.key, inputs: inputsId, result: artifact.result })
  const privateReceipt = nativePut(store, { ...receipt, inputs, reviews })
  return { key: publishedEntry.key, artifact: nativePut(store, { ...artifact, receipt: privateReceipt }) }
})
const f1Manifest = nativePut(store, { ...originalManifest, entries: privateEntries })
ok(f1Manifest !== manifest)
const privateBefore = details(f1Manifest)
deepStrictEqual(privateBefore.map((row) => row.result), before.map((row) => row.result))
deepStrictEqual(privateBefore.filter((row, i) => row.artifact !== before[i]?.artifact).map((row) => row.key), oracle.fixture.changed_receipts)

const recipeCalls: string[] = []
const evaluationInputs: string[] = []
const registry = new Map<string, OwnershipRecipe>()
const transport = await Bun.file(join(root, prepared.candidate.transport.path)).json() as {
  artifacts: { key: string; recipe_ref: { payload_path: string } }[]
}
for (const [i, entry] of prepared.candidate.entries.entries()) {
  const row = before[i]!
  const receipt = store.get(row.receipt)
  ok(isOwnershipReceipt(receipt))
  deepStrictEqual(receipt.inputs, entry.inputs)
  deepStrictEqual(receipt.dependencies, entry.dependencies)
  equal(receipt.contract, contract)
  equal(row.result, entry.artifact.result)
  const recipeRefPath = transport.artifacts.find((artifact) => artifact.key === entry.key)?.recipe_ref.payload_path
  const privateReceipt = store.get(privateBefore[i]!.receipt)
  ok(isOwnershipReceipt(privateReceipt))
  const recipeInput = privateReceipt.inputs.find((input) => input.key === "file:" + recipeRefPath)
  ok(recipeInput, entry.key)
  registry.set(entry.key, {
    key: entry.key,
    recipeInputKey: recipeInput.key,
    recipeVersion: recipeInput.version,
    declaredInputs: privateReceipt.inputs.map((input) => input.key),
    required: receipt.dependencies.map((dependency) => dependency.key),
    run: (input) => {
      equal(which, "M1")
      equal(entry.key, mutatedKey)
      const changed = input.bytes.get(sourceKey)
      ok(changed)
      equal(sha(changed), oracle.mutation.target_sha256)
      deepStrictEqual(input.captured.get(membership), beforeMembership)
      deepStrictEqual([...input.dependencies], receipt.dependencies.map((dep) => [dep.key, dep.result]))
      recipeCalls.push(entry.key)
      return { body: decodeNativeUtf8(bodyBytes), authorityBasis: baseResult.authority.basis, validity: "supported", gaps: baseResult.gaps, evidence: baseResult.evidence }
    },
  })
}

const capture: OwnershipRebuildRequest["readCapturedBytes"] = (key) => {
  const bytes = readFileSync(join(root, key.slice("file:".length)))
  const version = id({ kind: "ownership-source", version: 1, bytes: Array.from(bytes) })
  deepStrictEqual(observe(key), { kind: "present", version })
  return bytes
}


function rebuild() {
  return rebuildOwnershipUpdate({
    store, manifest: f1Manifest, scope, contract, observe, readCapturedBytes: capture, recipes: registry, listMembers,
    evaluate: (input) => {
      equal(which, "M1")
      const inputs = id({ inputs: input.inputs, dependencies: input.dependencies })
      equal(input.key, mutatedKey)
      equal(input.scope, scope)
      equal(input.result, frozenM1.result)
      equal(inputs, frozenM1.target_inputs_id)
      evaluationInputs.push(inputs)
      return { kind: "ready", reviews: issueReviews({ key: input.key, inputs, result: input.result }) }
    },
  })
}

const query = { scope, key: "s3-l4-entry", maxBytes: Number.MAX_SAFE_INTEGER }
const published = () => composeRuntime(root).ownership.read(query)
const privateRead = (ref: ReturnType<typeof asHash>, historical = false) => readOwnership(store, ref, { ...query, historical }, current)
const requireRefusal = (read: ReturnType<typeof published>, reason: string) => {
  ok(read.kind === "hold", JSON.stringify(read))
  equal(read.reason, reason, JSON.stringify(read))
}
const requireReady = (read: ReturnType<typeof published>, ref: ReturnType<typeof asHash>, historical = false) => {
  ok(read.kind === "ready", JSON.stringify(read))
  equal(read.manifest, ref)
  equal(read.historical, historical)
}

function attachment(ref: ReturnType<typeof asHash>) {
  const node: GroundedFact = {
    kind: "advisory", id: asNodeKey(String(id({ ownership: ref }))), tier: "T2", scope, ownership: ref,
    claimNorm: ownershipClaim(scope), predicateSlot: "ownership", grounding: { entries: [] },
    freshness: "FRESH", claims: [], authoring: "ADVISORY",
  }
  return ownershipAttachmentRefusal(node, store, current)
}

async function withEditedSource<T>(run: () => T | Promise<T>): Promise<T> {
  try {
    await Bun.write(source, target)
    return await run()
  } finally {
    await Bun.write(source, original)
  }
}

if (which === "M0") {
  const rebuilt = rebuild()
  const publishedPlan = planOwnershipUpdate(store, manifest, scope, observe)
  ok(publishedPlan.kind === "ownership-update-plan", JSON.stringify(publishedPlan))
  deepStrictEqual(publishedPlan.affected, [])
  deepStrictEqual(rebuilt, { kind: "candidate", manifest: f1Manifest, affected: [], calls: [] })
  deepStrictEqual(recipeCalls, [])
  deepStrictEqual(evaluationInputs, [])
  requireReady(published(), manifest)
  output({ manifest, privatePredecessor: f1Manifest, affected: [], recipeCalls, evaluationInputs, identicalArtifacts: before.length })
}

if (which === "M1") await withEditedSource(async () => {
  deepStrictEqual(observe(sourceKey), { kind: "present", version: frozenM1.target_source_version })
  const plan = planOwnershipUpdate(store, manifest, scope, observe)
  ok(plan.kind === "ownership-update-plan", JSON.stringify(plan))
  deepStrictEqual(plan.changes.map((change) => [change.artifact, change.input]), [[mutatedKey, sourceKey]])
  deepStrictEqual(plan.affected, oracle.closure.affected)
  deepStrictEqual(plan.unaffected, oracle.closure.unaffected)
  const rebuilt = rebuild()
  ok(rebuilt.kind === "candidate", JSON.stringify(rebuilt))
  deepStrictEqual(rebuilt.affected, oracle.closure.affected)
  deepStrictEqual(rebuilt.calls, frozenM1.calls)
  deepStrictEqual(recipeCalls, rebuilt.calls)
  deepStrictEqual(evaluationInputs, [frozenM1.target_inputs_id])
  ok(rebuilt.manifest !== f1Manifest && rebuilt.manifest !== manifest)
  const after = details(rebuilt.manifest)
  deepStrictEqual(after.map((row) => row.result), before.map((row) => row.result))
  deepStrictEqual(after.filter((row, i) => row.artifact !== privateBefore[i]?.artifact).map((row) => row.key), [mutatedKey])
  const privateEntry = after.find((row) => row.key === mutatedKey)
  ok(privateEntry && privateEntry.receipt !== privateBefore.find((row) => row.key === mutatedKey)?.receipt)
  requireReady(privateRead(rebuilt.manifest), rebuilt.manifest)
  requireRefusal(published(), frozenM1.public_refusal)
  await Bun.write(successorPath, JSON.stringify({ manifest: rebuilt.manifest, oracle: sha(oracleBytes), candidate: baseline.candidate, receipt: privateEntry.receipt }))
  output({ publishedManifest: manifest, privatePredecessor: f1Manifest, privateManifest: rebuilt.manifest, affected: rebuilt.affected, recipeCalls, evaluationInputs, directReceipt: privateEntry.receipt, sameResults: after.length, sameArtifacts: after.length - 1 })
})

if (which === "M2") {
  const newPath = join(root, expectedNew)
  ok(!existsSync(newPath))
  const originalMembers = listMembers(memberDir)
  renameSync(source, newPath)
  try {
    deepStrictEqual(observe(sourceKey), { kind: "absent" })
    equal(observe("file:" + expectedNew).kind, "present")
    const changedMembers = listMembers(memberDir)
    deepStrictEqual(originalMembers.filter((item) => !changedMembers.includes(item)), [sourcePath])
    deepStrictEqual(changedMembers.filter((item) => !originalMembers.includes(item)), [expectedNew])
    const plan = planOwnershipUpdate(store, manifest, scope, observe)
    ok(plan.kind === "ownership-update-plan", JSON.stringify(plan))
    deepStrictEqual(plan.changes.map((change) => change.input).sort(), oracle.expected.M2.changed_inputs)
    deepStrictEqual(plan.affected, oracle.closure.affected)
    const rebuilt = rebuild()
    deepStrictEqual(rebuilt, { kind: "hold", reason: oracle.expected.M2.refusal, evidence: [mutatedKey, sourceKey] })
    requireRefusal(published(), oracle.expected.M2.refusal)
    requireReady(privateRead(manifest, true), manifest, true)
    deepStrictEqual(recipeCalls, [])
    deepStrictEqual(evaluationInputs, [])
    output({ refusal: rebuilt, affected: plan.affected, removed: sourcePath, added: expectedNew, recipeCalls, evaluationInputs })
  } finally {
    renameSync(newPath, source)
  }
}

if (which === "M3") {
  const saved = await Bun.file(successorPath).json()
  equal(saved.oracle, sha(oracleBytes))
  equal(saved.candidate, baseline.candidate)
  const successor = asHash(saved.manifest)
  ok(successor !== manifest)
  equal(details(successor).find((row) => row.key === mutatedKey)?.receipt, saved.receipt)
  const blocked = await withEditedSource(async () => {
    const [currentRead, resumedRead] = await Promise.all([
      Promise.resolve().then(() => published()),
      Promise.resolve().then(() => privateRead(successor)),
    ])
    requireRefusal(currentRead, frozenM1.public_refusal)
    requireReady(resumedRead, successor)
    requireReady(privateRead(manifest, true), manifest, true)
    const stale = attachment(manifest)
    ok(stale?.startsWith(oracle.expected.M3.stale_attachment_reason_prefix), stale)
    equal(attachment(successor), undefined)
    return stale
  })
  equal(sha(await Bun.file(source).bytes()), oracle.mutation.source_sha256)
  requireReady(published(), manifest)
  equal(attachment(manifest), undefined)
  deepStrictEqual(recipeCalls, [])
  deepStrictEqual(evaluationInputs, [])
  output({ manifest, reopenedPrivateManifest: successor, staleAttachmentRefusal: blocked, newRecipeCalls: 0, activeManifestRestored: manifest })
}
