import { createHash } from "node:crypto"
import type { Page } from "@playwright/test"
import { Schema } from "effect"
import { AtlasQueryInput, AtlasQueryPlanInput } from "@orchestra/schema/atlas-query"
import { AtlasImpactInput } from "@orchestra/schema/atlas-impact"
import { AtlasHostPrepareInput, AtlasHostExecuteInput, AtlasHostOperationResult } from "@orchestra/schema/atlas-host"
import { AtlasPromoteInput, AtlasPromoteResult, type AtlasGenesisKnowledgeResult } from "@orchestra/schema/atlas-screen"
import { AtlasWorkspaceArtifact, AtlasWorkspaceLabel, AtlasWorkspaceSave } from "@orchestra/schema/atlas-workspace"
import { mockOrchestraServer } from "../utils/mock-server"
import { createPersistentEventStream } from "../performance/timeline/persistent-event-stream"
import {
  SYNTHETIC,
  syntheticHealth,
  syntheticManifest,
  syntheticOwn,
  syntheticRegistry,
  syntheticReview,
  syntheticSnapshot,
} from "./atlas-v2-synthetic.data"
import {
  syntheticArtifacts,
  syntheticEntries,
  syntheticIntent,
  syntheticPreparation,
  syntheticQuery,
  syntheticReceipt,
} from "./atlas-v2-synthetic.workspace"
import { syntheticImpact, syntheticImpactDelivery, type SyntheticImpactHistory } from "./atlas-v2-synthetic.impact"

export type SyntheticRequest = { method: string; path: string; body: unknown; responseDigest?: string }
type SyntheticGenesis = typeof AtlasGenesisKnowledgeResult.Type | "unavailable"
type Hold = {
  requested: Promise<SyntheticRequest>
  resolveRequest: (value: SyntheticRequest) => void
  pending: Promise<void>
  release: () => void
}
const hash = (text: string) => createHash("sha256").update(text).digest("hex")

export async function setupSyntheticAtlas(
  page: Page,
  theme: "light" | "dark",
  options: {
    genesis?: typeof AtlasGenesisKnowledgeResult.Type
    /** Synthetic successful admission only; no Session runtime or inference. */
    deliverOrigin?: boolean
    // null leaves language unselected so the application chooses its default.
    locale?: "en" | "br" | null
  } = {},
) {
  const origin = `http://127.0.0.1:${process.env.PLAYWRIGHT_SERVER_PORT ?? "4096"}`
  const directory = SYNTHETIC.directory
  const requests: SyntheticRequest[] = []
  const unexpected: string[] = []
  const files: string[] = []
  const holds = new Map<string, Hold>()
  const impact = { history: "legacy" as SyntheticImpactHistory }
  let genesis: SyntheticGenesis = options.genesis ?? { kind: "not-configured" }
  let snapshot = syntheticSnapshot
  const entries = [...syntheticEntries] as {
    artifactId: string
    kind: "investigation" | "flow" | "screen-map" | "proposal"
    title: string
    updatedAt: string
  }[]
  const artifacts = new Map(syntheticArtifacts.map((artifact) => [artifact.artifactId, artifact]))
  const operations = new Map<string, Extract<AtlasHostOperationResult, { state: "ok" }>>()
  const prepared = new Map<string, ReturnType<typeof syntheticPreparation>>()
  const receipts = [
    syntheticReceipt,
    {
      ...syntheticReceipt,
      operationId: "synthetic-recorded-operation-b",
      preparedDigest: "synthetic-recorded-preview-b",
    },
  ]
  for (const [index, receipt] of receipts.entries()) {
    // Identical preparation inputs, distinct operation IDs and content: recovery may never substitute A for B.
    const target = SYNTHETIC.scope
    const preview = {
      ...syntheticPreparation({
        kind: "context",
        scope: target,
        member: "backend",
        expectedManifestId: SYNTHETIC.manifest,
      }),
      preparedDigest: receipt.preparedDigest,
      prompt: `SYNTHETIC RECOVERY ${index ? "B" : "A"}: ${target}`,
    }
    operations.set(receipt.operationId, {
      state: "ok",
      preview,
      receipt,
      request: {
        operationId: receipt.operationId,
        preparedDigest: receipt.preparedDigest,
        destination: "session",
        start: false,
      },
    })
  }
  let revision = 1
  await mockOrchestraServer(page, {
    directory,
    project: {
      id: SYNTHETIC.projectId,
      name: SYNTHETIC.project,
      worktree: directory,
      vcs: "git",
      time: { created: 1, updated: 1 },
      sandboxes: [],
    },
    provider: {
      all: [
        {
          id: "synthetic",
          name: "Modelo sintético de interface",
          models: {
            "fixture-model": {
              id: "fixture-model",
              name: "Fixture · sem inferência real",
              limit: { context: 128000, output: 8192 },
            },
          },
        },
      ],
      connected: ["synthetic"],
      default: { synthetic: "fixture-model" },
    },
    sessions: [],
    pageMessages: () => ({ items: [] }),
    fileContent: (path) => {
      files.push(path)
      return {
        type: "text",
        content:
          path === SYNTHETIC.registry
            ? syntheticRegistry
            : path === "docs/specs/atlas-2/execution/change-intent.json"
              ? syntheticIntent
              : `// CURRENT SYNTHETIC WORKING-TREE CONTENT\n// ${path}\n// This text is not a historical commit read.\nexport const fixture = true\n`,
      }
    },
  })
  // The generic shell mock ends its SSE body. Keep this fixture's actual HTTP stream
  // open so EOF cannot manufacture server.connected refreshes during hard navigation.
  const eventStream = await createPersistentEventStream()
  const closeEvents = () => {
    void eventStream.close().catch((error) => console.error("Atlas synthetic SSE cleanup failed", error))
  }
  page.once("close", closeEvents)
  if (page.isClosed()) {
    await eventStream.close()
    throw new Error("Atlas synthetic page closed before event transport setup")
  }
  await page.route(
    (url) => url.origin === origin && url.pathname === "/api/event",
    (route) => {
      const url = new URL(route.request().url())
      return route.continue({ url: `${eventStream.origin}${url.pathname}${url.search}` })
    },
  )
  await page.route(`${origin}/api/atlas/**`, async (route) => {
    const url = new URL(route.request().url())
    const method = route.request().method()
    if (method === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "*",
          "access-control-allow-methods": "GET, POST, PUT, OPTIONS",
        },
      })
    const body: unknown = method === "GET" ? null : route.request().postDataJSON()
    const record: SyntheticRequest = { method, path: url.pathname, body }
    requests.push(record)
    const hold = holds.get(`${method} ${url.pathname}`)
    if (hold) {
      holds.delete(`${method} ${url.pathname}`)
      hold.resolveRequest(record)
    }
    let data: unknown
    let status = 200
    if (method === "GET" && url.pathname === "/api/atlas/snapshot") data = snapshot
    else if (method === "GET" && url.pathname === "/api/atlas/review") data = syntheticReview
    else if (method === "GET" && url.pathname === "/api/atlas/health") data = syntheticHealth
    else if (method === "GET" && url.pathname === "/api/atlas/genesis/knowledge") {
      status = genesis === "unavailable" ? 503 : 200
      data = genesis === "unavailable" ? { error: "Synthetic Genesis index unavailable" } : genesis
    } else if (method === "GET" && url.pathname === "/api/atlas/own")
      data = syntheticOwn(url.searchParams.get("scope") ?? ".")
    else if (method === "GET" && url.pathname === "/api/atlas/workspace/activity") data = { state: "ok", receipts }
    else if (method === "GET" && url.pathname.startsWith("/api/atlas/workspace/operations/")) {
      const id = decodeURIComponent(url.pathname.slice("/api/atlas/workspace/operations/".length))
      data = operations.get(id) ?? { state: "missing", operationId: id }
    } else if (method === "GET" && url.pathname === "/api/atlas/workspace/artifacts")
      data = { state: "ok", revision, entries }
    else if (method === "GET" && url.pathname.startsWith("/api/atlas/workspace/artifacts/")) {
      const id = decodeURIComponent(url.pathname.slice("/api/atlas/workspace/artifacts/".length))
      data = artifacts.has(id) ? { state: "ok", artifact: artifacts.get(id) } : { state: "missing", artifactId: id }
    } else if (
      method === "PUT" &&
      url.pathname.startsWith("/api/atlas/workspace/artifacts/") &&
      url.pathname.endsWith("/label")
    ) {
      const id = decodeURIComponent(url.pathname.slice("/api/atlas/workspace/artifacts/".length, -"/label".length))
      const input = Schema.decodeUnknownSync(AtlasWorkspaceLabel)(body)
      const index = entries.findIndex((entry) => entry.artifactId === id)
      if (index < 0) data = { state: "missing", artifactId: id }
      else if (input.expectedRevision !== revision)
        data = { state: "conflict", currentRevision: revision, reason: "synthetic-revision-conflict" }
      else {
        // Labels are a mutable collection projection. Stored artifact bytes stay untouched.
        entries[index] = { ...entries[index], title: input.title, updatedAt: SYNTHETIC.now }
        revision++
        data = { state: "ok", artifactId: id, revision, reconciled: false }
      }
    } else if (method === "POST" && url.pathname === "/api/atlas/promote") {
      const input = Schema.decodeUnknownSync(AtlasPromoteInput)(body)
      const selected = snapshot.candidates.filter((fact) => !input.nodeKeys || input.nodeKeys.includes(fact.key))
      const accepted = selected.filter((fact) => fact.key === "synthetic-candidate")
      data = Schema.decodeUnknownSync(AtlasPromoteResult)({
        state: "ok",
        read: true,
        candidates: selected.length,
        promoted: accepted.length,
        refused: selected.length - accepted.length,
        rows: selected.map((fact) =>
          fact.key === "synthetic-candidate"
            ? { nodeKey: fact.key, settled: true, id: "synthetic-admission" }
            : { nodeKey: fact.key, settled: false, rejected: "ungrounded" },
        ),
        held: [],
        unknown: [],
      })
      // A declared synthetic post-receipt read, not a native admission or a native manifest.
      snapshot = {
        ...snapshot,
        gen: snapshot.gen + 1,
        stagingGen: snapshot.stagingGen + 1,
        facts: [...snapshot.facts, ...accepted.map((fact) => ({ ...fact, promoted: true }))],
        candidates: snapshot.candidates.filter((fact) => !accepted.some((item) => item.key === fact.key)),
      }
    } else if (method === "POST" && url.pathname === "/api/atlas/workspace/query-plan") {
      const input = Schema.decodeUnknownSync(AtlasQueryPlanInput)(body)
      data = {
        state: "planned",
        operation: { mode: "facts", scope: input.scope, text: "", maxDepth: null, verification: null },
        manifestId: SYNTHETIC.manifest,
        interpretation:
          "Plano sintético: consultar os fatos registrados no escopo selecionado. Nenhuma consulta foi executada por esta interpretação.",
        sourceRefs: [SYNTHETIC.fact, input.scope],
      }
    } else if (method === "POST" && url.pathname === "/api/atlas/workspace/query")
      data = syntheticQuery(Schema.decodeUnknownSync(AtlasQueryInput)(body), snapshot)
    else if (method === "POST" && url.pathname === "/api/atlas/workspace/impact")
      data = syntheticImpact(Schema.decodeUnknownSync(AtlasImpactInput)(body), impact.history)
    else if (method === "POST" && url.pathname === "/api/atlas/workspace/artifacts") {
      const input = Schema.decodeUnknownSync(AtlasWorkspaceSave)(body)
      if (input.expectedRevision !== revision)
        data = { state: "conflict", currentRevision: revision, reason: "synthetic-revision-conflict" }
      else {
        const id = `synthetic-saved-${revision}`
        const artifact = Schema.decodeUnknownSync(AtlasWorkspaceArtifact)({
          ...input,
          schemaVersion: 1,
          projectId: SYNTHETIC.projectId,
          accessContextId: "synthetic-access",
          artifactId: id,
        })
        artifacts.set(id, artifact)
        entries.push({ artifactId: id, kind: input.kind, title: input.title, updatedAt: SYNTHETIC.now })
        revision++
        data = { state: "ok", artifactId: id, revision, reconciled: false }
      }
    } else if (method === "POST" && url.pathname === "/api/atlas/workspace/prepare") {
      const input = Schema.decodeUnknownSync(Schema.Struct({ request: AtlasHostPrepareInput }))(body)
      const preview = syntheticPreparation(input.request)
      prepared.set(preview.preparedDigest, preview)
      data = { state: "prepared", preview }
    } else if (method === "POST" && url.pathname === "/api/atlas/workspace/execute") {
      const input = Schema.decodeUnknownSync(AtlasHostExecuteInput)(body)
      const preview = prepared.get(input.preparedDigest)
      if (!preview) throw new Error("Synthetic execute must use the captured preparation")
      const receipt = { ...syntheticReceipt, operationId: input.operationId, preparedDigest: input.preparedDigest,
        ...(options.deliverOrigin && preview.kind === "resume" && preview.mode === "origin-bound" ? {
          kind: "resume" as const, state: "delivered" as const, sessionId: "synthetic-origin-session", messageId: "synthetic-origin-message",
          started: input.start, reason: null,
        } : {}) }
      operations.set(input.operationId, { state: "ok", preview, receipt, request: input })
      data = { state: "ok", receipt, reconciled: false }
    } else {
      unexpected.push(`${method} ${url.pathname}`)
      return route.fulfill({
        status: 501,
        contentType: "application/json",
        body: JSON.stringify({ error: "Unconfigured synthetic UI endpoint" }),
      })
    }
    if (hold) await hold.pending
    const response = JSON.stringify({ location: { directory, project: { id: SYNTHETIC.projectId, directory } }, data })
    record.responseDigest = hash(response)
    await route.fulfill({
      status,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: response,
    })
  })
  await page.addInitScript(
    ({ origin, directory, theme, locale }) => {
      localStorage.setItem("settings.v3", JSON.stringify({ general: { shouldDisplayTabsToast: false } }))
      localStorage.setItem("orchestra-theme-id", "oc-2")
      localStorage.setItem("orchestra-color-scheme", theme)
      // Seed once; a language chosen through Settings must survive navigation and reload.
      if (!sessionStorage.getItem("atlas-synthetic-language-seeded")) {
        if (locale === null) {
          localStorage.removeItem("orchestra.global.dat:language")
          localStorage.removeItem("language.v1")
        } else localStorage.setItem("orchestra.global.dat:language", JSON.stringify({ locale }))
        sessionStorage.setItem("atlas-synthetic-language-seeded", "1")
      }
      localStorage.setItem(
        "orchestra.global.dat:server",
        JSON.stringify({
          list: [origin],
          projects: {
            local: [{ worktree: directory, expanded: true }],
            [origin]: [{ worktree: directory, expanded: true }],
          },
          lastProject: { local: directory, [origin]: directory },
        }),
      )
      localStorage.setItem(
        "orchestra.global.dat:layout",
        JSON.stringify({ home: { selection: { server: origin, directory } } }),
      )
    },
    { origin, directory, theme, locale: options.locale === undefined ? "br" : options.locale },
  )
  return {
    eventStream,
    async dispose() {
      // The spec closes its page first and awaits this idempotent teardown. The
      // page-close listener also owns cleanup if fixture setup or the test fails.
      await eventStream.close()
      page.off("close", closeEvents)
    },
    requests,
    unexpected,
    files,
    artifacts,
    entries,
    manifest: syntheticManifest,
    setGenesis(response: SyntheticGenesis) {
      genesis = response
    },
    setSnapshot(response: typeof syntheticSnapshot) {
      snapshot = response
    },
    provenance: {
      kind: "synthetic-ui-fixture",
      productionStore: false,
      nativeEvidence: false,
      localePreference: options.locale === null ? "unset" : options.locale ?? "br",
      eventScaffold: "Persistent loopback HTTP SSE; synthetic server.connected and protocol heartbeats only.",
      declaration:
        "No native indexer, Git comparison, verification, host delivery or model inference created these responses.",
      snapshotDigest: hash(JSON.stringify(syntheticSnapshot)),
    },
    renameExternally(id: string, title: string) {
      const index = entries.findIndex((entry) => entry.artifactId === id)
      if (index < 0) throw new Error("Synthetic concurrent label change requires an existing artifact")
      entries[index] = { ...entries[index], title, updatedAt: SYNTHETIC.now }
      revision++
    },
    setImpactHistory(history: SyntheticImpactHistory) {
      impact.history = history
      if (history !== "recorded") return
      operations.set(syntheticImpactDelivery.operationId, {
        state: "ok",
        preview: {
          ...syntheticPreparation({
            kind: "context",
            scope: SYNTHETIC.scope,
            member: "backend",
            expectedManifestId: syntheticImpactDelivery.originalManifestId,
          }),
          preparedDigest: syntheticImpactDelivery.preparedDigest,
        },
        receipt: syntheticImpactDelivery.receipt,
        request: {
          operationId: syntheticImpactDelivery.operationId,
          preparedDigest: syntheticImpactDelivery.preparedDigest,
          destination: "session",
          start: true,
        },
      })
    },
    holdNext(method: "GET" | "POST", path: string) {
      const key = `${method} ${path}`
      if (holds.has(key)) throw new Error(`Synthetic response already held: ${key}`)
      let resolveRequest!: Hold["resolveRequest"]
      let release!: Hold["release"]
      const requested = new Promise<SyntheticRequest>((resolve) => {
        resolveRequest = resolve
      })
      const pending = new Promise<void>((resolve) => {
        release = resolve
      })
      const hold = { requested, resolveRequest, pending, release }
      holds.set(key, hold)
      return hold
    },
  }
}
export type SyntheticAtlas = Awaited<ReturnType<typeof setupSyntheticAtlas>>
