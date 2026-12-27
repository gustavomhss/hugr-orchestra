import { YAML } from "bun"
import { expect, test } from "bun:test"

type Step = { name: string; if?: string; uses?: string; with?: Record<string, string> }
type Workflow = {
  env: { WINDOWS_TEST_NODE: string }
  jobs: {
    omni: { steps: Step[] }
    "unit-rest": { steps: Step[]; needs: string[]; "timeout-minutes": string }
  }
}

test("cold release jobs share frozen Windows dependencies while still executing every test", async () => {
  const source = await Bun.file(new URL("../../../.github/workflows/test.yml", import.meta.url)).text()
  const workflow = YAML.parse(source) as Workflow
  const producer = workflow.jobs.omni.steps.find((step) => step.name === "Seed Windows release test dependencies")
  const units = workflow.jobs["unit-rest"]
  const setup = units.steps.find((step) => step.name === "Setup Bun")
  if (!producer?.with || !setup?.with) throw new Error("Missing Windows release dependency setup")
  expect(producer.if).toBe("runner.os == 'Windows' && github.event_name == 'workflow_dispatch' && startsWith(github.ref, 'refs/heads/release-') && inputs.packages == ''")
  expect(units.needs).toContain("omni")
  expect(producer.uses).toBe("./.github/actions/setup-bun")
  expect(setup.uses).toBe(producer.uses)
  expect(producer.with["seed-release-tests"]).toBe("true")
  expect(workflow.env.WINDOWS_TEST_NODE).toMatch(/^24\.\d+\.\d+$/)
  expect(producer.with["node-version"]).toBe("${{ env.WINDOWS_TEST_NODE }}")
  expect(setup.with["node-version"]).toBe("${{ runner.os == 'Windows' && (startsWith(github.ref, 'refs/heads/release-') || (github.event_name == 'pull_request' && github.event.action == 'labeled' && github.event.label.name == 'epic')) && env.WINDOWS_TEST_NODE || '24' }}")
  expect(units["timeout-minutes"]).toBe("${{ matrix.budget || 10 }}")
  expect(source).toContain("if: matrix.turbo && !inputs.cold")
  expect(source).toContain("COLD: ${{ inputs.cold }}")
  expect(source).toContain("if: ${{ !inputs.cold }}")
})
