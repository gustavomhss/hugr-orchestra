import assert from "node:assert/strict"
import { existsSync, readFileSync, realpathSync } from "node:fs"
import { basename, dirname, isAbsolute, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { createCorpus, digest, fingerprints, storeFiles } from "./corpus"
import { createEvidence } from "./evidence"
import { connection, explore, prepare, readAndReturn, reread } from "./journey"
import { launch } from "./launch"
import { observeManagedNode } from "./runtime"
import { readInstalledReceipt, type InstalledReceipt } from "../atlas-platform-delivery/install.receipt"
import { chromium, expect, type Browser, type Page } from "./playwright"

assert.equal(process.env.CI, "true", "Atlas delivery runs only in GitHub Actions")
const installationFile = required("ATLAS_DELIVERY_INSTALL_RECEIPT")
const suppliedProfile = required("ATLAS_DELIVERY_PROFILE")
const profile = join(realpathSync(dirname(suppliedProfile)), basename(suppliedProfile))
const evidence = createEvidence(required("ATLAS_DELIVERY_EVIDENCE"))
const source = process.env.ATLAS_DELIVERY_SOURCE
assert.equal(source, process.env.GITHUB_SHA)
assert.ok(source && /^[0-9a-f]{40}$/.test(source))
const checkout = resolve(import.meta.dirname, "../../../..")
const directory = join(dirname(profile), `real-project-${basename(profile)}`, "packages", "contracts")
let installation: InstalledReceipt | undefined
const state: {
  generation: number; completed: boolean; step: string; failure?: string;
  browser?: Browser; page?: Page; app?: Awaited<ReturnType<typeof launch>>;
  projectDirectory?: string; observations: Record<string, unknown>; cleanupFailures: string[];
} = { generation: 0, completed: false, step: "node-driver-runtime", observations: {}, cleanupFailures: [] }

async function close() {
  if (!state.app) return
  const app = state.app
  const page = state.page
  state.app = undefined
  return app.close(async () => {
    assert.ok(page && !page.isClosed(), "A live packaged renderer must request normal window close")
    return page.evaluate(() => {
      const api = (window as unknown as { api: { runDesktopMenuAction(action: "window.close"): Promise<void> } }).api
      return api.runDesktopMenuAction("window.close")
    })
  })
}

async function attach() {
  assert.ok(state.app && installation)
  state.browser = await chromium.connectOverCDP(state.app.cdpURL, { timeout: 60_000 })
  const contexts = state.browser.contexts()
  const discovery = () => {
    const pages = contexts.flatMap((context, contextIndex) => context.pages().map((page, pageIndex) => ({
      contextIndex, pageIndex, closed: page.isClosed(), ...rendererIdentity(page.url()),
    })))
    return { contextCount: contexts.length, mainRendererCount: pages.filter((page) => page.mainRenderer).length, pages }
  }
  const targets = await fetch(`${state.app.cdpURL}/json/list`, { redirect: "error", signal: AbortSignal.timeout(2_000) })
    .then(async (response) => {
      const entries = response.ok ? await response.json() as { id: string; type: string; url: string }[] : []
      return { status: response.status, targets: entries.map((target) => ({
        id: target.id, type: target.type, ...rendererIdentity(target.url),
      })) }
    }).catch((error: unknown) => ({ error: error instanceof Error ? error.name : "unknown" }))
  evidence.json(`${state.generation}-renderer-selection-start.json`, { generation: state.generation, ...discovery(), targets,
    scope: "Pre-selection identities; noncanonical URL query values, fragments, userinfo, titles and WebSocket endpoints are omitted" })
  assert.equal(contexts.length, 1, "Use the real persistent Electron context, without creating a browser context")
  const context = contexts[0]!
  const owned = () => context.pages().filter((page) => rendererIdentity(page.url()).mainRenderer)
  try {
    await expect.poll(() => owned().length, { timeout: 120_000, message: "exact packaged main renderer" }).toBe(1)
  } finally {
    evidence.json(`${state.generation}-renderer-selection-end.json`, { generation: state.generation, ...discovery() })
  }
  const page = owned()[0]!
  state.page = page
  page.setDefaultTimeout(30_000)
  page.setDefaultNavigationTimeout(120_000)
  const backend = await connection(page, evidence)
  evidence.observe(page, state.generation, new URL(backend.url).origin)
  evidence.json(`${state.generation}-runtime-binding.json`, { source, executable: state.app.executable, mainPID: state.app.mainPID,
    cellId: installation.cellId, target: installation.target, deliveredPackage: installation.package,
    installedPayload: state.app.payload,
    profile, userData: state.app.userData, rendererURL: page.url(), backendOrigin: new URL(backend.url).origin,
    healthChecked: backend.healthChecked, authenticated: Boolean(backend.username && backend.password),
    context: "existing persistent packaged Electron context", automation: "loopback renderer CDP; security fuses unchanged",
    requestObservationStart: "after CDP attachment and awaitInitialization; earlier startup requests are not observed",
    suppliedProject: state.generation === 1 ? state.projectDirectory : null, storageInjection: false,
    protocolRegistration: "Not inferred from a renderer attachment; native integration observations belong to the launch receipt" })
  return { page, backend }
}

try {
  const entry = fileURLToPath(import.meta.url)
  const bytes = readFileSync(entry)
  const driver = { file: basename(entry), bytes: bytes.length, sha256: digest(bytes), kind: "original-node-journey-driver" }
  const runtime = { release: process.release.name, node: process.versions.node, bun: process.versions.bun ?? null,
    platform: process.platform, arch: process.arch, executable: process.execPath, pid: process.pid, entry, driver }
  evidence.json("driver-runtime.json", runtime)
  assert.equal(runtime.release, "node")
  assert.equal(runtime.bun, null, "Playwright must run in Node, independently of the Bun build process")
  assert.match(runtime.node, /^24\.15\./)
  assert.equal(resolve(process.argv[1]!), entry, "The recorded driver must be the actual Node entry point")
  assert.equal(driver.file, `run-${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}.node.mjs`)
  assert.deepEqual(readFileSync(join(evidence.directory, driver.file)), bytes, "Retain exact driver bytes before execution")
  evidence.artifacts.push(driver)
  state.observations.driver = runtime
  state.step = "verify-native-installation-receipt"
  installation = await readInstalledReceipt(installationFile)
  const originalInstallation = evidence.write("installed-receipt-original.json", readFileSync(installationFile), "original-native-installation-receipt")
  assert.equal(process.platform, installation.target.platform)
  assert.equal(process.arch, installation.target.arch)
  assert.equal(installation.candidate.source, source)
  state.observations.installation = { receipt: originalInstallation, cellId: installation.cellId,
    candidate: installation.candidate, target: installation.target, package: installation.package,
    nativeInstallation: installation.installation, trust: installation.trust }
  state.step = "create-complete-real-package"
  const corpus = createCorpus(checkout, directory, evidence.directory)
  state.projectDirectory = corpus.directory
  evidence.json("corpus.json", corpus)
  const consumedBefore = [...fingerprints(corpus.directory, corpus.inputs.map((entry) => entry.path)),
    { path: corpus.package.externalConfiguration.relativePath, bytes: corpus.package.externalConfiguration.bytes,
      sha256: corpus.package.externalConfiguration.sha256 }]
  state.observations.corpus = { directory: corpus.directory, projectId: corpus.projectId, package: corpus.package, consumedBefore }

  state.generation = 1
  state.step = "launch-installed-native-candidate"
  state.app = await launch({ installation, profile, evidence: evidence.directory, directory: corpus.directory, generation: 1 })
  const firstPID = state.app.mainPID
  const first = await attach()
  state.step = "ui-prepare-index-and-native-knowledge-admission"
  const binding = await prepare(first.page, first.backend, corpus, evidence)
  const acquiredRuntime = await observeManagedNode(profile, evidence, 1)
  state.observations.managedNode = acquiredRuntime
  state.observations.identities = { projectId: corpus.projectId, codeRevision: corpus.revision,
    manifestId: binding.snapshot.readManifest.manifestId, factKey: binding.fact.key, factHash: binding.fact.hash,
    indexArtifact: binding.indexArtifact }
  state.step = "ui-map-list-fact-source-and-focus-return"
  await explore(first.page, corpus, evidence, binding)
  await readAndReturn(first.page, first.backend, corpus, evidence, binding, 1)
  assert.deepEqual(evidence.pageErrors, [], "No renderer exception is accepted in the operational journey")
  state.step = "normal-close-and-observed-process-termination"
  state.observations.firstTermination = await close()
  const durable = storeFiles(corpus.directory)
  evidence.json("1-store-after-normal-close.json", durable)
  await state.browser?.close()
  state.browser = undefined
  state.page = undefined

  state.generation = 2
  state.step = "reopen-same-candidate-and-profile-without-project-argument"
  state.app = await launch({ installation, profile, evidence: evidence.directory, generation: 2 })
  assert.notEqual(state.app.mainPID, firstPID)
  const secondPID = state.app.mainPID
  const second = await attach()
  state.step = "restored-project-catalog-fact-source-and-return"
  await reread(second.page, second.backend, corpus, evidence, binding)
  const reopenedRuntime = await observeManagedNode(profile, evidence, 2)
  assert.equal(reopenedRuntime.sha256, acquiredRuntime.sha256)
  assert.equal(reopenedRuntime.originalReceipt.sha256, acquiredRuntime.originalReceipt.sha256)
  state.observations.reopenedManagedNode = reopenedRuntime
  assert.deepEqual(evidence.pageErrors, [])
  assert.deepEqual(evidence.requests.filter((request) => request.generation === 2 && ["POST", "PUT", "PATCH", "DELETE"].includes(request.method)), [],
    "No Atlas mutation is accepted after the reopened renderer observer attaches")
  state.step = "second-normal-close-and-store-integrity"
  state.observations.secondTermination = await close()
  const durableAfter = storeFiles(corpus.directory)
  assert.deepEqual(durableAfter, durable, "Opening, reading and returning must preserve the existing Atlas store bytes")
  assert.deepEqual(fingerprints(corpus.directory, corpus.inputs.map((entry) => entry.path)), consumedBefore.slice(0, -1))
  assert.equal(digest(readFileSync(corpus.package.externalConfiguration.destination)), corpus.package.externalConfiguration.sha256)
  assert.ok(existsSync(join(profile, "data/orchestra/atlas-delivery.sqlite")))
  evidence.json("2-store-after-reopen-and-close.json", durableAfter)
  state.observations.persistence = { sameCandidate: true, sameProfile: true, originalMainPID: firstPID, newMainPID: secondPID,
    sameProject: true, sameManifestAndCatalog: true, sameFactAndSource: true, sameAtlasStoreBytes: true,
    sourceInputsUnchanged: true, observedAtlasMutationsAfterAttach: 0, harnessMutatingCallsOnReopen: [],
    requestObservationScope: "after CDP attachment and awaitInitialization; this is not a complete startup request trace" }
  state.completed = true
  state.step = "completed"
} catch (error) {
  state.failure = evidence.redact(error instanceof Error ? error.stack ?? error.message : String(error))
  if (state.page && !state.page.isClosed()) {
    await evidence.capture(state.page, "failure-original-state", state.generation).catch((cause: unknown) => {
      state.cleanupFailures.push(`failure capture: ${evidence.redact(String(cause))}`)
    })
  }
} finally {
  await close().catch((error: unknown) => state.cleanupFailures.push(evidence.redact(String(error))))
  await state.browser?.close().catch((error: unknown) => state.cleanupFailures.push(evidence.redact(String(error))))
  const completed = state.completed && state.cleanupFailures.length === 0
  evidence.json("journey.json", {
    schemaVersion: 1, kind: "atlas-installed-native-real-project-delivery", completed, step: state.step,
    cellId: installation?.cellId ?? null, target: installation?.target ?? null,
    source, githubRun: process.env.GITHUB_RUN_ID ?? null, workflowAttempt: Number(process.env.GITHUB_RUN_ATTEMPT ?? 1),
    automaticRetries: 0, browserBackend: "packaged Electron with its own embedded backend", syntheticResponses: false,
    independentReview: "PENDING", observations: state.observations, actions: evidence.actions,
    requests: evidence.requests, pageErrors: evidence.pageErrors, failure: state.failure ?? null,
    cleanupFailures: state.cleanupFailures, artifacts: [...evidence.artifacts],
    limits: ["This receipt covers only its named native platform and installed format; other cells require their own original journey and review",
      "Successful functionality does not establish signature, notarization, reputation or first-download trust; those results remain in the separate trust receipt",
      "The complete @atlas/contracts package is the real project; the full Orchestra monorepo is not indexed",
      "Opening is through the shipped deep-link path; the OS file picker is not exercised",
      "The supplied advisory knowledge is admitted by real APIs; no model inference or independent human ratification is claimed",
      "One graceful close/reopen is covered; crash, power-loss and unattended updates are not covered",
      "Screenshots and HTTP bodies are original observations; no general trace/HAR is retained because those include backend credentials"],
  })
  console.log(JSON.stringify({ kind: "atlas-delivery-journey", completed, step: state.step,
    evidence: evidence.directory, automaticRetries: 0, failure: state.failure ? "see journey.json" : null }))
  if (!completed) process.exitCode = 1
}

function required(name: string) {
  const value = process.env[name]
  assert.ok(value && isAbsolute(value), `${name} must be an absolute path`)
  return value
}

function rendererIdentity(value: string) {
  const url = URL.parse(value)
  // windows.ts loads ?splash in the same main document on Linux startup; the memory router preserves it.
  const mainRenderer = value === "oc://renderer/index.html" || value === "oc://renderer/index.html?splash"
  return { mainRenderer, url: mainRenderer ? value : null, urlSha256: digest(value), protocol: url?.protocol ?? null,
    host: url?.host ?? null, pathname: url?.protocol === "oc:" && url.host === "renderer" ? url.pathname : null,
    query: url?.search === "" ? "none" : url?.search === "?splash" ? "splash" : "redacted",
    hasFragment: Boolean(url?.hash), hasUserInfo: Boolean(url?.username || url?.password) }
}
