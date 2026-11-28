import { expect } from "bun:test"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { Effect, Schema } from "effect"
import { github, githubPath, httpFixture, it } from "./actions-http-fixture"

const target = { workflowID: "42", path: githubPath, ref: "main" }
const dispatchPath = `repositories/1234/actions/workflows/${target.workflowID}/dispatches`

it.live("HTTP workflow dispatch sends the admitted target once and persists its native receipt", () =>
  Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const responses: Record<string, Schema.Json> = {
      "GET user": { id: 1, login: "fixture-actor" },
      [`GET repositories/1234/actions/workflows/${target.workflowID}`]: {
        id: 42,
        path: target.path,
        state: "active",
      },
      [`POST ${dispatchPath}`]: {
        workflow_run_id: 9101,
        run_url: "https://api.github.com/repositories/1234/actions/runs/9101",
        html_url: "https://github.com/acme/widgets/actions/runs/9101",
      },
    }
    const f = yield* httpFixture({
      native: (base) => ({
        ...base,
        request: (binding, request) => {
          const data = responses[`${request.method} ${request.path}`]
          return data === undefined ? base.request(binding, request) : Effect.succeed({ status: 200, headers: {}, data })
        },
      }),
    })
    const binding = yield* Effect.promise(() =>
      f.client.actionsBindings.create({ remote: "origin", provider: github, projectPath: "acme/widgets" }),
    )
    const ref = { bindingID: binding.data.id, revision: binding.data.revision }
    const source = yield* Effect.promise(() =>
      f.client.actionsWorkflows.source({ ...ref, path: target.path, ref: target.ref }),
    )
    const expected = { commit: f.core.commit, sourceVersion: f.core.blobs.github }
    expect(source.data).toMatchObject({
      bindingID: ref.bindingID,
      path: target.path,
      ref: target.ref,
      commit: expected.commit,
      version: expected.sourceVersion,
    })
    const admission = {
      ...ref,
      binding: { id: ref.bindingID, revision: ref.revision },
      clientID: crypto.randomUUID(),
      kind: "workflow.dispatch" as const,
      target,
      expected,
    }
    const prepared = yield* Effect.promise(() => f.client.actionsOperations.prepare(admission))
    expect(prepared.data).toMatchObject({ target, state: "prepared", clientID: admission.clientID })
    const writes = () => f.calls.filter((call) => call.input.method !== "GET").map((call) => call.input)
    expect(writes()).toEqual([])

    const command = {
      ...ref,
      workflowID: target.workflowID,
      id: prepared.data.id,
      input: { provider: "github" as const, ref: target.ref },
    }
    const result = yield* Effect.promise(() => f.client.actionsWorkflows.dispatch(command))
    expect(result.data.operation).toMatchObject({
      id: prepared.data.id,
      bindingID: ref.bindingID,
      clientID: admission.clientID,
      kind: "workflow.dispatch",
      target,
      state: "accepted",
      result: { runID: "9101" },
    })
    const sent = writes()
    expect(sent).toEqual([{ method: "POST", path: dispatchPath, body: { ref: target.ref, inputs: {} } }])

    const reconnected = f.connect()
    const replayed = yield* Effect.promise(() => reconnected.actionsWorkflows.dispatch(command))
    const stored = yield* Effect.promise(() => reconnected.actionsOperations.get({ ...ref, operationID: prepared.data.id }))
    expect(replayed.data.operation).toEqual(result.data.operation)
    expect(stored.data).toEqual(result.data.operation)
    expect(writes()).toEqual(sent)
  }),
)
