import { describe, expect, test } from "bun:test"
import { AtlasAPIError, isAtlasEmpty, type AtlasTransport } from "./atlas-api"
import { unwrap } from "solid-js/store"
import { createAtlasController, createAtlasWarm, FOCUS_REFRESH_MS } from "./atlas-controller"
import { atlasFixture } from "./atlas-model.fixture"
import type { AtlasInput, AtlasOutput, AtlasSnapshot } from "./atlas-types"

const review = {
  state: "ok",
  unreadable: false,
  held: ["k5"],
  proposals: [],
  memoryProposals: [],
  interview: { batch: [], deferred: 0 },
} as unknown as AtlasOutput<"review">

// A plain transport object that records each call; tests replace single methods.
function fake(overrides: Partial<AtlasTransport> = {}) {
  const calls: string[] = []
  const answer = <T>(name: string, value: T) => {
    calls.push(name)
    return Promise.resolve(value)
  }
  const transport: AtlasTransport = {
    snapshot: () => answer("snapshot", atlasFixture()),
    genesisKnowledge: async () => ({ kind: "not-configured" }),
    reasoning: (id) => answer(`reasoning:${id}`, { id } as unknown as AtlasOutput<"reasoning">),
    own: (scope) => answer(`own:${scope}`, { scope } as unknown as AtlasOutput<"own">),
    health: () => answer("health", {} as unknown as AtlasOutput<"health">),
    promote: () => answer("promote", {} as unknown as AtlasOutput<"promote">),
    draft: () => answer("draft", {} as unknown as AtlasOutput<"draft">),
    emit: () => answer("emit", {} as unknown as AtlasOutput<"emit">),
    link: () => answer("link", {} as unknown as AtlasOutput<"link">),
    verify: () => answer("verify", {} as unknown as AtlasOutput<"verify">),
    review: () => answer("review", review),
    hold: () => answer("hold", {} as unknown as AtlasOutput<"hold">),
    release: () => answer("release", {} as unknown as AtlasOutput<"release">),
    propose: () => answer("propose", {} as unknown as AtlasOutput<"propose">),
    decide: () => answer("decide", {} as unknown as AtlasOutput<"decide">),
    answer: () => answer("answer", {} as unknown as AtlasOutput<"answer">),
    memoryDecide: () => answer("memoryDecide", {} as unknown as AtlasOutput<"memoryDecide">),
    territory: () => answer("territory", {} as unknown as AtlasOutput<"territory">),
    delegate: () => answer("delegate", {} as unknown as AtlasOutput<"delegate">),
    install: () => answer("install", {} as unknown as AtlasOutput<"install">),
    index: () => answer("index", {} as unknown as AtlasOutput<"index">),
    mine: () => answer("mine", {} as unknown as AtlasOutput<"mine">),
    ...overrides,
  }
  return { calls, transport }
}
const describeError = (error: unknown) =>
  error instanceof AtlasAPIError
    ? { message: "unavailable", unavailable: error.reason === "unsupported" }
    : { message: error instanceof Error ? error.message : "unknown" }
const owner = (transport: AtlasTransport) => ({ server: "local", directory: "/repo", transport })

function reading(manifestId: string, generation: number): AtlasSnapshot {
  return {
    ...atlasFixture(), gen: generation,
    readManifest: {
      schemaVersion: 1, canonicalization: "atlas-read-tuples-v1", manifestId, projectId: "controller-test",
      observationDigest: `observation-${generation}`,
      consistency: { state: "mixed", sources: ["knowledge"], limitations: [] },
      knowledge: {
        projection: { path: ".atlas/projection.json", state: "available", digest: `projection-${generation}`, bytes: 1, generation, sourceRevision: "same-revision" },
        staging: { path: ".atlas/staging.json", state: "missing", digest: null, bytes: null, generation: null, sourceRevision: null },
        casDigest: `cas-${generation}`, casArtifacts: [], readMode: "inspection",
      },
    },
  }
}

describe("atlas controller", () => {
  test("loads the snapshot of the selected owner", async () => {
    const source = fake()
    const controller = createAtlasController(describeError, { warm: createAtlasWarm() })
    await controller.select(owner(source.transport))
    expect(controller.state.snapshot?.project).toBe("demo")
    expect([controller.state.empty, controller.state.unavailable, controller.state.loading]).toEqual([false, false, false])
    expect(source.calls).toEqual(["snapshot", "review"])
  })

  test("renders a first snapshot before review settles, without caching the partial read", async () => {
    const pending = Promise.withResolvers<AtlasOutput<"review">>()
    const warm = createAtlasWarm()
    const controller = createAtlasController(describeError, { warm })
    const selecting = controller.select(owner(fake({ review: () => pending.promise }).transport))
    await Promise.resolve()
    await Promise.resolve()
    expect(controller.preview()?.project).toBe("demo")
    expect(controller.state.snapshot).toBeUndefined()
    expect(warm.read(controller.state.key!)).toBeUndefined()
    pending.resolve(review)
    await selecting
    expect(controller.preview()).toBeUndefined()
    expect(controller.state.snapshot?.project).toBe("demo")
    expect(controller.state.review?.held).toEqual(["k5"])
  })

  test("a structural snapshot with an empty review keeps setup available", async () => {
    const controller = createAtlasController(describeError, { warm: createAtlasWarm() })
    await controller.select(owner(fake({ review: async () => ({ state: "empty" } as AtlasOutput<"review">) }).transport))
    expect(controller.state.snapshot?.project).toBe("demo")
    expect(controller.state.storeMissing).toBe(true)
    expect(controller.state.empty).toBe(false)
  })

  test("an absent store reads as empty (D5)", async () => {
    const source = fake({ snapshot: () => Promise.resolve({ state: "empty" } as unknown as AtlasOutput<"snapshot">) })
    const controller = createAtlasController(describeError, { warm: createAtlasWarm() })
    await controller.select(owner(source.transport))
    expect(controller.state.empty).toBe(true)
    expect(controller.state.snapshot).toBeUndefined()
  })

  test("a server without the atlas routes is unavailable and is not asked again", async () => {
    const source = fake({
      snapshot: () => Promise.reject(new AtlasAPIError("unsupported")),
      review: () => Promise.reject(new AtlasAPIError("unsupported")),
    })
    const controller = createAtlasController(describeError, { warm: createAtlasWarm() })
    await controller.select(owner(source.transport))
    expect(controller.state.unavailable).toBe(true)
    await controller.refresh()
    await controller.health()
    expect(source.calls).toEqual([])
  })

  test("another failure is worded and kept", async () => {
    const source = fake({ snapshot: () => Promise.reject(new Error("boom")) })
    const controller = createAtlasController(describeError, { warm: createAtlasWarm() })
    await controller.select(owner(source.transport))
    expect([controller.state.error, controller.state.unavailable, controller.state.loading]).toEqual(["boom", false, false])
  })

  test("a write rereads the snapshot (D6); verify does not", async () => {
    const source = fake()
    const controller = createAtlasController(describeError, { warm: createAtlasWarm() })
    await controller.select(owner(source.transport))
    await controller.promote({} as AtlasInput<"promote">)
          expect(source.calls).toEqual(["snapshot", "review", "promote", "snapshot", "review"])
          expect(controller.state.pending).toEqual([])
          await controller.verify({} as AtlasInput<"verify">)
          expect(source.calls).toEqual(["snapshot", "review", "promote", "snapshot", "review", "verify"])
  })

  test("a write rereads the review too (D34)", async () => {
    const source = fake()
    const controller = createAtlasController(describeError, { warm: createAtlasWarm() })
    await controller.select(owner(source.transport))
    expect(controller.state.review?.held).toEqual(["k5"])
    await controller.hold({ nodeKey: "k5" })
    await controller.delegate({ questionIds: ["q1"], providerID: "p", modelID: "m" })
    expect(source.calls).toEqual(["snapshot", "review", "hold", "snapshot", "review", "delegate", "snapshot", "review"])
    expect(controller.state.pending).toEqual([])
  })

  test("an empty review log reads as no review", async () => {
    const source = fake({ review: () => Promise.resolve({ state: "empty" } as unknown as AtlasOutput<"review">) })
    const controller = createAtlasController(describeError, { warm: createAtlasWarm() })
    await controller.select(owner(source.transport))
    expect(controller.state.snapshot?.project).toBe("demo")
    expect(controller.state.review).toBeUndefined()
  })

  test("reasoning and own briefings are read once and cached", async () => {
    const source = fake()
    const controller = createAtlasController(describeError, { warm: createAtlasWarm() })
    await controller.select(owner(source.transport))
    await controller.reasoning("r1")
    await controller.reasoning("r1")
    await controller.own("packages/a")
    await controller.own("packages/a")
    expect(source.calls).toEqual(["snapshot", "review", "reasoning:r1", "own:packages/a"])
    expect(Object.keys(controller.state.reasoning)).toEqual(["r1"])
  })

  test("new knowledge at the same HEAD invalidates cached Own and reasoning", async () => {
    const snapshots = [reading("read-a", 3), reading("read-b", 4)]
    expect(snapshots[0].head).toBe(snapshots[1].head)
    const source = fake({ snapshot: async () => snapshots.shift()! })
    const controller = createAtlasController(describeError, { warm: createAtlasWarm() })
    await controller.select(owner(source.transport))
    await controller.own("packages/a")
    await controller.reasoning("r1")
    await controller.refresh()
    expect(controller.state.snapshot?.readManifest?.manifestId).toBe("read-b")
    expect(Object.keys(controller.state.own)).toEqual([])
    expect(Object.keys(controller.state.reasoning)).toEqual([])
    await controller.own("packages/a")
    await controller.reasoning("r1")
    expect(source.calls.filter((call) => call === "own:packages/a")).toHaveLength(2)
    expect(source.calls.filter((call) => call === "reasoning:r1")).toHaveLength(2)
    controller.dispose()
  })

  test("late Own and reasoning responses cannot repopulate a newer reading's cache", async () => {
    const snapshots = [reading("read-a", 3), reading("read-b", 4)]
    const oldOwn = Promise.withResolvers<AtlasOutput<"own">>()
    const oldReasoning = Promise.withResolvers<AtlasOutput<"reasoning">>()
    const nextOwn: AtlasOutput<"own"> = { state: "ok", scope: "packages/a", tool: "own_a", pack: { unit: "new-reading" }, readRefusal: null }
    const nextReasoning: AtlasOutput<"reasoning"> = { state: "missing", id: "r1" }
    const calls = { own: 0, reasoning: 0 }
    const source = fake({
      snapshot: async () => snapshots.shift()!,
      own: () => ++calls.own === 1 ? oldOwn.promise : Promise.resolve(nextOwn),
      reasoning: () => ++calls.reasoning === 1 ? oldReasoning.promise : Promise.resolve(nextReasoning),
    })
    const controller = createAtlasController(describeError, { warm: createAtlasWarm() })
    await controller.select(owner(source.transport))
    const pendingOwn = controller.own("packages/a")
    const pendingReasoning = controller.reasoning("r1")
    await controller.refresh()
    await controller.own("packages/a")
    await controller.reasoning("r1")
    oldOwn.resolve({ ...nextOwn, pack: { unit: "old-reading" } })
    oldReasoning.resolve({ state: "missing", id: "stale-r1" })
    expect(await pendingOwn).toBeUndefined()
    expect(await pendingReasoning).toBeUndefined()
    expect(unwrap(controller.state.own["packages/a"])).toEqual(nextOwn)
    expect(unwrap(controller.state.reasoning.r1)).toEqual(nextReasoning)
    controller.dispose()
  })

  test("a stale resolved snapshot is not published after switching owners while review is pending", async () => {
    const staleReview = Promise.withResolvers<AtlasOutput<"review">>()
    const newSnapshot = Promise.withResolvers<AtlasOutput<"snapshot">>()
    const oldSnapshot = { ...atlasFixture(), project: "old-project" }
    const freshSnapshot = { ...atlasFixture(), project: "new-project" }
    const first = fake({
      snapshot: async () => oldSnapshot,
      review: () => staleReview.promise,
    })
    const second = fake({
      snapshot: () => newSnapshot.promise,
    })
    const warm = createAtlasWarm()
    const controller = createAtlasController(describeError, { warm })
    const selectingOld = controller.select(owner(first.transport))
    // Let the old snapshot settle but keep the matching review unresolved.
    await Promise.resolve()
    await Promise.resolve()
    const selectingNew = controller.select({ server: "local", directory: "/other-repo", transport: second.transport })
    staleReview.resolve(review)
    await selectingOld
    expect(controller.state.key).toContain("/other-repo")
    expect(controller.state.snapshot?.project).not.toBe("old-project")
    expect(warm.read(controller.state.key!)).toBeUndefined()
    expect(controller.state.loading).toBe(true)
    newSnapshot.resolve(freshSnapshot)
    await selectingNew
    expect(controller.state.snapshot?.project).toBe("new-project")
    expect(warm.read(controller.state.key!)?.snapshot).toBe(freshSnapshot)
    expect(controller.state.loading).toBe(false)
    controller.dispose()
  })

  test("a superseded refresh preserves the owner's accepted snapshot while the newer refresh loads", async () => {
    const warm = createAtlasWarm()
    const supersededReview = Promise.withResolvers<AtlasOutput<"review">>()
    const latestSnapshot = Promise.withResolvers<AtlasOutput<"snapshot">>()
    const initial = atlasFixture()
    const superseded = { ...initial, project: "superseded" }
    const latest = { ...initial, project: "latest" }
    const snapshots = [Promise.resolve(initial), Promise.resolve(superseded), latestSnapshot.promise]
    const reviews = [Promise.resolve(review), supersededReview.promise, Promise.resolve(review)]
    const reviewSignals: AbortSignal[] = []
    const source = fake({
      snapshot: () => snapshots.shift()!,
      review: (signal) => {
        if (signal) reviewSignals.push(signal)
        return reviews.shift()!
      },
    })
    const controller = createAtlasController(describeError, { warm })
    await controller.select(owner(source.transport))
    const pending = controller.refresh()
    // Retain the superseded snapshot in the aggregate while its review is still pending.
    await Promise.resolve()
    const current = controller.refresh()
    expect(reviewSignals[1]?.aborted).toBe(true)
    expect(reviewSignals[2]?.aborted).toBe(false)
    supersededReview.reject(new AtlasAPIError("unsupported"))
    await pending
    expect(controller.state.snapshot).toBe(initial)
    expect(warm.read(controller.state.key!)?.snapshot).toBe(initial)
    expect(controller.state.loading).toBe(true)
    expect(controller.state.unavailable).toBe(false)
    expect(controller.state.error).toBeUndefined()
    latestSnapshot.resolve(latest)
    await current
    expect(controller.state.snapshot).toBe(latest)
    expect(warm.read(controller.state.key!)?.snapshot).toBe(latest)
    expect(controller.state.loading).toBe(false)
    controller.dispose()
  })

  test("an unsupported review prevents a settled snapshot from populating the unavailable owner", async () => {
    const warm = createAtlasWarm()
    const pendingReview = Promise.withResolvers<AtlasOutput<"review">>()
    const source = fake({
      snapshot: () => Promise.resolve(atlasFixture()),
      review: () => pendingReview.promise,
    })
    const controller = createAtlasController(describeError, { warm })
    const selecting = controller.select(owner(source.transport))
    await Promise.resolve()
    pendingReview.reject(new AtlasAPIError("unsupported"))
    await selecting
    expect(controller.state.unavailable).toBe(true)
    expect(controller.state.snapshot).toBeUndefined()
    expect(controller.state.review).toBeUndefined()
    expect(warm.read(controller.state.key!)).toBeUndefined()
    expect(controller.state.loading).toBe(false)
    controller.dispose()
  })

  test("disposal aborts a pending review after its paired snapshot settles", async () => {
    const warm = createAtlasWarm()
    const pendingReview = Promise.withResolvers<AtlasOutput<"review">>()
    const observed = { aborted: false }
    const source = fake({
      snapshot: () => Promise.resolve(atlasFixture()),
      review: (signal) => {
        signal?.addEventListener("abort", () => { observed.aborted = true }, { once: true })
        return pendingReview.promise
      },
    })
    const controller = createAtlasController(describeError, { warm })
    const selecting = controller.select(owner(source.transport))
    await Promise.resolve()
    controller.dispose()
    pendingReview.resolve(review)
    await selecting
    expect(observed.aborted).toBe(true)
    expect(controller.state.snapshot).toBeUndefined()
    expect(warm.read(controller.state.key!)).toBeUndefined()
  })

  test("a disposed controller asks nothing", async () => {
    const source = fake()
    const controller = createAtlasController(describeError, { warm: createAtlasWarm() })
    await controller.select(owner(source.transport))
    controller.dispose()
    await controller.refresh()
    expect(source.calls).toEqual(["snapshot", "review"])
  })

  test("opening an owner again paints its last snapshot and review before the reread returns", async () => {
    const warm = createAtlasWarm()
    const first = createAtlasController(describeError, { warm })
    await first.select(owner(fake().transport))
    const release = { open: () => {} }
    const gate = new Promise<void>((resolve) => { release.open = resolve })
    const slow = fake({ snapshot: async () => { await gate; return atlasFixture() } })
    const second = createAtlasController(describeError, { warm })
    const reading = second.select(owner(slow.transport))
    expect(second.state.snapshot?.project).toBe("demo")
    expect(second.state.review).toBeDefined()
    expect(second.state.loading).toBe(true)
    release.open()
    await reading
    expect(second.state.loading).toBe(false)
  })

  test("a reread that returns the same snapshot keeps the stored objects", async () => {
    const source = fake()
    const controller = createAtlasController(describeError, { warm: createAtlasWarm() })
    await controller.select(owner(source.transport))
    const before = unwrap(controller.state.snapshot)
    const reviewBefore = unwrap(controller.state.review)
    await controller.refresh()
    expect(unwrap(controller.state.snapshot)).toBe(before)
    expect(unwrap(controller.state.review)).toBe(reviewBefore)
  })

  test("a reread that returns another snapshot replaces it", async () => {
    const results = [atlasFixture(), { ...atlasFixture(), project: "other" }]
    const source = fake({ snapshot: () => Promise.resolve(results.shift() ?? atlasFixture()) })
    const controller = createAtlasController(describeError, { warm: createAtlasWarm() })
    await controller.select(owner(source.transport))
    await controller.refresh()
    expect(controller.state.snapshot?.project).toBe("other")
  })

  test("window focus rereads at most once a minute", async () => {
    const clock = { time: 1_000_000 }
    const source = fake()
    const controller = createAtlasController(describeError, { warm: createAtlasWarm(), now: () => clock.time })
    await controller.select(owner(source.transport))
    expect(source.calls).toEqual(["snapshot", "review"])
    clock.time += FOCUS_REFRESH_MS - 1
    await controller.revalidate()
    expect(source.calls).toEqual(["snapshot", "review"])
    clock.time += 1
    await controller.revalidate()
    expect(source.calls).toEqual(["snapshot", "review", "snapshot", "review"])
  })

  test("isAtlasEmpty only matches the empty answer", () => {
    expect(isAtlasEmpty({ state: "empty" })).toBe(true)
    expect([isAtlasEmpty(atlasFixture()), isAtlasEmpty(null), isAtlasEmpty("empty"), isAtlasEmpty({ state: "ready" })]).toEqual([false, false, false, false])
  })
})
