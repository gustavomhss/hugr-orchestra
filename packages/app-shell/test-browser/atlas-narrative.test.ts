import { expect, test } from "bun:test"
import type { AtlasFlowDocument, AtlasProposalDocument } from "@orchestra/schema/atlas-narrative"
import type { AtlasReadManifest } from "@orchestra/schema/atlas-read"
import type { AtlasWorkspaceAPI } from "@/orchestra/chapters/atlas/v2/workspace-api"
import { proposalStatus } from "@/orchestra/chapters/atlas/v2/proposal-data"
import { solidDom } from "./solid-dom"

const { createStore } = await import("./lean-dom.test-helper")

const {
  readFlow,
  readProposal,
  saveNarrative,
  snapshotNarrative,
}: typeof import("@/orchestra/chapters/atlas/v2/narrative-storage") = await import(
  solidDom("@/orchestra/chapters/atlas/v2/narrative-storage", import.meta.dir)
)

function manifest(id = "read-one", revision = "revision-one"): AtlasReadManifest {
  return {
    schemaVersion: 1,
    canonicalization: "atlas-read-tuples-v1",
    manifestId: id,
    projectId: "project",
    code: {
      revision,
      tree: "tree",
      trackedDigest: "tracked",
      mode: "git-index",
      enumeration: "complete",
      workingTreeConsumed: false,
    },
    observationDigest: "observation",
    consistency: { state: "coherent", sources: [], limitations: [] },
  }
}

function proposal(): AtlasProposalDocument {
  const origin = { id: "plan-one", path: "docs/plan.md", revision: "plan-revision" }
  return {
    schemaVersion: 1,
    title: "Original proposal",
    version: "one",
    owner: "reviewer",
    origin,
    assumptions: [],
    elements: [
      {
        id: "element",
        title: "Native delivery",
        intent: "Inspect an actual source",
        criteria: [
          { id: "criterion-one", text: "Identity is preserved" },
          { id: "criterion-two", text: "Receipt is recorded" },
        ],
      },
    ],
    relations: [],
    mappings: [
      {
        elementId: "element",
        objectId: "src/one.ts",
        sourceRef: "source-one",
        manifestId: "read-one",
        state: "suggested",
        criteria: [],
        evidence: "",
      },
    ],
    sources: [
      origin,
      { id: "source-one", path: "src/one.ts", kind: "code", manifestId: "read-one", revision: "revision-one" },
    ],
    manifests: [manifest()],
  }
}

test("saving a Solid proposal freezes payload and envelope before an index read can yield", async () => {
  const [state, setState] = createStore({ document: proposal() })
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const writes: Parameters<AtlasWorkspaceAPI["save"]>[0][] = []
  const api: Pick<AtlasWorkspaceAPI, "list" | "save"> = {
    list: async () => {
      await gate
      return { state: "ok", revision: 4, entries: [] }
    },
    save: async (input) => {
      writes.push(input)
      return { state: "ok", artifactId: "saved-version", revision: 5, reconciled: false }
    },
  }
  const captured = snapshotNarrative(state.document)
  const saving = saveNarrative(api, "proposal", state.document, "Saved label", "save-operation")
  setState("document", "title", "Changed while the request was pending")
  setState("document", "sources", 1, "path", "src/two.ts")
  setState("document", "manifests", 0, "manifestId", "read-two")
  release()
  expect((await saving).state).toBe("ok")
  expect(readProposal(writes[0].payload)).toEqual(captured)
  expect(writes[0].sourceRefs).toEqual(captured.sources)
  expect(writes[0].manifestRefs).toEqual(["read-one"])
  expect(writes[0].title).toBe("Saved label")
  expect(captured.title).toBe("Original proposal")
})

test("proposal imports reject ambiguous identities and source/object/reading substitution", () => {
  const value = proposal()
  expect(readProposal(value)).toEqual(value)
  expect(readProposal({ ...value, sources: [...value.sources, value.sources[1]] })).toBeUndefined()
  expect(readProposal({ ...value, manifests: [...value.manifests, value.manifests[0]] })).toBeUndefined()
  expect(readProposal({ ...value, origin: { ...value.origin, revision: "another-plan" } })).toBeUndefined()
  expect(readProposal({ ...value, mappings: [{ ...value.mappings[0], objectId: "src/unrelated.ts" }] })).toBeUndefined()
  expect(
    readProposal({ ...value, sources: [value.sources[0], { ...value.sources[1], manifestId: "another-reading" }] }),
  ).toBeUndefined()
  expect(
    readProposal({ ...value, sources: [value.sources[0], { ...value.sources[1], revision: "another-revision" }] }),
  ).toBeUndefined()
  expect(
    readProposal({
      ...value,
      elements: [{ ...value.elements[0], criteria: [value.elements[0].criteria[0], value.elements[0].criteria[0]] }],
    }),
  ).toBeUndefined()
  expect(
    readProposal({
      ...value,
      mappings: [
        {
          ...value.mappings[0],
          state: "accepted",
          actor: "reviewer",
          acceptedAt: "unknown",
          criteria: ["criterion-one"],
          evidence: "A recorded review",
        },
      ],
    }),
  ).toBeUndefined()
})

test("human review evidence from different readings cannot be combined into one covered implementation state", () => {
  const value = proposal()
  const accepted = {
    ...value.mappings[0],
    state: "accepted" as const,
    actor: "reviewer",
    acceptedAt: "2026-01-01T12:00:00.000Z",
    criteria: ["criterion-one"],
    evidence: "Identity reviewed in the cited source",
  }
  const split: AtlasProposalDocument = {
    ...value,
    sources: [
      ...value.sources,
      { id: "source-two", path: "src/two.ts", kind: "code", manifestId: "read-two", revision: "revision-two" },
    ],
    manifests: [...value.manifests, manifest("read-two", "revision-two")],
    mappings: [
      accepted,
      {
        ...accepted,
        objectId: "src/two.ts",
        sourceRef: "source-two",
        manifestId: "read-two",
        criteria: ["criterion-two"],
      },
    ],
  }
  expect(readProposal(split)).toBeDefined()
  expect(proposalStatus(split, "element")).toBe("accepted")
  const covered = { ...value, mappings: [{ ...accepted, criteria: ["criterion-one", "criterion-two"] }] }
  expect(readProposal(covered)).toBeDefined()
  expect(proposalStatus(covered, "element")).toBe("evidenced")
  expect(covered.mappings[0].actor).toBe("reviewer")
})

test("flows require inspectable source bindings and evidence references; code alone is not an execution receipt", () => {
  const value = proposal()
  const flow: AtlasFlowDocument = {
    schemaVersion: 1,
    title: "A declared route",
    classification: "explanatory",
    origin: { producer: "author", version: "one" },
    manifest: manifest(),
    sources: [value.sources[1]],
    evidenceRefs: [],
    steps: [
      {
        id: "first",
        objectId: "src/one.ts",
        title: "Inspect identity",
        explanation: "Read the cited source",
        sourceRefs: ["source-one"],
        next: [],
      },
    ],
  }
  expect(readFlow(flow)).toBeDefined()
  expect(readFlow({ ...flow, steps: [{ ...flow.steps[0], objectId: "src/unrelated.ts" }] })).toBeUndefined()
  expect(readFlow({ ...flow, evidenceRefs: ["missing-evidence"] })).toBeUndefined()
  expect(readFlow({ ...flow, classification: "recorded-execution", evidenceRefs: ["source-one"] })).toBeUndefined()
  expect(readFlow({ ...flow, steps: [{ ...flow.steps[0], next: ["missing-step"] }] })).toBeUndefined()
})
