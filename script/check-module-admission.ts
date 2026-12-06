// A package containing automatic tests needs its own command and Turbo task, or a verified connection to its
// independent runner. This proves admission, not discovery of every file by a native/manual runner.
import { YAML } from "bun"
import { readFileSync } from "node:fs"
import path from "node:path"
import ts from "typescript"
import type { Member, Workspace } from "./module-architecture"

type Finding = { rule: string; file: string; specifier: string; message: string }
const automatic = /\.(test|spec)\.[cm]?[jt]sx?$/
const object = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined
const safe = (file: string) => file.length > 0 && !/[\\\x00-\x1f]/.test(file) && !path.posix.isAbsolute(file) &&
  file !== ".." && !file.startsWith("../") && path.posix.normalize(file) === file
const disabled = (condition: unknown) => condition === false ||
  (typeof condition === "string" && /^(?:false|\$\{\{\s*false\s*\}\})$/i.test(condition.trim()))

export function testAdmission(workspace: Workspace, inScope: (file: string) => boolean): Finding[] {
  const tests = workspace.files.filter((file) => automatic.test(file) && !/(^|\/)node_modules\//.test(file))
  const members = workspace.members.filter((member) => tests.some((file) =>
    workspace.memberOf(file) === member && !file.startsWith(`${member.path}/dist/`) && (inScope(file) || inScope(`${member.path}/package.json`)),
  ))
  const regular = members.filter((member) => member.spec.testRunner === undefined)
  let tasks: Record<string, unknown> | undefined
  let configError = "Turbo tasks are missing"
  if (regular.length > 0) {
    try {
      const parsed = ts.parseConfigFileTextToJson("turbo.json", readFileSync(path.join(workspace.root, "turbo.json"), "utf8"))
      if (parsed.error) configError = ts.flattenDiagnosticMessageText(parsed.error.messageText, " ")
      else tasks = object(object(parsed.config)?.tasks)
    } catch (error) { configError = String(error) }
  }
  return members.flatMap((member) => {
    const at = (specifier: string, message: string): Finding => ({ rule: "R16", file: `${member.path}/package.json`, specifier, message })
    if (member.spec.testRunner !== undefined) {
      const error = runnerError(workspace, member)
      return error ? [at("testRunner", error)] : []
    }
    const command = member.manifest.scripts?.test
    const key = `${member.name}#test`
    const task = tasks && Object.hasOwn(tasks, key) ? tasks[key] : tasks?.test
    return [
      ...(typeof command !== "string" || command.trim().length === 0 ? [at("scripts.test", `${member.alias} owns automatic tests but has no test command`)] : []),
      ...(!object(task) ? [at("turbo:test", tasks ? `${member.name}#test has no effective Turbo task` : configError)] : []),
    ]
  })
}

function runnerError(workspace: Workspace, member: Member): string | undefined {
  const runner = member.spec.testRunner!
  if (!safe(runner.workflow) || !safe(runner.entry) || !/^[\w-]+$/.test(runner.job)) return "testRunner has unsafe paths or job identity"
  if (!workspace.files.includes(runner.workflow) || !workspace.files.includes(runner.entry)) return "testRunner workflow or entry is not in the repository inventory"
  try {
    const workflow = object(YAML.parse(readFileSync(path.join(workspace.root, runner.workflow), "utf8")))
    const job = object(object(workflow?.jobs)?.[runner.job])
    if (!job || !Array.isArray(job.steps) || disabled(job.if)) return `testRunner job ${runner.job} has no executable steps`
    const defaults = (value: Record<string, unknown> | undefined) => object(object(value?.defaults)?.run)?.["working-directory"]
    const connected = job.steps.some((value: unknown) => {
      const step = object(value)
      if (!step || typeof step.run !== "string" || disabled(step.if)) return false
      const cwd = step["working-directory"] ?? defaults(job) ?? defaults(workflow) ?? "."
      if (typeof cwd !== "string" || !safe(cwd)) return false
      const command = step.run.trim()
      if (!/^node [\w./-]+$/.test(command)) return false
      return path.posix.normalize(path.posix.join(cwd, command.slice(5))) === runner.entry
    })
    return connected ? undefined : `testRunner job ${runner.job} does not execute node for ${runner.entry} from its declared working directory`
  } catch (error) { return `testRunner cannot read its workflow: ${String(error)}` }
}
