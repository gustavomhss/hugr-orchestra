import { expect, test } from "bun:test"
import { randomBytes } from "node:crypto"
import { mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

const TEST_FILE = /\.(?:test|spec)\.(?:[cm]?[jt]sx?)$/
const SKIP_DIRS = new Set([".git", "dist", "node_modules", "coverage"])

const collect = async (directory: string, root: string, files: string[]) => {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) await collect(path.join(directory, entry.name), root, files)
      continue
    }
    if (!entry.isFile() || !TEST_FILE.test(entry.name) || entry.name.startsWith("diagnostic-core-")) continue
    files.push(`./${path.relative(root, path.join(directory, entry.name)).split(path.sep).join("/")}`)
  }
}

const tail = async (file: string, limit = 48 * 1024) => {
  const source = Bun.file(file)
  if (!(await source.exists())) return ""
  return source.slice(Math.max(0, source.size - limit)).text()
}

const failures = (xml: string) =>
  (xml.match(/<testcase\b[\s\S]*?<(?:failure|error)\b[\s\S]*?<\/(?:failure|error)>[\s\S]*?<\/testcase>/g) ?? [])
    .join("\n\n")
    .slice(-48 * 1024)

test(
  "diagnostic: sharded Core inventory locates deterministic failures",
  async () => {
    const root = path.resolve(import.meta.dir, "..")
    const work = await mkdtemp(path.join(tmpdir(), "orchestra-core-shards-"))
    const files: string[] = []
    await collect(root, root, files)
    files.sort()

    const shardCount = Math.min(6, Math.max(1, files.length))
    const shards = Array.from({ length: shardCount }, () => [] as string[])
    files.forEach((file, index) => shards[index % shardCount]!.push(file))

    try {
      const executions = shards.map(async (shard, index) => {
        const report = path.join(work, `shard-${index}.xml`)
        const stdout = path.join(work, `shard-${index}.out`)
        const stderr = path.join(work, `shard-${index}.err`)
        const child = Bun.spawn({
          cmd: [
            process.execPath,
            "test",
            ...shard,
            "--bail=1",
            "--reporter=junit",
            `--reporter-outfile=${report}`,
          ],
          cwd: root,
          env: {
            ...process.env,
            ORCHESTRA_CORE_DIAGNOSTIC_CHILD: `shard-${index}`,
            ORCHESTRA_OMNI_CONTROL_NONCE: randomBytes(16).toString("hex"),
          },
          stdout: Bun.file(stdout),
          stderr: Bun.file(stderr),
        })
        const status = await child.exited
        if (status === 0) return { index, status, detail: "" }
        const xml = (await Bun.file(report).exists()) ? await Bun.file(report).text() : ""
        const detail = failures(xml) || `${await tail(stderr)}\n${await tail(stdout)}`.trim()
        return { index, status, detail, files: shard }
      })

      const results = await Promise.all(executions)
      const broken = results.filter((result) => result.status !== 0)
      if (broken.length) {
        for (const result of broken) {
          console.error(
            `CORE_SHARD_DIAGNOSTIC_FAILURE shard=${result.index} status=${result.status}\n${result.detail || "no report produced"}`,
          )
        }
      }
      expect(broken).toEqual([])
    } finally {
      await rm(work, { recursive: true, force: true })
    }
  },
  44 * 60 * 1000,
)
