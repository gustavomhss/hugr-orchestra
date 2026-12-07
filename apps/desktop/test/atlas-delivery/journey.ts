import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { basename, join } from "node:path"
import { Schema } from "effect"
import { AtlasDraftResult, AtlasEmitResult, AtlasIndexResult, AtlasInstall, AtlasSnapshotResult } from "../../../../packages/schema/src/atlas-screen"
import { actor, anchor, claim, commitDeclaration, consumer, digest, fingerprints, scope, type Corpus } from "./corpus"
import { expect, type Page, type Response } from "./playwright"
import type { Evidence } from "./evidence"

export type Connection = { url: string; username: string | null; password: string | null; healthChecked: boolean }
const acknowledgement = "atlas-delivery-controlled-import-acknowledgement"

export async function connection(page: Page, evidence: Evidence) {
  const value = await page.evaluate(async () => {
    const api = (window as unknown as { api: { awaitInitialization(): Promise<Connection> } }).api
    return api.awaitInitialization()
  })
  assert.equal(value.healthChecked, true, "The actual main process must have observed its backend healthy")
  const url = new URL(value.url)
  assert.equal(url.protocol, "http:")
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname), "Use only this isolated application's loopback backend")
  assert.equal(url.username + url.password, "")
  for (const secret of [value.password, value.username && value.password ? Buffer.from(`${value.username}:${value.password}`).toString("base64") : null])
    if (secret) evidence.secrets.add(secret)
  return value
}

export async function prepare(page: Page, backend: Connection, corpus: Corpus, evidence: Evidence) {
  const generation = 1
  const navigation = {
    splashRemoved: false, extensionsExpandedBefore: null as string | null,
    extensionsClickCompleted: false, extensionsExpandedAfter: null as string | null,
    atlasVisible: false, snapshotWaitRegisteredAt: null as string | null,
    atlasClickCompletedAt: null as string | null, atlasCurrent: null as string | null,
    preparationDestination: "code-map", codeMapMenuToggleCompleted: false, codeMapVisible: false,
    codeMapClickCompletedAt: null as string | null, codeMapCurrent: null as string | null, setupVisible: false,
  }
  evidence.actions.push({ generation, name: "open-atlas-navigation", observation: navigation })
  await expect(page.locator('.orchestra-profile small')).toHaveAttribute("title", corpus.directory)
  await expect(page.locator('.comet-splash')).toHaveCount(0)
  navigation.splashRemoved = true
  await evidence.capture(page, "opened-real-project", generation)
  const extensions = page.getByRole("button", { name: "Extensions", exact: true })
  await expect(extensions).toBeVisible()
  navigation.extensionsExpandedBefore = await extensions.getAttribute("aria-expanded")
  assert.ok(["false", "true"].includes(navigation.extensionsExpandedBefore ?? ""))
  if (navigation.extensionsExpandedBefore === "false") {
    await extensions.click()
    navigation.extensionsClickCompleted = true
  }
  await expect(extensions).toHaveAttribute("aria-expanded", "true")
  navigation.extensionsExpandedAfter = await extensions.getAttribute("aria-expanded")
  const atlas = page.locator('#orchestra-advanced-navigation').getByRole("button", { name: "Atlas", exact: true })
  await expect(atlas).toBeVisible()
  navigation.atlasVisible = true
  const initialSnapshotReading = page.waitForResponse((response) => matches(response, backend, corpus, "/api/atlas/snapshot"))
  navigation.snapshotWaitRegisteredAt = new Date().toISOString()
  const [emptyReading] = await Promise.all([
    initialSnapshotReading,
    (async () => {
      await atlas.click()
      navigation.atlasClickCompletedAt = new Date().toISOString()
      await expect(atlas).toHaveAttribute("aria-current", "page")
      navigation.atlasCurrent = await atlas.getAttribute("aria-current")
    })(),
  ])
  const empty = envelope(await evidence.response(emptyReading, "empty-snapshot", generation), corpus)
  assert.deepEqual(empty, { state: "empty" })
  const destinations = page.locator('[data-atlas-v2="navigation"]')
  await expect(destinations).toBeVisible()
  const mapLink = destinations.locator('a[data-atlas-destination="code-map"]')
  if (!(await mapLink.isVisible())) {
    await destinations.locator('[data-atlas-nav-toggle]').click()
    navigation.codeMapMenuToggleCompleted = true
  }
  await expect(mapLink).toBeVisible()
  navigation.codeMapVisible = true
  await mapLink.click()
  navigation.codeMapClickCompletedAt = new Date().toISOString()
  await expect(mapLink).toHaveAttribute("aria-current", "page")
  navigation.codeMapCurrent = await mapLink.getAttribute("aria-current")
  const setup = page.locator('[data-atlas-v2="setup-workspace"]')
  await expect(setup).toBeVisible()
  navigation.setupVisible = true
  assert.equal(existsSync(join(corpus.directory, ".atlas")), false)
  await evidence.capture(page, "before-setup", generation)
  // Install, index and the final snapshot are registered before the one UI action.
  const installed = page.waitForResponse((response) => matches(response, backend, corpus, "/api/atlas/install", "POST"), { timeout: 600_000 })
  const indexed = page.waitForResponse((response) => matches(response, backend, corpus, "/api/atlas/index", "POST"), { timeout: 600_000 })
  const refreshed = page.waitForResponse((response) => matches(response, backend, corpus, "/api/atlas/snapshot"), { timeout: 600_000 })
  const [installResponse, indexResponse, snapshotResponse] = await Promise.all([
    installed, indexed, refreshed, setup.getByRole("button", { name: "Set up Atlas", exact: true }).click(),
  ])
  const install = Schema.decodeUnknownSync(AtlasInstall)(envelope(await evidence.response(installResponse, "ui-install", generation), corpus))
  const index = Schema.decodeUnknownSync(AtlasIndexResult)(envelope(await evidence.response(indexResponse, "ui-index", generation), corpus))
  assert.equal(install.installed, true)
  assert.equal(install.actor, actor)
  assert.equal(install.refusal, null)
  assert.equal(index.state, "ok")
  if (index.state !== "ok") throw new Error("The UI did not obtain an index result")
  assert.equal(index.ran, true)
  assert.equal(index.exitCode, 0)
  assert.equal(index.tool, "scip-typescript")
  assert.ok(index.documents !== null && index.documents > 0)
  const snapshot = nativeSnapshot(await evidence.response(snapshotResponse, "indexed-snapshot", generation), corpus)
  await expect(page.locator('.atw-workspace[data-atlas-experience="2"]')).toHaveAttribute("data-manifest-id", snapshot.readManifest.manifestId)
  const artifact = fingerprints(corpus.directory, [".atlas/index.scip"])[0]!
  assert.ok(artifact.bytes > 0)
  evidence.json("1-preparation-and-index.json", { driver: "single production Set up Atlas UI action", install, index,
    indexArtifact: artifact, manifest: snapshot.readManifest, coverage: snapshot.catalog.coverage,
    nativeRuntimeAcquisition: "Production Atlas.index obtains managed Node and the pinned SCIP package; the harness supplies neither runtime nor index" })
  await evidence.capture(page, "native-index-ready", generation)

  // Supplied knowledge enters the same packaged API as the product. It is explicitly
  // not an LLM inference, a fabricated fact response, or independent human ratification.
  const territory = await api(backend, corpus, evidence, "/api/atlas/territory", {
    name: "Atlas delivery evidence import", owner: "atlas-delivery-reviewer", tier: "T2",
    globs: [scope, `${scope}/**`], token: acknowledgement,
  }, "declared-territory")
  assert.equal(object(territory).state, "ok")
  assert.equal(object(territory).ok, true)
  const declaration = commitDeclaration(corpus)
  const draft = Schema.decodeUnknownSync(AtlasDraftResult)(await api(backend, corpus, evidence, "/api/atlas/draft", {
    anchor, slot: "invariant", claim, token: acknowledgement,
  }, "advisory-draft"))
  assert.equal(draft.state, "ok")
  if (draft.state !== "ok") throw new Error("The native draft did not see the installed store")
  assert.equal(draft.ok, true)
  assert.ok(draft.data?.check)
  assert.equal(draft.data.draft.rev, corpus.revision)
  assert.equal(draft.data.check.wouldEmit, true)
  assert.ok(draft.data.check.gates.length > 0 && draft.data.check.gates.every((gate) => gate.pass))
  const emitted = Schema.decodeUnknownSync(AtlasEmitResult)(await api(backend, corpus, evidence, "/api/atlas/emit", {
    fact: draft.data.draft.fact, at: draft.data.draft.rev, token: acknowledgement,
  }, "advisory-emit"))
  assert.equal(emitted.state, "ok")
  if (emitted.state !== "ok") throw new Error("The native emit did not see the installed store")
  assert.equal(emitted.ok, true)
  assert.equal(emitted.data?.emitted, true)
  assert.ok(emitted.data?.id && emitted.data.nodeKey)
  const admitted = emitted.data
  const afterAdmissionIndex = fingerprints(corpus.directory, [".atlas/index.scip"])[0]!
  assert.deepEqual(afterAdmissionIndex, artifact)
  assert.equal(digest(readFileSync(corpus.package.externalConfiguration.destination)), corpus.package.externalConfiguration.sha256)
  evidence.json("1-knowledge-admission.json", { source: corpus.knowledgeImport, declaration, territory, draft, emitted,
    indexContinuity: { observedHeadWhenUIIndexed: snapshot.readManifest.code?.revision, admissionHead: corpus.revision,
      nativeIndexSourceRevision: snapshot.readManifest.index?.sourceRevision,
      nativeReadLimitations: snapshot.readManifest.consistency.limitations,
      artifactBeforeDeclaration: artifact, artifactAfterAdmission: afterAdmissionIndex,
      packageSourceAndConfigBytesUnchanged: true, externalBaseConfigBytesUnchanged: true,
      freshness: "Available means a decoded index; this receipt does not replace the native source-revision limitation" },
    limitations: ["The supplied advisory claim is grounded in the copied source bytes; no model was run",
      "The T2 token acknowledges this disposable import; it is not an independent human review of the original project"] })

  const [reading] = await Promise.all([
    page.waitForResponse((response) => matches(response, backend, corpus, "/api/atlas/snapshot")),
    page.reload({ waitUntil: "domcontentloaded" }),
  ])
  const withFact = nativeSnapshot(await evidence.response(reading, "admitted-snapshot", generation), corpus)
  const fact = withFact.facts.find((entry) => entry.key === admitted.nodeKey)
  assert.ok(fact, "The admitted fact must come back from the packaged native store")
  assert.equal(fact.hash, admitted.id)
  assert.equal(fact.file, anchor)
  assert.equal(fact.claim, claim)
  const factRevision = nativeFactRevision(corpus, evidence, withFact, fact, generation)
  assert.equal(fact.tier, "T2")
  await expect(page.locator('.atw-workspace[data-atlas-experience="2"]')).toHaveAttribute("data-manifest-id", withFact.readManifest.manifestId)
  return { snapshot: withFact, fact, factRevision, indexArtifact: artifact }
}

export async function explore(page: Page, corpus: Corpus, evidence: Evidence, binding: Awaited<ReturnType<typeof prepare>>) {
  const navigation = page.locator('[data-atlas-v2="navigation"]')
  const mapLink = navigation.locator('a[data-atlas-destination="code-map"]')
  if (!(await mapLink.isVisible())) await navigation.locator('[data-atlas-nav-toggle]').click()
  await mapLink.click()
  const explorer = page.locator('[data-atlas-v2="explorer"]')
  const inspector = page.locator('[data-atlas-v2="inspector"]')
  await expect(explorer).toHaveAttribute("data-presentation", "map")
  const parts = scope.split("/")
  for (let depth = 1; depth <= parts.length; depth++) {
    const id = parts.slice(0, depth).join("/")
    await expect(explorer.locator('.atv-canvas-scroll')).toHaveAttribute("data-ready", "true")
    await explorer.locator(`.atv-map-positioned-node article[data-node-id="${id}"] button.atv-node-select`).click()
    await expect(inspector).toHaveAttribute("data-selected-id", id)
    await inspector.getByRole("button", { name: "Enter scope", exact: true }).click()
    await expect(explorer.getByRole("searchbox")).toHaveAttribute("aria-label", `Search in ${parts[depth - 1]}`)
  }
  const mapNode = explorer.locator(`.atv-map-positioned-node article[data-node-id="${anchor}"] button.atv-node-select`)
  await expect(mapNode).toBeVisible()
  await mapNode.click()
  await expect(inspector).toHaveAttribute("data-selected-id", anchor)
  await expect(inspector.getByRole("heading", { level: 2, name: basename(anchor), exact: true })).toBeVisible()
  await evidence.capture(page, "map-exact-object", 1)
  // Reframe only the native map camera; preserve the packaged window and its surrounding UI.
  const viewport = explorer.locator('.atv-canvas-scroll[data-presentation="map"]')
  const mapNavigation = page.getByRole("group", { name: "Map navigation", exact: true })
  const observeFrame = () => page.evaluate(() => {
    const map = document.querySelector<HTMLElement>('.atv-canvas-scroll[data-presentation="map"]')
    const details = document.querySelector('[data-atlas-v2="inspector"]')
    if (!map || !details) throw new Error("The selected Atlas map and inspector must remain present")
    return {
      k: Number(map.dataset.cameraK),
      viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
      selectedId: details.getAttribute("data-selected-id"),
      nodes: [...map.querySelectorAll('.atv-map-positioned-node article[data-node-id]')]
        .map((node) => node.getAttribute("data-node-id")).sort(),
      relations: [...map.querySelectorAll('.atv-canvas > .atv-connectors > g[data-relation-id]')]
        .map((edge) => edge.getAttribute("data-relation-id")).sort(),
      chrome: ['[data-atlas-v2="navigation"]', '[data-atlas-v2="inspector"]', '.orchestra-profile'].map((selector) => {
        const element = document.querySelector(selector)
        if (!element) throw new Error(`Missing unchanged map chrome: ${selector}`)
        return { selector, rect: element.getBoundingClientRect().toJSON(), fontSize: getComputedStyle(element).fontSize }
      }),
    }
  })
  await expect(viewport).toHaveAttribute("data-ready", "true")
  const before = await observeFrame()
  assert.deepEqual(before.viewport, { width: 1280, height: 800, dpr: 1 })
  assert.equal(before.selectedId, anchor)
  assert.ok(before.nodes.includes(anchor) && before.relations.length > 0)
  assert.ok(Number.isFinite(before.k) && before.k > 0)
  const { k: originalK, ...unchanged } = before
  const corpusBinding = { projectId: corpus.projectId, revision: corpus.revision, sourceRevision: corpus.sourceRevision,
    files: fingerprints(corpus.directory, corpus.inputs.map((input) => input.path)) }
  evidence.json("1-map-original-camera.json", { frame: before, corpus: corpusBinding })
  const frames = [before]
  for (const [name, control] of [["map-fit-object", "Fit graph"], ["map-readable-object", "Zoom in (+)"]] as const) {
    const previousK = frames[frames.length - 1]!.k
    await mapNavigation.getByRole("button", { name: control, exact: true }).click()
    if (name === "map-fit-object") {
      // The first Fit reveals Return to reading; fit again against that now-expanded native bar.
      await expect(explorer.locator('.atv-map-restore-reading')).toBeVisible()
      evidence.json("1-map-initial-fit-camera.json", { frame: await observeFrame(),
        cameraBar: await explorer.locator('.atv-map-camera').boundingBox(), corpus: corpusBinding })
      await mapNavigation.getByRole("button", { name: "Fit graph", exact: true }).click()
    }
    await expect.poll(async () => {
      const k = Number(await viewport.getAttribute("data-camera-k"))
      return name === "map-fit-object" ? k < previousK : k > previousK
    }).toBe(true)
    await expect(viewport).toHaveAttribute("data-ready", "true")
    const frame = await observeFrame()
    const { k, ...actual } = frame
    assert.ok(Number.isFinite(k) && k > 0 && k < originalK)
    assert.ok(name === "map-fit-object" ? k < previousK : k > previousK)
    assert.deepEqual(actual, unchanged, "Map reframing must preserve window, chrome, selection, nodes and relations")
    if (name === "map-readable-object") assert.ok(Math.abs(k - previousK * 1.2) < 1e-9)
    const coverage = await viewport.evaluate((map) => {
      const area = map.getBoundingClientRect()
      const covers = ['.atv-map-toolbar', '.atv-map-camera', '.atv-map-footer', '[data-atlas-v2="inspector"]'].map((selector) => {
        const element = document.querySelector(selector)
        if (!element) throw new Error(`Missing native map boundary: ${selector}`)
        return { selector, rect: element.getBoundingClientRect() }
      })
      return [...map.querySelectorAll('article[data-node-id]')].map((node) => {
        const rect = node.getBoundingClientRect()
        return {
          id: node.getAttribute("data-node-id"),
          insideViewport: rect.left >= area.left && rect.right <= area.right && rect.top >= area.top && rect.bottom <= area.bottom,
          coveredBy: covers.filter(({ rect: cover }) => Math.min(rect.right, cover.right) > Math.max(rect.left, cover.left) &&
            Math.min(rect.bottom, cover.bottom) > Math.max(rect.top, cover.top)).map((cover) => cover.selector),
        }
      })
    })
    evidence.json(`1-${name}-camera.json`, { control, frame, corpus: corpusBinding, coverage })
    assert.equal(coverage.length, before.nodes.length)
    assert.ok(coverage.every((node) => node.insideViewport && node.coveredBy.length === 0),
      `Every map card must be fully visible and uncovered: ${JSON.stringify(coverage)}`)
    await evidence.capture(page, name, 1)
    frames.push(frame)
  }
  await inspector.getByRole("button", { name: "Close object details", exact: true }).click()
  await expect(mapNode).toBeFocused()
  await explorer.getByRole("button", { name: "List", exact: true }).click()
  await expect(explorer).toHaveAttribute("data-presentation", "list")
  const listNode = explorer.locator(`.atv-canvas-scroll article[data-node-id="${anchor}"] button.atv-node-select`)
  await listNode.click()
  await expect(inspector).toHaveAttribute("data-selected-id", anchor)
  await evidence.capture(page, "list-exact-object", 1)
  await inspector.getByRole("button", { name: /^Facts and candidates/ }).click()
  await inspector.locator(`button[data-fact-key="${binding.fact.key}"]`).click()
  const detail = page.locator(`[data-fact-detail="${binding.fact.key}"]`)
  await expect(detail.getByRole("heading", { level: 2 })).toHaveText(claim)
  await expect(detail.locator('.atv-fact-confidence-note')).toContainText("The current file may differ from the recorded source.")
  await evidence.capture(page, "native-fact", 1)
  await detail.getByRole("button", { name: `Open source: ${anchor}`, exact: true }).click()
}

export async function readAndReturn(page: Page, backend: Connection, corpus: Corpus, evidence: Evidence,
  binding: Awaited<ReturnType<typeof prepare>>, generation: number) {
  const workspace = page.locator('.atw-workspace[data-atlas-experience="2"]')
  await expect(workspace).toHaveAttribute("data-manifest-id", binding.snapshot.readManifest.manifestId)
  await expect(page.locator('.orchestra-profile small')).toHaveAttribute("title", corpus.directory)
  const source = workspace.locator('[data-atlas-v2="source-reader"]')
  await expect(source.getByRole("heading", { level: 2, name: basename(anchor), exact: true })).toBeVisible()
  const identity = source.locator('[data-source-identity]')
  await identity.locator('summary').click()
  await expect(identity.locator('code[data-source-path]')).toHaveText(anchor)
  await expect(identity.locator('code.atv-identity-code')).toHaveText([
    anchor, binding.factRevision.displayedRevision, binding.snapshot.readManifest.manifestId, binding.fact.key,
  ])
  await evidence.capture(page, "recorded-source-identity", generation)
  const [currentResponse] = await Promise.all([
    page.waitForResponse((response) => matches(response, backend, corpus, "/api/fs/read") &&
      new URL(response.url()).searchParams.get("path") === anchor),
    (async () => {
      await source.getByRole("button", { name: "Read current file", exact: true }).click()
      await expect(source.getByRole("heading", { level: 3, name: "Current project file", exact: true })).toBeFocused()
    })(),
  ])
  const bytes = await evidence.response(currentResponse, "current-file", generation)
  const original = readFileSync(join(corpus.directory, anchor))
  assert.deepEqual(bytes, original)
  await expect(source.locator('pre.atw-code')).toHaveText(original.toString("utf8"))
  await expect(source.locator('[data-current-file-note]')).toBeVisible()
  await evidence.capture(page, "current-source-bytes", generation)
  await workspace.locator('.atw-panel-head').getByRole("button", { name: "Back to the fact", exact: true }).click()
  await expect(source).toHaveCount(0)
  const fact = workspace.locator(`[data-fact-detail="${binding.fact.key}"]`)
  const opener = fact.getByRole("button", { name: `Open source: ${anchor}`, exact: true })
  await expect(fact.getByRole("heading", { level: 2 })).toHaveText(claim)
  await expect(opener).toBeFocused()
  await evidence.capture(page, "returned-exact-fact-and-focus", generation)
  evidence.json(`${generation}-reading-identities.json`, { projectId: corpus.projectId, directory: corpus.directory,
    manifestId: binding.snapshot.readManifest.manifestId, codeRevision: corpus.revision, objectId: anchor,
    fact: { key: binding.fact.key, hash: binding.fact.hash, claim: binding.fact.claim, derivedAt: binding.fact.derivedAt,
      nativeRevision: binding.factRevision.nativeRevision, displayedSourceRevision: binding.factRevision.displayedRevision,
      tier: binding.fact.tier, authoring: binding.fact.authoring, provenance: binding.fact.provenance },
    currentFile: { path: anchor, bytes: bytes.length, sha256: digest(bytes), equalsCopiedSourceBytes: true },
    returnedToSameFact: true, sourceOpenerFocused: true })
  // The fact route persists. Its in-memory focus origin is deliberately not treated
  // as durable history; each source return is exercised within its own process.
  if (generation === 1) await evidence.capture(page, "before-close-fact-route", generation)
}

export async function reread(page: Page, backend: Connection, corpus: Corpus, evidence: Evidence,
  binding: Awaited<ReturnType<typeof prepare>>) {
  // Startup may finish its read before CDP attaches. A separate read observes the real
  // backend; it does not change the restored UI or replace its response.
  const bytes = await get(backend, corpus, evidence, "/api/atlas/snapshot", "reopened-native-snapshot", 2)
  const snapshot = nativeSnapshot(bytes, corpus)
  assert.deepEqual(snapshot.readManifest, binding.snapshot.readManifest)
  assert.deepEqual(snapshot.catalog, binding.snapshot.catalog)
  assert.deepEqual(snapshot.facts.find((fact) => fact.key === binding.fact.key), binding.fact)
  const factRevision = nativeFactRevision(corpus, evidence, snapshot, binding.fact, 2)
  assert.deepEqual(factRevision.bytes, binding.factRevision.bytes, "Reopening must retain the original full-revision projection bytes")
  const fact = page.locator(`[data-fact-detail="${binding.fact.key}"]`)
  await expect(fact.getByRole("heading", { level: 2 })).toHaveText(claim)
  await expect(page.locator('.orchestra-profile small')).toHaveAttribute("title", corpus.directory)
  await expect(page.locator('.comet-splash')).toHaveCount(0)
  await evidence.capture(page, "restored-exact-project-and-fact", 2)
  await fact.getByRole("button", { name: `Open source: ${anchor}`, exact: true }).click()
  await readAndReturn(page, backend, corpus, evidence, binding, 2)
}

function nativeSnapshot(bytes: Uint8Array, corpus: Corpus) {
  const snapshot = Schema.decodeUnknownSync(AtlasSnapshotResult)(envelope(bytes, corpus))
  assert.equal(snapshot.state, "ok")
  if (snapshot.state !== "ok") throw new Error("The actual Atlas store is empty")
  assert.ok(snapshot.readManifest && snapshot.catalog)
  assert.equal(snapshot.readManifest.projectId, corpus.projectId)
  assert.equal(snapshot.readManifest.code?.revision, corpus.revision)
  assert.equal(snapshot.readManifest.index?.state, "available")
  assert.equal(snapshot.catalog.manifestId, snapshot.readManifest.manifestId)
  assert.ok(snapshot.catalog.nodes.some((node) => node.id === anchor && node.indexed))
  for (const input of corpus.inputs)
    assert.ok(snapshot.catalog.nodes.some((node) => node.id === input.path && node.tracked), `The catalogue omitted real package file ${input.path}`)
  assert.ok(snapshot.catalog.edges.some((edge) => edge.from === consumer && edge.to === anchor && edge.relation === "depends-on" && edge.source === "code-index"),
    "The actual SCIP index must resolve the copied external consumer edge")
  return { ...snapshot, readManifest: snapshot.readManifest, catalog: snapshot.catalog }
}

function nativeFactRevision(corpus: Corpus, evidence: Evidence, snapshot: ReturnType<typeof nativeSnapshot>,
  fact: { key: string; hash: string; derivedAt: string }, generation: number) {
  const bytes = readFileSync(join(corpus.directory, ".atlas/projection.json"))
  const original = evidence.write(`${generation}-native-projection.json`, bytes, "original-native-store-file")
  const projection = object(JSON.parse(bytes.toString("utf8")))
  assert.ok(Array.isArray(projection.current))
  const rows = projection.current.filter((entry: unknown) => Array.isArray(entry) && entry[0] === fact.key)
  assert.equal(rows.length, 1, "The persisted projection must identify exactly one admitted fact row")
  const row = object(rows[0][1])
  assert.equal(row.contentHash, fact.hash)
  assert.ok(typeof row.derivedAt === "string")
  assert.equal(row.derivedAt, corpus.revision)
  // The native screen deliberately abbreviates this per-row watermark to eight characters.
  assert.equal(fact.derivedAt, row.derivedAt.slice(0, 8))
  assert.ok(Array.isArray(projection.cas) && projection.cas.includes(fact.hash))
  const knowledge = snapshot.readManifest.knowledge
  assert.ok(knowledge)
  assert.equal(knowledge.projection.state, "available")
  assert.equal(projection.builtAt, corpus.revision)
  assert.equal(knowledge.projection.sourceRevision, projection.builtAt)
  assert.ok(typeof projection.gen === "number" && Number.isSafeInteger(projection.gen) && projection.gen > 0)
  assert.equal(knowledge.projection.generation, projection.gen)
  assert.equal(knowledge.projection.bytes, bytes.length)
  const identity = { key: fact.key, contentHash: row.contentHash,
    nativeRevision: row.derivedAt, displayedRevision: fact.derivedAt,
    manifestId: snapshot.readManifest.manifestId, codeRevision: snapshot.readManifest.code?.revision,
    projection: knowledge.projection, original,
    fingerprint: "original.sha256 hashes the retained bytes; projection.digest is the separate native canonical identity" }
  evidence.json(`${generation}-fact-revision-binding.json`, identity)
  return { ...identity, bytes }
}

function matches(response: Response, backend: Connection, corpus: Corpus, path: string, method = "GET") {
  const url = new URL(response.url())
  return url.origin === new URL(backend.url).origin && url.pathname === path && response.request().method() === method &&
    url.searchParams.get("location[directory]") === corpus.directory
}

function envelope(bytes: Uint8Array, corpus: Corpus) {
  const value = object(JSON.parse(Buffer.from(bytes).toString("utf8")))
  assert.equal(object(value.location).directory, corpus.directory)
  assert.ok("data" in value)
  return value.data
}

function object(value: unknown): Record<string, unknown> {
  assert.ok(value && typeof value === "object" && !Array.isArray(value))
  return value as Record<string, unknown>
}

function urlFor(backend: Connection, corpus: Corpus, path: string) {
  const url = new URL(path, backend.url)
  url.searchParams.set("location[directory]", corpus.directory)
  return url
}

function authorization(backend: Connection) {
  assert.ok(backend.username && backend.password, "The embedded backend must retain its normal authentication")
  return `Basic ${Buffer.from(`${backend.username}:${backend.password}`).toString("base64")}`
}

async function api(backend: Connection, corpus: Corpus, evidence: Evidence, path: string, body: object, name: string) {
  evidence.json(`1-${name}.request.json`, { method: "POST", path, location: { directory: corpus.directory }, body,
    initiatedBy: "declared-evidence-import", authentication: "normal packaged credentials, omitted" })
  const response = await fetch(urlFor(backend, corpus, path), { method: "POST",
    headers: { authorization: authorization(backend), "content-type": "application/json" }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(120_000) })
  const bytes = new Uint8Array(await response.arrayBuffer())
  const artifact = evidence.write(`1-${name}.response`, bytes, "original-http-response-body")
  evidence.actions.push({ name, generation: 1, observation: { method: "POST", path, status: response.status, ...artifact } })
  assert.equal(response.status, 200)
  return envelope(bytes, corpus)
}

async function get(backend: Connection, corpus: Corpus, evidence: Evidence, path: string, name: string, generation: number) {
  const response = await fetch(urlFor(backend, corpus, path), { headers: { authorization: authorization(backend) }, signal: AbortSignal.timeout(120_000) })
  const bytes = new Uint8Array(await response.arrayBuffer())
  const artifact = evidence.write(`${generation}-${name}.response`, bytes, "original-http-response-body")
  evidence.actions.push({ name, generation, observation: { method: "GET", path, status: response.status, ...artifact } })
  assert.equal(response.status, 200)
  return bytes
}
