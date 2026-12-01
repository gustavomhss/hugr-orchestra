const assert = require("node:assert/strict")
const { createHash } = require("node:crypto")
const { existsSync, readFileSync, realpathSync, writeFileSync } = require("node:fs")
const { isAbsolute, join, relative, sep } = require("node:path")
const { performance } = require("node:perf_hooks")

// ELK's documented Node entrypoint owns its in-process worker. Keep this CommonJS
// boundary outside Bun and Playwright's Babel loader; no Core or UI modules enter it.
async function main() {
  assert.ok(process.env.CI, "Run the layout experiment through the existing test-ci runner")
  assert.equal(process.versions.bun, undefined, "ELK must run in Node, not Bun's compatibility runtime")
  const args = process.argv.slice(2)
  assert.equal(args.length, 3, "Expected graph input, result and installed ELK package directory")
  const [inputPath, resultPath, packageDirectory] = args
  assert.ok(args.every(isAbsolute))
  assert.equal(existsSync(resultPath), false, "Refusing to replace a prior Node layout result")
  const bytes = readFileSync(inputPath)
  const input = JSON.parse(bytes.toString("utf8"))
  assert.equal(input.schemaVersion, 1)
  assert.equal(input.repetitions, 3)
  assert.equal(input.graph.id, "atlas-layout-root")
  const directory = realpathSync(packageDirectory)
  const metadata = JSON.parse(readFileSync(join(directory, "package.json"), "utf8"))
  assert.equal(metadata.name, "elkjs")
  assert.equal(metadata.version, "0.12.0")
  const entrypoint = require.resolve(directory)
  assert.equal(relative(directory, entrypoint), join("lib", "main.js"))
  const ELK = require(directory)
  assert.equal(typeof ELK, "function", "The pinned package main must export its Node constructor")
  const elk = new ELK()
  const samples = []
  const outcome = { primaryFailed: false }
  try {
    for (let sample = 0; sample < input.repetitions; sample++) {
      const graph = structuredClone(input.graph)
      const started = performance.now()
      const result = await elk.layout(graph)
      samples.push({ graph: result, layoutMs: performance.now() - started })
    }
  } catch (error) {
    outcome.primaryFailed = true
    throw error
  } finally {
    try {
      elk.terminateWorker()
    } catch (error) {
      if (!outcome.primaryFailed) throw error
      console.error("ELK cleanup failed; preserving the original layout error", error)
    }
  }
  const loadedModules = Object.keys(require.cache)
    .filter((path) => path.startsWith(directory + sep))
    .sort()
    .map((path) => ({ path: relative(directory, path), sha256: digest(readFileSync(path)) }))
  assert.ok(loadedModules.some((entry) => entry.path === join("lib", "main.js")))
  assert.ok(loadedModules.some((entry) => entry.path === join("lib", "elk-worker.min.js")))
  writeFileSync(
    resultPath,
    JSON.stringify(
      {
        schemaVersion: 1,
        kind: "atlas-elk-node",
        inputSHA256: digest(bytes),
        runtime: {
          engine: "node",
          version: process.versions.node,
          executable: process.execPath,
          platform: process.platform,
          arch: process.arch,
        },
        package: {
          name: metadata.name,
          version: metadata.version,
          entrypoint: relative(directory, entrypoint),
          loadedModules,
        },
        samples,
      },
      null,
      2,
    ) + "\n",
    { encoding: "utf8", flag: "wx" },
  )
}

function digest(value) {
  return createHash("sha256").update(value).digest("hex")
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
