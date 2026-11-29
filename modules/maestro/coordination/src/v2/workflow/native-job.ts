export * as WorkflowNativeJob from "./native-job"

import { Effect, Option, Schema } from "effect"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"

const decodeJob = Schema.decodeUnknownOption(Schema.Struct({
  id: Schema.Int,
  run_id: Schema.Int,
  run_attempt: Schema.Int,
  status: Schema.String,
  labels: Schema.Array(Schema.String),
}))

/** Reconcile the installed hosted runner markers with the job on GitHub before grading. */
export const check = Effect.fn("WorkflowNativeJob.check")(function* (
  input: { readonly run: string; readonly job: string; readonly attempt: string },
) {
  const repository = process.env.ORCHESTRA_REVIEW_CI_REPOSITORY
  if (repository === undefined) return
  const unavailable = new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOSTED_PACKAGE_JOB_UNVERIFIED" })
  if (
    !/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+$/.test(repository) ||
    process.env.GITHUB_REPOSITORY !== repository ||
    !/^[1-9]\d*$/.test(input.job)
  ) return yield* unavailable

  const actual = yield* Effect.tryPromise({
    try: async () => {
      const response = await fetch(`https://api.github.com/repos/${repository}/actions/jobs/${input.job}`, {
        headers: { Accept: "application/vnd.github+json" },
        redirect: "error",
        signal: AbortSignal.timeout(8_000),
      })
      if (!response.ok) return
      return Option.getOrUndefined(decodeJob(await response.json()))
    },
    catch: () => unavailable,
  })
  if (
    !actual || String(actual.id) !== input.job || String(actual.run_id) !== input.run ||
    String(actual.run_attempt) !== input.attempt || actual.status !== "in_progress" ||
    !actual.labels.some((label) => label === "ubuntu-latest" || /^ubuntu-[0-9.]+$/.test(label))
  ) return yield* unavailable
})
