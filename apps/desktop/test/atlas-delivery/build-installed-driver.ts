import assert from "node:assert/strict"
import { writeFile } from "node:fs/promises"
import { resolve } from "node:path"

assert.equal(process.env.CI, "true")
assert.equal(process.env.GITHUB_ACTIONS, "true")
const output = resolve(process.argv[2] ?? "")
assert.equal(output, resolve(import.meta.dirname, `installed-release-${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}.node.mjs`))
const entry = process.platform === "linux" ? "../installed-release/linux.ts" : "installed-release.ts"
const built = await Bun.build({ entrypoints: [resolve(import.meta.dirname, entry)],
  target: "node", format: "esm", packages: "external", env: "disable",
  // Node should run the exact checked-out manifest verifier without loading a TypeScript workspace package.
  plugins: [{
    name: "installed-cli-integrity",
    setup(build) {
      build.onResolve({ filter: /^@orchestra\/script\/cli-artifact-integrity$/, namespace: "file" }, (args) => ({
        path: Bun.resolveSync(args.path, args.importer),
        namespace: "file",
        external: false,
      }))
    },
  }],
})
for (const diagnostic of built.logs) console.error(diagnostic)
assert.equal(built.success, true)
assert.equal(built.outputs.length, 1)
await writeFile(output, new Uint8Array(await built.outputs[0]!.arrayBuffer()), { flag: "wx" })
console.log(JSON.stringify({ kind: "installed-release-driver", output, bytes: built.outputs[0]!.size }))
