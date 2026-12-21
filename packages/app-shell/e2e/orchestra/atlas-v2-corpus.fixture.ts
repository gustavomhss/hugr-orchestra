import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import type { Page } from "@playwright/test"
import { openSurface } from "@orchestra/atlas-boundary/surface"
import { AtlasQueryInput } from "@orchestra/schema/atlas-query"
import { AtlasDraftInput, AtlasEmitInput } from "@orchestra/schema/atlas-screen"
import { Effect, Schema } from "effect"
import { run as runAtlasQuery } from "@orchestra/core/atlas-query"
import { atlasHref, parseAtlasRoute } from "../../src/orchestra/chapters/atlas/atlas-route"
import { mockOrchestraServer } from "../utils/mock-server"
import { ATLAS_CORPUS_CONSUMER, indexAtlasCorpus, prepareAtlasCorpusIndex } from "./atlas-v2-index.fixture"

export const ATLAS_CORPUS_SCOPE = "packages/app-shell/src/orchestra/chapters/atlas"
export const ATLAS_CORPUS_ANCHOR = `${ATLAS_CORPUS_SCOPE}/atlas-route.ts`
export const ATLAS_CORPUS_OWNER = "atlas-integration-reviewer"
const actor = "atlas-ci@example.invalid"
const files = [
  "packages/server/src/handlers/atlas.ts",
  ATLAS_CORPUS_CONSUMER,
  "modules/atlas/packages/adapter-io/src/surface/index.ts",
  "modules/atlas/packages/index/src/index.ts",
  `${ATLAS_CORPUS_SCOPE}/kit/dialog.tsx`,
  ATLAS_CORPUS_ANCHOR,
  `${ATLAS_CORPUS_SCOPE}/v2/ownership-document.tsx`,
  `${ATLAS_CORPUS_SCOPE}/atlas-api.ts`,
  `${ATLAS_CORPUS_SCOPE}/atlas-controller.ts`,
  `${ATLAS_CORPUS_SCOPE}/atlas-context.ts`,
  `${ATLAS_CORPUS_SCOPE}/atlas-types.ts`,
] as const

// Integration corpus, not a production store. Every fact enters through draft/emit; every Atlas HTTP response
// below comes from the generated production surface. There is no fabricated snapshot, fact ID, edge or Own pack.
// The existing mock is used only for unrelated shell services (project picker, sessions, model catalog).
export async function createAtlasCorpus(input?: { profile?: "atlas-ui-source-tree"; writes?: boolean }) {
  const checkout = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..")
  const sourcePaths =
    input?.profile === "atlas-ui-source-tree"
      ? [
          ...new Set([
            ...files,
            ...git(checkout, ["ls-files", "--", ATLAS_CORPUS_SCOPE])
              .split("\n")
              .filter((file) => /\.tsx?$/.test(file) && !/\.(test|spec)\.tsx?$/.test(file)),
          ]),
        ].sort()
      : files
  const temporary = mkdtempSync(join(tmpdir(), "atlas-v2-"))
  const directory = join(temporary, "atlas-integration-corpus")
  const priorActor = process.env.ATLAS_ACTOR
  const priorRatifier = process.env.ATLAS_RATIFY_TOKEN
  process.env.ATLAS_ACTOR = actor
  delete process.env.ATLAS_RATIFY_TOKEN
  const release = () => {
    if (priorActor === undefined) delete process.env.ATLAS_ACTOR
    else process.env.ATLAS_ACTOR = priorActor
    if (priorRatifier === undefined) delete process.env.ATLAS_RATIFY_TOKEN
    else process.env.ATLAS_RATIFY_TOKEN = priorRatifier
    rmSync(temporary, { recursive: true, force: true })
  }
  try {
    mkdirSync(directory, { recursive: true })
    const sourceRevision = git(checkout, ["rev-parse", "HEAD"])
    const sourceTree = git(checkout, ["rev-parse", "HEAD^{tree}"])
    const sourceFiles = sourcePaths.map((path) => {
      const bytes = readFileSync(join(checkout, path))
      mkdirSync(dirname(join(directory, path)), { recursive: true })
      copyFileSync(join(checkout, path), join(directory, path))
      assert.equal(digest(readFileSync(join(directory, path))), digest(bytes))
      return { path, sha256: digest(bytes), bytes: bytes.length, gitBlob: git(checkout, ["hash-object", "--", path]) }
    })
    const indexProfile = prepareAtlasCorpusIndex(directory, sourcePaths)
    git(directory, ["init", "--initial-branch=atlas-corpus"])
    git(directory, ["config", "user.name", "Atlas integration corpus"])
    git(directory, ["config", "user.email", actor])
    git(directory, ["config", "commit.gpgsign", "false"])
    git(directory, ["config", "core.autocrlf", "false"])
    git(directory, ["add", "--", ...sourcePaths, ...indexProfile.files])
    git(directory, ["commit", "-m", "test(atlas): derive isolated corpus from repository source"])
    const projectId = git(directory, ["rev-list", "--max-parents=0", "HEAD"])
    const surface = openSurface(directory, { projectId, accessContextId: "atlas-ci-isolated-corpus" })
    const install = surface.install()
    assert.equal(install.installed, true, JSON.stringify(install))
    const indexing = await indexAtlasCorpus(directory, projectId)
    const territory = surface.territory({
      name: "Atlas integration corpus",
      globs: [ATLAS_CORPUS_SCOPE, `${ATLAS_CORPUS_SCOPE}/**`],
      owner: ATLAS_CORPUS_OWNER,
      tier: "T2",
      projectId,
      // Test declaration, not an actual person's ratification or authority in the source project.
      token: "atlas-integration-declaration",
    })
    assert.equal(territory.state, "ok")
    if (territory.state !== "ok" || !territory.ok)
      throw new Error(`Native territory refused: ${JSON.stringify(territory)}`)
    git(directory, ["add", "--", ".gitignore", "TERRITORY-CATALOG.json"])
    git(directory, ["commit", "-m", "test(atlas): declare isolated corpus territory"])
    const corpusRevision = git(directory, ["rev-parse", "HEAD"])

    // These assertions execute the actual source functions. They support advisory claims, not formal proofs.
    assert.deepEqual(parseAtlasRoute("/orchestra/atlas/unit/a%2Fb", "?scope=a&read=r"), {
      view: "unit",
      param: "a/b",
      query: { scope: "a", read: "r" },
    })
    assert.equal(
      atlasHref("explore", "", { scope: "packages", fact: "", read: undefined }),
      "/orchestra/atlas/explore?scope=packages",
    )
    assert.equal(parseAtlasRoute("/orchestra/atlas/unit/%E0%A4%A", "").param, "%E0%A4%A")
    const inputs = [
      {
        slot: "definition",
        claim: "parseAtlasRoute devolve a visão, o parâmetro e a consulta da URL.",
        check: "parseAtlasRoute decodes a unit and preserves scope/read query",
      },
      {
        slot: "invariant",
        claim: "atlasHref omite parâmetros de consulta com valor vazio.",
        check: "atlasHref omits empty and undefined values",
      },
      {
        slot: "gotcha",
        claim: "Um segmento com escape URI inválido é preservado sem lançar erro.",
        check: "parseAtlasRoute retains an invalid URI segment",
      },
    ] as const
    const admissions = inputs.map((input) => {
      const draft = surface.draft({ anchor: ATLAS_CORPUS_ANCHOR, slot: input.slot, claim: input.claim })
      if (draft.state !== "ok" || !draft.ok || !draft.data)
        throw new Error(`Native draft refused: ${JSON.stringify(draft)}`)
      assert.equal(draft.data.draft.rev, corpusRevision)
      assert.equal(draft.data.check?.wouldEmit, true, JSON.stringify(draft.data.check))
      const emitted = surface.emit({ fact: draft.data.draft.fact, at: draft.data.draft.rev })
      if (emitted.state !== "ok" || !emitted.ok || !emitted.data?.emitted)
        throw new Error(`Native emit refused: ${JSON.stringify(emitted)}`)
      return { input: { anchor: ATLAS_CORPUS_ANCHOR, ...input }, draft: draft.data, emitted: emitted.data }
    })
    const snapshot = surface.snapshot()
    if (snapshot.state !== "ok") throw new Error("The native store did not return a snapshot")
    assert.equal(snapshot.readManifest.projectId, projectId)
    assert.equal(snapshot.catalog.manifestId, snapshot.readManifest.manifestId)
    assert.equal(snapshot.readManifest.code?.revision, corpusRevision)
    assert.equal(snapshot.readManifest.index?.state, "available")
    assert.equal(snapshot.readManifest.index?.sourceRevision, null)
    assert.equal(snapshot.catalog.coverage.classification, "partial")
    assert.equal(snapshot.readManifest.ownership?.verification, "not-performed")
    assert.equal(
      snapshot.catalog.nodes.some((node) => node.id === ATLAS_CORPUS_ANCHOR),
      true,
    )
    assert.equal(
      snapshot.catalog.edges.some(
        (edge) =>
          edge.relation === "depends-on" && edge.from === ATLAS_CORPUS_CONSUMER && edge.to === ATLAS_CORPUS_ANCHOR,
      ),
      true,
    )
    assert.equal(snapshot.facts.length, inputs.length)
    for (const admission of admissions)
      assert.equal(
        snapshot.facts.some((fact) => fact.hash === admission.emitted.id),
        true,
      )
    const own = surface.own(ATLAS_CORPUS_ANCHOR)
    if (own.state !== "ok" || own.readRefusal) throw new Error(`Native Own refused: ${JSON.stringify(own)}`)
    assert.equal(record(own.pack) && Array.isArray(own.pack.advisory) ? own.pack.advisory.length : -1, inputs.length)

    const requests: { method: string; path: string; scope: string | null; status: number; responseSha256: string }[] =
      []
    const server = createServer(async (request, response) => {
      response.setHeader("access-control-allow-origin", "*")
      response.setHeader("access-control-allow-headers", "*")
      response.setHeader("access-control-allow-methods", "GET, POST, OPTIONS")
      if (request.method === "OPTIONS") {
        response.writeHead(204).end()
        return
      }
      const url = new URL(request.url ?? "/", "http://127.0.0.1")
      const send = (status: number, value: unknown) => {
        const body = JSON.stringify(value)
        requests.push({
          method: request.method ?? "",
          path: url.pathname,
          scope: url.searchParams.get("scope"),
          status,
          responseSha256: digest(body),
        })
        response.writeHead(status, { "content-type": "application/json" }).end(body)
      }
      if (url.searchParams.get("location[directory]") !== directory)
        return send(400, { error: "Location outside the isolated corpus" })
      try {
        // Migration opts into the same governed native draft/emit used to prepare this isolated corpus.
        // Capture and budget callers retain the default read-only bridge.
        if (
          input?.writes &&
          request.method === "POST" &&
          (url.pathname === "/api/atlas/draft" || url.pathname === "/api/atlas/emit")
        ) {
          const chunks: Buffer[] = []
          for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
          const payload: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"))
          const data =
            url.pathname === "/api/atlas/draft"
              ? surface.draft(Schema.decodeUnknownSync(AtlasDraftInput)(payload))
              : surface.emit(Schema.decodeUnknownSync(AtlasEmitInput)(payload))
          return send(200, { location: { directory, project: { id: projectId, directory } }, data })
        }
        // This is the shipped Core read projection over a real native snapshot. No fixture query result is made.
        if (request.method === "POST" && url.pathname === "/api/atlas/workspace/query") {
          const chunks: Buffer[] = []
          for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
          const input = Schema.decodeUnknownSync(AtlasQueryInput)(JSON.parse(Buffer.concat(chunks).toString("utf8")))
          const data = await Effect.runPromise(
            runAtlasQuery(
              {
                snapshot: () => Effect.sync(() => surface.snapshot()),
                verifyRead: (input) => Effect.sync(() => surface.verifyRead(input)),
              },
              input,
            ),
          )
          return send(200, { location: { directory, project: { id: projectId, directory } }, data })
        }
        if (request.method !== "GET") return send(405, { error: "The capture bridge exposes reads only" })
        const data = (() => {
          if (url.pathname === "/api/atlas/snapshot") return surface.snapshot()
          if (url.pathname === "/api/atlas/review") return surface.review()
          if (url.pathname === "/api/atlas/health") return surface.health()
          if (url.pathname === "/api/atlas/own") return surface.own(url.searchParams.get("scope") ?? "")
          if (url.pathname.startsWith("/api/atlas/reasoning/"))
            return surface.reasoning(decodeURIComponent(url.pathname.slice("/api/atlas/reasoning/".length)))
          return undefined
        })()
        if (data === undefined) return send(501, { error: "Native operation not exposed by this capture bridge" })
        return send(200, { location: { directory, project: { id: projectId, directory } }, data })
      } catch (error) {
        return send(500, { error: error instanceof Error ? error.message : String(error) })
      }
    })
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject)
      server.listen(Number(process.env.PLAYWRIGHT_SERVER_PORT ?? 4096), "127.0.0.1", () => {
        server.off("error", reject)
        resolve()
      })
    })
    const origin = `http://127.0.0.1:${process.env.PLAYWRIGHT_SERVER_PORT ?? 4096}`
    const project = {
      id: projectId,
      name: "Atlas · corpus de integração",
      worktree: directory,
      vcs: "git",
      time: { created: Date.now(), updated: Date.now() },
      sandboxes: [],
    }
    return {
      directory,
      origin,
      project,
      snapshot,
      own,
      requests,
      readSnapshot() {
        const value = surface.snapshot()
        if (value.state !== "ok") throw new Error("The native store did not return a snapshot")
        return value
      },
      provenance: {
        kind: "native-integration-on-derived-source-corpus",
        profile: input?.profile ?? "base-eleven-sources",
        uiWrites: input?.writes ? ["draft", "emit"] : [],
        productionStore: false,
        sourceRepository: "gustavomhss/hugr-orchestra",
        contractRevision: "5feb6851cada9e1a763cb6cb4c71c99bd8339391",
        sourceRevision,
        sourceTree,
        sourceFiles,
        sourceWorkingTreeChanges: git(checkout, ["status", "--porcelain", "--", ...sourcePaths])
          .split("\n")
          .filter(Boolean),
        corpusRevision,
        corpusTree: git(directory, ["rev-parse", "HEAD^{tree}"]),
        projectId,
        declaredTestAuthority: { actor, owner: ATLAS_CORPUS_OWNER, tier: "T2", productionAuthority: false },
        ports: [
          "openSurface.install",
          "Atlas.open.index",
          "openSurface.territory",
          "openSurface.draft",
          "openSurface.emit",
          "openSurface.snapshot",
          "openSurface.own",
          "AtlasQuery.run over openSurface.snapshot/verifyRead",
        ],
        indexProfile: indexProfile.profile,
        indexing,
        install,
        territory,
        admissions,
        atlasTransport:
          "real HTTP bridge over the generated native adapter; snapshots and Own pass through unchanged, workspace queries use the shipped Core projection over those native reads",
        shellScaffold: "existing mockOrchestraServer for unrelated shell services only",
        limits: [
          "No live owner store",
          "Only the copied source corpus is indexed; dependency coverage remains partial and source revision unattested",
          "No publication verification",
          "No agent delivery",
          "Host HttpApi/auth/session integration and optional Genesis service are outside this bridge",
        ],
      },
      async setupPage(page: Page, scheme: "light" | "dark") {
        await mockOrchestraServer(page, {
          directory,
          project,
          provider: { all: [], connected: [], default: {} },
          sessions: [],
          pageMessages: () => ({ items: [] }),
        })
        // Last registered route wins. Atlas is never fulfilled by the shell mock.
        await page.route(`${origin}/api/atlas/**`, (route) => route.continue())
        await page.addInitScript(
          ({ directory, origin, scheme }) => {
            localStorage.setItem("settings.v3", JSON.stringify({ general: { shouldDisplayTabsToast: false } }))
            localStorage.setItem("orchestra-theme-id", "oc-2")
            localStorage.setItem("orchestra-color-scheme", scheme)
            // The persisted app locale is `br`; its browser/Intl tag is `pt-BR`.
            localStorage.setItem("orchestra.global.dat:language", JSON.stringify({ locale: "br" }))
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
          { directory, origin, scheme },
        )
      },
      async dispose() {
        await new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()))
          server.closeAllConnections()
        }).finally(release)
      },
    }
  } catch (error) {
    release()
    throw error
  }
}

function git(directory: string, args: readonly string[]) {
  return execFileSync("git", [...args], { cwd: directory, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim()
}

function digest(value: string | Uint8Array) {
  return createHash("sha256").update(value).digest("hex")
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
