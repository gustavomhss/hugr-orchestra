import { expect, test } from "bun:test"
import { YAML } from "bun"
import path from "node:path"
import { fileURLToPath } from "node:url"

const workflows = path.join(fileURLToPath(new URL("../../../", import.meta.url)), ".github/workflows")

type Workflow = {
  "cache-mode"?: unknown
  on?: Record<string, { inputs?: Record<string, { type?: unknown; default?: unknown }> }>
  jobs?: Record<string, {
    "cache-mode"?: unknown
    uses?: string
    with?: Record<string, unknown>
    steps?: { uses?: string; with?: Record<string, unknown> }[]
  }>
}

test("omni gate keeps its dispatch controls and limits every job's cache mode to read", async () => {
  const workflow = YAML.parse(await Bun.file(path.join(workflows, "omni.yml")).text()) as Workflow
  const inputs = workflow.on?.workflow_dispatch?.inputs
  expect(inputs?.ref?.type).toBe("string")
  expect(inputs?.ref?.default).toBe("")
  expect(inputs?.desktop_linux_sidecar?.type).toBe("boolean")
  expect(inputs?.desktop_linux_sidecar?.default).toBe(false)
  expect(inputs?.desktop_activity_arm?.type).toBe("boolean")
  expect(inputs?.desktop_activity_arm?.default).toBe(false)
  expect(inputs?.test_filter?.type).toBe("string")
  expect(inputs?.test_filter?.default).toBe("")

  const jobs = Object.values(workflow.jobs ?? {})
  expect(Object.keys(workflow.jobs ?? {}).sort()).toEqual(["desktop-activity-arm", "desktop-linux-sidecar", "gate"])
  expect(workflow["cache-mode"]).toBe("read")
  for (const job of jobs) {
    expect([undefined, "read", "none"]).toContain(job["cache-mode"])
    const checkouts = (job.steps ?? []).filter((step) => step.uses?.startsWith("actions/checkout@"))
    expect(checkouts.length).toBeGreaterThan(0)
    for (const checkout of checkouts) {
      expect(checkout.with?.ref).toBe("${{ inputs.ref || '' }}")
      expect(checkout.with?.["persist-credentials"]).toBe(false)
    }
  }
})

test("artifact builds preserve revision inputs and limit cache mode to read", async () => {
  const workflow = YAML.parse(await Bun.file(path.join(workflows, "omni-artifacts.yml")).text()) as Workflow
  for (const trigger of ["workflow_call", "workflow_dispatch"]) {
    expect(workflow.on?.[trigger]?.inputs?.ref?.type).toBe("string")
    expect(workflow.on?.[trigger]?.inputs?.ref?.default).toBe("")
  }

  expect(workflow["cache-mode"]).toBe("read")
  const jobs = Object.values(workflow.jobs ?? {})
  expect(jobs.length).toBeGreaterThan(0)
  for (const job of jobs) expect([undefined, "read", "none"]).toContain(job["cache-mode"])
  const checkouts = Object.values(workflow.jobs ?? {})
    .flatMap((job) => job.steps ?? [])
    .filter((step) => step.uses?.startsWith("actions/checkout@"))
  expect(checkouts.length).toBeGreaterThan(0)
  for (const checkout of checkouts) {
    expect(checkout.with?.ref).toBe("${{ inputs.ref || '' }}")
    expect(checkout.with?.["persist-credentials"]).toBe(false)
  }
})

test("PR artifact proof passes the event head to the reusable workflow", async () => {
  const workflow = YAML.parse(await Bun.file(path.join(workflows, "omni-artifacts-proof.yml")).text()) as Workflow
  const proof = workflow.jobs?.proof
  expect(proof?.uses).toBe("./.github/workflows/omni-artifacts.yml")
  expect(proof?.with?.pack).toBe(true)
  expect(proof?.with?.ref).toBe("${{ github.event.pull_request.head.sha }}")
})
