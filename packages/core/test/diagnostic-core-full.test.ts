import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

const tail = async (file: string, limit = 64 * 1024) => {
  const source = Bun.file(file)
  if (!(await source.exists())) return ""
  const start = Math.max(0, source.size - limit)
  return source.slice(start).text()
}

const failureCases = (xml: string) => {
  const cases = xml.match(/<testcase\b[\s\S]*?<(?:failure|error)\b[\s\S]*?<\/(?:failure|error)>[\s\S]*?<\/testcase>/g) ?? []
  return cases.join("\n\n").slice(-64 * 1024)
}

test(
  "diagnostic: full Core suite emits only its first causal failure",
  async () => {
    const root = path.resolve(import.meta.dir, "..")
    const work = await mkdtemp(path.join(tmpdir(), "orchestra-core-diagnostic-"))
    const report = path.join(work, "junit.xml")
    const stdout = path.join(work, "stdout.log")
    const stderr = path.join(work, "stderr.log")

    try {
      const child = Bun.spawn({
        cmd: [
          process.execPath,
          "test",
          ".",
          "--bail=1",
          "--path-ignore-patterns=diagnostic-core-full.test.ts",
          "--reporter=junit",
          `--reporter-outfile=${report}`,
        ],
        cwd: root,
        env: { ...process.env, ORCHESTRA_CORE_DIAGNOSTIC_CHILD: "1" },
        stdout: Bun.file(stdout),
        stderr: Bun.file(stderr),
      })
      const status = await child.exited

      if (status !== 0) {
        const xml = (await Bun.file(report).exists()) ? await Bun.file(report).text() : ""
        const causal = failureCases(xml)
        const fallback = `${await tail(stderr)}\n${await tail(stdout)}`.trim()
        console.error(`CORE_DIAGNOSTIC_FAILURE status=${status}\n${causal || fallback || "no report produced"}`)
      }

      expect(status).toBe(0)
    } finally {
      await rm(work, { recursive: true, force: true })
    }
  },
  89 * 60 * 1000,
)
