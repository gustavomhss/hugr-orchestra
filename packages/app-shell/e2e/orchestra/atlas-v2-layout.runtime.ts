import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { isAbsolute, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { Effect } from "effect"
import { resolveTemplate, translator } from "@solid-primitives/i18n"
import type {
  LayoutCard,
  LayoutEdge,
  LayoutInput,
  LayoutLane,
  LayoutReceipt,
  LayoutRect,
  LayoutResult,
  LayoutUnitViewport,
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
type ElkEngine = { layout: (graph: ElkNode) => Promise<ElkNode>; terminateWorker?: () => void }

const options = {
  "elk.algorithm": "layered",
  "elk.direction": "RIGHT",
  "elk.hierarchyHandling": "INCLUDE_CHILDREN",
  "elk.edgeRouting": "ORTHOGONAL",
  "elk.randomSeed": "1",
  "elk.spacing.nodeNode": "24",
  "elk.layered.spacing.nodeNodeBetweenLayers": "56",
  "elk.padding": "[top=20,left=20,bottom=20,right=20]",
}

/** Bun-only test entrypoint: neither Core nor the layout library enters Playwright's Node/Babel loader. */
export async function runAtlasLayoutExperiment(
  input: LayoutInput,
  inputSHA256: string,
  toolRoot: string,
): Promise<LayoutReceipt> {
  assert.equal(typeof Bun, "object", "This experiment requires the repository's Bun runtime")
  assert.equal(input.scenes.length, 3)
  assert.equal(input.snapshot.readManifest.manifestId, input.snapshot.catalog.manifestId)
  const first = input.scenes[0]!
  const modelStarted = performance.now()
  const projection = await productionProjection(input)
  const modelEnvelopeMs = performance.now() - modelStarted
  const projectedNodes = [
    ...projection.consumers.map((node) => ({ id: node.id, lane: "consumers" as const })),
    ...projection.inside.map((node) => ({ id: node.id, lane: "inside" as const })),
    ...projection.dependencies.map((node) => ({ id: node.id, lane: "dependencies" as const })),
  ]
  const dependencies = projection.edges.filter((edge) => edge.relation === "depends-on")
  assert.ok(dependencies.length > 0, "The experiment needs the observed external relation, not an edgeless substitute")
  for (const scene of input.scenes) {
    assert.deepEqual(
      scene.nodes.map((node) => ({ id: node.id, lane: node.lane })),
      projectedNodes,
      "The measured DOM must contain the complete production spatial projection, in lane order",
    )
    assert.equal(
      scene.connectorPaths.length,
      dependencies.length,
      "Every projected dependency must have its current UI connector",
    )
    for (const node of scene.nodes) validateRect(node)
    validateRect(scene.group)
  }
  assert.equal(projection.scope.id, input.scope)
  assert.ok(first.nodes.some((node) => node.id === input.selectedId && node.selected))
  assert.deepEqual(
    projection.edges.filter((edge) => edge.relation === "contains"),
    projection.inside.map((node) => ({ from: input.scope, to: node.id, relation: "contains" })),
  )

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
  const bundle = join(installed.directory, "lib/elk.bundled.js")
  const imported: unknown = await import(pathToFileURL(bundle).href)
  assert.ok(
    record(imported) && typeof imported.default === "function",
    "The pinned ELK bundle must export its constructor",
  )
  const Constructor = imported.default as new () => ElkEngine
  const elk = new Constructor()
  const scopeOccurrence = `scope:${input.scope}`
  const occurrence = (id: string, lane: LayoutLane) => {
    const card = first.nodes.find((node) => node.id === id && node.lane === lane)
    assert.ok(card, `No measured ${lane} occurrence for ${id}`)
    return card.occurrence
  }
  const node = (card: LayoutCard): ElkNode => ({ id: card.occurrence, width: card.width, height: card.height })
  const graph: ElkNode = {
    id: "atlas-layout-root",
    layoutOptions: options,
    children: [
      ...first.nodes.filter((card) => card.lane === "consumers").map(node),
      {
        id: scopeOccurrence,
        layoutOptions: { "elk.padding": "[top=52,left=20,bottom=20,right=20]" },
        children: first.nodes.filter((card) => card.lane === "inside").map(node),
      },
      ...first.nodes.filter((card) => card.lane === "dependencies").map(node),
    ],
    edges: dependencies.map((edge, index) => ({
      id: `projected-dependency:${index}`,
      sources: [edge.from === input.scope ? scopeOccurrence : occurrence(edge.from, "consumers")],
      targets: [edge.to === input.scope ? scopeOccurrence : occurrence(edge.to, "dependencies")],
    })),
  }
  const samples: LayoutReceipt["elk"]["samples"] = []
  const outcome = { primaryFailed: false }
  try {
    for (let sample = 0; sample < 3; sample++) {
      const started = performance.now()
      const result = await elk.layout(structuredClone(graph))
      const layoutMs = performance.now() - started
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
      const group = positions.get(scopeOccurrence)
      assert.ok(group, "ELK must retain the scope container")
      const nodes = first.nodes.map((card) => {
        const placed = positions.get(card.occurrence)
        assert.ok(placed, `ELK omitted ${card.id}`)
        assert.equal(placed.width, card.width, "Both alternatives must retain the observed card width")
        assert.equal(placed.height, card.height, "Both alternatives must retain the observed card height")
        return { ...card, ...placed }
      })
      assert.deepEqual(result.edges?.map((edge) => edge.id).sort(), graph.edges?.map((edge) => edge.id).sort())
      const edgePaths = (result.edges ?? []).flatMap((edge) => {
        assert.ok(edge.sections?.length, `ELK did not route ${edge.id}`)
        return edge.sections.map((section) =>
          [section.startPoint, ...(section.bendPoints ?? []), section.endPoint]
            .map((point, index) => `${index === 0 ? "M" : "L"} ${finite(point.x)} ${finite(point.y)}`)
            .join(" "),
        )
      })
      samples.push({
        ...layoutResult(nodes, group, { width: finite(result.width), height: finite(result.height) }, edgePaths),
        layoutMs,
      })
    }
  } catch (error) {
    outcome.primaryFailed = true
    throw error
  } finally {
    try {
      elk.terminateWorker?.()
    } catch (error) {
      if (!outcome.primaryFailed) throw error
      console.error("ELK cleanup failed; preserving the original layout error", error)
    }
  }
  const current = input.scenes.map((scene) => ({
    ...layoutResult(scene.nodes, scene.group, scene.extent, scene.connectorPaths, scene.unitViewport),
    captureEnvelopeMs: scene.captureEnvelopeMs,
  }))
  return {
    schemaVersion: 1,
    kind: "atlas-layout-engine-experiment",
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
      node: process.versions.node,
      platform: process.platform,
      arch: process.arch,
    },
    tool: {
      package: "elkjs",
      version: "0.12.0",
      installPort: "Npm.add",
      installEnvelopeMs,
      bundleSHA256: digest(readFileSync(bundle)),
      release: "https://github.com/kieler/elkjs/releases/tag/0.12.0",
      documentation: [
        "https://github.com/kieler/elkjs",
        "https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html",
        "https://eclipse.dev/elk/reference/options/org-eclipse-elk-hierarchyHandling.html",
        "https://eclipse.dev/elk/reference/options/org-eclipse-elk-randomSeed.html",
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
      containment: "Both alternatives represent contains edges by nesting cards inside the scope boundary",
    },
    current: {
      samples: current,
      identicalGeometry: new Set(current.map((sample) => sample.geometryDigest)).size === 1,
    },
    elk: { options, samples, identicalGeometry: new Set(samples.map((sample) => sample.geometryDigest)).size === 1 },
    decision: { status: "PENDING_REVIEW", engine: null },
    limits: [
      "One declared real integration corpus, scope and 1440/light variant; no scale or topology generalization.",
      "DOM capture envelopes include Playwright transport; ELK samples measure layout calls only. These timings are not comparable engine speeds.",
      "Three unchanged DOM observations and three fixed-seed ELK calls measure repeatability only, not stability under graph edits, p95 or paint.",
      "Installation and model import/projection have separate timings and are excluded from ELK layout calls.",
      "The current alternative preserves actual rendered connector paths; ELK preserves the same production projection, not raw-file edges substituted for aggregated relations.",
      "Occurrence IDs identify repeated layout cards only; native object IDs and the source manifest remain intact.",
      "The isolated comparison simplifies card content and does not replace the twelve product screenshots or independent visual review.",
      "The current unit preserves its observed scroll viewport, clip and scroll offsets; ELK shows its full layout. Visibility and area are different presentation conditions, not an automatic ranking.",
      "All projected objects remain in both inputs. Current overlap/outside-scope metrics use clipped visible portions; clipped-away cards are not treated as leaks or omitted graph objects.",
      "Visible means a nonempty intersection with the unit viewport; it does not establish full-card visibility, occlusion-free pixels or legibility.",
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
  ]
  const urls = files.map((path) => new URL(path, import.meta.url))
  const atlas: unknown = await import(urls[0]!.href)
  const workspace: unknown = await import(urls[2]!.href)
  const dictionary: unknown = await import(urls[3]!.href)
  assert.ok(record(atlas) && typeof atlas.createAtlasModel === "function")
  assert.ok(record(workspace) && typeof workspace.createWorkspaceModel === "function")
  assert.ok(record(dictionary) && record(dictionary.ATLAS_WORKSPACE_COPY))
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
  const edges: LayoutEdge[] = spatial.edges.map((edge: unknown) => {
    assert.ok(
      record(edge) &&
        typeof edge.from === "string" &&
        typeof edge.to === "string" &&
        (edge.relation === "contains" || edge.relation === "depends-on"),
    )
    return { from: edge.from, to: edge.to, relation: edge.relation }
  })
  return {
    scope: { id: spatial.scope.id, title: spatial.scope.title },
    inside: nodes(spatial.inside),
    consumers: nodes(spatial.consumers),
    dependencies: nodes(spatial.dependencies),
    edges,
    sourceFiles: urls.map((url, index) => ({ path: files[index]!, sha256: digest(readFileSync(fileURLToPath(url))) })),
  }
}

function layoutResult(
  nodes: LayoutCard[],
  group: LayoutRect,
  extent: { width: number; height: number },
  edgePaths: string[],
  unitViewport: LayoutUnitViewport | null = null,
): LayoutResult {
  const visible = nodes.flatMap((node) => {
    if (!unitViewport || node.lane !== "inside") return [node]
    const clip = unitViewport.clip
    const x = Math.max(node.x, clip.x)
    const y = Math.max(node.y, clip.y)
    const width = Math.min(node.x + node.width, clip.x + clip.width) - x
    const height = Math.min(node.y + node.height, clip.y + clip.height) - y
    return width > 0 && height > 0 ? [{ ...node, x, y, width, height }] : []
  })
  const overlapPairs = visible.flatMap((a, index) =>
    visible.slice(index + 1).flatMap((b) => {
      const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
      const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
      return width > 0 && height > 0 ? [{ a: a.occurrence, b: b.occurrence, area: width * height }] : []
    }),
  )
  return {
    nodes,
    group,
    extent,
    edgePaths,
    unitViewport,
    geometryDigest: digest(JSON.stringify({ nodes, group, extent, edgePaths, unitViewport })),
    metrics: {
      nodeCount: nodes.length,
      uniqueObjectCount: new Set(nodes.map((node) => node.id)).size,
      visibleNodeCount: visible.length,
      geometryBasis: unitViewport ? "unit-viewport-clipped" : "full-layout",
      extent: { ...extent, area: extent.width * extent.height },
      overlapPairs,
      outsideScope: visible
        .filter(
          (node) =>
            node.lane === "inside" &&
            (node.x < group.x ||
              node.y < group.y ||
              node.x + node.width > group.x + group.width ||
              node.y + node.height > group.y + group.height),
        )
        .map((node) => node.occurrence),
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
  assert.equal(args.length, 3, "Expected input, receipt and isolated tool directory")
  const [inputPath, receiptPath, toolRoot] = args
  assert.ok(isAbsolute(inputPath) && isAbsolute(receiptPath) && isAbsolute(toolRoot))
  assert.equal(existsSync(receiptPath), false, "Refusing to replace a prior layout receipt")
  const bytes = readFileSync(inputPath)
  const input = JSON.parse(bytes.toString("utf8")) as LayoutInput
  assert.equal(input.schemaVersion, 1)
  const receipt = await runAtlasLayoutExperiment(input, digest(bytes), toolRoot)
  writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n", { encoding: "utf8", flag: "wx" })
}
