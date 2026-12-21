import { afterEach, expect, test } from "bun:test"
import { createResource } from "solid-js"
import type { AtlasTransport } from "@/orchestra/chapters/atlas/atlas-api"
import type { AtlasInput, AtlasOutput, AtlasReview, AtlasSnapshot } from "@/orchestra/chapters/atlas/atlas-types"
import { solidDom } from "./solid-dom"

const { createComponent, render } = await import("./lean-dom.test-helper")
const { AtlasProposalDecision }: typeof import("@/orchestra/chapters/atlas/v2/knowledge-actions") = await import(
  solidDom("@/orchestra/chapters/atlas/v2/knowledge-actions", import.meta.dir)
)
const { AtlasContext }: typeof import("@/orchestra/chapters/atlas/atlas-context") = await import(
  solidDom("@/orchestra/chapters/atlas/atlas-context", import.meta.dir)
)
const { createAtlasController, createAtlasWarm }: typeof import("@/orchestra/chapters/atlas/atlas-controller") =
  await import(solidDom("@/orchestra/chapters/atlas/atlas-controller", import.meta.dir))
const { createAtlasModel }: typeof import("@/orchestra/chapters/atlas/atlas-model") = await import(
  solidDom("@/orchestra/chapters/atlas/atlas-model", import.meta.dir)
)
const { atlasFixture }: typeof import("@/orchestra/chapters/atlas/atlas-model.fixture") = await import(
  solidDom("@/orchestra/chapters/atlas/atlas-model.fixture", import.meta.dir)
)
const { LanguageProvider }: typeof import("@/context/language") = await import(
  solidDom("@/context/language", import.meta.dir)
)
const { PlatformProvider }: typeof import("@/context/platform") = await import(
  solidDom("@/context/platform", import.meta.dir)
)

const mounted: (() => void)[] = []
afterEach(() => mounted.splice(0).forEach((dispose) => dispose()))

// Synthetic transport values, actual controller refresh and rendered decision component.
// This checks the UI observation and native-precondition contract; server-side rejection is proven in native tests.
function reading(): AtlasSnapshot {
  return {
    ...atlasFixture(),
    readManifest: {
      schemaVersion: 1,
      canonicalization: "atlas-read-tuples-v1",
      manifestId: "review-read-a",
      projectId: "review-component",
      observationDigest: "observation-a",
      consistency: { state: "mixed", sources: ["knowledge"], limitations: [] },
      knowledge: {
        projection: {
          path: ".atlas/projection.json",
          state: "available",
          digest: "projection-a",
          bytes: 1,
          generation: 3,
          sourceRevision: "abc12345",
        },
        staging: {
          path: ".atlas/staging.json",
          state: "missing",
          digest: null,
          bytes: null,
          generation: null,
          sourceRevision: null,
        },
        casDigest: "cas-a",
        casArtifacts: [],
        readMode: "inspection",
      },
    },
  }
}

async function mount() {
  const source = {
    snapshot: reading(),
    review: {
      state: "ok",
      unreadable: false,
      held: [],
      memoryProposals: [],
      interview: { batch: [], deferred: 0 },
      proposals: [
        {
          id: "proposal-a",
          nodeKey: "k1",
          toTier: "T1",
          reason: "Original proposal reason",
          by: "original-author",
          at: "2026-12-01T00:00:00Z",
        },
      ],
    } satisfies AtlasReview,
    decision: {
      state: "ok",
      ok: true,
      data: { id: "decision-a" },
      guidance: { next: "Inspect receipt", invariant: "synthetic transport" },
    } as AtlasOutput<"decide">,
    closed: 0,
  }
  const decisions: AtlasInput<"decide">[] = []
  const completed = Promise.withResolvers<void>()
  const unused = async () => {
    throw new Error("Unexpected transport call in decision component test")
  }
  const transport: AtlasTransport = {
    snapshot: async () => source.snapshot,
    review: async () => source.review,
    health: async () => ({ state: "empty" }),
    genesisKnowledge: async () => ({ kind: "not-configured" }),
    decide: async (input) => {
      decisions.push(input)
      return source.decision
    },
    reasoning: unused,
    own: unused,
    promote: unused,
    draft: unused,
    emit: unused,
    link: unused,
    verify: unused,
    hold: unused,
    release: unused,
    propose: unused,
    answer: unused,
    memoryDecide: unused,
    territory: unused,
    delegate: unused,
    install: unused,
    index: unused,
    mine: unused,
  }
  const controller = createAtlasController(
    (error) => ({ message: error instanceof Error ? error.message : String(error) }),
    { warm: createAtlasWarm() },
  )
  await controller.select({ server: "local", directory: "/review-component", transport })
  const model = () => (controller.state.snapshot ? createAtlasModel(controller.state.snapshot) : undefined)
  const host = document.createElement("div")
  document.body.append(host)
  const dispose = render(
    () =>
      createComponent(PlatformProvider, {
        value: { platform: "web", openExternal() {}, async restart() {}, async notify() {} },
        get children() {
          return createComponent(LanguageProvider, {
            locale: "en",
            get children() {
              const [genesisKnowledge] = createResource(
                async (): Promise<AtlasOutput<"genesisKnowledge">> => ({ kind: "not-configured" }),
              )
              return createComponent(AtlasContext.Provider, {
                value: {
                  route: () => ({ view: "review", param: "", query: {} }),
                  model,
                  controller,
                  genesisKnowledge,
                  refresh() {
                    void controller.refresh()
                  },
                  go() {},
                  setQuery() {},
                  open() {},
                  close() {},
                  toast() {},
                  crumbs() {},
                  setFlush() {},
                  palette() {},
                  shortcuts() {},
                },
                get children() {
                  return createComponent(AtlasProposalDecision, {
                    get proposal() {
                      return controller.state.review!.proposals[0]
                    },
                    get claim() {
                      return model()?.byKey.k1?.claim
                    },
                    onClose() {
                      source.closed++
                      completed.resolve()
                    },
                  })
                },
              })
            },
          })
        },
      }),
    host,
  )
  mounted.push(() => {
    dispose()
    controller.dispose()
    host.remove()
  })
  const reason = host.querySelector("textarea")
  const confirm = [...host.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent?.trim() === "Record decision",
  )
  if (!reason || !confirm) throw new Error("Missing decision fields")
  const fillReason = () => {
    reason.value = "Reviewed the original statement and its evidence."
    reason.dispatchEvent(new Event("input", { bubbles: true }))
  }
  return { source, controller, host, reason, confirm, fillReason, decisions, completed }
}

test("an unchanged refresh preserves the inspected statement and permits the explicit decision", async () => {
  const view = await mount()
  view.fillReason()
  view.source.snapshot = structuredClone(view.source.snapshot)
  await view.controller.refresh()
  expect(view.confirm.disabled).toBe(false)
  view.confirm.click()
  await view.completed.promise
  expect(view.decisions).toEqual([
    {
      proposalId: "proposal-a",
      expectedHash: view.source.snapshot.facts.find((fact) => fact.key === "k1")!.hash,
      verdict: "ratified",
      reason: view.reason.value,
    },
  ])
  expect(view.source.closed).toBe(1)
})

test("a native changed-fact refusal preserves the inspected decision and requires reopening", async () => {
  const view = await mount()
  view.fillReason()
  view.source.decision = {
    state: "ok",
    ok: false,
    rejected: "reviewed-fact-changed",
    guidance: { next: "Read the changed fact", invariant: "synthetic native-precondition refusal" },
  }
  const refused = new Promise<void>((resolve) => {
    const observer = new MutationObserver(() => {
      if (!view.host.querySelector('[role="alert"]')?.textContent?.includes("Close and reopen the proposal")) return
      observer.disconnect()
      resolve()
    })
    observer.observe(view.host, { childList: true, subtree: true, characterData: true })
    mounted.push(() => observer.disconnect())
  })
  view.confirm.click()
  await refused
  expect(view.decisions).toHaveLength(1)
  expect(view.decisions[0]?.expectedHash).toBe(view.source.snapshot.facts.find((fact) => fact.key === "k1")!.hash)
  expect(view.source.closed).toBe(0)
  expect(view.host.querySelector("#atlas-dialog-description")?.textContent).toBe("Writes are atomic.")
  expect(view.reason.value).toBe("Reviewed the original statement and its evidence.")
  expect(view.confirm.disabled).toBe(true)
  view.confirm.click()
  expect(view.decisions).toHaveLength(1)
})

test("same nodeKey with a new fact hash freezes the old claim and blocks confirmation after refresh", async () => {
  const view = await mount()
  view.fillReason()
  const original = structuredClone(view.source.snapshot)
  view.source.snapshot = {
    ...view.source.snapshot,
    facts: view.source.snapshot.facts.map((fact) =>
      fact.key === "k1"
        ? { ...fact, hash: "different-content", claim: "Replacement statement that has not been reviewed." }
        : fact,
    ),
  }
  await view.controller.refresh()
  expect(view.host.querySelector("#atlas-dialog-description")?.textContent).toBe("Writes are atomic.")
  expect(view.host.textContent).not.toContain("Replacement statement that has not been reviewed.")
  expect(view.reason.value).toBe("Reviewed the original statement and its evidence.")
  expect(view.host.querySelector('[role="alert"]')?.textContent).toContain("Close and reopen the proposal")
  expect(view.confirm.disabled).toBe(true)
  view.confirm.click()
  expect(view.decisions).toEqual([])
  // Returning to identical bytes cannot silently undo the requirement to review again.
  view.source.snapshot = original
  await view.controller.refresh()
  expect(view.confirm.disabled).toBe(true)
  view.confirm.click()
  expect(view.decisions).toEqual([])
})

test("a changed proposal under the same ID retains the displayed author and reason and refuses submission", async () => {
  const view = await mount()
  view.fillReason()
  view.source.review = {
    ...view.source.review,
    proposals: [
      { ...view.source.review.proposals[0], by: "replacement-author", reason: "Unreviewed replacement reason" },
    ],
  }
  await view.controller.refresh()
  expect(view.host.querySelector(".atk-proposal-reason")?.textContent).toBe("Original proposal reason")
  expect(view.host.textContent).toContain("original-author")
  expect(view.host.textContent).not.toContain("replacement-author")
  expect(view.confirm.disabled).toBe(true)
  view.confirm.click()
  expect(view.decisions).toEqual([])
})

test("a new reading with the same proposal and fact still requires reopening the review", async () => {
  const view = await mount()
  view.fillReason()
  view.source.snapshot = {
    ...view.source.snapshot,
    readManifest: {
      ...view.source.snapshot.readManifest!,
      manifestId: "review-read-b",
      observationDigest: "observation-b",
    },
  }
  await view.controller.refresh()
  expect(view.host.querySelector("#atlas-dialog-description")?.textContent).toBe("Writes are atomic.")
  expect(view.confirm.disabled).toBe(true)
  view.confirm.click()
  expect(view.decisions).toEqual([])
})
