import { expect, test } from "bun:test"
import type { CompletedAtlasQuery } from "@/orchestra/chapters/atlas/v2/query-data"
import { atlasFixture } from "@/orchestra/chapters/atlas/atlas-model.fixture"
import { createStore } from "./lean-dom.test-helper"
import { solidDom } from "./solid-dom"

const { queryFacts, queryRead, savedQuery }: typeof import("@/orchestra/chapters/atlas/v2/query-data") = await import(
  solidDom("@/orchestra/chapters/atlas/v2/query-data", import.meta.dir)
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
