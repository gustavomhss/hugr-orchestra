import { YAML } from "bun"
import { expect, test } from "bun:test"

type Step = { name: string; if?: string; uses?: string; run?: string; with?: Record<string,string>; env?: Record<string,string> }
type Job = { if?: string; needs?: string | string[]; steps: Step[]; "timeout-minutes"?: number | string }
type Workflow = { env: { WINDOWS_TEST_NODE: string }; jobs: Record<string,Job>; permissions: Record<string,string> }
const read = (file: string) => Bun.file(new URL(`../../../${file}`, import.meta.url)).text()
const step = (steps: Step[], name: string) => {
  const found=steps.find(s=>s.name===name)
  if(!found) throw new Error("MISSING:"+name)
  return found
}

test("epic and opted-in Windows diagnostics seed only their own frozen current-run dependency cache", async()=>{
  const epicSource=await read(".github/workflows/test.yml"),diagnosticSource=await read(".github/workflows/test-ci.yml")
  const epic=YAML.parse(epicSource) as Workflow,diagnostic=YAML.parse(diagnosticSource) as Workflow
  const actionSource=await read(".github/actions/setup-bun/action.yml")
  const action=YAML.parse(actionSource) as {runs:{steps:Step[]}}
  const producer=step(epic.jobs.omni!.steps,"Seed Windows epic test dependencies")
  const unit=step(epic.jobs["unit-rest"]!.steps,"Setup Bun")
  const snapshot=diagnostic.jobs["windows-dependencies"]!,testJob=diagnostic.jobs.test!
  const snapshotProducer=step(snapshot.steps,"Seed exact diagnostic dependencies")
  const snapshotConsumer=step(testJob.steps,"Setup Bun")
  expect(producer.if).toBe("runner.os == 'Windows' && github.event_name == 'pull_request' && github.event.action == 'labeled' && github.event.label.name == 'epic'")
  expect(epic.jobs["unit-rest"]!.needs).toContain("omni")
  expect(epic.jobs["unit-rest"]!["timeout-minutes"]).toBe("${{ matrix.budget || 10 }}")
  expect(epic.env.WINDOWS_TEST_NODE).toBe(diagnostic.env.WINDOWS_TEST_NODE)
  expect(epic.env.WINDOWS_TEST_NODE).toMatch(/^24\.\d+\.\d+$/)
  for(const seed of [producer,snapshotProducer]){
    expect(seed.uses).toBe("./.github/actions/setup-bun")
    expect(seed.with?.["qualification-cache"]).toBe("seed")
    expect(seed.with?.["node-version"]).toBe("${{ env.WINDOWS_TEST_NODE }}")
  }
  expect(unit.with?.["qualification-cache"]).toBe("${{ runner.os == 'Windows' && github.event_name == 'pull_request' && github.event.action == 'labeled' && github.event.label.name == 'epic' && 'require' || 'none' }}")
  expect(snapshot.if).toBe("github.event_name == 'push' && startsWith(github.ref_name, 'ci-run-windows-seeded-')")
  expect(testJob.needs).toBe("windows-dependencies")
  expect(testJob.if).toContain("!cancelled()")
  expect(testJob.if).toContain("needs.windows-dependencies.result == 'success'")
  expect(testJob.if).toContain("needs.windows-dependencies.result == 'skipped'")
  expect(testJob["timeout-minutes"]).toBe(45)
  expect(snapshotConsumer.with?.["qualification-cache"]).toBe("${{ startsWith(github.ref_name, 'ci-run-windows-seeded-') && 'require' || 'none' }}")
  expect(snapshotConsumer.with?.["node-version"]).toBe("${{ startsWith(github.ref_name, 'ci-run-windows-seeded-') && env.WINDOWS_TEST_NODE || '24' }}")
  expect(epic.permissions).toEqual({contents:"read",checks:"write"})
  expect(diagnostic.permissions).toEqual({contents:"read"})
  expect(step(snapshot.steps,"Validate seeded Windows Bun request").run).toContain("validateRequest(")
  const identity=step(action.runs.steps,"Compute install identity")
  expect(identity.env?.EPIC_TESTS).toContain(".github/workflows/test.yml@{1}")
  expect(identity.env?.SNAPSHOT_TESTS).toContain(".github/workflows/test-ci.yml@{1}")
  expect(identity.run).toContain('$(git rev-parse HEAD)" != "$GITHUB_SHA"')
  expect(identity.run).toContain("qualificationCachePrefix")
  expect(identity.run).toContain("process.env.GITHUB_RUN_ATTEMPT")
  expect(step(action.runs.steps,"Restore node_modules").with?.["restore-keys"]).toBeUndefined()
  const guard=step(action.runs.steps,"Require exact current-run Windows dependency cache")
  expect(guard.if).toBe("steps.inputs.outputs.qualification-cache-required == 'true' && steps.modules-cache.outputs.cache-hit != 'true'")
  expect(guard.run).toContain("exit 1")
  expect(step(action.runs.steps,"Validate the lockfile on an installed-tree hit").run).toContain("bun install --frozen-lockfile --ignore-scripts")
  expect(step(action.runs.steps,"Require unchanged dependency manifests and locks").run).toContain("git diff --exit-code")
  expect(step(action.runs.steps,"Save node_modules").if).toContain("steps.inputs.outputs.qualification-cache-seed == 'true'")
  expect(epicSource).toContain("timeout-minutes: ${{ matrix.budget && 12 || 8 }}")
})
