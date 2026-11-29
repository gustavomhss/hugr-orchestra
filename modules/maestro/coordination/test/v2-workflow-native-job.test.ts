import { expect, test } from "bun:test"
import { WorkflowNativeJob } from "../src/v2/workflow/native-job"

const identity = { job: "141438680005", run: "46292389845", attempt: "1" }
const runnerName = "GitHub Actions 1000083009"
const job = {
  id: Number(identity.job),
  run_id: Number(identity.run),
  run_attempt: Number(identity.attempt),
  status: "in_progress",
  labels: ["ubuntu-24.04"],
  name: "campaign (ubuntu-24.04)",
  runner_id: 1000083009,
  runner_name: runnerName,
  runner_group_name: "GitHub Actions",
}

test("hosted job identity accepts the executing runner independently of the job display name", () => {
  expect(WorkflowNativeJob.matches(job, identity, runnerName)).toBe(true)
})

test("hosted job identity rejects an active Ubuntu sibling in the same run and attempt", () => {
  const sibling = { ...job, id: job.id + 1, runner_id: job.runner_id + 1, runner_name: "GitHub Actions 1000083010" }
  const siblingIdentity = { ...identity, job: String(sibling.id) }
  expect(WorkflowNativeJob.matches(sibling, siblingIdentity, runnerName)).toBe(false)
  expect(WorkflowNativeJob.matches(sibling, siblingIdentity, sibling.runner_name)).toBe(true)
})

test("hosted job identity requires the active Ubuntu job and GitHub-hosted runner", () => {
  expect(WorkflowNativeJob.matches(job, identity, "")).toBe(false)
  expect(WorkflowNativeJob.matches({ ...job, runner_name: null }, identity, runnerName)).toBe(false)
  expect(WorkflowNativeJob.matches({ ...job, runner_group_name: "Default" }, identity, runnerName)).toBe(false)
  expect(WorkflowNativeJob.matches({ ...job, status: "completed" }, identity, runnerName)).toBe(false)
  expect(WorkflowNativeJob.matches({ ...job, labels: ["windows-latest"] }, identity, runnerName)).toBe(false)
  expect(WorkflowNativeJob.matches(job, { ...identity, job: "1" }, runnerName)).toBe(false)
  expect(WorkflowNativeJob.matches(job, { ...identity, run: "1" }, runnerName)).toBe(false)
  expect(WorkflowNativeJob.matches(job, { ...identity, attempt: "2" }, runnerName)).toBe(false)
})
