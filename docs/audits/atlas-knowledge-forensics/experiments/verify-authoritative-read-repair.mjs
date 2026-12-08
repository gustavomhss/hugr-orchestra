import { createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"

const [candidateArg, restoredArg, workArg, receiptArg] = process.argv.slice(2)
const candidate = resolve(candidateArg)
const restored = resolve(restoredArg)
const work = resolve(workArg)
const receipt = resolve(receiptArg)
const expectedCandidate = "cc72a3dc6096aa8036e8e1d62deae53c5a6b0b30"
const expectedStaging = "886718d6d90f5a583dbab10d9785bed0b18b62763596e12810a8715c9bccc314"
const assert = (value, code) => {
  if (!value) throw new Error(code)
}
const sha256 = (value) => createHash("sha256").update(value).digest("hex")
const json = (path) => JSON.parse(readFileSync(path, "utf8"))
const git = (root, ...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim()
const load = async (path) =>
  import(pathToFileURL(join(candidate, "modules/atlas/packages/adapter-io/dist/src", path)).href)

let stage = "pin"
try {
  assert(git(candidate, "rev-parse", "HEAD") === expectedCandidate, "candidate-pin")
  const original = join(restored, "atlas", "staging.json")
  const originalBytes = readFileSync(original)
  assert(sha256(originalBytes) === expectedStaging, "historical-staging-hash")
  const raw = json(original)
  const claimOccurrences = raw.current.reduce((total, [, row]) => total + row.claims.length, 0)
  assert(raw.current.length === 91 && claimOccurrences === 272, "historical-population")

  stage = "historical-reader"
  const { readStoreFiles, pendingFacts, readReasoning } = await load("surface/read-store.js")
  const { createReadSources } = await load("surface/read-source.js")
  const { readSidecarSet } = await load("sidecar.js")
  const { createDiskStore } = await load("store.js")
  const { withDrift } = await load("surface/read-git.js")
  const historicalRoot = join(work, "historical-reader")
  mkdirSync(historicalRoot, { recursive: true })
  cpSync(join(restored, "atlas"), join(historicalRoot, ".atlas"), { recursive: true })
  const historicalSources = createReadSources(historicalRoot)
  const historicalFiles = readStoreFiles(historicalRoot, historicalSources)
  const historical = pendingFacts(historicalFiles)
  const expected = new Map(raw.current)
  const exactFirst = historical.candidates.filter((row) => row.fact.claim === expected.get(row.fact.key)?.claims[0]).length
  const secondaryHidden = raw.current.reduce((total, [, row]) => total + Math.max(0, row.claims.length - 1), 0)
  const historicalCasArtifacts = historicalSources.artifacts().filter((artifact) => artifact.path.startsWith(".atlas/cas/"))
  const historicalInvalidCas = historicalCasArtifacts.filter((artifact) => artifact.state !== "available")
  assert(historical.facts.length === 0, "historical-promoted-count")
  assert(historical.candidates.length === 91 && exactFirst === 91, "historical-candidate-readback")
  assert(historicalInvalidCas.length === 0, "historical-cas-address-invalid")
  assert(sha256(readFileSync(original)) === sha256(originalBytes), "historical-mutated")

  stage = "mirror-control"
  const numbered = readSidecarSet(join(historicalRoot, ".atlas"), "staging")
  const max = Math.max(raw.gen ?? 0, 1)
  const mirrorRoot = join(work, "mirror-control")
  const mirrorAtlas = join(mirrorRoot, ".atlas")
  mkdirSync(mirrorAtlas, { recursive: true })
  writeFileSync(join(mirrorAtlas, `staging.${max}.json`), originalBytes)
  writeFileSync(join(mirrorAtlas, "staging.json"), JSON.stringify({ ...raw, current: raw.current.slice(0, 1), gen: Math.max(0, max - 1) }))
  const mirrorNative = readSidecarSet(mirrorAtlas, "staging")
  const mirrorSurface = readStoreFiles(mirrorRoot)
  assert(numbered.projection?.current.size === 91, "historical-numbered-read")
  assert(mirrorNative.projection?.current.size === 91 && mirrorSurface.staging.current.length === 1, "mirror-control")

  stage = "revision-binding"
  const revisionRoot = join(work, "revision-binding")
  const atlas = join(revisionRoot, ".atlas")
  mkdirSync(atlas, { recursive: true })
  const disk = createDiskStore(join(atlas, "cas"))
  const factA = { kind: "audit-A", payload: "promoted A", freshness: "FRESH" }
  const factB = { kind: "audit-B", payload: "staged B", freshness: "FRESH" }
  const hashA = disk.put(factA)
  const hashB = disk.put(factB)
  const answerA = disk.put({ payload: "reason A" })
  const answerB = disk.put({ payload: "reason B" })
  assert(hashA && hashB && answerA && answerB && hashA !== hashB && answerA !== answerB, "synthetic-identities")
  const baseRow = {
    contentHash: hashA,
    claims: ["claim A"],
    primaryAnchor: "src/a.ts",
    family: "audit",
    tier: "T1",
    scope: "src",
  }
  const successor = { ...baseRow, contentHash: hashB, claims: ["claim B"], answerRef: answerB }
  const wire = (row, generation) => ({ gen: generation, current: [["audit-node", row]], cas: [row.contentHash, row.answerRef].filter(Boolean) })
  writeFileSync(join(atlas, "projection.json"), JSON.stringify(wire(baseRow, 1)))
  writeFileSync(join(atlas, "staging.json"), JSON.stringify(wire(successor, 2)))
  const conflictingFiles = readStoreFiles(revisionRoot)
  const conflicting = pendingFacts(conflictingFiles)
  const promoted = conflicting.facts[0]?.fact
  const stagedReason = readReasoning(conflictingFiles, answerB.slice(0, 12))
  assert(promoted?.claim === "claim A" && promoted.hash === hashA && promoted.why === null, "successor-reason-laundered")
  assert(stagedReason.state === "ok" && JSON.parse(stagedReason.text).payload === "reason B", "staged-reason-unreadable")
  assert(conflicting.candidates.length === 0, "same-key-successor-shape-changed")
  writeFileSync(join(atlas, "staging.json"), JSON.stringify(wire({ ...baseRow, answerRef: answerA }, 2)))
  const exact = pendingFacts(readStoreFiles(revisionRoot)).facts[0]?.fact
  assert(exact?.why === answerA.slice(0, 12), "exact-revision-answer-not-bound")

  stage = "cas-integrity"
  const casPath = join(atlas, "cas", hashA.slice(0, 2), hashA)
  writeFileSync(casPath, JSON.stringify({ ...factA, kind: "tampered-kind", payload: "different identity" }))
  assert(disk.get(hashA) === undefined, "native-cas-accepted-tamper")
  writeFileSync(join(atlas, "projection.json"), JSON.stringify(wire(baseRow, 3)))
  writeFileSync(join(atlas, "staging.json"), JSON.stringify({ current: [], cas: [], gen: 3 }))
  const tamperSources = createReadSources(revisionRoot)
  const tampered = pendingFacts(readStoreFiles(revisionRoot, tamperSources)).facts[0]?.fact
  const casRel = `.atlas/cas/${hashA.slice(0, 2)}/${hashA}`
  const casArtifact = tamperSources.artifacts().find((artifact) => artifact.path === casRel)
  assert(
    tampered?.hash === hashA && tampered.claim === "claim A" && tampered.kind === null &&
      tampered.storedFreshness === null && tampered.anchor === null,
    "inspection-derived-from-tampered-cas",
  )
  assert(casArtifact?.state === "invalid", "tampered-cas-artifact-not-invalid")
  writeFileSync(casPath, JSON.stringify(factA))
  assert(disk.get(hashA)?.kind === "audit-A", "cas-positive-control-not-restored")

  stage = "freshness"
  const driftRoot = join(work, "drift")
  mkdirSync(driftRoot, { recursive: true })
  git(driftRoot, "init", "-q")
  git(driftRoot, "config", "user.name", "Atlas Audit")
  git(driftRoot, "config", "user.email", "audit@example.invalid")
  const names = ["unchanged.ts", "dirty.ts", "edited.ts", "deleted.ts", "renamed.ts"]
  for (const name of names) writeFileSync(join(driftRoot, name), "export const value = 1\n")
  git(driftRoot, "add", ".")
  git(driftRoot, "commit", "-qm", "baseline")
  const baseRevision = git(driftRoot, "rev-parse", "HEAD")
  writeFileSync(join(driftRoot, "edited.ts"), "export const value = 2\n")
  git(driftRoot, "rm", "-q", "deleted.ts")
  git(driftRoot, "mv", "renamed.ts", "new-name.ts")
  git(driftRoot, "add", "-A")
  git(driftRoot, "commit", "-qm", "source changes")
  writeFileSync(join(driftRoot, "dirty.ts"), "export const value = 3\n")
  const factTemplate = { ...promoted, why: null, storedFreshness: "FRESH" }
  const inputs = names.map((file) => ({ rev: baseRevision, fact: { ...factTemplate, file } }))
  inputs.push({ rev: "a".repeat(40), fact: { ...factTemplate, file: "unchanged.ts" } })
  const drift = withDrift(driftRoot, inputs).map((fact, index) => ({
    case: index === 5 ? "unknown-revision" : fact.file,
    driftReported: fact.drift !== undefined,
    reason: fact.drift?.stat ?? null,
  }))
  assert(drift.map((entry) => entry.driftReported).join(",") === "false,true,true,true,true,true", "freshness-cases")
  assert(drift[1].reason?.includes("working tree differs from HEAD"), "dirty-reason")
  assert(drift[3].reason?.includes("source absent at HEAD") && drift[4].reason?.includes("source absent at HEAD"), "missing-reason")
  assert(drift[5].reason === "source revision unavailable", "revision-reason")

  const noGitRoot = join(work, "no-git")
  mkdirSync(noGitRoot, { recursive: true })
  const noGit = withDrift(noGitRoot, [
    { rev: baseRevision, fact: { ...factTemplate, file: "src/fresh.ts", storedFreshness: "FRESH" } },
    { rev: baseRevision, fact: { ...factTemplate, file: "src/unknown.ts", storedFreshness: null } },
  ])
  assert(noGit[0].drift?.stat === "repository HEAD unavailable", "no-git-freshness")
  assert(noGit[1].drift === undefined, "no-git-unknown-invented")

  const result = {
    status: "PASS_NATIVE_AUTHORITATIVE_READ_REPAIR_ON_RECOVERED_STAGING",
    candidate: expectedCandidate,
    historical: {
      stagingSha256: expectedStaging,
      nodes: raw.current.length,
      claimOccurrences,
      inspectionCandidateRows: historical.candidates.length,
      exactFirstClaims: exactFirst,
      secondaryClaimOccurrencesStillNotIndividuallyReturned: secondaryHidden,
      casArtifactsRead: historicalCasArtifacts.length,
      invalidCasArtifacts: historicalInvalidCas.length,
      originalUnchanged: sha256(readFileSync(original)) === sha256(originalBytes),
    },
    revisionBinding: {
      promotedClaim: promoted.claim,
      promotedHash: promoted.hash,
      successorReasonNotAttached: promoted.why === null,
      stagedReasonStillInspectable: stagedReason.state === "ok",
      exactRevisionReasonAttached: exact?.why === answerA.slice(0, 12),
      sameKeySuccessorRowsReturned: conflicting.candidates.length,
    },
    casIntegrity: {
      nativeTamperRejected: true,
      carrierPreserved: tampered?.hash === hashA,
      casDerivedFieldsSuppressed: tampered?.kind === null && tampered?.storedFreshness === null && tampered?.anchor === null,
      artifactState: casArtifact?.state,
      positiveControlRestored: true,
    },
    freshness: drift,
    unavailableRepository: {
      storedFreshOverridden: noGit[0].drift?.stat === "repository HEAD unavailable",
      unknownRemainsUnknown: noGit[1].drift === undefined,
    },
    mirrorControl: { authoritativeRows: mirrorNative.projection.current.size, mirrorRows: mirrorSurface.staging.current.length },
    remainingOpen: {
      secondaryClaimOccurrences: secondaryHidden,
      sameKeySuccessorIndividuallyVisible: conflicting.candidates.length > 0,
      compatibilityMirrorAuthoritative: false,
    },
    syntheticControls: true,
    productionChanged: false,
    modelCalls: 0,
    promoted: false,
    activated: false,
  }
  mkdirSync(resolve(receipt, ".."), { recursive: true })
  writeFileSync(receipt, JSON.stringify(result, null, 2) + "\n", { flag: "wx" })
  console.log("ATLAS_AUTHORITATIVE_READ_REPAIR=" + JSON.stringify(result))
} catch (error) {
  console.error(`ATLAS_AUTHORITATIVE_READ_REPAIR=FAIL stage=${stage} errorType=${error?.name} message=${error?.message}`)
  process.exitCode = 1
}
