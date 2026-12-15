import { YAML } from "bun"
import { expect, test } from "bun:test"

test("cold release jobs share frozen Windows dependencies while still executing every test", async () => {
  const source = await Bun.file(new URL("../../../.github/workflows/test.yml", import.meta.url)).text()
  const workflow = YAML.parse(source)
  const producer = workflow.jobs.omni.steps.find((step: { name: string }) => step.name === "Seed Windows release test dependencies")
  const units = workflow.jobs["unit-rest"]
  const setup = units.steps.find((step: { name: string }) => step.name === "Setup Bun")
  expect(producer.if).toBe("runner.os == 'Windows' && github.event_name == 'workflow_dispatch' && startsWith(github.ref, 'refs/heads/release-') && inputs.packages == ''")
  expect(units.needs).toContain("omni")
  expect(producer.uses).toBe("./.github/actions/setup-bun")
  expect(setup.uses).toBe(producer.uses)
  expect(producer.with["seed-release-tests"]).toBe("true")
  expect(workflow.env.WINDOWS_TEST_NODE).toMatch(/^24\.\d+\.\d+$/)
  expect(producer.with["node-version"]).toBe("${{ env.WINDOWS_TEST_NODE }}")
  expect(setup.with["node-version"]).toBe("${{ runner.os == 'Windows' && startsWith(github.ref, 'refs/heads/release-') && env.WINDOWS_TEST_NODE || '24' }}")
  expect(units["timeout-minutes"]).toBe("${{ matrix.budget || 10 }}")
  expect(source).toContain("if: matrix.turbo && !inputs.cold")
  expect(source).toContain("COLD: ${{ inputs.cold }}")
  expect(source).toContain("if: ${{ !inputs.cold }}")
})
