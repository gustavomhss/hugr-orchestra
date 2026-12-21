import assert from "node:assert/strict"
import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileReceipt, writeJSON } from "./package.manifest"

export type Installation = {
  kind: string
  root: string | null
  executable: string
  packagePath: string
  details: Record<string, unknown>
}

export async function recordedCommand(evidence: string, name: string, argv: string[], options: { cwd?: string; required?: boolean } = {}) {
  assert.match(name, /^[a-z0-9-]+$/)
  const directory = path.join(evidence, "installation-commands")
  await mkdir(directory, { recursive: true })
  const child = Bun.spawn(argv, { cwd: options.cwd, stdout: "pipe", stderr: "pipe" })
  const [stdout, stderr, exitCode] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
  const out = path.join(directory, `${name}.stdout.txt`)
  const err = path.join(directory, `${name}.stderr.txt`)
  await writeFile(out, stdout, { flag: "wx" })
  await writeFile(err, stderr, { flag: "wx" })
  await writeJSON(path.join(directory, `${name}.json`), { argv, exitCode, stdout: await fileReceipt(out), stderr: await fileReceipt(err) })
  if (options.required !== false) assert.equal(exitCode, 0, `Native installation command failed (${name}); original stdout/stderr retained`)
  return { exitCode, stdout, stderr }
}
