import { expect, test } from "bun:test"
import type { CompletedAtlasQuery } from "@/orchestra/chapters/atlas/v2/query-data"
import type { AtlasWorkspaceAPI } from "@/orchestra/chapters/atlas/v2/workspace-api"
import { atlasFixture } from "@/orchestra/chapters/atlas/atlas-model.fixture"
import { solidDom } from "./solid-dom"

const { createStore } = await import("./lean-dom.test-helper")

const {
  queryFacts,
  queryRead,
  savedQuery,
  captureInvestigation,
  investigationPayload,
}: typeof import("@/orchestra/chapters/atlas/v2/query-data") = await import(
  solidDom("@/orchestra/chapters/atlas/v2/query-data", import.meta.dir)
)
const { queryFlow, queryFlowOutline }: typeof import("@/orchestra/chapters/atlas/v2/query-flow") = await import(
  solidDom("@/orchestra/chapters/atlas/v2/query-flow", import.meta.dir)
)
const { saveInvestigation }: typeof import("@/orchestra/chapters/atlas/v2/query-artifacts") = await import(
  solidDom("@/orchestra/chapters/atlas/v2/query-artifacts", import.meta.dir)
)

function result(): CompletedAtlasQuery {
  return {
    state: "ok",
    executionId: "execution-one",
    operation: { mode: "facts", scope: ".", text: "", maxDepth: null, verification: null },
    identity: {
      manifestId: "read-one",
      operationDigest: "operation",
      cacheKey: "cache",
      operation: {
        kind: "query:facts",
        scope: ".",
        granularity: "file",
        relations: [],
        direction: "none",
        maxDepth: null,
        quantifier: null,
        predicates: {},
        policy: {},
      },
    },
    scope: {
      id: ".",
      kind: "repo",
      path: ".",
      parentId: null,
      label: "Repository",
      tracked: true,
      indexed: false,
      dependencyId: null,
      territoryIndex: null,
    },
    manifest: {
      schemaVersion: 1,
      canonicalization: "atlas-read-tuples-v1",
      manifestId: "read-one",
      projectId: "project",
      observationDigest: "observation",
      consistency: { state: "coherent", sources: [], limitations: [] },
    },
    coverage: {
      classification: "partial",
      universe: {
        scope: ".",
        revisions: [],
        granularity: "file",
        relations: ["contains"],
        enumerated: true,
        accessContextId: null,
      },
      extraction: {
        trackedFiles: 1,
        indexedFiles: 0,
        unindexedFiles: 1,
        unsupportedFiles: null,
        failedArtifacts: 0,
        unresolvedReferences: 0,
        dynamicReferences: 0,
        unmappedReferences: 0,
        sourceRevisionKnown: false,
      },
      traversal: { direction: "none", maxDepth: null, reached: 0, completed: true, reason: null },
      presentation: { returned: 2, aggregated: 0, omitted: 0, paginated: false },
      reasons: [],
    },
    facts: [atlasFixture().facts[1], atlasFixture().candidates[0]],
    candidateKeys: ["k5"],
    objects: [],
    inclusions: [],
    verdict: null,
    sourceRefs: ["read-one", "k2", "k5"],
    elapsedMs: 1,
  }
}

test("query fact presentation accepts Solid store proxies and retains native candidate and drift identity", () => {
  const [state] = createStore({ result: result() })
  expect(() => structuredClone(state.result.facts[0])).toThrow()
  const facts = queryFacts(state.result)
  expect(facts.map((fact) => [fact.key, fact.kind])).toEqual([
    ["k2", "fact"],
    ["k5", "candidate"],
  ])
  expect(facts[0].drift?.commits).toEqual([["c0ffee1", "fix x"]])
  expect(facts[0]).not.toBe(state.result.facts[0])
  expect(facts[0].drift?.hunks[0].lines).not.toBe(state.result.facts[0].drift?.hunks[0].lines)
  expect(state.result.facts[0].claim).toBe("Reads are cached per call.")
})

test("saved investigations cannot combine a result scope or inclusion with another read identity", () => {
  const captured = result()
  expect(savedQuery({ schemaVersion: 1, question: "", result: captured })?.result.executionId).toBe("execution-one")
  expect(
    savedQuery({
      schemaVersion: 1,
      question: "",
      result: { ...captured, identity: { ...captured.identity, manifestId: "different-read" } },
    }),
  ).toBeUndefined()
  expect(
    savedQuery({
      schemaVersion: 1,
      question: "",
      result: { ...captured, operation: { ...captured.operation, scope: "another-scope" } },
    }),
  ).toBeUndefined()
  expect(
    savedQuery({ schemaVersion: 1, question: "", result: { ...captured, candidateKeys: ["not-returned"] } }),
  ).toBeUndefined()
})

test("omitted and paginated rows cannot be labelled as a complete presentation", () => {
  const captured = result()
  const translate = (key: string) => key
  const complete = queryRead(captured, translate).coverage.details.find((detail) => detail.dimension === "presentation")
  expect(complete?.classification).toBe("complete")
  const partial = queryRead(
    {
      ...captured,
      coverage: { ...captured.coverage, presentation: { returned: 2, aggregated: 0, omitted: 5, paginated: true } },
    },
    translate,
  )
  expect(partial.coverage.details.find((detail) => detail.dimension === "presentation")?.classification).toBe("partial")
  expect(partial.coverage.classification).toBe("partial")
})

test("version two retains a preceding execution in save/export payload while version one remains readable", () => {
  const original = result()
  const legacy = savedQuery({ schemaVersion: 1, question: "Original question", result: original })!
  expect(legacy.schemaVersion).toBe(1)
  expect(investigationPayload(legacy)).not.toHaveProperty("previous")
  const next = captureInvestigation({ ...original, executionId: "execution-two" }, "Original question", {
    executionId: original.executionId,
    artifactId: "saved-prior",
    manifestId: original.manifest.manifestId,
    operationDigest: original.identity.operationDigest,
  })
  const reopened = savedQuery(JSON.parse(JSON.stringify(investigationPayload(next))))
  expect(reopened?.previous).toEqual(next.previous)
  expect(reopened?.result.executionId).not.toBe(legacy.result.executionId)
  expect(legacy.result).toEqual(original)
  expect(savedQuery({ ...next, previous: { ...next.previous!, executionId: next.result.executionId } })).toBeUndefined()
})

test("investigation writes freeze result, lineage, sources and operation before awaiting the collection", async () => {
  const [state, setState] = createStore({
    document: captureInvestigation(result(), "Preserved question", {
      executionId: "prior-execution",
      artifactId: "prior-artifact",
      manifestId: "prior-read",
      operationDigest: "prior-operation",
    }),
  })
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const writes: Parameters<AtlasWorkspaceAPI["save"]>[0][] = []
  const api: Pick<AtlasWorkspaceAPI, "list" | "save"> = {
    list: async () => {
      await gate
      return { state: "ok", entries: [], revision: 3 }
    },
    save: async (input) => {
      writes.push(input)
      return { state: "ok", artifactId: "new-artifact", revision: 4, reconciled: false }
    },
  }
  const saving = saveInvestigation(api, state.document, "Display label", (key: string) => key)
  setState("document", "question", "Edited after save began")
  setState("document", "result", "executionId", "different-execution")
  setState("document", "previous", {
    executionId: "other-prior",
    artifactId: null,
    manifestId: "other-read",
    operationDigest: "other-operation",
  })
  release()
  expect((await saving).state).toBe("ok")
  const stored = savedQuery(writes[0].payload)!
  expect(stored.question).toBe("Preserved question")
  expect(stored.result.executionId).toBe("execution-one")
  expect(stored.previous?.artifactId).toBe("prior-artifact")
  expect(writes[0].manifestRefs).toEqual(["read-one", "prior-read"])
  expect(
    writes[0].sourceRefs.some((source) => source.id === "prior-artifact" && source.manifestId === "prior-read"),
  ).toBe(true)
  expect(writes[0].normalizedOperation).toEqual(result().identity.operation)
})

test("a saved flow carries the real investigation and witness without promoting its reading order to execution", () => {
  const native = result()
  const object = {
    ...native.scope,
    id: "src/consumer.ts",
    kind: "file" as const,
    path: "src/consumer.ts",
    label: "consumer.ts",
    parentId: "src",
  }
  const related: CompletedAtlasQuery = {
    ...native,
    facts: [],
    candidateKeys: [],
    objects: [object],
    operation: { ...native.operation, mode: "dependents" },
    identity: { ...native.identity, operation: { ...native.identity.operation, kind: "query:dependents" } },
    inclusions: [
      {
        objectId: object.id,
        originId: ".",
        manifestId: native.manifest.manifestId,
        path: [object.id, "src/provider.ts"],
        depth: 1,
      },
    ],
  }
  const captured = captureInvestigation(related, "Who depends on this provider?")
  const translate = (key: string, values?: Record<string, string | number>) =>
    `${key} ${Object.values(values ?? {}).join(" ")}`
  const flow = queryFlow(captured, "actual-investigation-artifact", "Dependency reading", translate)
  expect(flow.classification).toBe("explanatory")
  expect(flow.origin.investigationId).toBe("actual-investigation-artifact")
  expect(flow.manifest).toEqual(related.manifest)
  expect(flow.evidenceRefs).toEqual([])
  expect(flow.steps[0].next).toEqual([flow.steps[1].id])
  expect(flow.steps[1].objectId).toBe(object.id)
  expect(flow.steps[1].explanation).toContain("src/consumer.ts → src/provider.ts")
  expect(
    flow.sources.some((source) => source.path === object.path && source.manifestId === related.manifest.manifestId),
  ).toBe(true)
  expect(queryFlowOutline(captured)).toEqual({ steps: 2, included: 1, omitted: 0, total: 1 })
  expect(() =>
    queryFlow(
      {
        ...captured,
        result: { ...related, inclusions: [{ ...related.inclusions[0], path: ["unrelated.ts", "src/provider.ts"] }] },
      },
      "artifact",
      "Wrong witness",
      translate,
    ),
  ).toThrow()
})
