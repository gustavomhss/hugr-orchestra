import { expect } from "bun:test"
import { GitHubCommandFixture } from "@orchestra/core/test/fixture/github-command"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { Effect } from "effect"
import { github, httpFixture, it } from "./actions-http-fixture"

it.live("HTTP workflow dispatch sends the admitted target once and persists its native receipt", () =>
  Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const native = GitHubCommandFixture.recorded()
    const f = yield* httpFixture({
      native: (base) => ({
        ...base,
        resolve: (_provider, projectPath) => Effect.succeed({
          projectPath,
          projectID: GitHubCommandFixture.binding.projectID,
          account: GitHubCommandFixture.binding.account,
        }),
        request: native.transport.request,
      }),
    })
    const binding = yield* Effect.promise(() =>
      f.client.actionsBindings.create({ remote: "origin", provider: github, projectPath: "acme/widgets" }),
    )
    const ref = { bindingID: binding.data.id, revision: binding.data.revision }
    const target = {
      workflowID: "161335",
      path: GitHubCommandFixture.pathName,
      ref: GitHubCommandFixture.dispatch.ref,
    }
    const source = yield* Effect.promise(() =>
      f.client.actionsWorkflows.source({ ...ref, path: target.path, ref: target.ref }),
    )
    const expected = { commit: GitHubCommandFixture.commit, sourceVersion: GitHubCommandFixture.content(GitHubCommandFixture.text).sha }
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
    expect(native.writes()).toEqual([])

    const command = { ...ref, workflowID: target.workflowID, id: prepared.data.id, input: GitHubCommandFixture.dispatch }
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
    const reconnected = f.connect()
    const replayed = yield* Effect.promise(() => reconnected.actionsWorkflows.dispatch(command))
    const stored = yield* Effect.promise(() => reconnected.actionsOperations.get({ ...ref, operationID: prepared.data.id }))
    expect(replayed.data.operation).toEqual(result.data.operation)
    expect(stored.data).toEqual(result.data.operation)
    expect(native.writes()).toEqual([{
      method: "POST",
      path: `${GitHubCommandFixture.root}/actions/workflows/${target.workflowID}/dispatches`,
      body: { ref: target.ref, inputs: { message: "native fixture", flag: false, count: 3, choice: "blue", environment: "prod" } },
    }])
  }),
)
