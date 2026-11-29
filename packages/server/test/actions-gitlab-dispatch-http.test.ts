import { expect } from "bun:test"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { GitLabCommandFixture } from "@orchestra/core/test/actions/gitlab-command-fixture"
import { Effect } from "effect"
import { actionError, gitlab, httpFixture, it } from "./actions-http-fixture"

const target = { workflowID: "gitlab:project:21:pipeline", path: ".gitlab-ci.yml", ref: "main" }

// Real HTTP handlers, admission, SQLite receipts and GitLab adapter; only native REST replies are fixtures.
const dispatchFixture = Effect.fnUntraced(function* () {
  expectSpawn(import.meta.path)
  const native = GitLabCommandFixture.make({ write: GitLabCommandFixture.created })
  const f = yield* httpFixture({
    native: (base) => ({
      ...base,
      resolve: (_provider, projectPath) => Effect.succeed({ projectID: "21", projectPath, account: "root" }),
      request: native.transport.request,
    }),
  })
  const binding = yield* Effect.promise(() =>
    f.client.actionsBindings.create({ remote: "gitlab", provider: gitlab, projectPath: "acme/widgets" }),
  )
  const ref = { bindingID: binding.data.id, revision: binding.data.revision }
  const source = yield* Effect.promise(() =>
    f.client.actionsWorkflows.source({ ...ref, path: target.path, ref: target.ref }),
  )
  expect(source.data).toMatchObject({ bindingID: ref.bindingID, path: target.path, commit: GitLabCommandFixture.commit })
  const prepared = yield* Effect.promise(() =>
    f.client.actionsOperations.prepare({
      ...ref,
      binding: { id: ref.bindingID, revision: ref.revision },
      clientID: crypto.randomUUID(),
      kind: "workflow.dispatch",
      target,
      expected: { commit: source.data.commit, sourceVersion: source.data.version },
    }),
  )
  expect(prepared.data).toMatchObject({ kind: "workflow.dispatch", target, state: "prepared" })
  expect(native.state.writes).toBe(0)
  return { ...f, native, ref, prepared: prepared.data }
})

it.live("HTTP GitLab dispatch sends the confirmed target once and persists its receipt across client replay", () =>
  Effect.gen(function* () {
    const f = yield* dispatchFixture()
    const command = {
      ...f.ref,
      workflowID: target.workflowID,
      id: f.prepared.id,
      input: { provider: "gitlab" as const, ref: target.ref },
    }
    const result = yield* Effect.promise(() => f.client.actionsWorkflows.dispatch(command))
    expect(f.responses.at(-1)?.status).toBe(200)
    expect(result.data.operation).toMatchObject({
      id: f.prepared.id,
      bindingID: f.ref.bindingID,
      clientID: f.prepared.clientID,
      kind: "workflow.dispatch",
      target,
      state: "accepted",
      result: { runID: "501" },
    })
    expect(f.native.requests.filter((request) => request.method !== "GET")).toEqual([
      { method: "POST", path: "projects/21/pipeline", body: { ref: target.ref } },
    ])
    const reconnected = f.connect()
    const stored = yield* Effect.promise(() => reconnected.actionsOperations.get({ ...f.ref, operationID: f.prepared.id }))
    const replayed = yield* Effect.promise(() => reconnected.actionsWorkflows.dispatch(command))
    expect(stored.data).toEqual(result.data.operation)
    expect(replayed.data.operation).toEqual(stored.data)
    expect(f.native.state.writes).toBe(1)
  }),
)

it.live("HTTP GitLab dispatch refuses a changed ref before any native write", () =>
  Effect.gen(function* () {
    const f = yield* dispatchFixture()
    yield* Effect.promise(() => actionError(f.client.actionsWorkflows.dispatch({
      ...f.ref,
      workflowID: target.workflowID,
      id: f.prepared.id,
      input: { provider: "gitlab", ref: "feature/release" },
    }), "invalid_input"))
    expect(f.native.state.writes).toBe(0)
    const stored = yield* Effect.promise(() => f.connect().actionsOperations.get({ ...f.ref, operationID: f.prepared.id }))
    expect(stored.data).toMatchObject({ id: f.prepared.id, target, state: "rejected" })
  }),
)
