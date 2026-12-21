import { createHash } from "node:crypto"
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { expect, test, type BrowserContext, type Locator, type Page, type Response } from "@playwright/test"
import { Schema } from "effect"
import { AtlasHostExecuteInput, AtlasHostExecuteResult, AtlasHostOperationResult, AtlasHostPrepareResult } from "@orchestra/schema/atlas-host"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import { prepareOwnershipPage, startOwnershipNative } from "./atlas-ownership-native.fixture"

test.describe.configure({ retries: 0 })

test("Atlas 2 writes reviewed Ownership files and recovers the historical receipt across browser and host restart without rewriting @production-channel", async ({ browser }, testInfo) => {
  test.setTimeout(600_000)
  expect(process.env.CI).toBe("true")
  expect(testInfo.config.metadata.bundle).toBe("production")
  expect(testInfo.retry).toBe(0)
  expect(testInfo.repeatEachIndex).toBe(0)
  const contexts = new Set<BrowserContext>()
  const captures: { file: string; sha256: string; url: string; geometryChecks: "NOT_COLLECTED" }[] = []
  const uiResponses: { action: string; method: string; path: string; status: number; sha256: string }[] = []
  const pageErrors: string[] = []
  const receipt: Record<string, unknown> = {
    schemaVersion: 1, kind: "atlas-ownership-native-httpapi-journey", state: "INCOMPLETE",
    revision: process.env.GITHUB_SHA ?? null, bundle: testInfo.config.metadata.bundle,
    sourceKind: "native-httpapi-on-derived-source-corpus", syntheticResponses: false,
    productionStore: false, humanSessions: 0, humanAcceptance: "NOT_GRANTED", processRestart: "NOT_COLLECTED",
    captures, uiResponses, pageErrors,
    limits: ["Automation on an isolated source corpus; not installed Desktop or live owner data",
      "The later file edit is a test control, not a human session",
      "Host recovery covers one graceful isolated process restart; crash and power-loss recovery are not covered",
      "Captures have no geometry audit or human visual acceptance",
      "Local materialization does not qualify Git publication or agent delivery"],
  }
  let native: Awaited<ReturnType<typeof startOwnershipNative>> | undefined
  let completed = false
  let journalBeforeRestart: unknown
  const capture = async (page: Page, name: string) => {
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    const file = `atlas-own-native-${name}.png`
    const path = testInfo.outputPath(file)
    const bytes = await page.screenshot({ path, fullPage: false, animations: "disabled" })
    captures.push({ file, sha256: digest(bytes), url: new URL(page.url()).pathname + new URL(page.url()).search,
      geometryChecks: "NOT_COLLECTED" })
    await testInfo.attach(file, { path, contentType: "image/png" })
  }
  const recordResponse = async (response: Response, action: string) => {
    expect(response.status()).toBe(200)
    uiResponses.push({ action, method: response.request().method(), path: new URL(response.url()).pathname,
      status: response.status(), sha256: digest(await response.body()) })
    return response.json() as Promise<unknown>
  }
  try {
    native = await startOwnershipNative(testInfo)
    const binding = native.ready
    receipt.binding = binding
    const openPage = async () => {
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1,
        locale: "pt-BR", colorScheme: "light", reducedMotion: "reduce", serviceWorkers: "block" })
      contexts.add(context)
      const page = await context.newPage()
      page.setDefaultTimeout(30_000)
      page.setDefaultNavigationTimeout(60_000)
      page.on("pageerror", (error) => pageErrors.push(error.message))
      await prepareOwnershipPage(page, binding)
      return { page, context }
    }
    const matches = (response: Response, path: string, method = "GET") =>
      new URL(response.url()).origin === binding.origin && new URL(response.url()).pathname === path &&
      response.request().method() === method &&
      new URL(response.url()).searchParams.get("location[directory]") === binding.directory
    const first = await openPage()
    const page = first.page
    await page.goto(new URL(atlasHref("ownership", "", { experience: "2", scope: binding.scope,
      target: binding.scope, own: binding.anchor, object: binding.anchor, impact: binding.anchor }), binding.origin).href)
    const workspace = page.locator('.atw-workspace[data-atlas-experience="2"]')
    const document = workspace.locator('[data-atlas-v2="ownership-document"]')
    await expect(workspace).toHaveAttribute("data-manifest-id", binding.manifestId)
    await expect(document).toHaveAttribute("data-scope-id", binding.anchor)
    await expect(document.locator('.atv-evidence-row[data-state="unknown"]')).toHaveCount(2)
    await document.getByRole("button", { name: "Preparar arquivos locais", exact: true }).click()
    const preparation = workspace.locator('[data-atlas-v2="host-preparation"]')
    await expect(workspace.locator(".atw-panel-head")).toContainText("Arquivos locais de responsabilidades")
    await expect(preparation.getByRole("button", { name: "Preparar prévia", exact: true })).toBeEnabled()
    await expect(preparation.getByRole("combobox")).toHaveCount(0)
    const preparing = page.waitForResponse((response) => matches(response, "/api/atlas/workspace/prepare", "POST"))
    await preparation.getByRole("button", { name: "Preparar prévia", exact: true }).click()
    const preparedResponse = await preparing
    expect(preparedResponse.request().postDataJSON()).toEqual({ request: {
      kind: "ownership", scope: binding.anchor, expectedManifestId: binding.manifestId,
    } })
    const preparedBody = await recordResponse(preparedResponse, "UI prepare click")
    expect(preparedBody).toMatchObject({ location: { directory: binding.directory, project: { id: binding.projectId } } })
    const prepared = Schema.decodeUnknownSync(Schema.Struct({ data: AtlasHostPrepareResult }))(preparedBody).data
    if (prepared.state !== "prepared") throw new Error(`Native preparation blocked: ${JSON.stringify(prepared)}`)
    const preview = prepared.preview
    expect(preview).toMatchObject({ kind: "ownership", target: binding.anchor, member: null,
      mode: null, manifestId: binding.manifestId, memoryManifestId: null })
    expect(preview.files.length).toBeGreaterThan(1)
    expect(preview.files.map((file) => file.path)).toContain("OWN-SNAPSHOT.json")
    await expect(preparation.locator(".ath-target-path")).toHaveText(binding.anchor)
    await expect(preparation.locator('.ath-stages li[aria-current="step"]')).toContainText("Revisar")
    for (const file of preview.files) {
      expect(resolve(binding.directory, file.path).startsWith(`${binding.directory}/`)).toBe(true)
      expect(file.beforeDigest).toBeNull()
      expect(existsSync(join(binding.directory, file.path))).toBe(false)
      const detail = preparation.locator("details.ath-prompt").filter({ has: page.locator("summary code", {
        hasText: new RegExp(`^${file.path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`),
      }) })
      await expect(detail).toHaveCount(1)
      await expect(detail.locator("summary small")).toHaveText("Criar arquivo")
      await detail.locator(":scope > summary").click()
      await expect(detail.locator("pre")).toHaveText(file.content)
      await detail.locator(".ath-file-identity > summary").click()
      await expect(detail.locator("dd code")).toHaveText(["∅", file.afterDigest])
      await detail.locator(":scope > summary").click()
    }
    await expect(preparation.getByRole("button", { name: "Gravar arquivos revisados", exact: true })).toBeEnabled()
    await expect(preparation.getByRole("button", { name: "Abrir sessão", exact: true })).toHaveCount(0)
    expect(native.readReceipt()).toMatchObject({ counts: { prepare: 1, execute: 0 }, sessionsBefore: { count: 0 } })
    await preparation.locator(".ath-summary").scrollIntoViewIfNeeded()
    await capture(page, "reviewed-preview")

    const executing = page.waitForResponse((response) => matches(response, "/api/atlas/workspace/execute", "POST"))
    await preparation.getByRole("button", { name: "Gravar arquivos revisados", exact: true }).click()
    const executedResponse = await executing
    const intent = Schema.decodeUnknownSync(AtlasHostExecuteInput)(executedResponse.request().postDataJSON())
    expect(intent).toEqual({ operationId: expect.any(String), preparedDigest: preview.preparedDigest,
      destination: "worktree", start: false })
    const executedBody = await recordResponse(executedResponse, "UI local file write click")
    expect(executedBody).toMatchObject({ location: { directory: binding.directory, project: { id: binding.projectId } } })
    const executed = Schema.decodeUnknownSync(Schema.Struct({ data: AtlasHostExecuteResult }))(executedBody).data
    if (executed.state !== "ok") throw new Error(`Native execution did not confirm files: ${JSON.stringify(executed)}`)
    expect(executed).toMatchObject({ state: "ok", reconciled: false, receipt: {
      kind: "ownership", state: "materialized", operationId: intent.operationId, preparedDigest: preview.preparedDigest,
      sessionId: null, messageId: null, started: false, reason: null, paths: preview.files.map((file) => file.path),
    } })
    const confirmed = preparation.locator('.ath-receipt[data-state="materialized"]')
    await expect(confirmed.getByRole("heading", { name: "Arquivos locais confirmados", exact: true })).toBeVisible()
    await expect(confirmed).toContainText(intent.operationId)
    await reviewReceiptDetails(confirmed, intent.operationId, preview.files.map((file) => file.path))
    await expect(preparation.locator('.ath-stages li[data-complete="true"]')).toHaveCount(3)
    await expect(preparation.getByRole("button", { name: "Gravar arquivos revisados", exact: true })).toHaveCount(0)
    const afterWrite = preview.files.map((file) => {
      expect(readFileSync(join(binding.directory, file.path), "utf8")).toBe(file.content)
      return fingerprint(binding.directory, file.path)
    })
    const readback = Schema.decodeUnknownSync(Schema.Struct({ state: Schema.Literal("ready"), sourceRevision: Schema.String,
      units: Schema.Array(Schema.Struct({ unit: Schema.String, path: Schema.String, sha256: Schema.String })) }))(native.readReceipt().readback)
    expect(readback.sourceRevision).toBe(binding.corpusRevision)
    expect(readback.units.some((unit) => unit.unit === binding.anchor)).toBe(true)
    for (const unit of readback.units) {
      const file = preview.files.find((entry) => entry.path === unit.path)
      expect(file, `Reviewed output for native readback unit ${unit.unit}`).toBeDefined()
      expect(unit.sha256).toBe(digest(file!.content))
    }
    receipt.original = { intent, receipt: executed.receipt, manifestId: preview.manifestId,
      governanceManifestId: preview.governanceManifestId, afterWrite, readback }
    await confirmed.scrollIntoViewIfNeeded()
    await capture(page, "files-materialized")
    await workspace.locator(".atw-panel-head").getByRole("button", { name: "Fechar", exact: true }).click()
    await expect(preparation).toHaveCount(0)
    await expect(document.locator('.atv-evidence-row[data-state="unknown"]')).toHaveCount(2)
    await expect(document.locator('.atv-evidence-row[data-state="verified"]')).toHaveCount(0)
    const navigation = page.locator('[data-atlas-v2="navigation"]')
    await navigation.locator("details > summary").click()
    const activityResponse = page.waitForResponse((response) => matches(response, "/api/atlas/workspace/activity"))
    await navigation.getByRole("link", { name: "Atividade", exact: true }).click()
    expect(await recordResponse(await activityResponse, "UI Activity navigation")).toMatchObject({ data: { receipts: [executed.receipt] } })
    const recorded = workspace.locator(`article[data-operation-id="${intent.operationId}"]`)
    await expect(recorded).toHaveAttribute("data-outcome", "materialized")
    await expect(recorded.getByRole("heading", { name: "Arquivos locais de responsabilidades", exact: true })).toBeVisible()
    await expect(recorded.getByRole("button", { name: "Abrir sessão", exact: true })).toHaveCount(0)
    await expect(recorded.getByRole("button", { name: "Abrir operação registrada", exact: true })).toBeEnabled()
    await recorded.scrollIntoViewIfNeeded()
    await capture(page, "activity-receipt")

    const edited = preview.files.find((file) => file.path !== "OWN-SNAPSHOT.json")!
    const editedContent = `${edited.content}\nLocal edit after the confirmed native write (test control).\n`
    writeFileSync(join(binding.directory, edited.path), editedContent)
    const afterEdit = preview.files.map((file) => fingerprint(binding.directory, file.path))
    await first.context.close()
    contexts.delete(first.context)
    const fresh = await openPage()
    const freshActivity = fresh.page.waitForResponse((response) => matches(response, "/api/atlas/workspace/activity"))
    await fresh.page.goto(new URL(atlasHref("activity", "", { experience: "2", scope: binding.scope,
      target: binding.scope, own: binding.anchor, object: binding.anchor }), binding.origin).href)
    expect(await recordResponse(await freshActivity, "Fresh browser Activity read")).toMatchObject({ data: { receipts: [executed.receipt] } })
    const freshWorkspace = fresh.page.locator('.atw-workspace[data-atlas-experience="2"]')
    const freshRecord = freshWorkspace.locator(`article[data-operation-id="${intent.operationId}"]`)
    await expect(freshRecord).toHaveAttribute("data-outcome", "materialized")
    await expect(freshRecord.getByRole("button", { name: "Abrir operação registrada", exact: true })).toBeEnabled()
    // The initial write may read its in-flight operation before a receipt enters the UI cache. Recovery must add its own GET.
    const readsBeforeRecovery = Schema.decodeUnknownSync(Schema.Struct({ counts: Schema.Struct({ operationReads: Schema.Number }) }))(
      native.readReceipt(),
    ).counts.operationReads
    const recoveredResponse = fresh.page.waitForResponse((response) => matches(response,
      `/api/atlas/workspace/operations/${encodeURIComponent(intent.operationId)}`))
    await freshRecord.getByRole("button", { name: "Abrir operação registrada", exact: true }).click()
    const recoveredBody = await recordResponse(await recoveredResponse, "Fresh browser opens original operation")
    expect(recoveredBody).toMatchObject({ location: { directory: binding.directory, project: { id: binding.projectId } } })
    const recovered = Schema.decodeUnknownSync(Schema.Struct({ data: AtlasHostOperationResult }))(recoveredBody).data
    expect(recovered).toEqual({ state: "ok", request: intent, preview, receipt: executed.receipt })
    const freshPreparation = freshWorkspace.locator('[data-atlas-v2="host-preparation"]')
    const historical = freshPreparation.locator('.ath-receipt[data-state="materialized"]')
    await expect(freshWorkspace.locator(".atw-panel-head")).toContainText("Arquivos locais de responsabilidades")
    await expect(historical).toContainText(intent.operationId)
    await reviewReceiptDetails(historical, intent.operationId, preview.files.map((file) => file.path))
    await expect(freshPreparation.getByRole("button", { name: "Gravar arquivos revisados", exact: true })).toHaveCount(0)
    await expect(freshPreparation.getByRole("button", { name: "Verificar e continuar operação", exact: true })).toHaveCount(0)
    await expect(freshPreparation.getByRole("button", { name: "Abrir sessão", exact: true })).toHaveCount(0)
    expect(readFileSync(join(binding.directory, edited.path), "utf8")).toBe(editedContent)
    const afterRecovery = preview.files.map((file) => fingerprint(binding.directory, file.path))
    expect(afterRecovery).toEqual(afterEdit)
    expect(native.readReceipt()).toMatchObject({ counts: {
      prepare: 1, execute: 1, operationReads: readsBeforeRecovery + 1, sessionMutations: 0,
    } })
    receipt.recovery = { browserContext: "new", route: "Activity to original operation", operationId: intent.operationId,
      editedPath: edited.path, editOrigin: "explicit test control", afterEdit, afterRecovery, historicalPreviewRetained: true,
      operationReads: { before: readsBeforeRecovery, after: readsBeforeRecovery + 1 },
      allFileBytesAndStatUnchangedOnRecovery: true, processRestart: "NOT_COLLECTED" }
    await historical.scrollIntoViewIfNeeded()
    await capture(fresh.page, "historical-recovery")

    await fresh.context.close()
    contexts.delete(fresh.context)
    const restarted = await native.restart()
    expect(restarted.before).toMatchObject({ state: "completed", serverClosed: true,
      counts: { prepare: 1, execute: 1, sessionMutations: 0 },
      sessionsBefore: { count: 0 }, sessionsAfter: { count: 0 }, observationErrors: [] })
    expect(restarted.ready.processId).not.toBe(binding.processId)
    expect(restarted.ready).toMatchObject({ origin: binding.origin, directory: binding.directory,
      projectId: binding.projectId, accessContextId: binding.accessContextId, corpusRevision: binding.corpusRevision })
    journalBeforeRestart = restarted.before.hostJournal
    expect(native.readReceipt()).toMatchObject({ processRestart: "REOPENED_EXISTING_STORE", seedActions: [],
      counts: { prepare: 0, execute: 0, operationReads: 0, sessionMutations: 0 }, sessionsBefore: { count: 0 } })
    const afterRestart = await openPage()
    const restartActivity = afterRestart.page.waitForResponse((response) => matches(response, "/api/atlas/workspace/activity"))
    await afterRestart.page.goto(new URL(atlasHref("activity", "", { experience: "2", scope: binding.scope,
      target: binding.scope, own: binding.anchor, object: binding.anchor }), binding.origin).href)
    expect(await recordResponse(await restartActivity, "Restarted host Activity read")).toMatchObject({
      location: { directory: binding.directory, project: { id: binding.projectId } }, data: { receipts: [executed.receipt] },
    })
    const restartWorkspace = afterRestart.page.locator('.atw-workspace[data-atlas-experience="2"]')
    const restartRecord = restartWorkspace.locator(`article[data-operation-id="${intent.operationId}"]`)
    await expect(restartRecord).toHaveAttribute("data-outcome", "materialized")
    await expect(restartRecord.getByRole("button", { name: "Abrir operação registrada", exact: true })).toBeEnabled()
    const restartedOperation = afterRestart.page.waitForResponse((response) => matches(response,
      `/api/atlas/workspace/operations/${encodeURIComponent(intent.operationId)}`))
    await restartRecord.getByRole("button", { name: "Abrir operação registrada", exact: true }).click()
    const restartBody = await recordResponse(await restartedOperation, "Restarted host opens persisted operation")
    expect(restartBody).toMatchObject({ location: { directory: binding.directory, project: { id: binding.projectId } } })
    expect(Schema.decodeUnknownSync(Schema.Struct({ data: AtlasHostOperationResult }))(restartBody).data)
      .toEqual({ state: "ok", request: intent, preview, receipt: executed.receipt })
    const restartPreparation = restartWorkspace.locator('[data-atlas-v2="host-preparation"]')
    const restartHistorical = restartPreparation.locator('.ath-receipt[data-state="materialized"]')
    await expect(restartWorkspace.locator(".atw-panel-head")).toContainText("Arquivos locais de responsabilidades")
    await expect(restartHistorical).toContainText(intent.operationId)
    await reviewReceiptDetails(restartHistorical, intent.operationId, preview.files.map((file) => file.path))
    await expect(restartPreparation.getByRole("button", { name: "Gravar arquivos revisados", exact: true })).toHaveCount(0)
    await expect(restartPreparation.getByRole("button", { name: "Verificar e continuar operação", exact: true })).toHaveCount(0)
    await expect(restartPreparation.getByRole("button", { name: "Abrir sessão", exact: true })).toHaveCount(0)
    const afterRestartRecovery = preview.files.map((file) => fingerprint(binding.directory, file.path))
    expect(afterRestartRecovery).toEqual(afterEdit)
    expect(native.readReceipt()).toMatchObject({ counts: {
      prepare: 0, execute: 0, operationReads: 1, sessionMutations: 0,
    } })
    receipt.restart = { mode: "graceful-isolated-process-restart", previousReady: restarted.previousReady,
      ready: restarted.ready, previousHost: restarted.before, operationId: intent.operationId,
      requestAndPreviewAndReceiptUnchanged: true, reseeded: false, afterEdit, afterRestartRecovery,
      allFileBytesAndStatUnchangedOnRecovery: true, newPrepareRequests: 0, newExecuteRequests: 0 }
    receipt.processRestart = "GRACEFUL_RESTART_QUALIFIED"
    await restartHistorical.scrollIntoViewIfNeeded()
    await capture(afterRestart.page, "restarted-host-historical-recovery")
    const discard = restartPreparation.getByRole("group", { name: "Descartar prévia", exact: true })
    await expect(discard).toHaveAccessibleDescription(
      "Descartar remove apenas esta prévia. Os arquivos já gravados permanecem no projeto.",
    )
    await discard.scrollIntoViewIfNeeded()
    await expect(discard.getByText(
      "Descartar remove apenas esta prévia. Os arquivos já gravados permanecem no projeto.", { exact: true },
    )).toBeInViewport({ ratio: 1 })
    await expect(discard.getByRole("button", { name: "Descartar prévia", exact: true })).toBeInViewport({ ratio: 1 })
    await capture(afterRestart.page, "confirmed-discard-explained")
    await discard.getByRole("button", { name: "Descartar prévia", exact: true }).click()
    await expect(restartPreparation).toHaveCount(0)
    await expect(restartRecord).toHaveAttribute("data-outcome", "materialized")
    const afterDiscard = preview.files.map((file) => fingerprint(binding.directory, file.path))
    expect(afterDiscard).toEqual(afterEdit)
    expect(readFileSync(join(binding.directory, edited.path), "utf8")).toBe(editedContent)
    expect(native.readReceipt()).toMatchObject({ counts: {
      prepare: 0, execute: 0, operationReads: 1, sessionMutations: 0,
    } })
    receipt.discard = { operationId: intent.operationId, previewRemoved: true, afterDiscard,
      allFileBytesAndStatUnchanged: true, newPrepareRequests: 0, newExecuteRequests: 0 }
    expect(pageErrors).toEqual([])
    completed = true
  } catch (error) {
    receipt.failure = error instanceof Error ? error.stack ?? error.message : String(error)
    throw error
  } finally {
    let closed = false
    try {
      try {
        await Promise.all([...contexts].map((context) => context.close()))
      } finally {
        if (native) {
          const host = await native.close()
          receipt.host = host
          if (completed) {
            expect(host).toMatchObject({ state: "completed", serverClosed: true, observationErrors: [],
              counts: { prepare: 0, execute: 0, sessionMutations: 0 },
              sessionsBefore: { count: 0 }, sessionsAfter: { count: 0 },
              hostJournal: { prepared: [expect.objectContaining({ file: expect.any(String) })],
                operations: [expect.objectContaining({ file: expect.any(String) })] } })
            expect(host?.hostJournal).toEqual(journalBeforeRestart)
          }
        }
      }
      closed = true
    } finally {
      receipt.state = completed && closed ? "COMPLETED" : "INCOMPLETE"
      const path = testInfo.outputPath("atlas-ownership-native-journey.json")
      writeFileSync(path, JSON.stringify(receipt, null, 2) + "\n")
      await testInfo.attach("atlas-ownership-native-journey", { path, contentType: "application/json" })
    }
  }
})

async function reviewReceiptDetails(receipt: Locator, operationId: string, paths: readonly string[]) {
  const files = receipt.locator(".ath-receipt-file")
  await expect(receipt.locator(".ath-receipt-count")).toHaveText(`Destinos de arquivos no comprovante: ${paths.length}`)
  await expect(files).toHaveCount(paths.length)
  await expect(receipt.locator("[data-source-path]")).toHaveText([...paths])
  for (const [index, path] of paths.entries()) {
    const detail = files.nth(index)
    const summary = detail.locator(":scope > summary")
    await expect(summary.locator("strong")).toHaveText(path.split("/").at(-1)!)
    await expect(summary).toContainText("Destino completo")
    await expect(summary).toHaveAccessibleName(`Destino completo de ${path}`)
    await expect(detail).toHaveJSProperty("open", false)
    await summary.focus()
    await summary.press("Enter")
    await expect(summary).toBeFocused()
    const copy = detail.getByRole("button", { name: `Copiar ${path}`, exact: true })
    await copy.focus()
    await expect(copy).toBeFocused()
    await expect(detail.locator("[data-source-path]")).toHaveText(path)
    await expect(detail.locator("[data-source-path]")).toBeInViewport({ ratio: 1 })
    await summary.focus()
    await summary.press("Enter")
    await expect(detail).toHaveJSProperty("open", false)
  }
  const identity = receipt.locator(".ath-receipt-identities")
  const summary = identity.locator(":scope > summary")
  await expect(summary).toHaveText("Identidade completa da operação")
  await summary.focus()
  await summary.press("Enter")
  await expect(summary).toBeFocused()
  await expect(identity.locator("code")).toHaveText(operationId)
  await identity.getByRole("button", { name: "Copiar Operação", exact: true }).focus()
  await expect(identity.locator("code")).toBeInViewport({ ratio: 1 })
  await summary.focus()
  await summary.press("Enter")
  await expect(identity).toHaveJSProperty("open", false)
}

function fingerprint(directory: string, path: string) {
  const file = join(directory, path)
  const bytes = readFileSync(file)
  const stat = statSync(file)
  return { path, bytes: bytes.length, sha256: digest(bytes), inode: stat.ino, modifiedMs: stat.mtimeMs }
}

function digest(value: string | Uint8Array) {
  return createHash("sha256").update(value).digest("hex")
}
