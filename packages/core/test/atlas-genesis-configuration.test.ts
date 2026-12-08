import { expect, test } from "bun:test"
import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { Effect } from "effect"
import { resolveAtlasGenesisConfiguration } from "../src/atlas-genesis"
import { tmpdir } from "./fixture/tmpdir"

const digest = (digit: string) => digit.repeat(64)

function configuration(root: string, project: string, digit: string) {
  return {
    project,
    generation: digest(digit),
    carrier: path.join(root, `carrier-${digit}`),
    executable: path.join(root, "orchestra-genesis"),
    request: path.join(root, `request-${digit}.json`),
  }
}

async function save(root: string, value: unknown) {
  const file = path.join(root, "genesis-config.json")
  await writeFile(file, JSON.stringify(value))
  return file
}

test("legacy Genesis configuration still selects its exact project", async () => {
  await using directory = await tmpdir()
  const project = path.join(directory.path, "project")
  await mkdir(project)
  const expected = configuration(directory.path, project, "1")
  const file = await save(directory.path, expected)

  expect(await Effect.runPromise(resolveAtlasGenesisConfiguration(project, file))).toEqual(expected)
})

test("Genesis registry selects only the requested real project", async () => {
  await using directory = await tmpdir()
  const first = path.join(directory.path, "first")
  const second = path.join(directory.path, "second")
  const unrelated = path.join(directory.path, "unrelated")
  await Promise.all([mkdir(first), mkdir(second), mkdir(unrelated)])
  const firstConfiguration = configuration(directory.path, first, "1")
  const secondConfiguration = configuration(directory.path, second, "2")
  const file = await save(directory.path, {
    schema: "orchestra-atlas-genesis-registry/v1",
    projects: [firstConfiguration, secondConfiguration],
  })

  expect(await Effect.runPromise(resolveAtlasGenesisConfiguration(second, file))).toEqual(secondConfiguration)
  expect(await Effect.runPromise(resolveAtlasGenesisConfiguration(unrelated, file))).toBeUndefined()
})

test("Genesis registry refuses duplicate project selection", async () => {
  await using directory = await tmpdir()
  const project = path.join(directory.path, "project")
  await mkdir(project)
  const file = await save(directory.path, {
    schema: "orchestra-atlas-genesis-registry/v1",
    projects: [
      configuration(directory.path, project, "1"),
      configuration(directory.path, project, "2"),
    ],
  })

  await expect(Effect.runPromise(resolveAtlasGenesisConfiguration(project, file))).rejects.toMatchObject({
    message: "Genesis reader configuration selects the project more than once",
  })
})

test("Genesis registry rejects malformed project entries", async () => {
  await using directory = await tmpdir()
  const project = path.join(directory.path, "project")
  await mkdir(project)
  const invalid = configuration(directory.path, project, "1")
  const file = await save(directory.path, {
    schema: "orchestra-atlas-genesis-registry/v1",
    projects: [{ ...invalid, request: "relative-request.json" }],
  })

  await expect(Effect.runPromise(resolveAtlasGenesisConfiguration(project, file))).rejects.toMatchObject({
    message: "Invalid Genesis reader configuration",
  })
})
