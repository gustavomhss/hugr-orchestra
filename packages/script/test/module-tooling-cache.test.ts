import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import ts from "typescript"

const repo = path.resolve(import.meta.dir, "../../..")
const read = (root: string, file: string) => readFileSync(path.join(root, file), "utf8")
const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n"
const hash = (text: string) => createHash("sha256").update(text).digest("hex")
const put = (root: string, file: string, text: string) => {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
  writeFileSync(path.join(root, file), text)
}

test("a producer-only move-relink change misses Turbo's warm cache and executes the real failing regression", () => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "module-tooling-cache-")))
  try {
    const config = ts.parseConfigFileTextToJson("turbo.json", read(repo, "turbo.json"))
    expect(config.error).toBeUndefined()
    const tasks = config.config.tasks
    const manifest = JSON.parse(read(repo, "packages/script/package.json"))
    const files = ["script/move-relink.ts", "script/module-architecture.ts", "packages/script/src/module-architecture.ts", "packages/script/test/move-relink.test.ts"]
    for (const file of files) put(root, file, read(repo, file))
    put(root, "package.json", json({ name: "cache-proof", private: true, packageManager: JSON.parse(read(repo, "package.json")).packageManager, workspaces: ["packages/script"] }))
    put(root, "packages/script/package.json", json({ name: manifest.name, scripts: { test: manifest.scripts.test } }))
    put(root, "bun.lock", json({ lockfileVersion: 1, configVersion: 1, workspaces: { "": { name: "cache-proof" }, "packages/script": { name: manifest.name } }, packages: {} }))
    put(root, "turbo.json", json({ tasks: { transit: tasks.transit, build: tasks.build, "@orchestra/script#test": tasks["@orchestra/script#test"] } }))
    put(root, ".gitignore", "node_modules/\n.turbo/\n")
    mkdirSync(path.join(root, "node_modules"))
    symlinkSync(path.dirname(Bun.resolveSync("typescript/package.json", repo)), path.join(root, "node_modules/typescript"), "junction")
    const env = { ...process.env, TURBO_TELEMETRY_DISABLED: "1", DO_NOT_TRACK: "1" }
    const execute = (args: string[]) => Bun.spawnSync(args, { cwd: root, env, stdout: "pipe", stderr: "pipe" })
    for (const args of [["init", "-q"], ["add", "-A"], ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "cache proof"]]) expect(execute(["git", ...args]).exitCode).toBe(0)
    const turbo = path.join(path.dirname(Bun.resolveSync("turbo/package.json", repo)), "bin/turbo")
    const command = [process.execPath, turbo, "run", "test", "--filter=@orchestra/script", "--cache=local:rw", "--no-daemon"]
    const task = () => {
      const result = execute([...command, "--dry=json"])
      expect(result.exitCode).toBe(0)
      return (JSON.parse(result.stdout.toString()).tasks as { taskId: string; hash: string; command: string }[]).find((entry) => entry.taskId === "@orchestra/script#test")!
    }
    const pinned = ["script/module-architecture.ts", "packages/script/src/module-architecture.ts", "packages/script/test/move-relink.test.ts", "turbo.json", "package.json", "packages/script/package.json", "bun.lock"]
    const before = Object.fromEntries(pinned.map((file) => [file, hash(read(root, file))]))
    const firstTask = task()
    expect(firstTask.command).toBe(manifest.scripts.test)
    const first = execute(command)
    const firstLog = first.stdout.toString() + first.stderr.toString()
    expect(first.exitCode, firstLog).toBe(0)
    expect(firstLog).toContain("cache miss, executing")
    expect(firstLog).toContain("5 pass")
    const secondTask = task()
    const second = execute(command)
    const secondLog = second.stdout.toString() + second.stderr.toString()
    expect(second.exitCode).toBe(0)
    expect(secondTask.hash).toBe(firstTask.hash)
    expect(secondLog).toContain("cache hit, replaying logs")
    const producer = read(root, "script/move-relink.ts")
    const refusal = 'if (apply && pending.length > 0) throw new Error(`MOVE_NOT_APPLIED:${pending.map((move) => move.from).join(",")}`)'
    expect(producer.split(refusal)).toHaveLength(2)
    put(root, "script/move-relink.ts", producer.replace(refusal, "// Fixture mutation: the unfinished-move refusal is missing."))
    const thirdTask = task()
    expect(thirdTask.hash).not.toBe(firstTask.hash)
    const third = execute(command)
    const thirdLog = third.stdout.toString() + third.stderr.toString()
    expect(third.exitCode).not.toBe(0)
    expect(thirdLog).toContain("cache miss, executing")
    expect(thirdLog).toContain("(fail) move-relink > malformed maps and unfinished moves are named failures")
    expect(Object.fromEntries(pinned.map((file) => [file, hash(read(root, file))]))).toEqual(before)
    expect(execute(["git", "diff", "--name-only"]).stdout.toString().trim()).toBe("script/move-relink.ts")
    console.log(`MODULE_CACHE_RECEIPT ${JSON.stringify({ producer: "script/move-relink.ts", tasks: [firstTask, secondTask, thirdTask], cache: ["MISS", "HIT", "MISS"], exits: [first.exitCode, second.exitCode, third.exitCode], preserved: before })}`)
  } finally { rmSync(root, { recursive: true, force: true }) }
}, 120_000)
