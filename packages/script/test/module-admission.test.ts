import { afterAll, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { packageLanes } from "../src/test-plan"

const repo = path.resolve(import.meta.dir, "../../..")
const roots: string[] = []
afterAll(() => roots.forEach((root) => rmSync(root, { recursive: true, force: true })))
const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n"
const read = (file: string) => readFileSync(path.join(repo, file), "utf8")
const turbo = path.join(path.dirname(Bun.resolveSync("turbo/package.json", repo)), "bin/turbo")
const env = { ...process.env, TURBO_TELEMETRY_DISABLED: "1", DO_NOT_TRACK: "1" }
const execute = (root: string, args: string[]) => Bun.spawnSync(args, { cwd: root, env, stdout: "pipe", stderr: "pipe" })
const put = (root: string, file: string, value: string) => {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
  writeFileSync(path.join(root, file), value)
}
const graph = (root: string, filters: string[] = []) => {
  const result = execute(root, [process.execPath, turbo, "run", "test", "--dry=json", "--no-daemon", ...filters])
  expect(result.stderr.toString()).not.toContain("error:")
  expect(result.exitCode).toBe(0)
  return JSON.parse(result.stdout.toString()) as { tasks: { taskId: string; command: string; hash: string }[] }
}

function fixture(native = false) {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "module-admission-")))
  roots.push(root)
  const members = ["good", "subject"].map((alias) => ({ alias, name: `@fixture/${alias}`, path: `packages/${alias}`, kind: "bun", scope: "." }))
  if (native) members.push({ alias: "native", name: "fixture-native", path: "native/omni/bindings/node", kind: "bun", scope: "." })
  const packages = Object.fromEntries(members.map((member) => [member.alias, {
    layer: "foundation", status: "canonical", owner: "fixture", summary: "Admission fixture", exportsPolicy: "none",
    ...(member.alias === "good" ? { domains: { fixture: { kind: "platform", patterns: ["src/entry.ts"] } } } : {}),
    ...(member.alias === "native" ? { testRunner: JSON.parse(read("script/module-architecture.json")).packages["omni/bindings/node"].testRunner } : {}),
  }]))
  put(root, "package.json", json({ name: "admission-fixture", private: true, packageManager: JSON.parse(read("package.json")).packageManager, workspaces: members.map((member) => member.path) }))
  put(root, ".gitignore", "node_modules/\n.turbo/\n")
  put(root, "bun.lock", json({ lockfileVersion: 1, configVersion: 1, workspaces: { "": { name: "admission-fixture" }, ...Object.fromEntries(members.map((member) => [member.path, { name: member.name }])) }, packages: {} }))
  put(root, "turbo.json", json({ tasks: { "@fixture/good#test": { outputs: [] }, "@fixture/subject#test": { outputs: [] } } }))
  put(root, "script/module-registry.json", json({ format: 1, modules: members }))
  put(root, "script/module-architecture.json", json({ format: 1, layers: { foundation: [] }, packages, legacy: [], productEdges: [], relayContainment: { package: "good", specifier: "@fixture/subject", domains: ["fixture"] }, logicalModules: [], assetModules: [], scaffoldReadmes: [] }))
  put(root, "packages/good/src/entry.ts", "export const entry = 1\n")
  put(root, "script/boundary-ledger.json", json({ entries: [] }))
  for (const member of members) {
    put(root, `${member.path}/package.json`, json({ name: member.name, ...(member.alias === "native" ? {} : { scripts: { test: "bun test --timeout 5000" } }) }))
    put(root, `${member.path}/test/admitted.test.ts`, 'import { expect, test } from "bun:test"\ntest("admitted neighbor executes", () => expect(1).toBe(1))\n')
  }
  for (const name of ["check-module-boundaries.ts", "check-module-admission.ts", "check-module-dependencies.ts", "module-architecture.ts"]) {
    for (const file of [`script/${name}`, `packages/script/src/${name}`]) put(root, file, read(file))
  }
  if (native) for (const file of [".github/workflows/omni.yml", "native/omni/scripts/ci.mjs"]) put(root, file, read(file))
  mkdirSync(path.join(root, "node_modules"))
  symlinkSync(path.dirname(Bun.resolveSync("typescript/package.json", repo)), path.join(root, "node_modules/typescript"), "junction")
  put(root, "script/fixture-check.ts", [
    'import { writeFileSync } from "node:fs"',
    'import path from "node:path"',
    'import { run } from "./check-module-boundaries"',
    'import { loadWorkspace, renderReadmeBlock } from "./module-architecture"',
    'const root = path.resolve(import.meta.dir, "..")',
    'const workspace = loadWorkspace(root)',
    'for (const member of workspace.members) writeFileSync(path.join(root, member.path, "README.md"), renderReadmeBlock(workspace, member.alias))',
    'const result = run({ root, args: [], minFiles: 1, minEdges: 0 })',
    'console.log(JSON.stringify(result))',
    'process.exit(result.code)',
  ].join("\n"))
  expect(execute(root, ["git", "init", "-q"]).exitCode).toBe(0)
  return root
}

function admission(root: string) {
  const result = execute(root, [process.execPath, "--no-install", "script/fixture-check.ts"])
  expect(result.stderr.toString()).toBe("")
  const report = JSON.parse(result.stdout.toString()) as { code: number; report: { new: { rule: string; file: string; specifier: string }[] } }
  expect(result.exitCode).toBe(report.code)
  return report
}

function accepted(root: string) {
  const report = admission(root)
  expect(report.code, JSON.stringify(report, null, 2)).toBe(0)
  expect(report.report.new).toEqual([])
}

test("the actual Linux libs Turbo graph admits Rag Studio and the five retained module commands", () => {
  const lane = packageLanes("linux", "ubuntu-24.04").find((lane) => lane.part === "packages-libs")!
  expect("filters" in lane).toBe(true)
  const filters = (lane as { filters: string }).filters.split(" ")
  const tasks = graph(repo, filters).tasks
  const rag = tasks.find((task) => task.taskId === "@orchestra/rag-studio#test")
  expect(rag?.command).toBe(JSON.parse(read("modules/rag-studio/package.json")).scripts.test)
  expect(rag?.command).not.toBe("<NONEXISTENT>")
  expect(rag?.command).toBe("bun test --timeout 30000")
  console.log(`MODULE_ADMISSION_RECEIPT ${JSON.stringify({ filters, task: rag })}`)
  const members = JSON.parse(read("script/module-registry.json")).modules as { alias: string; name: string; path: string }[]
  for (const alias of ["app-dock", "capability-assets", "continuity", "janitor", "omni/campaign"]) {
    const member = members.find((entry) => entry.alias === alias)
    expect(member, alias).toBeDefined()
    const command = JSON.parse(read(`${member!.path}/package.json`)).scripts.test
    expect(command).toEqual(expect.any(String))
    expect(command.trim()).not.toBe("")
    const task = tasks.find((entry) => entry.taskId === `${member!.name}#test`)
    expect(task?.command, alias).toBe(command)
    expect(task?.command).not.toBe("<NONEXISTENT>")
    console.log(`MODULE_ADMISSION_RECEIPT ${JSON.stringify({ filters, alias, path: member!.path, task })}`)
  }
}, 30_000)

test("a green neighbor cannot admit a package whose own command or task is missing", () => {
  const root = fixture()
  accepted(root)
  expect(graph(root).tasks.filter((task) => task.command !== "<NONEXISTENT>").map((task) => task.taskId).sort()).toEqual(["@fixture/good#test", "@fixture/subject#test"])
  const good = execute(root, [process.execPath, turbo, "run", "test", "--filter=@fixture/good", "--cache=local:rw", "--no-daemon"])
  expect(good.exitCode).toBe(0)
  expect(good.stdout.toString() + good.stderr.toString()).toContain("1 pass")
  put(root, "packages/subject/package.json", json({ name: "@fixture/subject", scripts: {} }))
  expect(admission(root).report.new).toEqual([expect.objectContaining({ rule: "R16", file: "packages/subject/package.json", specifier: "scripts.test" })])
  put(root, "packages/subject/package.json", json({ name: "@fixture/subject", scripts: { test: "bun test --timeout 5000" } }))
  put(root, "turbo.json", json({ tasks: { "@fixture/good#test": { outputs: [] } } }))
  expect(admission(root).report.new).toEqual([expect.objectContaining({ rule: "R16", file: "packages/subject/package.json", specifier: "turbo:test" })])
}, 30_000)

test("blank commands and malformed effective tasks fail; a real generic task is admitted", () => {
  const root = fixture()
  for (const command of ["", " \n", 7]) {
    put(root, "packages/subject/package.json", json({ name: "@fixture/subject", scripts: { test: command } }))
    expect(admission(root).report.new.some((item) => item.specifier === "scripts.test")).toBe(true)
  }
  put(root, "packages/subject/package.json", json({ name: "@fixture/subject", scripts: { test: "bun test" } }))
  put(root, "turbo.json", json({ tasks: { test: {} } }))
  accepted(root)
  put(root, "turbo.json", json({ tasks: { test: [] } }))
  expect(admission(root).report.new.filter((item) => item.specifier === "turbo:test")).toHaveLength(2)
  put(root, "turbo.json", json({ tasks: { test: {}, "@fixture/subject#test": null } }))
  expect(admission(root).report.new).toEqual([expect.objectContaining({ rule: "R16", specifier: "turbo:test" })])
}, 30_000)

test("Omni admission follows the real workflow command and rejects broken connections", () => {
  const root = fixture(true)
  const original = read(".github/workflows/omni.yml")
  expect(original).toContain("run: node scripts/ci.mjs")
  accepted(root)
  for (const workflow of [
    original.replace("run: node scripts/ci.mjs", 'run: "# node scripts/ci.mjs"'),
    original.replace("run: node scripts/ci.mjs", "run: echo admitted"),
    original.replace("run: node scripts/ci.mjs", "run: node scripts/missing.mjs"),
    original.replace("working-directory: native/omni", "working-directory: native"),
    original.replace(/(  gate:\r?\n    if:) [^\r\n]+/, "$1 ${{ false }}"),
    original.replace("      - name: Gate\n        run:", "      - name: Gate\n        if: ${{ false }}\n        run:"),
  ]) {
    expect(workflow).not.toBe(original)
    put(root, ".github/workflows/omni.yml", workflow)
    expect(admission(root).report.new).toEqual([expect.objectContaining({ rule: "R16", specifier: "testRunner" })])
  }
  put(root, ".github/workflows/omni.yml", original)
  const architecture = JSON.parse(readFileSync(path.join(root, "script/module-architecture.json"), "utf8"))
  architecture.packages.native.testRunner.job = "missing"
  put(root, "script/module-architecture.json", json(architecture))
  expect(admission(root).report.new).toEqual([expect.objectContaining({ rule: "R16", specifier: "testRunner" })])
  architecture.packages.native.testRunner.job = "gate"
  architecture.packages.native.testRunner.entry = "../outside.mjs"
  put(root, "script/module-architecture.json", json(architecture))
  expect(admission(root).report.new).toEqual([expect.objectContaining({ rule: "R16", specifier: "testRunner" })])
  architecture.packages.native.testRunner.entry = "native/omni/scripts/ci.mjs"
  put(root, "script/module-architecture.json", json(architecture))
  rmSync(path.join(root, "native/omni/scripts/ci.mjs"))
  expect(admission(root).report.new).toEqual([expect.objectContaining({ rule: "R16", specifier: "testRunner" })])
  delete architecture.packages.native.testRunner
  put(root, "script/module-architecture.json", json(architecture))
  expect(admission(root).report.new.map((item) => item.specifier).sort()).toEqual(["scripts.test", "turbo:test"])
  console.log("MODULE_NATIVE_ADMISSION_RECEIPT workflow=.github/workflows/omni.yml job=gate entry=native/omni/scripts/ci.mjs controls=10")
}, 30_000)
