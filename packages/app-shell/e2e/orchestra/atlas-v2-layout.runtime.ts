import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { isAbsolute, join } from "node:path"
import { fileURLToPath } from "node:url"
import { Effect } from "effect"
import { resolveTemplate, translator } from "@solid-primitives/i18n"
import type {
  LayoutCard,
  LayoutEdge,
  LayoutInput,
  LayoutReceipt,
  LayoutRect,
  LayoutResult,
  LayoutScene,
} from "./atlas-v2-layout.types"

type ElkNode = {
  id: string
  x?: number
  y?: number
  width?: number
  height?: number
  children?: ElkNode[]
  edges?: ElkEdge[]
  layoutOptions?: Record<string, string>
}
type ElkPoint = { x: number; y: number }
type ElkEdge = {
  id: string
  sources: string[]
  targets: string[]
  sections?: { startPoint: ElkPoint; endPoint: ElkPoint; bendPoints?: ElkPoint[] }[]
}
type ElkNodeReceipt = {
  schemaVersion: 1
  kind: "atlas-elk-node"
  inputSHA256: string
  runtime: LayoutReceipt["elk"]["runtime"]
  package: {
    name: "elkjs"
    version: "0.12.0"
    entrypoint: string
    loadedModules: LayoutReceipt["tool"]["loadedModules"]
  }
  samples: { graph: ElkNode; layoutMs: number }[]
}

const options = {
  "elk.algorithm": "layered",
  "elk.direction": "RIGHT",
  "elk.edgeRouting": "ORTHOGONAL",
  "elk.json.edgeCoords": "ROOT",
  "elk.randomSeed": "1",
  "elk.spacing.nodeNode": "24",
  "elk.layered.spacing.nodeNodeBetweenLayers": "56",
  "elk.padding": "[top=20,left=20,bottom=20,right=20]",
}

/** Bun owns Core and the real projection; an isolated Node process owns ELK's documented CommonJS entrypoint. */
export async function runAtlasLayoutExperiment(
  input: LayoutInput,
  inputSHA256: string,
  toolRoot: string,
  nodeExecutable: string,
): Promise<LayoutReceipt> {
  assert.equal(typeof Bun, "object", "This experiment requires the repository's Bun runtime")
  assert.equal(input.scenes.length, 3)
  assert.equal(input.snapshot.readManifest.manifestId, input.snapshot.catalog.manifestId)
  const first = input.scenes[0]!
  const modelStarted = performance.now()
  const projection = await productionProjection(input)
  const modelEnvelopeMs = performance.now() - modelStarted
  const candidates = [
    ...projection.inside.map((node) => ({ id: node.id, lane: "inside" as const })),
    ...projection.consumers.map((node) => ({ id: node.id, lane: "consumers" as const })),
    ...projection.dependencies.map((node) => ({ id: node.id, lane: "dependencies" as const })),
  ]
  // Bounded native corpus: a paginated or capped graph must use a separate experiment.
  assert.ok([projection.inside, projection.consumers, projection.dependencies].every((lane) => lane.length <= projection.pageSize))
  const projectedNodes = candidates.filter((node, index) => candidates.findIndex((other) => other.id === node.id) === index)
  const duplicateOccurrences = candidates.filter((node, index) => candidates.findIndex((other) => other.id === node.id) !== index)
  const ids = new Set(projectedNodes.map((node) => node.id))
  const dependencies = projection.edges.filter((edge) => edge.relation === "depends-on" && ids.has(edge.from) && ids.has(edge.to))
  const comparedRelationIds = dependencies.map((edge) => edge.id).sort()
  const excludedRelations = projection.edges.filter((edge) => !comparedRelationIds.includes(edge.id)).map((edge) => ({
    id: edge.id,
    reason: edge.relation === "contains" ? "containment" as const : "endpoint-not-in-map" as const,
  }))
  assert.ok(dependencies.length > 0, "The experiment must retain the native dependency graph")
  assert.ok(dependencies.some((edge) => projectedNodes.some((node) => node.lane !== "inside" && (node.id === edge.from || node.id === edge.to))),
    "The experiment needs at least one real external dependency")
  assert.ok(dependencies.length <= projection.wireLimit, "The bounded experiment must fit the actual connector budget")
  for (const scene of input.scenes) {
    assert.deepEqual(scene.nodes.map(({ id, lane }) => ({ id, lane })), projectedNodes,
      "All unique objects in the native spatial projection must be rendered, in current map order")
    assert.deepEqual(scene.connectors.map((connector) => connector.id).sort(), comparedRelationIds,
      "Every renderable dependency must retain its connector, including off-camera relations")
    assert.ok(scene.connectors.every((connector) => connector.path.trim().length > 0))
    assert.equal(scene.camera.scrollLeft, 0)
    assert.equal(scene.camera.scrollTop, 0)
    assert.ok(finite(scene.camera.k) > 0)
    finite(scene.camera.x)
    finite(scene.camera.y)
    validateRect(scene.camera.clip)
    for (const node of scene.nodes) validateRect(node)
    validateRect({ x: 0, y: 0, ...scene.extent })
    const visible = scene.nodes.filter((node) => intersects(node, scene.camera.clip))
    assert.deepEqual(scene.camera.visibleOccurrences, visible.map((node) => node.occurrence))
    assert.deepEqual(scene.camera.partiallyVisibleOccurrences, visible.filter((node) => !contains(scene.camera.clip, node)).map((node) => node.occurrence))
    assert.deepEqual(scene.nodes.map(({ id, width, height }) => ({ id, width, height })),
      first.nodes.map(({ id, width, height }) => ({ id, width, height })), "Card dimensions must not change across observations")
  }
  assert.equal(projection.scope.id, input.scope)
  assert.ok(first.nodes.some((node) => node.id === input.selectedId && node.selected))

  const { Npm } = await import("@orchestra/core/npm")
  const { Global } = await import("@orchestra/core/global")
  const { LayerNode } = await import("@orchestra/core/effect/layer-node")
  const installStarted = performance.now()
  const installed = await Effect.gen(function* () {
    const npm = yield* Npm.Service
    return yield* npm.add("elkjs@0.12.0")
  }).pipe(
    Effect.provide(
      LayerNode.compile(LayerNode.group([Npm.node]), [
        [Global.node, Global.layerWith({ cache: join(toolRoot, "cache"), state: join(toolRoot, "state") })],
      ]),
    ),
    Effect.runPromise,
  )
  const installEnvelopeMs = performance.now() - installStarted
  const metadata: unknown = JSON.parse(readFileSync(join(installed.directory, "package.json"), "utf8"))
  assert.ok(record(metadata) && metadata.name === "elkjs" && metadata.version === "0.12.0")
  const occurrence = (id: string) => {
    const card = first.nodes.find((node) => node.id === id)
    assert.ok(card, `No measured card for ${id}`)
    return card.occurrence
  }
  const graph: ElkNode = {
    id: "atlas-layout-root",
    layoutOptions: options,
    children: first.nodes.map((card) => ({ id: card.occurrence, width: card.width, height: card.height })),
    edges: dependencies.map((edge) => ({ id: edge.id, sources: [occurrence(edge.from)], targets: [occurrence(edge.to)] })),
  }
  const graphPath = join(toolRoot, "elk-node-input.json")
  const resultPath = join(toolRoot, "elk-node-result.json")
  const graphBytes = JSON.stringify({ schemaVersion: 1, inputSHA256, repetitions: 3, graph }) + "\n"
  writeFileSync(graphPath, graphBytes, { encoding: "utf8", flag: "wx" })
  const childStarted = performance.now()
  execFileSync(
    nodeExecutable,
    [fileURLToPath(new URL("./atlas-v2-layout.node.cjs", import.meta.url)), graphPath, resultPath, installed.directory],
    { env: process.env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 90_000, maxBuffer: 4_000_000 },
  )
  const processEnvelopeMs = performance.now() - childStarted
  const child = JSON.parse(readFileSync(resultPath, "utf8")) as ElkNodeReceipt
  assert.equal(child.schemaVersion, 1)
  assert.equal(child.kind, "atlas-elk-node")
  assert.equal(child.inputSHA256, digest(graphBytes))
  assert.equal(child.runtime.engine, "node")
  assert.equal(child.package.name, "elkjs")
  assert.equal(child.package.version, "0.12.0")
  assert.equal(child.package.entrypoint, join("lib", "main.js"))
  assert.equal(child.samples.length, 3)
  for (const module of child.package.loadedModules) {
    assert.equal(module.sha256, digest(readFileSync(join(installed.directory, module.path))))
  }
  const samples = child.samples.map(({ graph: result, layoutMs }) => {
    assert.ok(finite(layoutMs) >= 0)
    const positions = new Map<string, LayoutRect>()
    const visit = (parent: ElkNode, x = 0, y = 0) => {
      for (const child of parent.children ?? []) {
        const rect = {
          x: x + finite(child.x),
          y: y + finite(child.y),
          width: finite(child.width),
          height: finite(child.height),
        }
        validateRect(rect)
        positions.set(child.id, rect)
        visit(child, rect.x, rect.y)
      }
    }
    visit(result)
    assert.deepEqual([...positions.keys()].sort(), first.nodes.map((card) => card.occurrence).sort(), "ELK must retain exactly the same objects")
    const nodes = first.nodes.map((card) => {
      const placed = positions.get(card.occurrence)
      assert.ok(placed, `ELK omitted ${card.id}`)
      assert.equal(placed.width, card.width, "Both alternatives must retain the observed card width")
      assert.equal(placed.height, card.height, "Both alternatives must retain the observed card height")
      return { ...card, ...placed }
    })
    assert.deepEqual(result.edges?.map((edge) => edge.id).sort(), graph.edges?.map((edge) => edge.id).sort())
    const connectors = (result.edges ?? []).map((edge) => {
      assert.ok(edge.sections?.length, `ELK did not route ${edge.id}`)
      const path = edge.sections.map((section) =>
        [section.startPoint, ...(section.bendPoints ?? []), section.endPoint]
          .map((point, index) => `${index === 0 ? "M" : "L"} ${finite(point.x)} ${finite(point.y)}`)
          .join(" "),
      ).join(" ")
      return { id: edge.id, path }
    }).sort((a, b) => a.id.localeCompare(b.id))
    return {
      ...layoutResult(nodes, { width: finite(result.width), height: finite(result.height) }, connectors),
      layoutMs,
    }
  })
  const current = input.scenes.map((scene) => ({
    ...layoutResult(scene.nodes, scene.extent, scene.connectors),
    captureEnvelopeMs: scene.captureEnvelopeMs,
    camera: scene.camera,
  }))
  return {
    schemaVersion: 2,
    kind: "atlas-camera-layout-experiment",
    inputSHA256,
    binding: {
      scope: input.scope,
      selectedId: input.selectedId,
      manifestId: input.snapshot.readManifest.manifestId,
      sourceRevision: input.snapshot.readManifest.code?.revision ?? null,
      viewport: input.viewport,
      theme: input.theme,
    },
    runtime: {
      engine: "bun",
      version: Bun.version,
      nodeCompatibilityVersion: process.versions.node,
      platform: process.platform,
      arch: process.arch,
    },
    tool: {
      package: "elkjs",
      version: "0.12.0",
      installPort: "Npm.add",
      installEnvelopeMs,
      entrypoint: child.package.entrypoint,
      loadedModules: child.package.loadedModules,
      workerMode: "package-default-without-workerUrl",
      release: "https://github.com/kieler/elkjs/releases/tag/0.12.0",
      documentation: [
        "https://github.com/kieler/elkjs",
        "https://github.com/kieler/elkjs/blob/0.12.0/src/js/main-node.js",
        "https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html",
        "https://eclipse.dev/elk/reference/options/org-eclipse-elk-hierarchyHandling.html",
        "https://eclipse.dev/elk/reference/options/org-eclipse-elk-randomSeed.html",
        "https://eclipse.dev/elk/documentation/tooldevelopers/graphdatastructure/coordinatesystem.html",
      ],
    },
    projection: {
      producer: "createWorkspaceModel(createAtlasModel(snapshot)).spatial(scope)",
      sourceFiles: projection.sourceFiles,
      modelEnvelopeMs,
      scope: projection.scope,
      nodes: projectedNodes,
      edges: projection.edges,
      omission: { current: [], elk: [] },
      comparedRelationIds,
      excludedRelations,
      duplicateOccurrences,
      containment: "Scope membership is metadata; neither alternative fabricates a scope boundary",
    },
    current: {
      samples: current,
      identicalGeometry: new Set(current.map((sample) => sample.geometryDigest)).size === 1,
    },
    elk: {
      runtime: child.runtime,
      processEnvelopeMs,
      inputSHA256: child.inputSHA256,
      options,
      samples,
      identicalGeometry: new Set(samples.map((sample) => sample.geometryDigest)).size === 1,
    },
    decision: { status: "PENDING_REVIEW", engine: null },
    limits: [
      "One declared real integration corpus, scope and 1440/light variant; no scale or topology generalization.",
      "DOM capture envelopes include Playwright transport; ELK samples measure layout calls only. These timings are not comparable engine speeds.",
      "Three unchanged DOM observations and three fixed-seed ELK calls measure repeatability only, not stability under graph edits, p95 or paint.",
      "Bun owns installation and the production model projection; Node loads the pinned package main without workerUrl. The received graph is identical to Bun's recorded projection input.",
      "The Node package default uses an in-process Worker shim, with no external Web Worker to terminate. No terminateWorker call is made; the isolated Node child exits after writing all three samples.",
      "Installation, model import/projection and the Node process envelope have separate timings. ELK layout calls exclude graph cloning, process startup, module loading and JSON transport; the first call may include deferred engine initialization.",
      "The current alternative preserves actual rendered connector paths; ELK preserves the same production projection, not raw-file edges substituted for aggregated relations.",
      "Camera experiment v2 supersedes only the active measurement harness, not the historical lane-based B06 receipt or decision.",
      "The isolated comparison simplifies card content and does not replace product screenshots or independent visual review.",
      "Both panels show complete world geometry at one common drawing scale. The current camera clip is recorded separately and is not applied to ELK.",
      "All unique projected objects and all dependencies with two map endpoints are compared. Repeated lane occurrences, containment and relations without map endpoints are recorded separately rather than fabricated or silently dropped.",
      "Viewport intersection is geometric; it does not establish occlusion-free pixels or legibility. Off-camera relations remain in the map's world and are included in both engines.",
      "No performance threshold or engine winner is inferred automatically; the bounded engine decision remains with the reviewer.",
    ],
  }
}

async function productionProjection(input: LayoutInput) {
  // Runtime URL imports deliberately keep the actual UI model out of Node/Babel. Validate the loaded exports
  // and their projection at this test-process boundary; do not reimplement spatial aggregation in the harness.
  const files = [
    "../../src/orchestra/chapters/atlas/atlas-model.ts",
    "../../src/orchestra/chapters/atlas/atlas-wire.ts",
    "../../src/orchestra/chapters/atlas/v2/model.ts",
    "../../src/i18n/orchestra-chapters/atlas-workspace.ts",
    "../../src/orchestra/chapters/atlas/v2/exploration.ts",
    "../../src/orchestra/chapters/atlas/v2/exploration-wire-budget.ts",
    "../../src/orchestra/chapters/atlas/v2/exploration-layout.ts",
    "../../src/orchestra/chapters/atlas/v2/exploration-map.ts",
    "../../src/orchestra/chapters/atlas/v2/explorer.tsx",
  ]
  const urls = files.map((path) => new URL(path, import.meta.url))
  const atlas: unknown = await import(urls[0]!.href)
  const workspace: unknown = await import(urls[2]!.href)
  const dictionary: unknown = await import(urls[3]!.href)
  const exploration: unknown = await import(urls[4]!.href)
  const wireBudget: unknown = await import(urls[5]!.href)
  assert.ok(record(atlas) && typeof atlas.createAtlasModel === "function")
  assert.ok(record(workspace) && typeof workspace.createWorkspaceModel === "function")
  assert.ok(record(dictionary) && record(dictionary.ATLAS_WORKSPACE_COPY))
  assert.ok(record(exploration) && typeof exploration.projectExplorerRelations === "function")
  assert.ok(typeof exploration.EXPLORER_PAGE_SIZE === "number")
  assert.ok(record(wireBudget) && typeof wireBudget.EXPLORER_WIRE_RENDER_LIMIT === "number")
  const copy = dictionary.ATLAS_WORKSPACE_COPY
  assert.ok(Object.values(copy).every((value) => typeof value === "string"))
  const t = translator(() => copy as Record<string, string>, resolveTemplate)
  const model: unknown = workspace.createWorkspaceModel(atlas.createAtlasModel(input.snapshot), t)
  assert.ok(record(model) && typeof model.spatial === "function")
  const spatial: unknown = model.spatial(input.scope)
  assert.ok(record(spatial) && record(spatial.scope))
  assert.ok(typeof spatial.scope.id === "string" && typeof spatial.scope.title === "string")
  const nodes = (value: unknown) => {
    assert.ok(Array.isArray(value))
    return value.map((node: unknown) => {
      assert.ok(record(node) && typeof node.id === "string")
      return { id: node.id }
    })
  }
  assert.ok(Array.isArray(spatial.edges))
  assert.ok(Array.isArray(spatial.inside) && Array.isArray(spatial.consumers) && Array.isArray(spatial.dependencies))
  const projected: unknown = exploration.projectExplorerRelations(
    input.scope,
    [...spatial.inside, ...spatial.consumers, ...spatial.dependencies],
    spatial.edges,
    input.snapshot.catalog.edges,
  )
  assert.ok(record(projected) && Array.isArray(projected.relations))
  const edges: LayoutEdge[] = projected.relations.map((edge: unknown) => {
    assert.ok(
      record(edge) &&
        typeof edge.id === "string" &&
        typeof edge.from === "string" &&
        typeof edge.to === "string" &&
        (edge.relation === "contains" || edge.relation === "depends-on"),
    )
    return { id: edge.id, from: edge.from, to: edge.to, relation: edge.relation }
  })
  return {
    scope: { id: spatial.scope.id, title: spatial.scope.title },
    inside: nodes(spatial.inside),
    consumers: nodes(spatial.consumers),
    dependencies: nodes(spatial.dependencies),
    edges,
    pageSize: exploration.EXPLORER_PAGE_SIZE,
    wireLimit: wireBudget.EXPLORER_WIRE_RENDER_LIMIT,
    sourceFiles: urls.map((url, index) => ({ path: files[index]!, sha256: digest(readFileSync(fileURLToPath(url))) })),
  }
}

function intersects(a: LayoutRect, b: LayoutRect) {
  return Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) &&
    Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y)
}

function contains(outer: LayoutRect, inner: LayoutRect) {
  return inner.x >= outer.x && inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height
}

function layoutResult(nodes: LayoutCard[], extent: { width: number; height: number }, connectors: LayoutScene["connectors"]): LayoutResult {
  validateRect({ x: 0, y: 0, ...extent })
  const overlapPairs = nodes.flatMap((a, index) =>
    nodes.slice(index + 1).flatMap((b) => {
      const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
      const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
      return width > 0 && height > 0 ? [{ a: a.occurrence, b: b.occurrence, area: width * height }] : []
    }),
  )
  return {
    nodes,
    extent,
    connectors,
    geometryDigest: digest(JSON.stringify({ nodes, extent, connectors })),
    metrics: {
      nodeCount: nodes.length,
      uniqueObjectCount: new Set(nodes.map((node) => node.id)).size,
      geometryBasis: "full-world-layout",
      extent: { ...extent, area: extent.width * extent.height },
      overlapPairs,
      outsideExtent: nodes.filter((node) => !contains({ x: 0, y: 0, ...extent }, node)).map((node) => node.occurrence),
    },
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
function finite(value: number | undefined): number {
  assert.ok(typeof value === "number" && Number.isFinite(value))
  return value
}
function validateRect(rect: LayoutRect) {
  for (const value of [rect.x, rect.y, rect.width, rect.height]) finite(value)
  assert.ok(rect.width > 0 && rect.height > 0)
}
function digest(value: string | Uint8Array) {
  return createHash("sha256").update(value).digest("hex")
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  assert.equal(args.length, 4, "Expected input, receipt, isolated tool directory and Node executable")
  const [inputPath, receiptPath, toolRoot, nodeExecutable] = args
  assert.ok(isAbsolute(inputPath) && isAbsolute(receiptPath) && isAbsolute(toolRoot) && isAbsolute(nodeExecutable))
  assert.equal(existsSync(receiptPath), false, "Refusing to replace a prior layout receipt")
  const bytes = readFileSync(inputPath)
  const input = JSON.parse(bytes.toString("utf8")) as LayoutInput
  assert.equal(input.schemaVersion, 2)
  const receipt = await runAtlasLayoutExperiment(input, digest(bytes), toolRoot, nodeExecutable)
  writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n", { encoding: "utf8", flag: "wx" })
}
