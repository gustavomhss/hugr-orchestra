import { createHash } from "node:crypto"
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { expect, test, type Response } from "@playwright/test"
import { Schema } from "effect"
import { AtlasHostExecuteInput, AtlasHostExecuteResult, AtlasHostPrepareResult } from "@orchestra/schema/atlas-host"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import { prepareOwnershipPage, startOwnershipNative } from "./atlas-ownership-native.fixture"

test.describe.configure({ retries: 0 })
test.use({ viewport: { width: 1440, height: 1000 }, locale: "pt-BR", colorScheme: "light",
  contextOptions: { reducedMotion: "reduce", serviceWorkers: "block" } })

test("Atlas 2 keeps the selected native project and preparation after the previous server returns a late admission refusal @production-channel", async ({ page }, testInfo) => {
  test.setTimeout(600_000)
  expect(process.env.CI).toBe("true")
  expect(testInfo.config.metadata.bundle).toBe("production")
  expect(testInfo.retry).toBe(0)
  const hosts: Awaited<ReturnType<typeof startOwnershipNative>>[] = []
  const release = Promise.withResolvers<void>()
  const nativeRefusal = Promise.withResolvers<{ body: unknown; bytes: Uint8Array; intent: typeof AtlasHostExecuteInput.Type }>()
  const captures: { file: string; sha256: string; url: string }[] = []
  const pageErrors: string[] = []
  const navigations: string[] = []
  const receipt: Record<string, unknown> = { schemaVersion: 1, kind: "atlas-native-project-server-switch",
    state: "INCOMPLETE", revision: process.env.GITHUB_SHA ?? null, bundle: testInfo.config.metadata.bundle,
    sourceKind: "native-httpapi-on-two-derived-source-corpora", syntheticApiResponses: false,
    productionStore: false, humanSessions: 0, captures, pageErrors, navigations,
    limits: ["Two isolated native hosts; not the installed Desktop or live owner data",
      "Test control temporarily removes only the original isolated preparation file",
      "The response gate relays the real native refusal unchanged after project/server selection",
      "The native corpora contain declared test territories; they do not confer production authority",
      "No geometry audit, human acceptance, crash recovery, Git publication or agent delivery is claimed"] }
  let held: { path: string; hidden: string; sha256: string } | undefined
  let completed = false
  const capture = async (name: string) => {
    const file = `atlas-native-project-switch-${name}.png`
    const path = testInfo.outputPath(file)
    const bytes = await page.screenshot({ path, fullPage: false, animations: "disabled" })
    captures.push({ file, sha256: digest(bytes), url: page.url() })
    await testInfo.attach(file, { path, contentType: "image/png" })
  }
  page.on("pageerror", (error) => pageErrors.push(error.message))
  try {
    const first = await startOwnershipNative(testInfo, "project-a")
    hosts.push(first)
    const second = await startOwnershipNative(testInfo, "project-b")
    hosts.push(second)
    receipt.bindings = { first: first.ready, second: second.ready }
    expect(first.ready.processId).not.toBe(second.ready.processId)
    expect(first.ready.origin).not.toBe(second.ready.origin)
    expect(first.ready.directory).not.toBe(second.ready.directory)
    expect(first.ready.projectId).not.toBe(second.ready.projectId)
    expect(first.ready.manifestId).not.toBe(second.ready.manifestId)
    const matches = (response: Response, host: typeof first, path: string, method = "GET") =>
      new URL(response.url()).origin === host.ready.origin && new URL(response.url()).pathname === path &&
      new URL(response.url()).searchParams.get("location[directory]") === host.ready.directory &&
      response.request().method() === method
    await prepareOwnershipPage(page, first.ready, [second.ready])
    await page.goto(new URL(atlasHref("ownership", "", { experience: "2", scope: first.ready.scope,
      target: first.ready.scope, own: first.ready.anchor, object: first.ready.anchor }), first.ready.origin).href)
    const workspace = page.locator('.atw-workspace[data-atlas-experience="2"]')
    const ownership = workspace.locator('[data-atlas-v2="ownership-document"]')
    const preparation = workspace.locator('[data-atlas-v2="host-preparation"]')
    const profile = page.locator('[data-component="orchestra-sidebar"]')
      .getByRole("button", { name: "Escolher projeto", exact: true })
    await expect(workspace).toHaveAttribute("data-manifest-id", first.ready.manifestId)
    await expect(ownership).toHaveAttribute("data-scope-id", first.ready.anchor)
    await expect(profile.locator("small")).toHaveAttribute("title", first.ready.directory)
    await ownership.getByRole("button", { name: "Preparar arquivos locais", exact: true }).click()
    const preparing = page.waitForResponse((response) => matches(response, first, "/api/atlas/workspace/prepare", "POST"))
    await preparation.getByRole("button", { name: "Preparar prévia", exact: true }).click()
    const firstPreparedResponse = await preparing
    expect(firstPreparedResponse.status()).toBe(200)
    const firstPreparedBody: unknown = await firstPreparedResponse.json()
    expect(firstPreparedBody).toMatchObject({ location: { directory: first.ready.directory, project: { id: first.ready.projectId } } })
    const firstPrepared = Schema.decodeUnknownSync(Schema.Struct({ data: AtlasHostPrepareResult }))(firstPreparedBody).data
    if (firstPrepared.state !== "prepared") throw new Error("The first native project did not prepare its Ownership preview")
    await expect(preparation.getByRole("button", { name: "Gravar arquivos revisados", exact: true })).toBeEnabled()
    expect(first.ready.historyDirectory.startsWith(`${dirname(first.ready.directory)}/`)).toBe(true)
    const originalPath = join(first.ready.historyDirectory, "prepared", `${firstPrepared.preview.preparedDigest}.json`)
    held = { path: originalPath, hidden: `${originalPath}.held-by-test`, sha256: digest(readFileSync(originalPath)) }
    renameSync(held.path, held.hidden)
    expect(existsSync(held.path)).toBe(false)
    receipt.control = { kind: "temporary-removal-of-isolated-preparation", preparedDigest: firstPrepared.preview.preparedDigest,
      originalSha256: held.sha256, restored: false }
    await page.route((url) => url.origin === first.ready.origin && url.pathname === "/api/atlas/workspace/execute", async (route) => {
      if (route.request().method() !== "POST") return route.fallback()
      try {
        const intent = Schema.decodeUnknownSync(AtlasHostExecuteInput)(route.request().postDataJSON())
        const response = await route.fetch({ maxRetries: 0 })
        expect(response.status()).toBe(200)
        const bytes = await response.body()
        const body: unknown = await response.json()
        expect(body).toMatchObject({ location: { directory: first.ready.directory, project: { id: first.ready.projectId } } })
        expect(Schema.decodeUnknownSync(Schema.Struct({ data: AtlasHostExecuteResult }))(body).data)
          .toEqual({ state: "blocked", reason: "preparation-unavailable", details: [] })
        nativeRefusal.resolve({ body, bytes, intent })
        await release.promise
        // Preserve the exact native status, headers and body; only delivery timing is controlled by this test.
        await route.fulfill({ response })
      } catch (error) {
        nativeRefusal.reject(error)
        throw error
      }
    })
    page.on("request", (request) => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) navigations.push(request.url())
    })
    await preparation.getByRole("button", { name: "Gravar arquivos revisados", exact: true }).click()
    const refused = await nativeRefusal.promise
    await expect(preparation).toHaveAttribute("aria-busy", "true")
    expect(new URL(page.url()).searchParams.get("hostOperation")).toBe(refused.intent.operationId)
    renameSync(held.hidden, held.path)
    expect(digest(readFileSync(held.path))).toBe(held.sha256)
    receipt.control = { ...(receipt.control as Record<string, unknown>), restored: true }
    expect(first.readReceipt()).toMatchObject({ counts: { prepare: 1, execute: 1, sessionMutations: 0 } })

    await profile.click()
    const picker = page.locator('[data-component="orchestra-profile-picker"]')
    const secondChoice = picker.getByRole("menuitemradio", { name: "project-b", exact: true })
    await expect(secondChoice).toBeEnabled()
    const secondRead = page.waitForResponse((response) => matches(response, second, "/api/atlas/snapshot"))
    await secondChoice.click()
    const secondReadResponse = await secondRead
    expect(secondReadResponse.status()).toBe(200)
    expect(await secondReadResponse.json()).toMatchObject({ location: { directory: second.ready.directory,
      project: { id: second.ready.projectId } }, data: { readManifest: { manifestId: second.ready.manifestId,
      projectId: second.ready.projectId } } })
    await expect(profile.locator("small")).toHaveAttribute("title", second.ready.directory)
    await expect(workspace).toHaveAttribute("data-manifest-id", second.ready.manifestId)
    await expect(ownership).toHaveAttribute("data-scope-id", second.ready.anchor)
    await ownership.getByRole("button", { name: "Preparar arquivos locais", exact: true }).click()
    const preparingSecond = page.waitForResponse((response) => matches(response, second, "/api/atlas/workspace/prepare", "POST"))
    await preparation.getByRole("button", { name: "Preparar prévia", exact: true }).click()
    const secondPreparedResponse = await preparingSecond
    expect(secondPreparedResponse.status()).toBe(200)
    const secondPreparedBody: unknown = await secondPreparedResponse.json()
    expect(secondPreparedBody).toMatchObject({ location: { directory: second.ready.directory, project: { id: second.ready.projectId } } })
    const secondPrepared = Schema.decodeUnknownSync(Schema.Struct({ data: AtlasHostPrepareResult }))(secondPreparedBody).data
    if (secondPrepared.state !== "prepared") throw new Error("The selected native project did not prepare its Ownership preview")
    expect(secondPrepared.preview.manifestId).toBe(second.ready.manifestId)
    expect(secondPrepared.preview.preparedDigest).not.toBe(firstPrepared.preview.preparedDigest)
    await expect(preparation.locator(".ath-target-path")).toHaveText(second.ready.anchor)
    await expect(preparation.getByRole("button", { name: "Gravar arquivos revisados", exact: true })).toBeEnabled()
    const selectedUrl = page.url()
    expect(new URL(selectedUrl).searchParams.get("preparedRead")).toBe(second.ready.manifestId)
    expect(new URL(selectedUrl).searchParams.get("hostOperation")).toBeNull()
    await capture("selected-project-before-late-response")

    const delivered = page.waitForResponse((response) => matches(response, first, "/api/atlas/workspace/execute", "POST"))
    release.resolve()
    const lateResponse = await delivered
    await lateResponse.finished()
    expect(lateResponse.status()).toBe(200)
    expect(digest(await lateResponse.body())).toBe(digest(refused.bytes))
    // No navigation, click or scroll repair follows delivery of the previous owner's response.
    await expect(page).toHaveURL(selectedUrl)
    await expect(profile.locator("small")).toHaveAttribute("title", second.ready.directory)
    await expect(workspace).toHaveAttribute("data-manifest-id", second.ready.manifestId)
    await expect(preparation.locator(".ath-target-path")).toHaveText(second.ready.anchor)
    await expect(preparation.getByRole("button", { name: "Gravar arquivos revisados", exact: true })).toBeEnabled()
    await expect(preparation).toHaveAttribute("aria-busy", "false")
    await expect(preparation.locator(".ath-error")).toHaveCount(0)
    await expect(preparation).not.toContainText(refused.intent.operationId)
    await capture("selected-project-after-late-response")
    await expect(page).toHaveURL(selectedUrl)
    expect(navigations, "Project/server selection must stay in the original SPA document").toEqual([])
    expect(pageErrors).toEqual([])
    expect(first.readReceipt()).toMatchObject({ counts: { prepare: 1, execute: 1, sessionMutations: 0 } })
    expect(second.readReceipt()).toMatchObject({ counts: { prepare: 1, execute: 0, sessionMutations: 0 } })
    for (const file of firstPrepared.preview.files) expect(existsSync(join(first.ready.directory, file.path))).toBe(false)
    for (const file of secondPrepared.preview.files) expect(existsSync(join(second.ready.directory, file.path))).toBe(false)
    receipt.result = { previousIntent: refused.intent, nativeRefusal: refused.body, responseSha256: digest(refused.bytes),
      selectedProjectId: second.ready.projectId, selectedManifestId: second.ready.manifestId,
      selectedPreparedDigest: secondPrepared.preview.preparedDigest, selectedUrl,
      navigationPreserved: true, secondProjectExecuteRequests: 0, noGeneratedFiles: true }
    completed = true
  } catch (error) {
    receipt.failure = error instanceof Error ? error.stack ?? error.message : String(error)
    throw error
  } finally {
    let closed = false
    try {
      release.resolve()
      try {
        if (held && existsSync(held.hidden)) renameSync(held.hidden, held.path)
        await page.unrouteAll({ behavior: "wait" })
        await page.close()
      } finally {
        const results = await Promise.allSettled(hosts.map((host) => host.close()))
        receipt.hosts = results.map((result) => result.status === "fulfilled" ? result.value : { error: String(result.reason) })
        const failures = results.filter((result) => result.status === "rejected")
        if (failures.length) throw new AggregateError(failures.map((result) => result.reason), "Native project hosts did not close cleanly")
        if (completed) {
          for (const result of results) {
            if (result.status !== "fulfilled") continue
            expect(result.value).toMatchObject({ state: "completed", serverClosed: true, observationErrors: [],
              sessionsBefore: { count: 0 }, sessionsAfter: { count: 0 },
              hostJournal: { prepared: [expect.objectContaining({ file: expect.any(String) })], operations: [] } })
          }
        }
      }
      closed = true
    } finally {
      receipt.state = completed && closed ? "COMPLETED" : "INCOMPLETE"
      const path = testInfo.outputPath("atlas-native-project-switch-journey.json")
      writeFileSync(path, JSON.stringify(receipt, null, 2) + "\n")
      await testInfo.attach("atlas-native-project-switch-journey", { path, contentType: "application/json" })
    }
  }
})

function digest(value: string | Uint8Array) {
  return createHash("sha256").update(value).digest("hex")
}
