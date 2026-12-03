import { afterEach, expect, test } from "bun:test"
import type { AtlasTransport } from "@/orchestra/chapters/atlas/atlas-api"
import type { AtlasOutput, AtlasSnapshot } from "@/orchestra/chapters/atlas/atlas-types"
import { solidDom } from "./solid-dom"

const { createRoot, createMemo, createComputed, untrack }: typeof import("solid-js") = await import("solid-js")
const { unwrap }: typeof import("solid-js/store") = await import("solid-js/store")
const { createAtlasController, createAtlasWarm }: typeof import(
  "@/orchestra/chapters/atlas/atlas-controller"
) = await import(solidDom("@/orchestra/chapters/atlas/atlas-controller", import.meta.dir))
const { AtlasAPIError }: typeof import("@/orchestra/chapters/atlas/atlas-api") = await import(
  solidDom("@/orchestra/chapters/atlas/atlas-api", import.meta.dir)
)
const { createAtlasModel }: typeof import("@/orchestra/chapters/atlas/atlas-model") = await import(
  solidDom("@/orchestra/chapters/atlas/atlas-model", import.meta.dir)
)
const { createWorkspaceModel }: typeof import("@/orchestra/chapters/atlas/v2/model") = await import(
  solidDom("@/orchestra/chapters/atlas/v2/model", import.meta.dir)
)
const { atlasFixture }: typeof import("@/orchestra/chapters/atlas/atlas-model.fixture") = await import(
  solidDom("@/orchestra/chapters/atlas/atlas-model.fixture", import.meta.dir)
)

const mounted: (() => void)[] = []
afterEach(() => mounted.splice(0).forEach((dispose) => dispose()))

type Catalog = NonNullable<AtlasSnapshot["catalog"]>
type Manifest = NonNullable<AtlasSnapshot["readManifest"]>
type Reading = AtlasSnapshot & { catalog: Catalog; readManifest: Manifest }
type SnapshotReply = AtlasOutput<"snapshot"> | Promise<AtlasOutput<"snapshot">> | Error
type ReadRequest = { endpoint: "snapshot" | "review"; signal?: AbortSignal }

function reading(label: string, destination: string): Reading {
  const readManifest: Manifest = {
    schemaVersion: 1,
    canonicalization: "atlas-read-tuples-v1",
    manifestId: "same-manifest",
    projectId: "model-handoff",
    code: {
      revision: "same-code", tree: "same-tree", trackedDigest: "same-tracked", mode: "git-index",
      enumeration: "complete", workingTreeConsumed: false,
    },
    observationDigest: "same-observation",
    consistency: { state: "mixed", sources: ["code", "index"], limitations: ["index-unattested"] },
  }
  const node = (id: string, parentId: string | null, kind: Catalog["nodes"][number]["kind"], title = id) => ({
    id, kind, path: id, parentId, label: title, tracked: true, indexed: kind === "file",
    dependencyId: null, territoryIndex: null,
  })
  const nodes: Catalog["nodes"] = [
    node(".", null, "repo"),
    node("scope", ".", "directory"),
    node("dep", ".", "directory"),
    node("scope/item.ts", "scope", "file", label),
    node("dep/old.ts", "dep", "file"),
    node("dep/new.ts", "dep", "file"),
  ]
  const catalog: Catalog = {
    schemaVersion: 1, manifestId: readManifest.manifestId, rootId: ".", nodes,
    edges: [
      ...nodes.flatMap((entry) => entry.parentId === null ? [] : [{
        from: entry.parentId, to: entry.id, relation: "contains" as const, source: "git-index" as const,
      }]),
      { from: "scope/item.ts", to: destination, relation: "depends-on", source: "code-index" },
    ],
    coverage: {
      classification: "partial",
      universe: {
        scope: ".", revisions: ["same-code"], granularity: "file", relations: ["contains", "depends-on"],
        enumerated: true, accessContextId: readManifest.manifestId,
      },
      extraction: {
        trackedFiles: 3, indexedFiles: 3, unindexedFiles: 0, unsupportedFiles: 0, failedArtifacts: 0,
        unresolvedReferences: 0, dynamicReferences: 0, unmappedReferences: 0, sourceRevisionKnown: false,
      },
      traversal: { direction: "none", maxDepth: null, reached: nodes.length, completed: true, reason: null },
      presentation: { returned: nodes.length, aggregated: 0, omitted: 0, paginated: false },
      reasons: ["index-unattested"],
    },
  }
  return { ...atlasFixture(), head: "same-code", readManifest, catalog }
}

function mount(observeRead?: (request: ReadRequest) => void) {
  return createRoot((dispose) => {
    let next: SnapshotReply = { state: "empty" } as AtlasOutput<"snapshot">
    let held: string[] = []
    // Only the two reads are exercised. Unexpected writes have no stub and fail loudly.
    const transport = {
      snapshot: async (signal?: AbortSignal) => {
        observeRead?.({ endpoint: "snapshot", signal })
        if (next instanceof Error) throw next
        return next
      },
      review: async (signal?: AbortSignal) => {
        observeRead?.({ endpoint: "review", signal })
        return {
          state: "ok", unreadable: false, held, proposals: [], memoryProposals: [],
          interview: { batch: [], deferred: 0 },
        } as AtlasOutput<"review">
      },
    } as AtlasTransport
    const warm = createAtlasWarm()
    const controller = createAtlasController(
      (error) => error instanceof AtlasAPIError
        ? { message: "unavailable", unavailable: error.reason === "unsupported" }
        : { message: error instanceof Error ? error.message : "unknown" },
      { warm },
    )
    // This harness isolates AtlasPage's handoff. Controller, store and both models are real;
    // no graph, equality or projection implementation is duplicated here.
    const model = createMemo(() => {
      const snapshot = controller.state.snapshot
      return snapshot ? createAtlasModel(unwrap(snapshot)) : undefined
    })
    const workspace = createMemo(() => {
      const current = model()
      return current ? createWorkspaceModel(current, (key: string) => key) : undefined
    })
    const selection = createMemo(() => workspace()?.detail("scope/item.ts"))
    const observations: { label: string | null; held: string[] | null; empty: boolean }[] = []
    createComputed(() => {
      observations.push({
        label: selection()?.node.title ?? null,
        held: controller.state.review?.held.slice() ?? null,
        empty: controller.state.empty,
      })
    })
    mounted.push(() => {
      controller.dispose()
      dispose()
    })
    return {
      controller, model, workspace, selection, observations, warm,
      reply(value: SnapshotReply, nextHeld: string[] = []) {
        next = value
        held = nextHeld
      },
      select(directory = "/model-handoff") {
        return controller.select({ server: "local", directory, transport })
      },
    }
  })
}

test("whole-snapshot handoff preserves identical reads, replaces the same selected ID, clears empty/unavailable and never mutates inputs", async () => {
  const view = mount()
  expect(view.model()).toBeUndefined()
  expect(view.workspace()).toBeUndefined()

  const first = reading("Original label", "dep/old.ts")
  const firstBytes = JSON.stringify(first)
  view.reply(first)
  await view.select()
  const firstModel = view.model()
  const firstWorkspace = view.workspace()
  const firstSelection = view.selection()
  expect(firstModel?.R).toBe(first)
  expect(firstWorkspace?.catalog.edges).toBe(first.catalog.edges)
  expect(firstSelection?.node).toMatchObject({ id: "scope/item.ts", title: "Original label" })
  expect(unwrap(view.controller.state.snapshot)).toBe(first)
  expect(view.controller.state.snapshot).not.toBe(first)

  const identical = structuredClone(first)
  const identicalBytes = JSON.stringify(identical)
  view.reply(identical)
  await view.controller.refresh()
  expect(unwrap(view.controller.state.snapshot)).toBe(first)
  expect(view.model()).toBe(firstModel)
  expect(view.workspace()).toBe(firstWorkspace)
  expect(view.selection()).toBe(firstSelection)

  const next = reading("Fresh label", "dep/new.ts")
  const nextBytes = JSON.stringify(next)
  expect(next.head).toBe(first.head)
  expect(next.readManifest.manifestId).toBe(first.readManifest.manifestId)
  expect(next.catalog.edges).not.toBe(first.catalog.edges)
  view.reply(next)
  await view.controller.refresh()
  expect(view.model()).not.toBe(firstModel)
  expect(view.workspace()).not.toBe(firstWorkspace)
  expect(view.model()?.R).toBe(next)
  expect(view.workspace()?.catalog.edges).toBe(next.catalog.edges)
  expect(view.workspace()?.catalog.edges.at(-1)?.to).toBe("dep/new.ts")
  expect(view.selection()?.node).toMatchObject({ id: "scope/item.ts", title: "Fresh label" })
  expect(firstSelection?.node.title).toBe("Original label")
  expect(firstModel?.R.catalog?.edges.at(-1)?.to).toBe("dep/old.ts")
  view.workspace()?.spatial("scope")

  view.reply({ state: "empty" } as AtlasOutput<"snapshot">)
  await view.controller.refresh()
  expect(view.controller.state.empty).toBe(true)
  expect(view.model()).toBeUndefined()
  expect(view.workspace()).toBeUndefined()
  expect(view.selection()).toBeUndefined()

  view.reply(first)
  await view.controller.refresh()
  expect(view.controller.state.empty).toBe(false)
  expect(view.model()?.R).toBe(first)
  expect(view.selection()?.node.title).toBe("Original label")

  view.reply(new AtlasAPIError("unsupported"))
  await view.select("/unavailable-owner")
  expect(view.controller.state.unavailable).toBe(true)
  expect(view.controller.state.empty).toBe(false)
  expect(view.model()).toBeUndefined()
  expect(view.workspace()).toBeUndefined()
  expect(view.selection()).toBeUndefined()

  view.reply(next)
  await view.select("/replacement-owner")
  expect(view.controller.state.unavailable).toBe(false)
  expect(view.model()?.R).toBe(next)
  expect(view.selection()?.node).toMatchObject({ id: "scope/item.ts", title: "Fresh label" })
  expect(JSON.stringify(first)).toBe(firstBytes)
  expect(JSON.stringify(identical)).toBe(identicalBytes)
  expect(JSON.stringify(next)).toBe(nextBytes)
})

test("snapshot, paired review and empty state publish atomically to reactive consumers", async () => {
  const view = mount()
  view.reply(reading("First reading", "dep/old.ts"), ["first-review"])
  await view.select()
  view.reply(reading("Second reading", "dep/new.ts"), ["second-review"])
  await view.controller.refresh()
  view.reply({ state: "empty" } as AtlasOutput<"snapshot">)
  await view.controller.refresh()
  expect(view.observations).toEqual([
    { label: null, held: null, empty: false },
    { label: "First reading", held: ["first-review"], empty: false },
    { label: "Second reading", held: ["second-review"], empty: false },
    { label: null, held: null, empty: true },
  ])
})

test("a loading subscriber can switch owners without publishing the completed read under the new key", async () => {
  const view = mount()
  const first = reading("First owner", "dep/old.ts")
  const second = reading("Second owner", "dep/new.ts")
  const response = Promise.withResolvers<AtlasOutput<"snapshot">>()
  const replacement = { pending: undefined as Promise<void> | undefined }
  const state = view.controller.state
  createRoot((dispose) => {
    mounted.push(dispose)
    createComputed((wasLoading: boolean) => {
      const firstOwner = state.key?.endsWith("/first-owner") === true
      const loading = state.loading
      // Look for completion of the read, not the idle state set before select starts it.
      if (firstOwner && wasLoading && !loading) {
        untrack(() => {
          view.reply(response.promise, ["second-review"])
          replacement.pending = view.select("/second-owner")
        })
      }
      return firstOwner && loading
    }, false)
  })

  view.reply(first, ["first-review"])
  await view.select("/first-owner")
  expect(replacement.pending).toBeDefined()
  expect(state.key).toBe("local\0/second-owner")
  expect(state.loading).toBe(true)
  expect(state.snapshot).toBeUndefined()
  expect(state.review).toBeUndefined()
  expect(view.warm.read(state.key!)).toBeUndefined()
  expect(view.warm.read("local\0/first-owner")?.snapshot).toBe(first)

  response.resolve(second)
  await replacement.pending
  expect(state.loading).toBe(false)
  expect(unwrap(state.snapshot)).toBe(second)
  expect(state.review?.held).toEqual(["second-review"])
  expect(view.warm.read(state.key!)?.snapshot).toBe(second)
})

test("a loading subscriber can switch owners after the original read starts without repeating the replacement read", async () => {
  const requests: ReadRequest[] = []
  const view = mount((request) => requests.push(request))
  const first = Promise.withResolvers<AtlasOutput<"snapshot">>()
  const second = Promise.withResolvers<AtlasOutput<"snapshot">>()
  const next = reading("Replacement owner", "dep/new.ts")
  const replacement = { pending: undefined as Promise<void> | undefined }
  const state = view.controller.state
  createRoot((dispose) => {
    mounted.push(dispose)
    createComputed(() => {
      if (!state.loading || state.key !== "local\0/starting-owner") return
      untrack(() => {
        view.reply(second.promise, ["replacement-review"])
        replacement.pending = view.select("/replacement-owner")
      })
    })
  })

  view.reply(first.promise, ["starting-review"])
  const selectingFirst = view.select("/starting-owner")
  expect(replacement.pending).toBeDefined()
  expect(requests.map((request) => [request.endpoint, request.signal?.aborted])).toEqual([
    ["snapshot", true], ["review", true], ["snapshot", false], ["review", false],
  ])
  expect(requests[0]?.signal).toBe(requests[1]?.signal)
  expect(requests[2]?.signal).toBe(requests[3]?.signal)
  expect(requests[0]?.signal).not.toBe(requests[2]?.signal)

  first.resolve(reading("Starting owner", "dep/old.ts"))
  await selectingFirst
  expect(state.key).toBe("local\0/replacement-owner")
  expect(state.loading).toBe(true)
  expect(state.snapshot).toBeUndefined()
  expect(view.warm.read("local\0/starting-owner")).toBeUndefined()
  expect(view.warm.read(state.key!)).toBeUndefined()

  second.resolve(next)
  await replacement.pending
  expect(state.loading).toBe(false)
  expect(unwrap(state.snapshot)).toBe(next)
  expect(state.review?.held).toEqual(["replacement-review"])
  expect(view.warm.read(state.key!)?.snapshot).toBe(next)
  expect(requests).toHaveLength(4)
})
