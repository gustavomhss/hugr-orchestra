import assert from "node:assert/strict"
import { writeFile } from "node:fs/promises"
import { resolve } from "node:path"

assert.equal(process.env.CI, "true", "The delivery driver is built only in GitHub Actions")
assert.ok(process.argv[2], "Supply the attempt-bound driver output path")
const entrypoint = resolve(import.meta.dirname, "run.ts")
const output = resolve(process.argv[2])
assert.equal(output, resolve(import.meta.dirname, `run-${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}.node.mjs`))

// Use the repository's Bun.build -> Node pattern with an absolute entrypoint.
// Without outdir, Bun returns bytes in memory; only the exclusive write below creates the driver.
const built = await Bun.build({
  entrypoints: [entrypoint],
  target: "node",
  format: "esm",
  packages: "external",
  env: "disable",
  // Bundle these public data contracts for Node; leave other packages external.
  plugins: [{
    name: "atlas-public-data",
    setup(build) {
      build.onResolve({
        filter: /^@orchestra\/(?:core\/backend-toolkit\/manifest|schema\/atlas-screen)$/,
        namespace: "file",
      }, (args) => ({
        path: Bun.resolveSync(args.path, args.importer),
        namespace: "file",
        external: false,
      }))
    },
  }],
})
for (const diagnostic of built.logs) console.error(diagnostic)
assert.equal(built.success, true, "The Node driver bundle must succeed")
assert.equal(built.outputs.length, 1, "The driver must have exactly one output")
const artifact = built.outputs[0]!
assert.equal(artifact.kind, "entry-point")
await writeFile(output, new Uint8Array(await artifact.arrayBuffer()), { flag: "wx" })
console.log(JSON.stringify({ kind: "atlas-node-driver-build", entrypoint, output, bytes: artifact.size,
  target: "node", format: "esm", packages: "external", env: "disable", bun: process.versions.bun }))
