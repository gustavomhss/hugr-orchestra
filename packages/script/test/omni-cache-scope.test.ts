import { expect, test } from "bun:test"
import { YAML } from "bun"
import path from "node:path"
import { fileURLToPath } from "node:url"

const workflows = path.join(fileURLToPath(new URL("../../../", import.meta.url)), ".github/workflows")
const modes = new Set<unknown>([undefined, "read", "none"])

type Step = {
  name?: string
  uses?: string
  run?: string
  shell?: string
  if?: unknown
  env?: Record<string, unknown>
  with?: Record<string, unknown>
  "working-directory"?: string
  "continue-on-error"?: unknown
}

type Workflow = {
  "cache-mode"?: unknown
  on?: Record<string, { inputs?: Record<string, { type?: unknown; default?: unknown }> }>
  jobs?: Record<string, {
    "cache-mode"?: unknown
    uses?: string
    with?: Record<string, unknown>
    if?: unknown
    needs?: unknown
    strategy?: { matrix?: { include?: string } }
    defaults?: { run?: { shell?: string } }
    env?: Record<string, unknown>
    "continue-on-error"?: unknown
    steps?: Step[]
  }>
}

const eventHead = "${{ github.sha }}"
const artifactHead = "${{ github.event_name == 'pull_request' && github.event.pull_request.head.sha || github.sha }}"

function checkSource(steps: Step[], checkout: Step) {
  const guard = artifactStep(steps, "Check the requested source")
  expect(steps[0]).toBe(guard)
  expect(steps[1]).toBe(checkout)
  expect(guard.env?.REQUESTED_REF).toBe("${{ inputs.ref }}")
  expect(guard.shell).toBe("bash")
  expect(guard["working-directory"]).toBe(".")
  expect(guard.if).toBeUndefined()
  expect(guard["continue-on-error"]).toBeUndefined()
}

test("omni gate pins every checkout to the event and limits every job's cache mode to read", async () => {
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
    expect(modes.has(job["cache-mode"])).toBe(true)
    const checkouts = (job.steps ?? []).filter((step) => step.uses?.startsWith("actions/checkout@"))
    expect(checkouts).toHaveLength(1)
    checkSource(job.steps ?? [], checkouts[0]!)
    expect(checkouts[0]!.with?.ref).toBe(eventHead)
    expect(checkouts[0]!.with?.["persist-credentials"]).toBe(false)
  }
  expect(artifactStep(workflow.jobs!.gate!.steps!, "Rust cache").with?.["save-if"]).toBe("false")
})

test("artifact builds preserve revision inputs and limit cache mode to read", async () => {
  const workflow = YAML.parse(await Bun.file(path.join(workflows, "omni-artifacts.yml")).text()) as Workflow
  for (const trigger of ["workflow_call", "workflow_dispatch"]) {
    expect(workflow.on?.[trigger]?.inputs?.ref?.type).toBe("string")
    expect(workflow.on?.[trigger]?.inputs?.ref?.default).toBe("")
    expect(workflow.on?.[trigger]?.inputs?.pack?.type).toBe("boolean")
    expect(workflow.on?.[trigger]?.inputs?.pack?.default).toBe(false)
    expect(workflow.on?.[trigger]?.inputs?.desktop_guests?.type).toBe("boolean")
    expect(workflow.on?.[trigger]?.inputs?.desktop_guests?.default).toBe(false)
  }
  expect(workflow.on?.workflow_dispatch?.inputs?.native_qualification?.type).toBe("boolean")
  expect(workflow.on?.workflow_dispatch?.inputs?.native_qualification?.default).toBe(false)
  artifactPins(workflow)
})

test("Desktop requests only the Omni artifacts downloaded by its Windows and WSL producer", async () => {
  const desktop = YAML.parse(await Bun.file(path.join(workflows, "release-desktop.yml")).text()) as Workflow
  const guests = desktop.jobs?.["guest-omni"]
  expect(guests?.uses).toBe("./.github/workflows/omni-artifacts.yml")
  expect(guests?.with).toEqual({ desktop_guests: true })
  const consumer = desktop.jobs?.["windows-cli"]
  expect(consumer?.needs).toContain("guest-omni")
  const downloads = (consumer?.steps ?? []).flatMap((step) => {
    const name = step.with?.name
    return step.uses?.startsWith("actions/download-artifact@") && typeof name === "string" && name.startsWith("omni-")
      ? [name.slice("omni-".length)]
      : []
  })

  const workflow = YAML.parse(await Bun.file(path.join(workflows, "omni-artifacts.yml")).text()) as Workflow
  const matrix = workflow.jobs?.build?.strategy?.matrix?.include ?? ""
  expect(matrix.replace(/\s+/g, " ")).toContain(
    "inputs.native_qualification && '[{0},{1}]' || inputs.desktop_guests && !inputs.pack && '[{1},{2}]' || '[{0},{1},{2},{3}]'",
  )
  const groups = Array.from(matrix.matchAll(/'(\{"id"[^']+)'/g), (group) =>
    Array.from(group[1]!.matchAll(/"id":"([^"]+)"/g), (row) => row[1]!),
  )
  expect(groups).toEqual([
    ["darwin-arm64", "darwin-x64"],
    ["win32-x64-msvc", "win32-arm64-msvc"],
    ["linux-x64-gnu", "linux-arm64-gnu"],
    ["linux-x64-musl", "linux-arm64-musl"],
  ])
  expect(groups.slice(1, 3).flat().sort()).toEqual(downloads.sort())
})

test("PR artifact proof passes the event head to the reusable workflow", async () => {
  const workflow = YAML.parse(await Bun.file(path.join(workflows, "omni-artifacts-proof.yml")).text()) as Workflow
  const proof = workflow.jobs?.proof
  expect(proof?.uses).toBe("./.github/workflows/omni-artifacts.yml")
  expect(proof?.with?.pack).toBe(true)
  expect(proof?.with?.ref).toBe("${{ github.event.pull_request.head.sha }}")
})

const mainGuard = "Require an immutable native qualification source"
const mainPack = "Pack and identify the shared main tarball"
const buildIdentity = "Identify the native checkout and prepare workload tools"
const nativeBuild = "Build (${{ matrix.build }})"
const headCheck = 'test "$(git rev-parse HEAD)" = "$HUGR_PROOF_HEAD"'

function artifactStep(steps: Step[], name: string) {
  const found = steps.filter((step) => step.name === name)
  expect(found).toHaveLength(1)
  return found[0]!
}

function artifactPins(workflow: Workflow) {
  const jobs = workflow.jobs ?? {}
  expect(Object.keys(jobs).sort()).toEqual(["build", "canonical-main"])
  expect(workflow["cache-mode"]).toBe("read")
  for (const [name, job] of Object.entries(jobs)) {
    expect(modes.has(job["cache-mode"])).toBe(true)
    expect(job["continue-on-error"]).toBeUndefined()
    const checkouts = (job.steps ?? []).filter((step) => step.uses?.startsWith("actions/checkout@"))
    expect(checkouts).toHaveLength(1)
    expect(checkouts[0]!.with?.ref).toBe(name === "canonical-main" ? eventHead : artifactHead)
    if (name === "build") {
      checkSource(job.steps ?? [], checkouts[0]!)
      expect(job.steps![0]!.env?.SOURCE_SHA).toBe(artifactHead)
    }
    expect(checkouts[0]!.with?.["persist-credentials"]).toBe(false)
    expect([checkouts[0]!.if, checkouts[0]!["continue-on-error"]]).toEqual([undefined, undefined])
    for (const step of job.steps ?? []) expect(step.env?.HUGR_PROOF_HEAD).toBeUndefined()
  }
  const main = jobs["canonical-main"]!
  const build = jobs.build!
  expect(main.if).toBe("inputs.native_qualification")
  expect(main.env?.HUGR_PROOF_HEAD).toBe("${{ inputs.ref }}")
  expect(build.env?.HUGR_PROOF_HEAD).toBe("${{ inputs.native_qualification && inputs.ref || '' }}")
  expect(build.needs).toBe("canonical-main")
  expect(build.if).toBe("always() && !cancelled() && (!inputs.native_qualification || needs.canonical-main.result == 'success')")
  const mainSteps = main.steps ?? []
  const guard = artifactStep(mainSteps, mainGuard)
  const pack = artifactStep(mainSteps, mainPack)
  expect(guard.if).toBeUndefined()
  expect(guard.shell).toBe("bash")
  expect(guard.env?.PACK).toBe("${{ inputs.pack }}")
  expect(guard.run?.trim()).toBe([
    'if [[ "$PACK" != true || ! "$HUGR_PROOF_HEAD" =~ ^[0-9a-f]{40}$ || "$HUGR_PROOF_HEAD" != "$GITHUB_SHA" ]]; then',
    "  echo '::error::Native qualification needs pack=true and the full lowercase dispatched SHA in ref.'",
    "  exit 1",
    "fi",
  ].join("\n"))
  expect(pack.if).toBeUndefined()
  expect(pack.shell).toBeUndefined()
  expect(pack["working-directory"]).toBe("native/omni")
  expect(pack.run?.trim().split("\n")).toEqual([
    headCheck, "node bindings/node/npm/pack.mjs dist/npm-main --main-only", "sha256sum dist/npm-main/tarballs/*.tgz",
  ])
  const mainCheckout = mainSteps.findIndex((step) => step.uses?.startsWith("actions/checkout@"))
  expect(mainSteps.indexOf(guard)).toBeLessThan(mainCheckout)
  expect(mainCheckout).toBeLessThan(mainSteps.indexOf(pack))
  const buildSteps = build.steps ?? []
  const identify = artifactStep(buildSteps, buildIdentity)
  const produce = artifactStep(buildSteps, nativeBuild)
  expect(identify.if).toBe("inputs.native_qualification")
  expect([identify.shell, build.defaults?.run?.shell]).toEqual([undefined, "bash"])
  expect(identify.run?.trim().split("\n")[0]).toBe(headCheck)
  expect(produce.run).toBe("node scripts/build-artifacts.mjs ${{ matrix.id }}")
  expect(produce.if).toBeUndefined()
  expect(buildSteps.findIndex((step) => step.uses?.startsWith("actions/checkout@"))).toBeLessThan(buildSteps.indexOf(identify))
  expect(buildSteps.indexOf(identify)).toBeLessThan(buildSteps.indexOf(produce))
  for (const step of [guard, pack, identify, produce]) expect(step["continue-on-error"]).toBeUndefined()
}

test("artifact revision and cache mutations of the real workflow are rejected", async () => {
  const workflow = YAML.parse(await Bun.file(path.join(workflows, "omni-artifacts.yml")).text()) as Workflow
  artifactPins(workflow)
  const mutations: ((copy: Workflow) => void)[] = [
    (copy) => { copy.jobs!["canonical-main"]!.env!.HUGR_PROOF_HEAD = "${{ github.sha }}" },
    (copy) => { copy.jobs!.build!.env!.HUGR_PROOF_HEAD = "${{ inputs.ref }}" },
    (copy) => { copy.jobs!["canonical-main"]!.steps!.find((step) => step.uses?.startsWith("actions/checkout@"))!.with!.ref = "${{ inputs.ref || '' }}" },
    (copy) => { copy.jobs!.build!.steps!.find((step) => step.uses?.startsWith("actions/checkout@"))!.with!.ref = "${{ env.HUGR_PROOF_HEAD }}" },
    (copy) => { copy.jobs!.build!.steps!.find((step) => step.uses?.startsWith("actions/checkout@"))!.with!.ref = "${{ inputs.ref || '' }}" },
    (copy) => { copy.jobs!.build!.steps![0]!.env!.SOURCE_SHA = "${{ inputs.ref }}" },
    (copy) => { copy.jobs!["canonical-main"]!.steps = copy.jobs!["canonical-main"]!.steps!.filter((step) => step.name !== mainGuard) },
    (copy) => { const steps = copy.jobs!["canonical-main"]!.steps!; const guard = artifactStep(steps, mainGuard); steps.splice(steps.indexOf(guard), 1); steps.push(guard) },
    (copy) => { const guard = artifactStep(copy.jobs!["canonical-main"]!.steps!, mainGuard); guard.run = guard.run!.replace("{40}", "{1,40}") },
    (copy) => { const pack = artifactStep(copy.jobs!["canonical-main"]!.steps!, mainPack); pack.run = pack.run!.replace(headCheck, "# " + headCheck) },
    (copy) => { const pack = artifactStep(copy.jobs!["canonical-main"]!.steps!, mainPack); pack.run = pack.run!.replace(headCheck + "\n", "") + headCheck + "\n" },
    (copy) => { const steps = copy.jobs!.build!.steps!; const identify = artifactStep(steps, buildIdentity); steps.splice(steps.indexOf(identify), 1); steps.push(identify) },
    (copy) => { artifactStep(copy.jobs!["canonical-main"]!.steps!, mainPack).env = { HUGR_PROOF_HEAD: "${{ github.sha }}" } },
    (copy) => { artifactStep(copy.jobs!["canonical-main"]!.steps!, mainGuard)["continue-on-error"] = true },
    (copy) => { artifactStep(copy.jobs!["canonical-main"]!.steps!, mainGuard).if = false },
    (copy) => { artifactStep(copy.jobs!.build!.steps!, buildIdentity).if = false },
    (copy) => { copy.jobs!["canonical-main"]!["continue-on-error"] = true },
    (copy) => { artifactStep(copy.jobs!["canonical-main"]!.steps!, mainPack).shell = "bash {0}" },
    (copy) => { copy["cache-mode"] = "write" },
    (copy) => { copy.jobs!.build!["cache-mode"] = "write" },
    (copy) => { copy.jobs!["canonical-main"]!.steps!.find((step) => step.uses?.startsWith("actions/checkout@"))!.with!["persist-credentials"] = true },
  ]
  for (const mutate of mutations) {
    const copy = structuredClone(workflow)
    mutate(copy)
    expect(copy).not.toEqual(workflow)
    expect(() => artifactPins(copy)).toThrow()
  }
})
