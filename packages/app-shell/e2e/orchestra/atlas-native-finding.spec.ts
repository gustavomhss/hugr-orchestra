import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { basename, join } from "node:path"
import { expect, test, type CDPSession, type Locator, type Request, type Response } from "@playwright/test"
import { Schema } from "effect"
import { AtlasOwnResult, AtlasSnapshotResult } from "@orchestra/schema/atlas-screen"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import { prepareAtlasPage, startAtlasNative } from "../performance/atlas/atlas-native.fixture"
import { prepareNewEvaluationStore } from "../performance/atlas/atlas-new-store.fixture"

const REGISTRY = "packages/app-shell/src/orchestra/chapter-route.tsx"
const ATLAS = "packages/app-shell/src/orchestra/chapters/atlas"
const CHAIN = [
  `${ATLAS}/atlas.tsx`,
  `${ATLAS}/v2/workspace.tsx`,
  `${ATLAS}/v2/workspace-content.tsx`,
  `${ATLAS}/v2/ownership-document.tsx`,
] as const
const SCREEN = "orchestra:chapter:atlas"
const UI_TIMEOUT_MS = 30_000
// Bound only the cold native Ownership preparation read; this is not a UX or performance target.
const OWN_PREPARATION_TIMEOUT_MS = 120_000

test.describe.configure({ retries: 0 })
test.use({ actionTimeout: UI_TIMEOUT_MS, navigationTimeout: UI_TIMEOUT_MS })

// C05/C06 preparation on a new, officially published evaluation projection in the real CI checkout.
// Source captures reveal the answer. The separate masked stimulus is only a candidate for visual review.
test("Atlas 2 binds a new evaluation store to native Ownership preparation @production-channel", async ({
  page,
}, testInfo) => {
  testInfo.setTimeout(1_500_000) // The existing native fixture's bounded lifetime includes indexing and cleanup.
  expect(process.env.CI).toBe("true")
  expect(process.env.GITHUB_WORKSPACE).toBeTruthy()
  expect(testInfo.config.metadata.bundle).toBe("production")
  expect(testInfo.config.configFile?.replaceAll("\\", "/")).toMatch(/\/e2e\/playwright\.production\.config\.ts$/)
  expect(testInfo.repeatEachIndex).toBe(0)
  expect(testInfo.retry).toBe(0)
  // The runner's listing records effective CLI repeats; the worker project can retain its original setting.
  const selectionBytes = readFileSync(join(process.env.GITHUB_WORKSPACE!, "test-ci-evidence/playwright-selection.json"))
  const selection = JSON.parse(selectionBytes.toString("utf8")) as {
    config: { projects: { name: string; repeatEach: number }[] }
  }
  const projects = selection.config.projects.filter((project) => project.name === testInfo.project.name)
  expect(projects).toHaveLength(1)
  expect(projects[0]!.repeatEach).toBe(1)

  const sources: { path: string; file: string; bytes: number; sha256: string; request: string }[] = []
  const captures: { file: string; sha256: string; url: string }[] = []
  const traversed: { from: string; to: string; relation: string; source: string; pages: string[] }[] = []
  const pageErrors: string[] = []
  const failures: unknown[] = []
  let newStore: Awaited<ReturnType<typeof prepareNewEvaluationStore>> | undefined
  let native: Awaited<ReturnType<typeof startAtlasNative>> | undefined
  let snapshotCapture: ReturnType<typeof observeNativeSnapshot> | undefined
  const receipt: Record<string, unknown> = {
    schemaVersion: 1,
    kind: "atlas-native-new-store-t2-preparation",
    state: "preparing",
    revision: process.env.GITHUB_SHA ?? null,
    decision: "C06-2026-12-01",
    target: CHAIN[3],
    chain: [REGISTRY, ...CHAIN],
    qualification: "TECHNICAL_PREPARATION_ONLY",
    humanSessions: 0,
    humanAcceptance: "NOT_GRANTED",
    c05Qualification: "PENDING_NEW_STORE_ENUMERATION",
    humanEvaluationReady: false, historicalStoreRecovered: false, historicalC05FactCount: null,
    screenshotsUse: "Source captures are facilitator evidence; the separate masked stimulus candidate requires visual review",
    build: {
      configFile: testInfo.config.configFile,
      bundle: testInfo.config.metadata.bundle,
      runnerSelectionSha256: digest(selectionBytes),
      repeatEach: projects[0]!.repeatEach,
      retry: testInfo.retry,
    },
    nativeReceiptNote:
      "The reused fixture's performance kind and hardcoded renderer description are legacy fixture descriptors. " +
      "Actual build provenance is recorded above; this test makes no benchmark claim.",
    sources,
    captures,
    traversed,
    pageErrors,
  }
  const receiptPath = testInfo.outputPath("atlas-native-t2-preparation.json")
  const checkpoint = () => writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n")
  const pageerror = (error: Error) => pageErrors.push(error.message)
  page.on("pageerror", pageerror)

  try {
    checkpoint()
    newStore = await prepareNewEvaluationStore(process.env.GITHUB_WORKSPACE!)
    receipt.evaluationStore = newStore.receipt
    native = await startAtlasNative(testInfo)
    const binding = native.ready
    receipt.native = { ready: binding, receipt: "atlas-native-receipt.json", cleanup: "PENDING" }
    await prepareAtlasPage(page, binding)
    // Persist.serverGlobal uses origin + NUL + "layout" for this separate native HTTP server.
    // Seed that key alongside the fixture's canonical-local key without importing app context into E2E.
    const nativeOrigin = new URL(binding.origin)
    expect(nativeOrigin.protocol).toBe("http:")
    expect(nativeOrigin.origin).toBe(binding.origin)
    const layoutStorageKey = `orchestra.global.dat:${binding.origin}\u0000layout`
    await page.addInitScript(({ key, directory, origin }) => {
      localStorage.setItem(key, JSON.stringify({ home: { selection: { server: origin, directory } } }))
    }, { key: layoutStorageKey, directory: binding.directory, origin: binding.origin })
    const projectInitialization = {
      server: binding.origin, directory: binding.directory, layoutStorageKey, atlasChapterObserved: false,
    }
    receipt.projectInitialization = projectInitialization
    checkpoint()

    const matches = (response: Response, pathname: string, path?: string) => {
      const url = new URL(response.url())
      return url.origin === binding.origin && url.pathname === pathname &&
        (path === undefined || url.searchParams.get("path") === path)
    }
    const saveSource = async (response: Response, path: string) => {
      expect(response.request().method()).toBe("GET")
      expect(response.status()).toBe(200)
      expect(new URL(response.url()).searchParams.get("location[directory]")).toBe(binding.directory)
      const bytes = await response.body()
      expect(bytes.equals(readFileSync(join(binding.directory, path))), `Native bytes for ${path}`).toBe(true)
      const file = `atlas-t2-source-${sources.length}-${basename(path)}.txt`
      const output = testInfo.outputPath(file)
      writeFileSync(output, bytes)
      await testInfo.attach(file, { path: output, contentType: "text/plain" })
      sources.push({ path, file, bytes: bytes.length, sha256: digest(bytes), request: response.url() })
      checkpoint()
      return bytes.toString("utf8")
    }
    const capture = async (name: string) => {
      const file = `atlas-t2-${name}.png`
      const output = testInfo.outputPath(file)
      const bytes = await page.screenshot({ path: output, fullPage: false, animations: "disabled" })
      await testInfo.attach(file, { path: output, contentType: "image/png" })
      captures.push({ file, sha256: digest(bytes), url: page.url() })
      checkpoint()
    }
    const inspector = (path: string) =>
      page.locator(`[data-atlas-v2="inspector"][data-selected-id="${path}"]`)
    const sourcePanel = page.locator("aside.atw-inspector")
    const exactCode = (scope: Locator, path: string) =>
      scope.getByRole("button").filter({ has: page.locator("code").filter({ hasText: new RegExp(`^${escapeRegex(path)}$`) }) })

    // The large native snapshot was evicted from Playwright's inspector payload buffer.
    // A dedicated bounded observer captures the same browser GET without changing the app's traffic.
    expect(page.context().browser()?.browserType().name()).toBe("chromium")
    snapshotCapture = observeNativeSnapshot(await page.context().newCDPSession(page), binding.origin)
    receipt.snapshotCapture = snapshotCapture.observation
    await snapshotCapture.enable()
    // Observe the actual application requests before navigation; no route interception or synthetic data.
    const openAtlas = async () => {
      await page.goto(new URL(atlasHref("explore", "", {
        experience: "2", scope: binding.scopeA, target: binding.scopeA, surface: "screens",
      }), binding.origin).href, { waitUntil: "commit" })
      // A missing project shows the shell's chooser and never mounts Atlas or requests its snapshot.
      // Assert this observable boundary before a missing response can consume the native fixture lifetime.
      await expect(page.locator('[data-component="orchestra-atlas"]')).toBeVisible()
      projectInitialization.atlasChapterObserved = true
      checkpoint()
    }
    const snapshotResponse = page.waitForResponse((response) => matches(response, "/api/atlas/snapshot"), { timeout: UI_TIMEOUT_MS })
    const registryResponse = page.waitForResponse((response) => matches(response, "/api/fs/read", REGISTRY), { timeout: UI_TIMEOUT_MS })
    const [snapshotHTTP, registryHTTP] = await Promise.all([
      snapshotResponse,
      registryResponse,
      openAtlas(),
    ])
    expect(snapshotHTTP.status()).toBe(200)
    expect(new URL(snapshotHTTP.url()).searchParams.get("location[directory]")).toBe(binding.directory)
    const snapshotBytes = await snapshotCapture.read(snapshotHTTP)
    await snapshotCapture.close()
    const snapshotPath = testInfo.outputPath("atlas-t2-native-snapshot.json")
    writeFileSync(snapshotPath, snapshotBytes)
    await testInfo.attach("atlas-t2-native-snapshot", { path: snapshotPath, contentType: "application/json" })
    const snapshot = Schema.decodeUnknownSync(Schema.Struct({ data: AtlasSnapshotResult }))(
      JSON.parse(snapshotBytes.toString("utf8")),
    ).data
    expect(snapshot.state).toBe("ok")
    if (snapshot.state !== "ok" || !snapshot.catalog || !snapshot.readManifest)
      throw new Error("The production UI did not receive the native catalogue and read manifest")
    const { catalog, readManifest } = snapshot
    expect(catalog.manifestId).toBe(binding.manifestId)
    expect(readManifest.manifestId).toBe(binding.manifestId)
    expect(readManifest.projectId).toBe(binding.projectId)
    expect(readManifest.code?.revision).toBe(process.env.GITHUB_SHA)
    expect(readManifest.knowledge?.projection).toMatchObject({ state: "available", generation: 1,
      sourceRevision: process.env.GITHUB_SHA, digest: newStore.projectionDigest })
    expect(snapshot.facts).toEqual([])
    expect(snapshot.candidates).toEqual([])
    expect(snapshot.casAudit).toEqual({ objects: 0, referenced: 0, missing: 0, orphan: 0 })
    expect(catalog.coverage.universe.enumerated).toBe(true)
    expect(readManifest.code).toMatchObject({ enumeration: "complete", workingTreeConsumed: false })
    const corpus = JSON.parse(readFileSync(join(binding.directory, "docs/specs/atlas-2/execution/UX-FIND.sessions.template.json"), "utf8")).corpus.executionObjectList as { caseId: string; path: string }[]
    expect(corpus.map((entry) => entry.caseId)).toEqual(["C01", "C02", "C03", "C04", "C05", "C06"])
    receipt.corpus = corpus.map((entry) => {
      const node = catalog.nodes.find((node) => node.id === entry.path)
      expect(node, entry.caseId).toMatchObject({ id: entry.path, path: entry.path, kind: "file", indexed: true })
      return { ...entry, objectId: node!.id, projectId: binding.projectId, manifestId: binding.manifestId,
        sourceSha256: digest(readFileSync(join(binding.directory, entry.path))), factCount: 0 }
    })
    receipt.c05Qualification = "VERIFIED_ZERO_IN_NEW_EVALUATION_STORE_ONLY"
    receipt.nativeEvaluationBinding = { hostRuntimeBound: true, environment: "isolated-actions-native-http",
      projectId: binding.projectId, manifestId: binding.manifestId, participantEnvironmentBound: false }
    for (const path of [REGISTRY, ...CHAIN]) {
      const nodes = catalog.nodes.filter((node) => node.id === path)
      expect(nodes, path).toHaveLength(1)
      expect(nodes[0]).toMatchObject({ id: path, path, kind: "file", indexed: true })
    }
    const edges = CHAIN.slice(1).map((to, index) => {
      const from = CHAIN[index]!
      const witnesses = catalog.edges.filter((edge) => edge.from === from && edge.to === to && edge.relation === "depends-on")
      expect(witnesses, `${from} -> ${to}`).toHaveLength(1)
      expect(witnesses[0]!.source).toBe("code-index")
      return witnesses[0]!
    })
    receipt.snapshot = {
      request: snapshotHTTP.url(), status: snapshotHTTP.status(), file: basename(snapshotPath),
      bytes: snapshotBytes.length, sha256: digest(snapshotBytes), manifest: readManifest,
      objects: catalog.nodes.length, edges: catalog.edges.length, implementationEdges: edges,
    }
    const registryText = await saveSource(registryHTTP, REGISTRY)
    expect(registryText).toContain('atlas: lazy(() => import("./chapters/atlas/atlas"))')

    await test.step("Prepare T1 from a clean repository scope using only the task term Atlas", async () => {
      const path = corpus.find((entry) => entry.caseId === "C01")?.path
      expect(path).toBe("packages/server/src/handlers/atlas.ts")
      if (!path) throw new Error("C01 is absent from the fixed corpus")
      const pages: string[] = []
      const images: { file: string; bytes: number; sha256: string; url: string }[] = []
      const purposePreparation: Record<string, unknown> = {
        task: "T1", state: "preparing", query: "Atlas", initialScope: ".", caseId: "C01",
        qualification: "TECHNICAL_PREPARATION_ONLY", humanSessions: 0, humanAcceptance: "NOT_GRANTED",
        purposeDeclaration: "NOT_YET_OBSERVED", factsInvented: false,
        selectionMethod: "Facilitator oracle selects C01 among visible results; not a human discovery claim",
        pages, images,
      }
      receipt.purposePreparation = purposePreparation
      const captureT1 = async (name: string) => {
        const file = `atlas-t1-${name}.png`
        const output = testInfo.outputPath(file)
        const bytes = await page.screenshot({ path: output, fullPage: false, animations: "disabled" })
        await testInfo.attach(file, { path: output, contentType: "image/png" })
        images.push({ file, bytes: bytes.length, sha256: digest(bytes), url: page.url() })
        checkpoint()
      }
      const initialURL = new URL(atlasHref("explore", "", {
        experience: "2", scope: ".", target: ".", surface: "map",
      }), binding.origin).href
      const [broadHTTP] = await Promise.all([
        page.waitForResponse((response) => matches(response, "/api/atlas/snapshot"), { timeout: UI_TIMEOUT_MS }),
        page.goto(initialURL, { waitUntil: "commit" }),
      ])
      expect(broadHTTP.status()).toBe(200)
      expect(new URL(broadHTTP.url()).searchParams.get("location[directory]")).toBe(binding.directory)
      const explorer = page.locator('[data-atlas-v2="explorer"]')
      const search = explorer.getByRole("searchbox", { name: `Buscar em ${snapshot.project}`, exact: true })
      const scope = page.locator(".atw-map-scope > .atw-map-breadcrumb > summary")
      await expect(scope).toHaveAttribute("title", ".")
      await expect(scope.getByRole("heading", { level: 1, name: snapshot.project, exact: true })).toBeVisible()
      await expect(page.locator('.atw-workspace[data-atlas-experience="2"]')).toHaveAttribute("data-manifest-id", binding.manifestId)
      await expect(search).toHaveValue("")
      await expect(explorer.locator('[data-atlas-v2="inspector"]')).toHaveCount(0)
      await expect(explorer.locator('[data-atlas-v2="relation-inspector"]')).toHaveCount(0)
      await expect(sourcePanel).toHaveCount(0)
      await expect(page).toHaveURL((url) => url.searchParams.get("scope") === "." &&
        !["object", "relation", "source", "fact", "mapFilter"].some((key) => url.searchParams.has(key)))
      purposePreparation.initialState = { url: page.url(), query: "", scope: ".", selectedObject: null,
        sourcePanelOpen: false, manifestId: binding.manifestId, snapshotRequest: broadHTTP.url(), snapshotStatus: broadHTTP.status() }
      await captureT1("clean-start")
      // Only a word present in the participant prompt enters search. Paths/IDs are facilitator assertions.
      await search.fill("Atlas")
      await expect(search).toHaveValue("Atlas")
      const results = explorer.locator('[data-atlas-v2="explorer-search"]')
      const rows = results.locator("article[data-node-id]")
      await expect(rows).not.toHaveCount(0)
      while (!(await rows.evaluateAll((elements) => elements.map((element) => element.getAttribute("data-node-id")))).includes(path)) {
        const pagination = results.getByRole("navigation", { name: "Objetos e relações", exact: true })
        const range = pagination.locator('[aria-live="polite"]')
        await expect(range).toBeVisible()
        const before = await range.innerText()
        expect(pages).not.toContain(before)
        pages.push(before)
        expect(pages.length).toBeLessThanOrEqual(catalog.nodes.length)
        const next = pagination.getByRole("button", { name: "Próxima página", exact: true })
        await expect(next).toBeEnabled()
        await next.click()
        await expect(range).not.toHaveText(before)
      }
      const card = results.locator(`article[data-node-id="${path}"]`)
      const purposeSources = [...snapshot.facts, ...snapshot.candidates].filter((fact) =>
        fact.slot === "definition" && (fact.file === path || fact.scope === path),
      )
      expect(purposeSources, "C01 has no purpose declaration in the native evaluation source").toEqual([])
      await expect(card).toHaveCount(1)
      const missingPurpose = card.locator(".atv-node-purpose-missing")
      await expect(missingPurpose).toHaveText("Finalidade não registrada")
      await expect(missingPurpose).toBeVisible()
      await expect(card.locator(".atv-node-purpose:not(.atv-node-purpose-missing)")).toHaveCount(0)
      await expect(card.locator("code.atv-node-path")).toHaveText(path)
      purposePreparation.resultFallback = { kind: "name-path-and-explicit-purpose-gap", title: await card.locator(".atv-node-title > strong").innerText(),
        path: await card.locator("code.atv-node-path").innerText(), purposeDeclarationDisplayed: false,
        purposeSourceCount: purposeSources.length, missingPurposeText: await missingPurpose.innerText() }
      await card.locator("button.atv-node-select").click()
      const object = inspector(path)
      await expect(object).toHaveAttribute("data-selected-id", path)
      const purpose = object.locator(".atv-inspector-section")
        .filter({ has: page.getByRole("heading", { name: "Finalidade", exact: true }) })
      const fallback = purpose.locator("p.atv-muted")
      await expect(fallback).toHaveText("Esta leitura não retornou uma declaração de finalidade para o objeto.")
      await fallback.scrollIntoViewIfNeeded()
      await expect(fallback).toBeVisible()
      const investigateSource = purpose.getByRole("button", { name: `Abrir fonte: ${path}`, exact: true })
      await expect(investigateSource).toBeVisible()
      await expect(investigateSource).toBeEnabled()
      await expect(investigateSource).toHaveAttribute("data-source-kind", "code")
      await expect(investigateSource).toHaveAttribute("title", path)
      purposePreparation.purposeDeclaration = "ABSENT_IN_NEW_EMPTY_EVALUATION_STORE"
      purposePreparation.purposeFallback = await fallback.innerText()
      purposePreparation.sourceFallbackAction = await investigateSource.innerText()
      await captureT1("c01-purpose-fallback")
      await investigateSource.focus()
      await investigateSource.press("Enter")
      const identity = sourcePanel.locator("details[data-source-identity]")
      await identity.locator("summary").focus()
      await identity.locator("summary").press("Enter")
      await expect(identity).toHaveAttribute("open", "")
      await expect(identity.locator("code[data-source-path]")).toHaveText(path)
      await expect(identity.locator("dd code").filter({ hasText: new RegExp(`^${escapeRegex(readManifest.code!.revision!)}$`) })).toHaveCount(1)
      await expect(identity.locator("dd code").filter({ hasText: new RegExp(`^${escapeRegex(binding.manifestId)}$`) })).toHaveCount(1)
      const [response] = await Promise.all([
        page.waitForResponse((result) => matches(result, "/api/fs/read", path), { timeout: UI_TIMEOUT_MS }),
        sourcePanel.getByRole("button", { name: "Ler arquivo atual", exact: true }).click(),
      ])
      expect(response.request().method()).toBe("GET")
      expect(response.status()).toBe(200)
      expect(new URL(response.url()).searchParams.get("location[directory]")).toBe(binding.directory)
      const bytes = await response.body()
      expect(bytes.equals(readFileSync(join(binding.directory, path))), "C01 native source bytes").toBe(true)
      const text = bytes.toString("utf8")
      await expect(sourcePanel.locator("pre.atw-code")).toHaveText(text)
      expect(await sourcePanel.locator("pre.atw-code").textContent()).toBe(text)
      expect(text).toContain('export const AtlasHandler = HttpApiBuilder.group(Api, "server.atlas"')
      expect(text).toContain("const location = yield* Location.Service")
      const file = "atlas-t1-source-c01-atlas.ts.txt"
      const output = testInfo.outputPath(file)
      writeFileSync(output, bytes)
      await testInfo.attach(file, { path: output, contentType: "text/plain" })
      purposePreparation.source = { path, file, bytes: bytes.length, sha256: digest(bytes), request: response.url(),
        manifestId: binding.manifestId, revision: readManifest.code!.revision }
      purposePreparation.state = "search-and-source-path-executable-without-purpose-declaration"
      checkpoint()
      await openAtlas()
      await expect(page.locator('[data-atlas-v2="screen-workspace"]')).toBeVisible()
      await expect(page.locator('.atw-workspace[data-atlas-experience="2"]')).toHaveAttribute("data-manifest-id", binding.manifestId)
    })

    await test.step("Capture the real Ownership screen before revealing implementation sources", async () => {
      const [ownHTTP] = await Promise.all([
        page.waitForResponse((response) => matches(response, "/api/atlas/own"), { timeout: OWN_PREPARATION_TIMEOUT_MS }),
        page.locator('[data-atlas-v2="navigation"] [data-atlas-destination="ownership"]').click(),
      ])
      expect(ownHTTP.status()).toBe(200)
      expect(ownHTTP.request().method()).toBe("GET")
      expect(new URL(ownHTTP.url()).searchParams.get("location[directory]")).toBe(binding.directory)
      expect(new URL(ownHTTP.url()).searchParams.get("scope")).toBe(binding.scopeA)
      const ownBytes = await ownHTTP.body()
      receipt.ownershipPreparationRead = { request: ownHTTP.url(), status: ownHTTP.status(),
        originalRequestTiming: ownHTTP.request().timing(), responseTimeoutMs: OWN_PREPARATION_TIMEOUT_MS,
        purpose: "COLD_NATIVE_PREPARATION_ONLY", performanceAcceptance: "NOT_GRANTED" }
      const ownResult = Schema.decodeUnknownSync(Schema.Struct({ data: AtlasOwnResult }))(JSON.parse(ownBytes.toString("utf8"))).data
      expect(ownResult).toMatchObject({ state: "ok", scope: binding.scopeA, readRefusal: null })
      const own = page.locator('[data-atlas-v2="ownership-document"]')
      await expect(page).toHaveURL((url) => url.pathname === "/orchestra/atlas/ownership")
      await expect(own).toHaveAttribute("data-scope-id", binding.scopeA)
      await expect(own.locator(".atv-document-title h2")).toBeVisible()
      const documentOrigin = own.locator(".atv-document-origin")
      const originSummary = documentOrigin.locator("summary")
      await expect(originSummary).toBeVisible()
      await originSummary.focus()
      await originSummary.press("Enter")
      await expect(documentOrigin.locator("[data-document-unit]")).toBeVisible()
      await expect(documentOrigin.locator("[data-document-unit]")).toHaveText(binding.scopeA)
      await originSummary.press("Enter")
      await expect(documentOrigin).not.toHaveAttribute("open", "")
      const scopeDetails = own.locator(".atv-ownership-scope-details")
      await scopeDetails.locator("summary").click()
      await expect(scopeDetails.locator(".atv-ownership-path")).toBeVisible()
      await expect(scopeDetails.locator(".atv-ownership-path")).toHaveText(binding.scopeA)
      await scopeDetails.locator("summary").click()
      await expect(page.locator('[data-component="orchestra-atlas"] [data-atlas-experience="2"][data-manifest-id]')).toHaveAttribute("data-manifest-id", binding.manifestId)
      await capture("ownership-rendered-evaluation")
      const ownFile = testInfo.outputPath("atlas-t2-native-own.json")
      writeFileSync(ownFile, ownBytes)
      await testInfo.attach("atlas-t2-native-own", { path: ownFile, contentType: "application/json" })
      const file = "atlas-t2-stimulus-candidate.png"
      const output = testInfo.outputPath(file)
      const maskedSelectors = "h1, .atv-document-title h2, .atv-ownership-scope, code, .atv-preparation strong, .atv-related-object, .atk-owner-declaration, .atv-document-lead, .atv-source"
      // The document extends beyond a scrolling viewport; a locator screenshot also included the
      // unmasked sticky context bar. Capture the actual viewport and mask each separate identity.
      const chromeMaskSelectors = {
        project: '[data-component="orchestra-atlas"] .atw-investigation-bar .atw-project',
        target: '[data-component="orchestra-atlas"] .atw-investigation-bar .atw-target > summary',
        breadcrumb: '[data-slot="orchestra-titlebar-breadcrumb"] span[title]',
        profile: '[data-slot="orchestra-profile"] .orchestra-profile-text',
      }
      const projectIdentity = page.locator(chromeMaskSelectors.project)
      const targetIdentity = page.locator(chromeMaskSelectors.target)
      const breadcrumbIdentity = page.locator(chromeMaskSelectors.breadcrumb)
        .filter({ hasText: new RegExp(`^${escapeRegex(basename(binding.scopeA))}$`) })
      const profileIdentity = page.locator(chromeMaskSelectors.profile)
      for (const identity of [projectIdentity, targetIdentity, breadcrumbIdentity, profileIdentity]) {
        await expect(identity).toHaveCount(1)
        await expect(identity).toBeVisible()
      }
      await expect(projectIdentity.locator("code")).toHaveAttribute("title", process.env.GITHUB_SHA!)
      await expect(targetIdentity.locator("strong")).toHaveText(basename(binding.scopeA))
      await expect(breadcrumbIdentity).toHaveAttribute("title", basename(binding.scopeA))
      const viewport = page.viewportSize()
      expect(viewport).toEqual({ width: 1440, height: 900 })
      const bytes = await page.screenshot({ path: output, fullPage: false, animations: "disabled",
        mask: [own.locator(maskedSelectors), projectIdentity, targetIdentity, breadcrumbIdentity, profileIdentity],
        maskColor: "#E5E7EB" })
      const imageSize = { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
      expect(imageSize).toEqual(viewport)
      await testInfo.attach(file, { path: output, contentType: "image/png" })
      receipt.stimulusCandidate = { status: "PENDING_VISUAL_REVIEW", file, sha256: digest(bytes), maskedSelectors,
        chromeMaskSelectors, breadcrumbScope: binding.scopeA, capture: "viewport", viewport, imageSize,
        url: page.url(), ownResponse: { file: basename(ownFile), sha256: digest(ownBytes), request: ownHTTP.url() },
        limitation: "New empty projection; current read only, no published ownership or human acceptance asserted." }
      checkpoint()

      const inspected = own.getByRole("button", { name: "Código desta tela do Atlas", exact: true })
      await inspected.focus()
      const [rendererHTTP] = await Promise.all([
        page.waitForResponse((response) => matches(response, "/api/fs/read", CHAIN[3]), { timeout: UI_TIMEOUT_MS }),
        inspected.press("Enter"),
      ])
      expect(rendererHTTP.request().method()).toBe("GET")
      expect(rendererHTTP.status()).toBe(200)
      expect(new URL(rendererHTTP.url()).searchParams.get("location[directory]")).toBe(binding.directory)
      expect((await rendererHTTP.body()).equals(readFileSync(join(binding.directory, CHAIN[3])))).toBe(true)
      await expect(page).toHaveURL((url) => url.pathname === "/orchestra/atlas/explore" &&
        url.searchParams.get("surface") === "screens" && url.searchParams.get("screenSection") === "ownership" &&
        url.searchParams.get("screen") === SCREEN && url.searchParams.get("scope") === binding.scopeA &&
        url.searchParams.get("target") === binding.scopeA)
      const section = page.locator('[data-atlas-v2="screen-section"]')
      await expect(section).toHaveAttribute("data-section-state", "observed")
      await expect(section.getByRole("heading", { name: "Código desta seção", exact: true })).toBeFocused()
      await expect(section.locator("[data-section-renderer]")).toHaveAttribute("data-section-renderer", CHAIN[3])
      await expect(section.locator("[data-section-adapter]")).toHaveAttribute("data-section-adapter", `${ATLAS}/v2/model.ts`)
      const sectionSources: { path: string; file: string; sha256: string }[] = []
      for (const path of [REGISTRY, ...CHAIN, `${ATLAS}/v2/model.ts`]) {
        const captured = section.locator(`[data-section-source="${path}"]`)
        const expected = readFileSync(join(binding.directory, path))
        await expect(captured.locator("pre")).toHaveText(expected.toString("utf8"))
        expect(await captured.locator("pre").textContent()).toBe(expected.toString("utf8"))
        await expect(captured.locator("dd code")).toHaveText(digest(expected))
        const file = `atlas-section-source-${sectionSources.length}-${basename(path)}.txt`
        const output = testInfo.outputPath(file)
        writeFileSync(output, expected)
        await testInfo.attach(file, { path: output, contentType: "text/plain" })
        sectionSources.push({ path, file, sha256: digest(expected) })
      }
      receipt.sectionImplementation = {
        state: "CURRENT_SOURCE_BINDINGS_OBSERVED", section: "ownership", renderer: CHAIN[3],
        adapter: `${ATLAS}/v2/model.ts`, sourceKind: "working-tree", catalogueManifestId: binding.manifestId,
        rendererRequest: rendererHTTP.url(), sources: sectionSources,
        limitation: "Literal import and JSX/call observations in the selected native project. No running-build or historical-revision attestation; no backend call chain inferred.",
        taskAcceptance: "NOT_GRANTED",
      }
      await capture("section-ownership-binding")
      await section.locator(".ats-section-chain > summary").click()
      await expect(section.locator('[data-section-binding="AtlasOwnershipDocument"]')).toContainText(CHAIN[3])
      await expect(section.locator('[data-section-binding="nativeOwnershipDocument"]')).toContainText(`${ATLAS}/v2/model.ts`)
      await capture("section-ownership-chain")
      await page.goBack()
      await expect(own).toHaveAttribute("data-scope-id", binding.scopeA)

      await test.step("Preserve section reading and keyboard focus across its source panel, then refresh changed native bytes", async () => {
        const [sectionHTTP] = await Promise.all([
          page.waitForResponse((response) => matches(response, "/api/fs/read", CHAIN[3]), { timeout: UI_TIMEOUT_MS }),
          inspected.press("Enter"),
        ])
        expect(sectionHTTP.status()).toBe(200)
        await expect(section).toHaveAttribute("data-section-state", "observed")
        await expect(section.getByRole("heading", { name: "Código desta seção", exact: true })).toBeFocused()
        const chain = section.locator("details.ats-section-chain")
        const captured = section.locator(`[data-section-source="${CHAIN[3]}"]`)
        await chain.locator("summary").click()
        await captured.locator("summary").click()
        await expect(chain).toHaveAttribute("open", "")
        await expect(captured).toHaveAttribute("open", "")
        const rendererPath = join(binding.directory, CHAIN[3])
        const original = readFileSync(rendererPath)
        const registryDigest = digest(readFileSync(join(binding.directory, REGISTRY)))
        await expect(captured.locator("pre")).toHaveText(original.toString("utf8"))
        const opener = section.getByRole("button", { name: `Inspecionar fonte: ${CHAIN[3]}`, exact: true })
        await opener.scrollIntoViewIfNeeded()
        await opener.focus()
        await expect(opener).toBeFocused()
        await expect(opener).toBeInViewport()
        // Keep a node reference only to detect replacement; every UI action still uses a locator or keyboard.
        const originalOpener = await opener.evaluateHandle((element) => element)
        const main = page.locator(".atw-main")
        const position = await main.evaluate((element) => ({ top: element.scrollTop, left: element.scrollLeft }))
        const sectionURL = page.url()
        const paths = [REGISTRY, ...CHAIN, `${ATLAS}/v2/model.ts`]
        const requests: { path: string; url: string }[] = []
        const observeRead = (request: Request) => {
          const url = new URL(request.url())
          const path = url.searchParams.get("path")
          if (url.origin === binding.origin && url.pathname === "/api/fs/read" && path && paths.includes(path))
            requests.push({ path, url: request.url() })
        }
        const counts = () => Object.fromEntries(paths.map((path) => [path, requests.filter((request) => request.path === path).length]))
        const noReads = Object.fromEntries(paths.map((path) => [path, 0]))
        const explicitRead = Object.fromEntries(paths.map((path) => [path, path === CHAIN[3] ? 1 : 0]))
        const regression = {
          state: "checking", source: CHAIN[3], url: sectionURL, manifestId: binding.manifestId,
          requests, counts: {} as Record<string, Record<string, number>>, position,
          openerRetained: false, focusReturned: false, disclosuresPreserved: false,
          currentFileKeyboardFocus: false, closedByEscape: false, closedByButton: false,
          refresh: { changed: false, restored: false, before: digest(original), after: "", registryDigest },
        }
        receipt.sectionContinuity = regression
        page.on("request", observeRead)
        try {
          await page.keyboard.press("Enter")
          const panelHeading = sourcePanel.locator(".atw-panel-head > strong")
          const readCurrent = sourcePanel.getByRole("button", { name: "Ler arquivo atual", exact: true })
          await expect(readCurrent).toBeEnabled()
          await expect(panelHeading).toBeFocused()
          await expect(section).toHaveAttribute("data-section-state", "observed")
          await expect(chain).toHaveAttribute("open", "")
          await expect(captured).toHaveAttribute("open", "")
          expect(await originalOpener.evaluate((element) => element.isConnected)).toBe(true)
          expect(counts()).toEqual(noReads)
          regression.counts.opened = counts()

          await page.keyboard.press("Tab")
          await expect(sourcePanel.getByRole("button", { name: "Fechar", exact: true })).toBeFocused()
          await page.keyboard.press("Tab")
          await expect(readCurrent).toBeFocused()
          const currentHeading = sourcePanel.getByRole("heading", { level: 3, name: "Arquivo atual do projeto", exact: true })
          const [currentHTTP] = await Promise.all([
            page.waitForResponse((response) => matches(response, "/api/fs/read", CHAIN[3]), { timeout: UI_TIMEOUT_MS }),
            (async () => {
              await page.keyboard.press("Enter")
              await expect(currentHeading).toBeFocused()
            })(),
          ])
          expect(currentHTTP.status()).toBe(200)
          expect((await currentHTTP.body()).equals(original)).toBe(true)
          await expect(sourcePanel.locator("pre.atw-code")).toHaveText(original.toString("utf8"))
          await expect(sourcePanel.locator("[data-current-file-note]")).toBeVisible()
          await expect(currentHeading).toBeFocused()
          expect(counts()).toEqual(explicitRead)
          regression.currentFileKeyboardFocus = true
          regression.counts.readCurrent = counts()

          await page.keyboard.press("Escape")
          await expect(sourcePanel).toHaveCount(0)
          await expect(page).toHaveURL(sectionURL)
          await expect(opener).toBeFocused()
          expect(await originalOpener.evaluate((element) => element.isConnected && document.activeElement === element)).toBe(true)
          await expect(section).toHaveAttribute("data-section-state", "observed")
          await expect(chain).toHaveAttribute("open", "")
          await expect(captured).toHaveAttribute("open", "")
          await expect(captured.locator("pre")).toHaveText(original.toString("utf8"))
          await expect(captured.locator("dd code")).toHaveText(digest(original))
          await expect.poll(() => main.evaluate((element, before) => Math.max(
            Math.abs(element.scrollTop - before.top), Math.abs(element.scrollLeft - before.left),
          ), position)).toBeLessThanOrEqual(1)
          expect(counts()).toEqual(explicitRead)
          regression.closedByEscape = true
          regression.counts.escapeClosed = counts()

          await opener.click()
          await expect(readCurrent).toBeEnabled()
          await expect(panelHeading).toBeFocused()
          await expect(section).toHaveAttribute("data-section-state", "observed")
          await expect(chain).toHaveAttribute("open", "")
          await expect(captured).toHaveAttribute("open", "")
          expect(await originalOpener.evaluate((element) => element.isConnected)).toBe(true)
          expect(counts()).toEqual(explicitRead)
          regression.counts.reopened = counts()
          await sourcePanel.getByRole("button", { name: "Fechar", exact: true }).click()
          await expect(sourcePanel).toHaveCount(0)
          await expect(page).toHaveURL(sectionURL)
          await expect(opener).toBeFocused()
          expect(await originalOpener.evaluate((element) => element.isConnected && document.activeElement === element)).toBe(true)
          await expect(section).toHaveAttribute("data-section-state", "observed")
          await expect(chain).toHaveAttribute("open", "")
          await expect(captured).toHaveAttribute("open", "")
          await expect(captured.locator("pre")).toHaveText(original.toString("utf8"))
          await expect(captured.locator("dd code")).toHaveText(digest(original))
          await expect.poll(() => main.evaluate((element, before) => Math.max(
            Math.abs(element.scrollTop - before.top), Math.abs(element.scrollLeft - before.left),
          ), position)).toBeLessThanOrEqual(1)
          expect(counts()).toEqual(explicitRead)
          regression.closedByButton = true
          Object.assign(regression, { openerRetained: true, focusReturned: true, disclosuresPreserved: true })
          regression.counts.closed = counts()

          // The native API reads this disposable CI checkout. Keep registry/manifest identical while changing real source bytes.
          const changed = Buffer.concat([original, Buffer.from("\n// Atlas section refresh regression.\n")])
          regression.refresh.changed = true
          writeFileSync(rendererPath, changed)
          regression.refresh.after = digest(changed)
          const [refreshed] = await Promise.all([
            Promise.all(paths.map((path) => page.waitForResponse((response) => matches(response, "/api/fs/read", path), { timeout: UI_TIMEOUT_MS }))),
            page.locator('[data-atlas-v2="screen-workspace"]').getByRole("button", { name: "Atualizar leitura", exact: true }).click(),
          ])
          for (const response of refreshed) {
            expect(response.status()).toBe(200)
            const path = new URL(response.url()).searchParams.get("path")!
            expect((await response.body()).equals(readFileSync(join(binding.directory, path)))).toBe(true)
          }
          await expect(section).toHaveAttribute("data-section-state", "observed")
          await expect(captured.locator("pre")).toHaveText(changed.toString("utf8"))
          await expect(captured.locator("dd code")).toHaveText(digest(changed))
          await expect(page.locator('.atw-workspace[data-atlas-experience="2"]')).toHaveAttribute("data-manifest-id", binding.manifestId)
          expect(digest(readFileSync(join(binding.directory, REGISTRY)))).toBe(registryDigest)
          await expect(section.locator(`[data-section-source="${REGISTRY}"] dd code`)).toHaveText(registryDigest)
          expect(counts()).toEqual(Object.fromEntries(paths.map((path) => [path, path === CHAIN[3] ? 2 : 1])))
          regression.counts.refreshed = counts()
          regression.state = "verified"
          checkpoint()
        } finally {
          page.off("request", observeRead)
          if (regression.refresh.changed) {
            try {
              writeFileSync(rendererPath, original)
              expect(readFileSync(rendererPath).equals(original)).toBe(true)
              regression.refresh.restored = true
            } catch (error) { failures.push(error) }
          }
          try { await originalOpener.dispose() } catch (error) { failures.push(error) }
          try { checkpoint() } catch (error) { failures.push(error) }
        }
      })
      await page.locator('[data-atlas-v2="navigation"] [data-atlas-destination="code-map"]').click()
      await expect(page).toHaveURL((url) => url.searchParams.get("surface") === "map")
      const tools = page.locator('[data-atlas-v2="navigation"] details.atw-nav-help')
      await tools.locator("summary").click()
      await expect(tools).toHaveAttribute("open", "")
      await tools.getByRole("link", { name: "Código da interface", exact: true }).click()
      await expect(page).toHaveURL((url) => url.searchParams.get("surface") === "screens")
      await expect(page.locator('[data-atlas-v2="screen-workspace"]')).toBeVisible()
    })

    await test.step("Read the real screen registration and locate its component", async () => {
      const screens = page.locator('[data-atlas-v2="screen-workspace"]')
      const chapters = screens.getByRole("navigation", { name: "Por tela", exact: true })
      const atlas = exactCode(chapters, "atlas")
      await expect(atlas).toHaveCount(1)
      await atlas.click()
      const detail = screens.locator(`[data-screen-id="${SCREEN}"]`)
      await expect(detail.locator(".ats-component code")).toHaveText(CHAIN[0])
      await expect(page).toHaveURL((url) => url.searchParams.get("screen") === SCREEN && url.searchParams.get("surface") === "screens")
      const captured = detail.locator(".ats-evidence details")
      await captured.locator("summary").click()
      await expect(captured.locator("pre")).toHaveText(registryText)
      expect(await captured.locator("pre").textContent()).toBe(registryText)
      await captured.locator("summary").click()
      await capture("screen-registration")
      await detail.getByRole("button", { name: "Localizar no mapa", exact: true }).click()
      await expect(inspector(CHAIN[0])).toHaveAttribute("data-selected-id", CHAIN[0])
      await expect(page).toHaveURL((url) => url.searchParams.get("object") === CHAIN[0] && url.searchParams.get("surface") === "map")
    })

    for (const [index, path] of CHAIN.entries()) {
      await test.step(`Read current source: ${basename(path)}`, async () => {
        const object = inspector(path)
        await expect(object).toHaveAttribute("data-selected-id", path)
        await object.getByRole("button", { name: "Fontes", exact: true }).click()
        await object.getByRole("button", { name: `Abrir fonte: ${path}`, exact: true }).click()
        const identity = sourcePanel.locator("details[data-source-identity]")
        await identity.locator("summary").focus()
        await identity.locator("summary").press("Enter")
        await expect(identity).toHaveAttribute("open", "")
        await expect(identity.locator("code[data-source-path]")).toHaveText(path)
        await expect(identity.locator("dd code").filter({ hasText: new RegExp(`^${escapeRegex(readManifest.code!.revision!)}$`) })).toHaveCount(1)
        await expect(identity.locator("dd code").filter({ hasText: new RegExp(`^${escapeRegex(binding.manifestId)}$`) })).toHaveCount(1)
        const [response] = await Promise.all([
          page.waitForResponse((result) => matches(result, "/api/fs/read", path), { timeout: UI_TIMEOUT_MS }),
          sourcePanel.getByRole("button", { name: "Ler arquivo atual", exact: true }).click(),
        ])
        const text = await saveSource(response, path)
        const displayed = sourcePanel.locator("pre.atw-code")
        await expect(displayed).toHaveText(text)
        expect(await displayed.textContent()).toBe(text)
        if (index === 0) expect(text).toContain('lazy(() => import("./v2/workspace"))')
        if (index === 1) {
          expect(text).toContain('import { AtlasWorkspaceContent } from "./workspace-content"')
          expect(text).toContain("<AtlasWorkspaceContent")
        }
        if (index === 2) {
          expect(text).toContain('import { AtlasOwnershipDocument } from "./ownership-document"')
          expect(text).toContain('props.route.view === "ownership" && props.current().spatial(props.ownId())')
          expect(text).toContain("<AtlasOwnershipDocument")
          await capture("ownership-route-source")
        }
        if (index === 3) {
          expect(text).toContain("export function AtlasOwnershipDocument")
          expect(text).toContain('data-atlas-v2="ownership-document"')
          await capture("ownership-implementation-source")
        }
        await sourcePanel.getByRole("button", { name: "Fechar", exact: true }).click()
        await expect(sourcePanel).toHaveCount(0)
        await expect(object).toHaveAttribute("data-selected-id", path)
      })

      const edge = edges[index]
      if (!edge) continue
      await test.step(`Follow native dependency to ${basename(edge.to)}`, async () => {
        const object = inspector(edge.from)
        await object.getByRole("button", { name: "Resumo", exact: true }).click()
        const relations = object.locator(".atv-object-relations")
        const adjacent = catalog.edges.filter((item) => item.relation === "depends-on" &&
          ((item.from === edge.from) !== (item.to === edge.from)))
        await expect(relations.locator("summary span")).toHaveText(String(adjacent.length))
        await relations.locator("summary").click()
        await expect(relations.locator("details")).toHaveAttribute("open", "")
        const rows = relations.locator("button.atv-relation-row")
        await expect(rows).not.toHaveCount(0)
        const pages: string[] = []
        // Scan a committed page, then wait for the visible range to advance after each pagination action.
        // This is user navigation through the list, not repeated clicking to retry a failed operation.
        while (!(await rows.locator("code").allTextContents()).includes(edge.to)) {
          const pagination = relations.getByRole("navigation", { name: "Objetos e relações", exact: true })
          const range = pagination.locator('[aria-live="polite"]')
          await expect(range).toBeVisible()
          const before = await range.innerText()
          expect(pages).not.toContain(before)
          pages.push(before)
          expect(pages.length).toBeLessThanOrEqual(adjacent.length)
          const next = pagination.getByRole("button", { name: "Próxima página", exact: true })
          await expect(next).toBeEnabled()
          await next.click()
          await expect(range).not.toHaveText(before)
        }
        const target = exactCode(relations, edge.to)
        await expect(target).toHaveCount(1)
        await target.click()
        const relation = page.locator('[data-atlas-v2="relation-inspector"]')
        const identity = JSON.stringify([edge.relation, edge.from, edge.to])
        await expect(relation).toHaveAttribute("data-selected-relation", identity)
        await expect(page).toHaveURL((url) => url.searchParams.get("relation") === identity)
        await expect(relation.locator(".atv-relation-direction button code")).toHaveText([edge.from, edge.to])
        await expect(relation.locator(".atv-relation-witnesses li")).toHaveCount(1)
        await expect(relation.locator(".atv-relation-witnesses code")).toHaveText([edge.from, edge.to])
        await expect(relation.locator(".atv-relation-witnesses small")).toHaveText("Extraído do índice de código")
        traversed.push({ ...edge, pages })
        if (edge.to === CHAIN[3]) await capture("ownership-native-relation")
        await exactCode(relation.locator(".atv-relation-direction"), edge.to).click()
        await expect(inspector(edge.to)).toHaveAttribute("data-selected-id", edge.to)
        await expect(page).toHaveURL((url) => url.searchParams.get("object") === edge.to && !url.searchParams.has("relation"))
        checkpoint()
      })
    }
    expect(sources.map((source) => source.path)).toEqual([REGISTRY, ...CHAIN])
    expect(traversed.map(({ from, to, relation, source }) => ({ from, to, relation, source }))).toEqual(edges)
    expect(pageErrors).toEqual([])
    receipt.finalSelection = CHAIN[3]
  } catch (error) {
    failures.push(error)
  } finally {
    page.off("pageerror", pageerror)
    try { await snapshotCapture?.close() } catch (error) { failures.push(error) }
    receipt.state = "cleanup-pending"
    receipt.errors = failures.map(describeError)
    try { checkpoint() } catch (error) { failures.push(error) }
    try {
      const cleanup = await native?.close()
      if (native && cleanup)
        receipt.native = { ready: native.ready, receipt: "atlas-native-receipt.json", cleanup: cleanup.state }
    } catch (error) {
      failures.push(error)
    }
    try { newStore?.close() } catch (error) { failures.push(error) }
    receipt.state = failures.length ? "blocked-or-partial" : "technical-proof-collected"
    receipt.errors = failures.map(describeError)
    try {
      checkpoint()
      await testInfo.attach("atlas-native-t2-preparation", { path: receiptPath, contentType: "application/json" })
      process.stdout.write(`ATLAS_NATIVE_EVALUATION_RECEIPT ${JSON.stringify(receipt)}\n`)
    } catch (error) {
      failures.push(error)
    }
  }
  if (failures.length) throw new AggregateError(failures, "Native T2 preparation did not complete")
})

function observeNativeSnapshot(session: CDPSession, origin: string) {
  const requests: {
    requestId: string; url: string; method: string; redirected: boolean;
    responseUrl?: string; status?: number; fromDiskCache?: boolean; fromServiceWorker?: boolean;
    encodedDataLength?: number; terminal?: "finished" | "failed"; failure?: string;
    bodyBytes?: number; bodySha256?: string;
  }[] = []
  const observation = {
    transport: "dedicated-cdp-session-original-browser-response",
    limits: { maxResourceBufferSize: 64 * 1024 * 1024, maxTotalBufferSize: 128 * 1024 * 1024 },
    detached: false,
    requests,
  }
  const request = (event: { requestId: string; request: { url: string; method: string }; redirectResponse?: unknown }) => {
    const url = new URL(event.request.url)
    if (url.origin !== origin || url.pathname !== "/api/atlas/snapshot") return
    requests.push({
      requestId: event.requestId, url: event.request.url, method: event.request.method,
      redirected: event.redirectResponse !== undefined,
    })
  }
  const response = (event: {
    requestId: string;
    response: { url: string; status: number; fromDiskCache?: boolean; fromServiceWorker?: boolean };
  }) => {
    const current = requests.find((item) => item.requestId === event.requestId)
    if (current) Object.assign(current, {
      responseUrl: event.response.url, status: event.response.status,
      fromDiskCache: event.response.fromDiskCache ?? false,
      fromServiceWorker: event.response.fromServiceWorker ?? false,
    })
  }
  const finished = (event: { requestId: string; encodedDataLength: number }) => {
    const current = requests.find((item) => item.requestId === event.requestId)
    if (current) Object.assign(current, { terminal: "finished", encodedDataLength: event.encodedDataLength })
  }
  const failed = (event: { requestId: string; errorText: string }) => {
    const current = requests.find((item) => item.requestId === event.requestId)
    if (current) Object.assign(current, { terminal: "failed", failure: event.errorText })
  }
  session.on("Network.requestWillBeSent", request)
  session.on("Network.responseReceived", response)
  session.on("Network.loadingFinished", finished)
  session.on("Network.loadingFailed", failed)
  return {
    observation,
    enable: () => session.send("Network.enable", observation.limits),
    async read(http: Response) {
      // Wait for this observer's bounded completion signal before retrieving the original body.
      await expect.poll(() => requests.map((item) => item.terminal), { timeout: UI_TIMEOUT_MS }).toEqual(["finished"])
      expect(requests).toHaveLength(1)
      const current = requests[0]!
      expect(current).toMatchObject({
        url: http.url(), responseUrl: http.url(), method: "GET", status: http.status(),
        redirected: false, fromDiskCache: false, fromServiceWorker: false,
      })
      const body = await session.send("Network.getResponseBody", { requestId: current.requestId })
      const bytes = Buffer.from(body.body, body.base64Encoded ? "base64" : "utf8")
      expect(bytes.length).toBeLessThanOrEqual(observation.limits.maxResourceBufferSize)
      Object.assign(current, { bodyBytes: bytes.length, bodySha256: digest(bytes) })
      return bytes
    },
    async close() {
      if (observation.detached) return
      session.off("Network.requestWillBeSent", request)
      session.off("Network.responseReceived", response)
      session.off("Network.loadingFinished", finished)
      session.off("Network.loadingFailed", failed)
      await session.detach()
      observation.detached = true
    },
  }
}

function digest(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex")
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function describeError(error: unknown) {
  return error instanceof Error ? error.stack ?? error.message : String(error)
}
