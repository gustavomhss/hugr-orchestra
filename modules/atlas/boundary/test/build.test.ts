import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { cp, mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

test("real generator reproduces committed bytes and rejects every generated-file mismatch or absence", async () => {
  const root = path.resolve(import.meta.dir, "../../../..")
  const fixture = await realpath(await mkdtemp(path.join(tmpdir(), "atlas-boundary-build-")))
  const base = path.join(fixture, "modules/atlas/boundary")
  const run = async (check: boolean) => {
    const child = Bun.spawn([process.execPath, "script/build.ts", ...(check ? ["--check"] : [])], {
      cwd: base,
      stdout: "pipe",
      stderr: "pipe",
    })
    const [exit, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ])
    return { exit, diagnostic: stdout + stderr }
  }
  try {
    await mkdir(base, { recursive: true })
    await cp(path.join(root, "modules/atlas/packages"), path.join(fixture, "modules/atlas/packages"), {
      recursive: true,
      filter: (file) => path.basename(file) !== "node_modules",
    })
    await Promise.all(
      ["script", "src/generated", "package.json"].map((file) =>
        cp(path.join(root, "modules/atlas/boundary", file), path.join(base, file), { recursive: true }),
      ),
    )
    await symlink(path.join(root, "node_modules"), path.join(fixture, "node_modules"), "junction")
    const installed = path.join(root, "modules/atlas/boundary/node_modules")
    await symlink(
      (await Bun.file(path.join(installed, "@noble/hashes/package.json")).exists())
        ? installed
        : path.join(root, "node_modules"),
      path.join(base, "node_modules"),
      "junction",
    )
    const manifest = await Bun.file(path.join(base, "package.json")).json() as {
      exports: Record<string, { types: string; default: string }>
    }
    const targets = [...new Set([
      ...Object.values(manifest.exports).flatMap((entry) => [entry.types, entry.default]),
      ...["read", "workspace", "impact", "host"].map((group) => `./src/generated/surface-${group}.d.ts`),
    ])]
      .map((file) => path.join(base, file))
    expect(targets.length).toBeGreaterThan(0)
    const committed = await Promise.all(targets.map(async (file) => ({
      path: file,
      bytes: Buffer.from(await Bun.file(file).bytes()),
    })))
    await Promise.all(targets.map((file) => rm(file)))
    expect(await run(false)).toEqual({ exit: 0, diagnostic: "" })
    const comparisons = await Promise.all(committed.map(async (file) => {
      const generated = await Bun.file(file.path).bytes()
      if (file.bytes.equals(generated)) return []
      return [
        `${file.path} (committed SHA-256 ${createHash("sha256").update(file.bytes).digest("hex")}, ` +
          `generated SHA-256 ${createHash("sha256").update(generated).digest("hex")})`,
      ]
    }))
    expect(comparisons.flat()).toEqual([])
    expect(await run(true)).toEqual({ exit: 0, diagnostic: "" })

    // Whitespace-only drift must fail for every generated file.
    await Promise.all(committed.map((file) => Bun.write(file.path, Buffer.concat([file.bytes, Buffer.from(" ")]))))
    const stale = await run(true)
    expect(stale.exit).not.toBe(0)
    for (const file of committed) {
      expect(stale.diagnostic).toContain(`Stale generated Atlas boundary: ${file.path} (first differing byte offset ${file.bytes.length},`)
    }

    await Promise.all(targets.map((file) => rm(file)))
    const missing = await run(true)
    expect(missing.exit).not.toBe(0)
    for (const file of targets) expect(missing.diagnostic).toContain(`Missing generated Atlas boundary: ${file}`)
  } finally {
    await rm(fixture, { recursive: true, force: true })
  }
}, 900_000)
