import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { basename, join } from "node:path"
import { expect, test, type Locator, type Response } from "@playwright/test"
import { Schema } from "effect"
import { AtlasSnapshotResult } from "@orchestra/schema/atlas-screen"
import type { ServerConnection } from "../../src/context/server"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import { ScopedKey, ServerScope } from "../../src/utils/server-scope"
import { prepareAtlasPage, startAtlasNative } from "../performance/atlas/atlas-native.fixture"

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

test.describe.configure({ retries: 0 })
test.use({ actionTimeout: UI_TIMEOUT_MS, navigationTimeout: UI_TIMEOUT_MS })

// C06/T2 facilitator preparation on the real checkout. These screenshots reveal the answer;
// they are not the blinded stimulus, human sessions, UX-FIND acceptance or performance samples.
test("Atlas 2 follows the native Ownership implementation from its screen @production-channel", async ({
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
  let native: Awaited<ReturnType<typeof startAtlasNative>> | undefined
  const receipt: Record<string, unknown> = {
    schemaVersion: 1,
    kind: "atlas-native-t2-preparation",
    state: "preparing",
    revision: process.env.GITHUB_SHA ?? null,
    decision: "C06-2026-12-01",
    target: CHAIN[3],
    chain: [REGISTRY, ...CHAIN],
    qualification: "TECHNICAL_PREPARATION_ONLY",
    humanSessions: 0,
    humanAcceptance: "NOT_GRANTED",
    c05Qualification: "NOT_ASSESSED_BY_THIS_TEST",
    screenshotsUse: "Facilitator evidence containing paths and the answer; not a blinded participant stimulus",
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
    native = await startAtlasNative(testInfo)
    const binding = native.ready
    receipt.native = { ready: binding, receipt: "atlas-native-receipt.json", cleanup: "PENDING" }
    await prepareAtlasPage(page, binding)
    // The shared fixture seeds the canonical-local layout. The ordinary production bundle can instead
    // treat this ephemeral origin as a separate server; LayoutProvider then reads Persist.serverGlobal.
    // Seed that additional key with the same real checkout selection, using the production scope contract.
    const layoutScope = ServerScope.fromServerKey(binding.origin as ServerConnection.Key)
    const layoutStorageKey = `orchestra.global.dat:${ScopedKey.from(layoutScope, "layout")}`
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
    const snapshotBytes = await snapshotHTTP.body()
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
        await expect(sourcePanel.locator("code[data-source-path]")).toHaveText(path)
        await expect(sourcePanel.locator(".atw-source-revision dd code")).toHaveText(readManifest.code!.revision!)
        await sourcePanel.locator(".atw-source-identity summary").click()
        await expect(sourcePanel.locator(".atw-source-identity dd code")).toHaveText(binding.manifestId)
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
    receipt.state = failures.length ? "blocked-or-partial" : "technical-proof-collected"
    receipt.errors = failures.map(describeError)
    try {
      checkpoint()
      await testInfo.attach("atlas-native-t2-preparation", { path: receiptPath, contentType: "application/json" })
    } catch (error) {
      failures.push(error)
    }
  }
  if (failures.length) throw new AggregateError(failures, "Native T2 preparation did not complete")
})

function digest(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex")
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function describeError(error: unknown) {
  return error instanceof Error ? error.stack ?? error.message : String(error)
}
