export * as WorkflowNativeJob from "./native-job"

import { Effect, Option, Schema } from "effect"
import { lstat } from "node:fs/promises"
import path from "node:path"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"
import { ReviewBoundedFile } from "@orchestra/core/review-toolkit/bounded-file"

const decodeJob = Schema.decodeUnknownOption(Schema.Struct({
  id: Schema.Int,
  run_id: Schema.Int,
  run_attempt: Schema.Int,
  status: Schema.String,
  labels: Schema.Array(Schema.String),
  runner_name: Schema.String,
  runner_group_name: Schema.String,
}))

type JobIdentity = { readonly run: string; readonly job: string; readonly attempt: string }

export function matches(payload: unknown, input: JobIdentity, runnerName: string) {
  const actual = Option.getOrUndefined(decodeJob(payload))
  return !!actual && !!runnerName && actual.runner_name === runnerName && actual.runner_group_name === "GitHub Actions" &&
    String(actual.id) === input.job && String(actual.run_id) === input.run &&
    String(actual.run_attempt) === input.attempt && actual.status === "in_progress" &&
    actual.labels.some((label) => label === "ubuntu-latest" || /^ubuntu-[0-9.]+$/.test(label))
}

/** Reconcile the installed hosted runner markers with the job on GitHub before grading. */
export const check = Effect.fn("WorkflowNativeJob.check")(function* (input: JobIdentity) {
  const repository = process.env.ORCHESTRA_REVIEW_CI_REPOSITORY
  const runnerName = process.env.RUNNER_NAME
  const unavailable = new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOSTED_PACKAGE_JOB_UNVERIFIED" })
  if (
    !repository || !/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+$/.test(repository) ||
    process.env.GITHUB_REPOSITORY !== repository || !runnerName ||
    !/^[1-9]\d*$/.test(input.job)
  ) return yield* unavailable

  const headers = new Headers({ Accept: "application/vnd.github+json" })
  const tokenFile = process.env.ORCHESTRA_REVIEW_CI_JOB_TOKEN_FILE
  if (tokenFile !== undefined) {
    const temporary = process.env.RUNNER_TEMP
    if (!temporary || !path.isAbsolute(temporary) || !path.isAbsolute(tokenFile)) return yield* unavailable
    const relative = path.relative(temporary, tokenFile)
    const credential = yield* ReviewBoundedFile.read(temporary, relative, 1024, () => Effect.void)
    if (!credential.ok) return yield* unavailable
    const info = yield* Effect.tryPromise({ try: () => lstat(tokenFile), catch: () => unavailable })
    if (!info.isFile() || (info.mode & 0o077) !== 0) return yield* unavailable
    const token = new TextDecoder().decode(credential.bytes).trim()
    if (!/^[A-Za-z0-9_.-]{20,1024}$/.test(token)) return yield* unavailable
    headers.set("Authorization", `Bearer ${token}`)
  }

  const actual = yield* Effect.tryPromise({
    try: async () => {
      const response = await fetch(`https://api.github.com/repos/${repository}/actions/jobs/${input.job}`, {
        headers,
        redirect: "error",
        signal: AbortSignal.timeout(8_000),
      })
      if (!response.ok) return
      const payload: unknown = await response.json()
      return payload
    },
    catch: () => unavailable,
  })
  if (!matches(actual, input, runnerName)) return yield* unavailable
})
