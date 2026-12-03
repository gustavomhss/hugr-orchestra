import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import {
  closeSync,
  existsSync,
  lstatSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { Effect, Layer, Schema } from "effect"
import { HttpRouter, HttpServer } from "effect/unstable/http"
import { AtlasSnapshotResult } from "@orchestra/schema/atlas-screen"

export interface AtlasNativeReady {
  readonly origin: string
  readonly directory: string
  readonly projectId: string
  readonly manifestId: string
  readonly scopeA: string
  readonly scopeAChild: string
  readonly scopeB: string
  readonly scopeBChild: string
  readonly selections: readonly [string, string]
  readonly catalogObjects: number
  readonly catalogEdges: number
  readonly indexedDocuments: number
}

// A Bun child hosts the actual Core and Server packages. No Core runtime enters Playwright's Node transform.
// Only the previously absent index output belongs to this fixture; the existing native store is never installed.
async function serveAtlas(directory: string, receiptPath: string, diagnostics = false, ownProfile = false, snapshotProfile = false) {
  const started = performance.now()
  const progress = (phase: string, detail: Record<string, unknown> = {}) => {
    const memory = process.memoryUsage()
    process.stdout.write(
      `ATLAS_PERFORMANCE_NATIVE_PROGRESS ${JSON.stringify({
        schemaVersion: 1,
        phase,
        at: new Date().toISOString(),
        elapsedMs: performance.now() - started,
        rssBytes: memory.rss,
        heapUsedBytes: memory.heapUsed,
        availableMemoryBytes: availableMemory(),
        ...detail,
      })}\n`,
    )
  }
  const observeIndexCall = <A, E, R>(
    phase: string,
    effect: Effect.Effect<A, E, R>,
    completed: (value: A) => Record<string, unknown>,
  ) =>
    Effect.gen(function* () {
      const began = performance.now()
      // Diagnostics never replace the actual service's value, failure or interruption.
      yield* Effect.sync(() => progress(`${phase}-start`)).pipe(Effect.ignoreCause)
      return yield* effect.pipe(
        Effect.onExit((exit) =>
          Effect.sync(() =>
            progress(`${phase}-complete`, {
              operationElapsedMs: performance.now() - began,
              outcome: exit._tag === "Success" ? "success" : "failure",
              ...(exit._tag === "Success" ? completed(exit.value) : {}),
            }),
          ).pipe(Effect.ignoreCause),
        ),
      )
    })
  progress("preparation-start")
  assert.equal(process.platform, "linux")
  assert.equal(process.env.CI, "true", "This fixture may only write an ephemeral Actions checkout")
  assert.ok(process.env.GITHUB_WORKSPACE && process.env.GITHUB_SHA)
  assert.equal(realpathSync(directory), realpathSync(process.env.GITHUB_WORKSPACE))
  assert.equal(git(directory, ["rev-parse", "--show-toplevel"]), realpathSync(directory))
  assert.equal(git(directory, ["rev-parse", "HEAD"]), process.env.GITHUB_SHA)
  const output = join(directory, ".atlas/index.scip")
  assert.ok(lstatSync(join(directory, ".atlas")).isDirectory(), "The original checkout store must exist")
  assert.equal(existsSync(output), false, "Refusing to replace an existing native index")
  assert.equal(existsSync(join(directory, ".atlas/index.d")), false, "This profile excludes preexisting index dumps")
  const originalStore = storeBytes(directory)
  const originalDiff = git(directory, ["diff", "--binary", "HEAD"])
  const scopeA = "packages/app-shell/src/orchestra/chapters/atlas"
  const scopeB = `${scopeA}/v2`
  const selections = [`${scopeA}/atlas-api.ts`, `${scopeA}/atlas-context.ts`] as const
  const receipt: Record<string, unknown> = {
    schemaVersion: 1,
    kind: "atlas-whole-checkout-native-performance",
    state: "preparing",
    binding: { directory, revision: process.env.GITHUB_SHA, tree: git(directory, ["rev-parse", "HEAD^{tree}"]) },
    originalStore,
    originalTrackedDiffSha256: digest(originalDiff),
    runtime: { bun: Bun.version, node: process.versions.node, platform: process.platform, architecture: process.arch },
    ports: [
      "ProjectV2.resolve",
      "Atlas.open.index",
      "Server.createRoutes",
      "HttpRouter.toWebHandler",
      "HTTP atlas.snapshot",
    ],
    limitations: [
      "Backend and index are resident before browser samples",
      "Native index coverage and source-revision attestation remain as returned",
      "No provider execution or synthetic catalog responses",
    ],
  }
  const save = () => {
    const bytes = JSON.stringify(receipt, null, 2) + "\n"
    writeFileSync(receiptPath, bytes)
    return bytes
  }
  save()
  const shutdown = Promise.withResolvers<void>()
  const abort = new AbortController()
  let diagnostic: ReturnType<typeof import("./atlas-native.diagnostics").createAtlasDiagnostics> | undefined
  const stop = (reason: "stdin-eof" | "SIGTERM" | "SIGINT") => {
    diagnostic?.shutdown(reason)
    shutdown.resolve()
    abort.abort()
  }
  process.stdin.resume()
  process.stdin.once("end", () => stop("stdin-eof"))
  process.once("SIGTERM", () => stop("SIGTERM"))
  process.once("SIGINT", () => stop("SIGINT"))
  if (diagnostics) {
    try {
      const { createAtlasDiagnostics } = await import("./atlas-native.diagnostics")
      diagnostic = createAtlasDiagnostics(progress)
    } catch {
      try { progress("diagnostic-unavailable", { source: "module-import" }) } catch { /* Observation only. */ }
    }
  }
  let close: (() => Promise<void>) | undefined
  let ownsOutput = false
  try {
    const { Atlas } = await import("@orchestra/core/atlas")
    const { Npm } = await import("@orchestra/core/npm")
    const { AppProcess } = await import("@orchestra/core/process")
    const { ProjectV2 } = await import("@orchestra/core/project")
    const { AbsolutePath } = await import("@orchestra/core/schema")
    const { LayerNode } = await import("@orchestra/core/effect/layer-node")
    const { AppNodeBuilder } = await import("@orchestra/core/effect/app-node-builder")
    const indexed = await Effect.runPromise(
      Effect.gen(function* () {
        const projects = yield* ProjectV2.Service
        const project = yield* projects.resolve(AbsolutePath.make(directory))
        const npm = yield* Npm.Service
        const processes = yield* AppProcess.Service
        const native = Atlas.open(
          {
            npm: {
              ...npm,
              which: (...args) =>
                observeIndexCall("index-package-resolution", npm.which(...args), (bin) => ({
                  resolved: bin !== undefined,
                })),
            },
            processes: {
              ...processes,
              run: (command, options) =>
                observeIndexCall("index-process", diagnostic?.observeIndex(processes.run(command, {
                  ...options,
                  inspect: (chunk) => {
                    options?.inspect?.(chunk)
                    diagnostic?.inspect(chunk)
                  },
                })) ?? processes.run(command, options), (result) => ({
                  exitCode: result.exitCode,
                  stdoutBytes: result.stdout.byteLength,
                  stderrBytes: result.stderr.byteLength,
                  stdoutTruncated: result.stdoutTruncated,
                  stderrTruncated: result.stderrTruncated,
                })),
            },
          },
          directory,
          project.id,
        )
        const health = yield* native.health()
        assert.equal(health.state, "ok")
        if (health.state !== "ok") throw new Error("The native checkout store is unavailable")
        const plan = health.index.configured.find((entry) => entry.plan.tool === "scip-typescript")?.plan
        assert.ok(plan, "The unchanged checkout must have a native TypeScript indexing plan")
        assert.deepEqual(plan.args, ["index", "--output", ".atlas/index.scip"])
        assert.equal(plan.version, "0.4.0", "Review the fixed profile if the native indexer pin changes")
        receipt.indexPlan = plan
        save()
        progress("preparation-complete")
        ownsOutput = true
        progress("indexing-start", { tool: plan.tool, version: plan.version })
        const result = yield* native.index()
        receipt.indexing = result
        save()
        progress("indexing-complete", {
          state: result.state,
          ...(result.state === "ok" ? { exitCode: result.exitCode, documents: result.documents } : {}),
        })
        assert.equal(result.state, "ok")
        if (result.state !== "ok") throw new Error("The native index port did not run")
        assert.equal(result.ran, true, JSON.stringify(result))
        assert.equal(result.exitCode, 0, JSON.stringify(result))
        assert.ok(result.documents !== null && result.documents > 0, JSON.stringify(result))
        return { projectId: project.id, documents: result.documents }
      }).pipe(
        Effect.scoped,
        Effect.provide(AppNodeBuilder.build(LayerNode.group([Npm.node, AppProcess.node, ProjectV2.node]))),
      ),
      { signal: abort.signal },
    )
    progress("store-audit-start")
    assert.deepEqual(storeBytes(directory, true), originalStore, "Indexing changed preexisting native bytes")
    assert.equal(
      git(directory, ["diff", "--binary", "HEAD"]),
      originalDiff,
      "Indexing changed tracked source/configuration",
    )
    receipt.indexArtifact = {
      path: ".atlas/index.scip",
      sha256: digest(readFileSync(output)),
      bytes: lstatSync(output).size,
    }
    progress("store-audit-complete")

    progress("http-start")
    const { createRoutes } = await import("@orchestra/server/routes")
    const { Credential } = await import("@orchestra/core/credential")
    const { PermissionSaved } = await import("@orchestra/core/permission/saved")
    const { ClaudeCodeAccount } = await import("@orchestra/core/claude-code-account")
    const webRoot = join(directory, "apps/web/dist")
    receipt.webUI = {
      root: webRoot,
      htmlSha256: digest(readFileSync(join(webRoot, "index.html"))),
      renderer: "production bundle built by the official performance config; served unchanged through Server.WebUi",
    }
    const web = HttpRouter.toWebHandler(
      createRoutes({ allowedHosts: ["127.0.0.1"], webRoot }).pipe(
        HttpRouter.provideRequest(
          AppNodeBuilder.build(LayerNode.group([Credential.node, PermissionSaved.node, ClaudeCodeAccount.node])),
        ),
        Layer.provide(HttpServer.layerServices),
      ),
      { disableLogger: true },
    )
    const ownObserver = ownProfile ? await import("./atlas-own-profile") : undefined
    const snapshotObserver = snapshotProfile ? await import("./atlas-snapshot-profile") : undefined
    let snapshotRequests = 0
    let ownProfileRequested = false
    const requests: { method: string; path: string; status: number }[] = []
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request, listener) {
        const observe = !ownProfileRequested && request.method === "GET" &&
          new URL(request.url).pathname === "/api/atlas/own" ? ownObserver : undefined
        if (observe) ownProfileRequested = true
        const snapshotSequence = snapshotObserver && request.method === "GET" &&
          new URL(request.url).pathname === "/api/atlas/snapshot" ? snapshotRequests++ : undefined
        // Preparation is sequence zero and remains unprofiled. Later requests are never replayed.
        const response = snapshotSequence !== undefined && snapshotSequence > 0 && snapshotObserver
          ? await snapshotObserver.profileAtlasSnapshot(request, (input) => web.handler(input),
            join(dirname(receiptPath), `atlas-snapshot-profile-${snapshotSequence}.json.gz`), snapshotSequence, progress)
          : observe
            ? await observe.profileAtlasOwn(request, (input) => web.handler(input), join(dirname(receiptPath), "atlas-own-profile.json"), progress)
            : await web.handler(request)
        // The actual event route heartbeats every 15s; Bun's default 10s idle timer must not cut that stream.
        if (response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() === "text/event-stream")
          listener.timeout(request, 0)
        requests.push({ method: request.method, path: new URL(request.url).pathname, status: response.status })
        return response
      },
    })
    close = async () => {
      await server.stop(true)
      await web.dispose()
    }
    const origin = `http://127.0.0.1:${server.port}`
    progress("http-ready")
    const url = new URL("/api/atlas/snapshot", origin)
    url.searchParams.set("location[directory]", directory)
    progress("snapshot-start")
    const response = await fetch(url)
    assert.equal(response.status, 200, await response.clone().text())
    const preparationBytes = snapshotProfile ? Buffer.from(await response.arrayBuffer()) : undefined
    if (preparationBytes) {
      const { gzipSync } = await import("node:zlib")
      const file = "atlas-snapshot-body-0.json.gz"
      writeFileSync(join(dirname(receiptPath), file), gzipSync(preparationBytes))
      receipt.snapshotPreparation = {
        status: response.status, contentType: response.headers.get("content-type"),
        bytes: preparationBytes.length, sha256: digest(preparationBytes), file,
      }
    }
    const snapshot = Schema.decodeUnknownSync(Schema.Struct({ data: AtlasSnapshotResult }))(
      preparationBytes ? JSON.parse(preparationBytes.toString("utf8")) : await response.json(),
    ).data
    assert.equal(snapshot.state, "ok")
    if (snapshot.state !== "ok" || !snapshot.catalog || !snapshot.readManifest)
      throw new Error("HTTP did not return the native catalog and manifest")
    assert.equal(snapshot.readManifest.projectId, indexed.projectId)
    assert.equal(snapshot.readManifest.code?.revision, process.env.GITHUB_SHA)
    assert.equal(snapshot.readManifest.index?.state, "available")
    progress("snapshot-complete", { manifestId: snapshot.readManifest.manifestId })
    progress("corpus-audit-start")
    for (const id of [scopeA, scopeB, ...selections])
      assert.ok(
        snapshot.catalog.nodes.some((node) => node.id === id),
        `Missing real catalog node: ${id}`,
      )
    for (const id of selections)
      assert.ok(snapshot.catalog.nodes.find((node) => node.id === id)?.indexed, `Selection is not indexed: ${id}`)
    const nodes = snapshot.catalog.nodes
    const firstChild = (scope: string) =>
      nodes
        .filter((node) => node.parentId === scope)
        .sort(
          (a, b) =>
            Number(a.kind === "file") - Number(b.kind === "file") ||
            a.label.localeCompare(b.label) ||
            a.id.localeCompare(b.id),
        )[0]?.id
    const scopeAChild = firstChild(scopeA)
    const scopeBChild = firstChild(scopeB)
    assert.ok(scopeAChild && scopeBChild, "Both declared scopes must contain real children")
    const ready: AtlasNativeReady = {
      origin,
      directory,
      projectId: indexed.projectId,
      manifestId: snapshot.readManifest.manifestId,
      scopeA,
      scopeAChild,
      scopeB,
      scopeBChild,
      selections,
      catalogObjects: snapshot.catalog.nodes.length,
      catalogEdges: snapshot.catalog.edges.length,
      indexedDocuments: indexed.documents,
    }
    receipt.state = "ready"
    receipt.ready = ready
    receipt.readManifest = snapshot.readManifest
    receipt.coverage = snapshot.catalog.coverage
    receipt.indexedCatalogFiles = snapshot.catalog.nodes.filter((node) => node.kind === "file" && node.indexed).length
    receipt.trackedFiles = git(directory, ["ls-files", "-z"]).split("\0").filter(Boolean).length
    receipt.facts = snapshot.facts.length
    const findabilityBytes = readFileSync(
      join(directory, "docs/specs/atlas-2/execution/UX-FIND.sessions.template.json"),
    )
    const findability = Schema.decodeUnknownSync(
      Schema.Struct({
        corpus: Schema.Struct({
          executionObjectList: Schema.Array(Schema.Struct({ caseId: Schema.String, path: Schema.String })),
        }),
      }),
    )(JSON.parse(findabilityBytes.toString("utf8")))
    assert.deepEqual(
      findability.corpus.executionObjectList.map((entry) => entry.caseId),
      ["C01", "C02", "C03", "C04", "C05", "C06"],
    )
    const knowledge = snapshot.readManifest.knowledge
    const projectionReadable = knowledge?.projection.state === "available"
    const unmappedFacts = snapshot.facts.filter(
      (fact) => !snapshot.catalog?.nodes.some((node) => node.id === fact.file),
    )
    const projectionEnumerated =
      knowledge !== undefined &&
      projectionReadable &&
      snapshot.catalog.coverage.universe.enumerated &&
      unmappedFacts.length === 0 &&
      snapshot.casAudit.missing === 0 &&
      knowledge.casArtifacts.every((artifact) => artifact.state === "available")
    const findabilityCorpusObservation = {
      templateSha256: digest(findabilityBytes),
      manifestId: snapshot.readManifest.manifestId,
      codeRevision: snapshot.readManifest.code?.revision ?? null,
      knowledgeProjection: knowledge?.projection ?? null,
      knowledgeReadMode: knowledge?.readMode ?? null,
      projectionReadable,
      projectionEnumerated,
      unmappedFactKeys: unmappedFacts.map((fact) => fact.key),
      catalogCoverage: snapshot.catalog.coverage,
      consistency: snapshot.readManifest.consistency,
      interpretation:
        "Enumeration of this captured inspection projection only. Missing/unreadable sources are not zero facts; candidates are separate. This is corpus preparation evidence, not a human session or acceptance.",
      matchRule:
        "Native projection row primaryAnchor (snapshot fact.file) exactly equals the canonical object path; no descendant union.",
      objects: findability.corpus.executionObjectList.map((entry) => {
        const node = snapshot.catalog?.nodes.find((node) => node.path === entry.path)
        const facts = snapshot.facts.filter((fact) => fact.file === entry.path)
        return {
          ...entry,
          objectId: node?.id ?? null,
          present: !!node,
          kind: node?.kind ?? null,
          indexed: node?.indexed ?? null,
          observedProjectionRows: facts.length,
          factCount: projectionEnumerated && node ? facts.length : null,
          factKeys: facts.map((fact) => fact.key),
          candidates: snapshot.candidates.filter((fact) => fact.file === entry.path).map((fact) => fact.key),
          zeroFactState:
            !projectionEnumerated || !node
              ? "NOT_VERIFIABLE"
              : facts.length === 0
                ? "OBSERVED_ZERO_IN_ENUMERATED_PROJECTION"
                : "HAS_PROJECTION_ROWS",
        }
      }),
    }
    receipt.findabilityCorpusObservation = findabilityCorpusObservation
    receipt.httpRequests = requests
    const preparationReceipt = save()
    // Keep the exact pre-sampling bytes whose digest survives in the Actions log, even after final cleanup.
    writeFileSync(join(dirname(receiptPath), "atlas-native-preparation-receipt.json"), preparationReceipt)
    progress("corpus-audit-complete", {
      qualification: "TECHNICAL_CORPUS_PREPARATION_ONLY",
      receiptState: receipt.state,
      preparationReceiptSha256: digest(preparationReceipt),
      templateSha256: findabilityCorpusObservation.templateSha256,
      manifestId: findabilityCorpusObservation.manifestId,
      codeRevision: findabilityCorpusObservation.codeRevision,
      projectionReadable,
      projectionEnumerated,
      consistency: snapshot.readManifest.consistency.state,
      objects: findabilityCorpusObservation.objects.map((entry) => ({
        caseId: entry.caseId,
        path: entry.path,
        objectId: entry.objectId,
        present: entry.present,
        indexed: entry.indexed,
        factCount: entry.factCount,
        zeroFactState: entry.zeroFactState,
      })),
    })
    progress("ready", { manifestId: ready.manifestId })
    process.stdout.write(`ATLAS_PERFORMANCE_NATIVE_READY ${JSON.stringify(ready)}\n`)
    await shutdown.promise
    receipt.state = "completed"
  } catch (error) {
    receipt.state = "blocked"
    receipt.error = error instanceof Error ? (error.stack ?? error.message) : String(error)
    progress("blocked")
    throw error
  } finally {
    progress("cleanup-start")
    try {
      try {
        await close?.()
      } finally {
        if (ownsOutput) rmSync(output, { force: true })
        assert.deepEqual(storeBytes(directory), originalStore, "The benchmark changed the original native store")
        assert.equal(
          git(directory, ["diff", "--binary", "HEAD"]),
          originalDiff,
          "The benchmark changed tracked checkout bytes",
        )
        receipt.cleanup = {
          originalStorePreserved: true,
          trackedSourcesPreserved: true,
          onlyGeneratedIndexRemoved: ownsOutput,
        }
      }
    } catch (error) {
      receipt.state = "blocked"
      receipt.cleanup = { error: error instanceof Error ? error.message : String(error) }
      throw error
    } finally {
      if (diagnostics) receipt.diagnostics = diagnostic?.summary() ?? { enabled: true, status: "unavailable", observations: 0 }
      save()
      progress("cleanup-complete", { state: receipt.state })
    }
  }
}

/** Optional Linux host observation; unavailable diagnostics never change benchmark readiness. */
function availableMemory(): number | null {
  try {
    const value = /^MemAvailable:\s+(\d+) kB$/m.exec(readFileSync("/proc/meminfo", "utf8"))?.[1]
    return value === undefined ? null : Number(value) * 1024
  } catch {
    return null
  }
}

export function git(directory: string, args: string[]) {
  // The complete checkout listing can exceed execFileSync's pipe buffer. Capture all stdout outside the checkout.
  const capture = mkdtempSync(join(tmpdir(), "atlas-performance-git-"))
  try {
    const output = join(capture, "stdout")
    const descriptor = openSync(output, "wx", 0o600)
    try {
      execFileSync("git", args, { cwd: directory, encoding: "utf8", stdio: ["ignore", descriptor, "pipe"] })
    } finally {
      closeSync(descriptor)
    }
    return readFileSync(output, "utf8").trim()
  } finally {
    rmSync(capture, { recursive: true, force: true })
  }
}
function digest(bytes: string | Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex")
}
function storeBytes(directory: string, excludeOutput = false): { path: string; kind: string; sha256: string }[] {
  const walk = (path: string): { path: string; kind: string; sha256: string }[] =>
    readdirSync(join(directory, path))
      .sort()
      .flatMap((name) => {
        const relative = `${path}/${name}`
        if (excludeOutput && relative === ".atlas/index.scip") return []
        const stat = lstatSync(join(directory, relative))
        if (stat.isDirectory()) return walk(relative)
        if (stat.isSymbolicLink())
          return [{ path: relative, kind: "symlink", sha256: digest(readlinkSync(join(directory, relative))) }]
        assert.ok(stat.isFile(), `Unsupported store entry: ${relative}`)
        return [{ path: relative, kind: "file", sha256: digest(readFileSync(join(directory, relative))) }]
      })
  return walk(".atlas")
}

if (import.meta.main) {
  const [directory, receiptPath, ...modes] = process.argv.slice(2)
  assert.ok(directory && receiptPath, "Expected checkout and native receipt paths")
  assert.ok(modes.every((mode) => mode === "--diagnostics" || mode === "--own-profile" || mode === "--snapshot-profile"), "Unsupported native fixture argument")
  try {
    await serveAtlas(directory, receiptPath, modes.includes("--diagnostics"), modes.includes("--own-profile"), modes.includes("--snapshot-profile"))
  } catch (error) {
    if (!existsSync(receiptPath))
      writeFileSync(
        receiptPath,
        JSON.stringify(
          {
            schemaVersion: 1,
            kind: "atlas-whole-checkout-native-performance",
            state: "blocked",
            phase: "preconditions",
            error: error instanceof Error ? (error.stack ?? error.message) : String(error),
            outputOwned: false,
          },
          null,
          2,
        ) + "\n",
      )
    throw error
  }
}

