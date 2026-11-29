import { expect } from "bun:test"
import { createHash } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { Effect } from "effect"
import { LayerNode } from "../../src/effect/layer-node"
import { AppProcess } from "../../src/process"
import { ResearchProcess } from "../../src/research-toolkit/process"
import { ToolSafetySandbox } from "../../src/tool-safety-sandbox"
import { expectSpawn } from "../fixture/omni-expect"
import { tmpdir } from "../fixture/tmpdir"
import { testEffect } from "../lib/effect"

// https://github.com/oss-review-toolkit/ort/releases/tag/99.3.0 (GitHub's release asset digest).
// https://github.com/oss-review-toolkit/ort/blob/99.3.0/LICENSE (Apache-2.0).
// https://github.com/oss-review-toolkit/ort/blob/99.3.0/README.md (Java 25 minimum).
// Input layout and rule API follow the tagged upstream EvaluateCommandTest fixtures.
const URL = "https://github.com/oss-review-toolkit/ort/releases/download/99.3.0/ort-99.3.0.tgz"
const SHA256 = "67988f49cb918e6d8b7265472b77b9e713e7c1f52853d45da099fabd810097e1"
const SIZE = 249693375
const qualify = testEffect(LayerNode.compile(LayerNode.group([AppProcess.node]))).live.skipIf(
  process.env.ORCHESTRA_TEST_C03_ORT !== "true",
)
const fixture = (name: string) => path.join(import.meta.dir, `lucy-c03-ort-${name}`)
const hash = (value: Uint8Array) => createHash("sha256").update(value).digest("hex")

// Preparation is networked and occurs before the evaluator; the evaluator itself is confined offline.
async function prepare(root: string) {
  const response = await fetch(URL, { signal: AbortSignal.timeout(180_000) })
  if (!response.ok) throw new Error(`ort-acquisition-http-${response.status}`)
  if (Number(response.headers.get("content-length")) !== SIZE) throw new Error("ort-acquisition-size")
  if (!response.body) throw new Error("ort-acquisition-body")
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  const digest = createHash("sha256")
  let size = 0
  while (true) {
    const part = await reader.read()
    if (part.done) break
    size += part.value.byteLength
    if (size > SIZE) {
      await reader.cancel()
      throw new Error("ort-acquisition-size")
    }
    chunks.push(part.value)
    digest.update(part.value)
  }
  if (size !== SIZE || digest.digest("hex") !== SHA256) throw new Error("ort-acquisition-integrity")
  const bytes = Buffer.concat(chunks, size)
  const files = await new Bun.Archive(bytes).files()
  const jars = [...files].filter(([name]) => /^ort-99\.3\.0\/lib\/[^/\\]+\.jar$/.test(name))
  if (!jars.length || jars.length > 1000) throw new Error("ort-acquisition-jar-layout")
  const directory = path.join(root, "lib")
  await mkdir(directory)
  const seen = new Set<string>()
  let extracted = 0
  for (const [name, file] of jars) {
    const base = path.posix.basename(name)
    if (seen.has(base) || file.size > 128 * 1024 * 1024) throw new Error("ort-acquisition-jar-invalid")
    extracted += file.size
    if (extracted > 1024 * 1024 * 1024) throw new Error("ort-acquisition-extracted-size")
    seen.add(base)
    await writeFile(path.join(directory, base), new Uint8Array(await file.arrayBuffer()), { flag: "wx" })
  }
  return directory
}

qualify("ORT 99.3.0 evaluates trusted offline fixtures or names an unsupported platform", () =>
  Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const javaHome = process.env.JAVA_HOME
    expect(javaHome, "conformance-missing: Java 25 JAVA_HOME").toBeTruthy()
    if (!javaHome) return
    const temp = yield* Effect.acquireRelease(Effect.promise(() => tmpdir()), (value) => Effect.promise(() => value[Symbol.asyncDispose]()))
    const java = path.join(javaHome, "bin", process.platform === "win32" ? "java.exe" : "java")
    const env = { PATH: process.env.PATH ?? "", JAVA_HOME: javaHome, HOME: temp.path, USERPROFILE: temp.path,
      ORT_CONFIG_DIR: temp.path, LANG: "C.UTF-8" }
    const version = yield* ResearchProcess.run({ command: java, args: ["-version"], cwd: temp.path, env, timeoutMs: 30_000, maxBytes: 16_384 })
    const versionText = version.stderr.data.toString("utf8") + version.stdout.data.toString("utf8")
    expect(version.exitCode).toBe(0)
    expect(versionText).toMatch(/version "25\.0\.5\.1(?:[+\"])/)
    console.log(`lucy-c03-ort java=${versionText.split(/\r?\n/)[0]} platform=${process.platform}-${process.arch}`)
    if (process.platform === "win32") {
      const denied = yield* Effect.scoped(ToolSafetySandbox.confine({ command: java, args: [], cwd: temp.path, env, acquire: false }).pipe(Effect.flip))
      expect(denied.reason).toBe("sandbox-platform-unsupported: win32")
      return
    }
    const { jail } = yield* Effect.promise(() => import("../lib/sandbox-host"))
    expect(jail, "conformance-missing: offline sandbox").toBeTruthy()
    const directory = yield* Effect.promise(() => prepare(temp.path))
    const malformed = path.join(temp.path, "malformed.yml")
    yield* Effect.promise(() => writeFile(malformed, "repository: [\n"))
    const run = (input: string) => Effect.scoped(Effect.gen(function* () {
      const launch = yield* ToolSafetySandbox.confine({ command: java,
        // Runtime flags of the tagged ORT distribution, without evaluating its shell launcher.
        args: ["-Xmx1024m", "--add-opens=java.base/java.io=ALL-UNNAMED", "--add-opens=java.base/sun.nio.ch=ALL-UNNAMED",
          "-XX:-UseBASE64Intrinsics", "-cp", path.join(directory, "*"), "org.ossreviewtoolkit.cli.OrtMainKt", "evaluate",
          "--ort-file", input, "--rules-file", fixture("rules.kts")], cwd: temp.path, env, write: [], acquire: false })
      const scratch = launch.env.TMPDIR
      if (!scratch) throw new Error("ORT sandbox scratch unavailable")
      const childEnv = Object.fromEntries(Object.entries(launch.env).filter((entry): entry is [string, string] => entry[1] !== undefined))
      // Both JVM system properties and ORT's own runtime data stay in the sandbox's disposable writable directory.
      return yield* ResearchProcess.run({ command: launch.command, args: launch.args, cwd: temp.path,
        env: { ...childEnv, ORT_DATA_DIR: scratch, JDK_JAVA_OPTIONS: `"-Djava.io.tmpdir=${scratch}" "-Duser.home=${scratch}"` },
        timeoutMs: 180_000, maxBytes: 1024 * 1024, maxRssBytes: 2 * 1024 * 1024 * 1024 })
    }))
    const clean = yield* run(fixture("input.yml"))
    const violation = yield* run(fixture("violation.yml"))
    const invalid = yield* run(malformed)
    for (const [name, outcome] of [["clean", clean], ["violation", violation], ["malformed", invalid]] as const) {
      expect(outcome.failure, `${name} process failure`).toBeUndefined()
      expect(outcome.timedOut || outcome.overflow || outcome.memoryExceeded, `${name} incomplete`).toBe(false)
      console.log(`lucy-c03-ort ${name} exit=${outcome.exitCode} stdout-sha256=${hash(outcome.stdout.data)} stderr-sha256=${hash(outcome.stderr.data)}`)
    }
    expect(clean.exitCode, `ORT clean fixture: ${clean.stdout.data.toString("utf8").slice(-2000)}\n${clean.stderr.data.toString("utf8").slice(-3000)}`).toBe(0)
    expect(clean.stdout.data.toString("utf8")).toContain("No rule violations have been found")
    expect(violation.exitCode, `ORT seeded violation: ${violation.stdout.data.toString("utf8").slice(-2000)}\n${violation.stderr.data.toString("utf8").slice(-3000)}`).toBe(2)
    expect(violation.stdout.data.toString("utf8")).toContain("REVIEW_REQUIRED")
    expect(invalid.exitCode).not.toBe(0)
    expect(invalid.stdout.data.toString("utf8")).not.toContain("REVIEW_REQUIRED")
  }), 900_000)
