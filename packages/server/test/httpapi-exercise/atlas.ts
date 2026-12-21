import { check, object } from "./assertions"
import { http, route } from "./dsl"
import { type Scenario } from "./types"

// Atlas screen routes (/atlas/* and V2 /api/atlas/*). The scenario project has no `.atlas/` store, so every route answers
// `{ state: "empty" }`; the store-backed answers are covered by test/server/atlas-httpapi.test.ts.
function empty(body: unknown) {
  object(body)
  check(body.state === "empty", "a project without an Atlas store should answer empty")
}

function installed(body: unknown) {
  object(body)
  check(body.state === "ok", "install answers ok, whether it set Atlas up or refused")
}

function data(inner: (body: unknown) => void) {
  return (body: unknown) => {
    object(body)
    object(body.location)
    inner(body.data)
  }
}

export const atlasScenarios: Scenario[] = [
  http.protected.post("/api/atlas/workspace/impact", "v2.atlas.workspaceImpact")
    .at((ctx) => ({ path: "/api/atlas/workspace/impact", headers: ctx.headers(), body: {
      executionId: "httpapi-exercise-impact", base: "", head: "", scope: ".",
    } })).json(200, data((value) => { object(value); check(value.state === "invalid", "unidentified revisions cannot produce an impact proof") }), "status"),
  http.protected.post("/api/atlas/workspace/prepare", "v2.atlas.workspacePrepare")
    .at((ctx) => ({ path: "/api/atlas/workspace/prepare", headers: ctx.headers(), body: {
      request: { kind: "context", scope: ".", member: "unavailable", expectedManifestId: "missing" },
    } })).json(200, data((value) => { object(value); check(value.state === "blocked", "unavailable source blocks preparation") }), "status"),
  http.protected.post("/api/atlas/workspace/execute", "v2.atlas.workspaceExecute").mutating()
    .at((ctx) => ({ path: "/api/atlas/workspace/execute", headers: ctx.headers(), body: {
      operationId: "httpapi-exercise-unknown-operation", preparedDigest: "0".repeat(64), destination: "session", start: false,
    } })).json(200, data((value) => { object(value); check(value.state === "blocked", "execute cannot invent a missing preparation") }), "status"),
  http.protected.get("/api/atlas/workspace/activity", "v2.atlas.workspaceActivity")
    .json(200, data((value) => { object(value); check(value.state === "ok" && Array.isArray(value.receipts), "activity reads durable operation receipts") }), "status"),
  http.protected.get("/api/atlas/workspace/operations/{id}", "v2.atlas.workspaceOperation")
    .at((ctx) => ({ path: route("/api/atlas/workspace/operations/{id}", { id: "httpapi-exercise-missing-operation" }), headers: ctx.headers() }))
    .json(200, data((value) => { object(value); check(value.state === "missing", "unknown operation is missing without recreating intent") }), "status"),
  http.protected.post("/api/atlas/workspace/query", "v2.atlas.workspaceQuery")
    .at((ctx) => ({ path: "/api/atlas/workspace/query", headers: ctx.headers(), body: {
      operation: { mode: "facts", scope: ".", text: "", maxDepth: null, verification: null },
      expectedManifestId: "missing", executionId: "httpapi-exercise-query",
    } })).json(200, data(empty), "status"),
  http.protected.post("/api/atlas/workspace/query-plan", "v2.atlas.workspaceQueryPlan")
    .at((ctx) => ({ path: "/api/atlas/workspace/query-plan", headers: ctx.headers(), body: {
      question: "Who owns this?", scope: ".", expectedManifestId: "missing", providerID: "unavailable", modelID: "unavailable",
    } })).json(200, data(empty), "status"),
  http.protected.get("/api/atlas/workspace/artifacts", "v2.atlas.workspaceList").json(200, data((value) => {
    object(value)
    check(value.state === "ok" && typeof value.revision === "number" && Array.isArray(value.entries), "workspace list exposes a collection revision")
  }), "status"),
  http.protected.get("/api/atlas/workspace/artifacts/{id}", "v2.atlas.workspaceRead")
    .at((ctx) => ({ path: route("/api/atlas/workspace/artifacts/{id}", { id: "0".repeat(64) }), headers: ctx.headers() }))
    .json(200, data((value) => { object(value); check(value.state === "missing", "unknown artifact is missing") }), "status"),
  http.protected.post("/api/atlas/workspace/artifacts", "v2.atlas.workspaceSave").mutating()
    .at((ctx) => ({ path: "/api/atlas/workspace/artifacts", headers: ctx.headers(), body: {
      kind: "proposal", payload: {
        schemaVersion: 1, title: "Exercise proposal", version: "1", owner: "httpapi-exercise",
        origin: { id: "exercise:proposal", kind: "proposal" }, assumptions: [],
        elements: [{ id: "proposed-entry", title: "Proposed entry", intent: "Exercise proposal storage", criteria: [] }],
        relations: [], mappings: [], sources: [{ id: "exercise:proposal", kind: "proposal" }], manifests: [],
      }, sourceRefs: [{ id: "exercise:proposal", kind: "proposal" }], manifestRefs: [],
      provenance: { producer: "httpapi-exercise", executionId: "atlas-workspace-proposal" }, title: "Exercise proposal", expectedRevision: 0,
    } }))
    .json(200, data((value) => { object(value); check(value.state === "ok", "workspace save records an immutable artifact") }), "status"),
  http.protected.put("/api/atlas/workspace/artifacts/{id}/label", "v2.atlas.workspaceLabel").mutating()
    .at((ctx) => ({ path: route("/api/atlas/workspace/artifacts/{id}/label", { id: "0".repeat(64) }), headers: ctx.headers(),
      body: { title: "Unknown artifact", expectedRevision: 0 } }))
    .json(200, data((value) => { object(value); check(value.state === "missing", "label cannot create an artifact") }), "status"),
  // V2: the same routes in the requested Location, each answer wrapped with that Location.
  http.protected.get("/api/atlas/snapshot", "v2.atlas.snapshot").json(200, data(empty), "status"),
  http.protected.get("/api/atlas/genesis/knowledge", "v2.atlas.genesisKnowledge").json(200, data((value) => {
    object(value)
    check(value.kind === "not-configured", "a server without a Genesis knowledge index should answer not configured")
  }), "status"),
  http.protected
    .get("/api/atlas/reasoning/{id}", "v2.atlas.reasoning")
    .at((ctx) => ({ path: route("/api/atlas/reasoning/{id}", { id: "abc" }), headers: ctx.headers() }))
    .json(200, data(empty), "status"),
  http.protected
    .get("/api/atlas/own", "v2.atlas.own")
    .at((ctx) => ({ path: "/api/atlas/own?scope=src", headers: ctx.headers() }))
    .json(200, data(empty), "status"),
  http.protected.get("/api/atlas/health", "v2.atlas.health").json(200, data(empty), "status"),
  http.protected
    .post("/api/atlas/promote", "v2.atlas.promote")
    .mutating()
    .at((ctx) => ({ path: "/api/atlas/promote", headers: ctx.headers(), body: {} }))
    .json(200, data(empty), "status"),
  http.protected
    .post("/api/atlas/draft", "v2.atlas.draft")
    .at((ctx) => ({
      path: "/api/atlas/draft",
      headers: ctx.headers(),
      body: { anchor: "src/a.ts", slot: "invariant", claim: "x" },
    }))
    .json(200, data(empty), "status"),
  http.protected
    .post("/api/atlas/emit", "v2.atlas.emit")
    .mutating()
    .at((ctx) => ({ path: "/api/atlas/emit", headers: ctx.headers(), body: { fact: {}, at: "abc" } }))
    .json(200, data(empty), "status"),
  http.protected
    .post("/api/atlas/link", "v2.atlas.link")
    .mutating()
    .at((ctx) => ({ path: "/api/atlas/link", headers: ctx.headers(), body: { a: "x", b: "y" } }))
    .json(200, data(empty), "status"),
  http.protected
    .post("/api/atlas/verify", "v2.atlas.verify")
    .at((ctx) => ({
      path: "/api/atlas/verify",
      headers: ctx.headers(),
      body: { kind: "dependency", target: "x", scope: "src" },
    }))
    .json(200, data(empty), "status"),
  http.protected.get("/api/atlas/review", "v2.atlas.review").json(200, data(empty), "status"),
  http.protected
    .post("/api/atlas/hold", "v2.atlas.hold")
    .mutating()
    .at((ctx) => ({ path: "/api/atlas/hold", headers: ctx.headers(), body: { nodeKey: "k1" } }))
    .json(200, data(empty), "status"),
  http.protected
    .post("/api/atlas/release", "v2.atlas.release")
    .mutating()
    .at((ctx) => ({ path: "/api/atlas/release", headers: ctx.headers(), body: { nodeKey: "k1" } }))
    .json(200, data(empty), "status"),
  http.protected
    .post("/api/atlas/propose", "v2.atlas.propose")
    .mutating()
    .at((ctx) => ({
      path: "/api/atlas/propose",
      headers: ctx.headers(),
      body: { nodeKey: "k1", toTier: "T1", reason: "r" },
    }))
    .json(200, data(empty), "status"),
  http.protected
    .post("/api/atlas/decide", "v2.atlas.decide")
    .mutating()
    .at((ctx) => ({
      path: "/api/atlas/decide",
      headers: ctx.headers(),
      body: { proposalId: "p1", verdict: "rejected", reason: "r" },
    }))
    .json(200, data(empty), "status"),
  http.protected
    .post("/api/atlas/answer", "v2.atlas.answer")
    .mutating()
    .at((ctx) => ({ path: "/api/atlas/answer", headers: ctx.headers(), body: { questionId: "q1", answer: "a" } }))
    .json(200, data(empty), "status"),
  http.protected
    .post("/api/atlas/memory-decide", "v2.atlas.memoryDecide")
    .mutating()
    .at((ctx) => ({
      path: "/api/atlas/memory-decide",
      headers: ctx.headers(),
      body: { proposalId: "p1", verdict: "discarded" },
    }))
    .json(200, data(empty), "status"),
  http.protected
    .post("/api/atlas/territory", "v2.atlas.territory")
    .mutating()
    .at((ctx) => ({
      path: "/api/atlas/territory",
      headers: ctx.headers(),
      body: { name: "t", owner: "o", tier: "T1", globs: ["src/**"] },
    }))
    .json(200, data(empty), "status"),
  http.protected
    .post("/api/atlas/delegate", "v2.atlas.delegate")
    .mutating()
    .at((ctx) => ({
      path: "/api/atlas/delegate",
      headers: ctx.headers(),
      body: { questionIds: ["q1"], providerID: "openai", modelID: "gpt-5.2" },
    }))
    .json(200, data(empty), "status"),
  http.protected
    .post("/api/atlas/index", "v2.atlas.index")
    .mutating()
    .at((ctx) => ({ path: "/api/atlas/index", headers: ctx.headers(), body: {} }))
    .json(200, data(empty), "status"),
  http.protected
    .post("/api/atlas/mine", "v2.atlas.mine")
    .mutating()
    .at((ctx) => ({
      path: "/api/atlas/mine",
      headers: ctx.headers(),
      body: { providerID: "openai", modelID: "gpt-5.2", ceiling: 5 },
    }))
    .json(200, data(empty), "status"),
  http.protected
    .post("/api/atlas/install", "v2.atlas.install")
    .mutating()
    .at((ctx) => ({ path: "/api/atlas/install", headers: ctx.headers(), body: {} }))
    .json(200, data(installed), "status"),
]
