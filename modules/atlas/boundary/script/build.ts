import { createHash } from "node:crypto"
import path from "node:path"
import { generateDtsBundle } from "dts-bundle-generator"
import { splitSurfaceDeclarations } from "./split-surface-declarations"

const root = path.resolve(import.meta.dir, "../../../..")
const output = path.resolve(import.meta.dir, "../src/generated")
const check = Bun.argv.includes("--check")
const entries = [
  ["boundary", "retrieval/src/host-context.ts"],
  ["materialize", "retrieval/src/own-snapshot.ts"],
  // F3 A3: the bound Memory header read alone, for hosts that must not reach recall, fold or write.
  ["native-header", "adapter-io/src/native-header.ts"],
  // F3 A1/A3: the bound Memory composition (recall, exact fold, write, reconcile) for the backend seat's tools.
  ["native-memory", "adapter-io/src/native-bound.ts"],
  // The Atlas screen's read and write API over the composition root (specs/atlas-ui/build D1/D2).
  ["surface", "adapter-io/src/surface/index.ts"],
  ["genesis-own-candidate", "adapter-io/src/genesis-own-candidate.ts"],
  ["genesis-knowledge", "adapter-io/src/genesis-knowledge.ts"],
  // The screen's Genesis mining (specs/atlas-ui/build D39): the CLI's governed pass, driven by the host's models.
  ["mine", "cli/src/surface-mine.ts"],
  // A session's committed context-continuity archive (repo-layout design §3), for the continuity module.
  ["context", "adapter-io/src/context-log.ts"],
  // The PR record, the Attempt trailer and the GitHub PR writer (merge-queue spec §4.5), for the board host.
  ["record", "persist/src/host-adapter.ts"],
  // The record commit's writers (merge-queue spec §4.7): card, attempt, board, logbook and milestone, each redacted
  // on a public repository.
  ["record-log", "adapter-io/src/record-log.ts"],
] as const
const failures: string[] = []

// Leave one bundle in flight at a time so parallel entry builds cannot perturb the byte check.
for (const [name, file] of entries) {
  const entry = path.join(root, "modules/atlas/packages", file)
  const result = await Bun.build({
    entrypoints: [entry],
    target: "node",
    format: "esm",
    // Bun's cross-module identifier minifier is nondeterministic: repeated builds of the same graph
    // occasionally permute short names, so check:generated flakes. Keep whitespace and syntax minification only.
    minify: { whitespace: true, syntax: true, identifiers: false },
    // The surface's AST module imports the parser at load and only uses it after `initAst()`, which the surface never
    // calls. Kept external, it resolves at run time to this package's pinned dependency, and the emscripten loader's
    // own paths never enter the committed bytes.
    external: ["web-tree-sitter"],
    plugins: [
      {
        name: "canonical-atlas-build-boundary",
        setup(builder) {
          builder.onResolve({ filter: /^@atlas\// }, (args) => ({
            path: path.join(root, "modules/atlas/packages", args.path.slice("@atlas/".length), "src/index.ts"),
          }))
          builder.onResolve({ filter: /^@noble\/hashes\// }, (args) => ({
            path: Bun.resolveSync(args.path, path.resolve(import.meta.dir, "..")),
          }))
          // The SCIP decoder the surface reads `.atlas/index.scip` with: this package's pinned copy, not whichever
          // copy happens to sit above the Atlas sources.
          // The protobuf runtime the decoder and the Atlas sources share: this package's pinned copy too, so a
          // local `npm ci` under modules/atlas cannot change the committed bytes.
          builder.onResolve({ filter: /^@bufbuild\/protobuf(\/.*)?$/ }, (args) => ({
            path: Bun.resolveSync(args.path, path.resolve(import.meta.dir, "..")),
          }))
          builder.onResolve({ filter: /^@c4312\/scip$/ }, (args) => ({
            path: Bun.resolveSync(args.path, path.resolve(import.meta.dir, "..")),
          }))
        },
      },
    ],
  })
  const bundle = result.outputs[0]
  if (!result.success || result.outputs.length !== 1 || !bundle)
    throw new Error(`Atlas boundary build failed: ${result.logs.join("\n")}`)
  const declarations = generateDtsBundle([{ filePath: entry, output: { exportReferencedTypes: false } }], {
    preferredConfigPath: path.join(import.meta.dir, "tsconfig.json"),
  })
  if (declarations.length !== 1 || !declarations[0]?.trim())
    throw new Error("Atlas boundary declaration build was empty")
  const generated = [
    { path: path.join(output, `${name}.js`), content: await bundle.text() },
    ...(name === "surface" ? splitSurfaceDeclarations(declarations[0]) : [{ name: `${name}.d.ts`, content: declarations[0] }])
      .map((file) => ({ path: path.join(output, file.name), content: file.content })),
  ]
  for (const file of generated) {
    if (!check) {
      await Bun.write(file.path, file.content)
      continue
    }
    const existing = Bun.file(file.path)
    if (!(await existing.exists())) {
      failures.push(`Missing generated Atlas boundary: ${file.path}`)
      continue
    }
    const actual = await existing.bytes()
    const expected = Buffer.from(file.content)
    if (expected.equals(actual)) continue
    const difference = expected.findIndex((byte, index) => byte !== actual[index])
    failures.push(
      `Stale generated Atlas boundary: ${file.path} (first differing byte offset ${difference < 0 ? expected.length : difference}, ` +
        `existing SHA-256 ${createHash("sha256").update(actual).digest("hex")}, ` +
        `generated SHA-256 ${createHash("sha256").update(expected).digest("hex")})`,
    )
  }
}
if (failures.length) throw new Error(failures.join("\n"))
