import { $ } from "bun"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

const revision = "34da8aa2aa2685324894aa3f8c52cfcf6d525b12"
const files = {
  adapter: ["genesis-native.ts", "nativeImplementation(import.meta.url)", "07c8103ef3809ff6d91e8678fa4193e397706a93f7705fc990aaa29d32d44a84"],
  format: ["genesis-native-format.ts", "nativeImplementation(nativeFormatUrl)", "fe68c090812df6c15fc2dab9d36ec79315e8198908bc7e8570859454da600e21"],
  io: ["genesis-native-io.ts", "nativeImplementation(nativeIoUrl)", "04d04c1ad64d5f8f916d5416df650d23e13aba997ad19baf78e6ec32e9397983"],
  binding: ["genesis-native-binding.ts", "nativeImplementation(nativeBindingUrl)", "ef424a0b5bdb9590f48b8b21b418de1aa033189578790c0bb93a92e1c1d38021"],
} as const

const [checkout] = process.argv.slice(2)
if (!checkout) throw new Error("Pass a checkout of Atlas at " + revision)
const root = path.resolve(checkout)
if ((await $`git -C ${root} rev-parse HEAD`.text()).trim() !== revision) {
  throw new Error("Genesis reference checkout must be at " + revision)
}
await $`git -C ${root} diff --exit-code ${revision} -- modules/atlas`.quiet()
const source = path.join(root, "modules/atlas")
const adapterDir = path.join(source, "packages/adapter-io/src")
const sha256 = (bytes: Uint8Array) => new Bun.CryptoHasher("sha256").update(bytes).digest("hex")
for (const [file, , expected] of Object.values(files)) {
  const actual = sha256(await Bun.file(path.join(adapterDir, file)).bytes())
  if (actual !== expected) throw new Error("Genesis source identity mismatch: " + file)
}

const script = path.join(source, "scripts/genesis-native.ts")
const selection = path.resolve(import.meta.dir, "../../../../modules/atlas/scripts/genesis-generation.ts")
const fence = path.join(path.dirname(selection), "genesis-generation-fence.ts")
const emitter = path.join(adapterDir, "governed-emit.ts")
const io = path.join(adapterDir, files.io[0])
const scratch = await mkdtemp(path.join(tmpdir(), "orchestra-genesis-"))
try {
  const entry = path.join(scratch, "entry.ts")
  await Bun.write(entry, [
    'import { join } from "node:path"',
    'import { decodeNativeUtf8, nativeRoot, readNativeFile } from ' + JSON.stringify(io),
    'try {',
    '  const root = nativeRoot(process.argv[3])',
    '  if (process.argv[2]?.startsWith("generation-")) {',
    '    const { runGenesisGeneration } = await import(' + JSON.stringify(selection) + ')',
    '    try {',
    '      console.log(JSON.stringify(runGenesisGeneration(root, ' + JSON.stringify(revision) + ', [process.argv[2], ...process.argv.slice(4)])))',
    '    } catch (error) {',
    '      console.error(JSON.stringify({kind:"error",error:error instanceof Error ? error.message : String(error)}))',
    '      process.exitCode = 1',
    '    }',
    '  } else {',
    '  const marker = decodeNativeUtf8(readNativeFile(nativeRoot(join(root, ".atlas")), "genesis-runtime", 64))',
    '  if (marker !== "orchestra-atlas-genesis/v1\\n") throw new Error("Invalid Genesis isolation marker")',
    '  await import(' + JSON.stringify(script) + ')',
    '  }',
    '} catch (error) {',
    '  console.error(JSON.stringify({kind:"error",error:"Genesis requires an isolated root with .atlas/genesis-runtime",detail:error instanceof Error ? error.message : String(error)}))',
    '  process.exitCode = 1',
    '}',
  ].join("\n"))
  let fenced = false
  const result = await Bun.build({
    entrypoints: [entry],
    target: "bun",
    format: "esm",
    minify: { whitespace: true, syntax: true, identifiers: false },
    plugins: [{
      name: "genesis-source-identity",
      setup(builder) {
        builder.onResolve({ filter: /^@atlas\/[a-z-]+$/ }, ({ path: name }) => ({
          path: path.join(source, "packages", name.slice("@atlas/".length), "src/index.ts"),
        }))
        builder.onResolve({ filter: /^\.\.\/packages\// }, ({ path: name, importer }) => {
          if (importer === selection || importer === fence) return { path: path.resolve(source, "scripts", name) }
        })
        builder.onLoad({ filter: /governed-emit\.ts$/ }, async ({ path: file }) => {
          if (file !== emitter) return undefined
          const input = await Bun.file(file).text()
          const transaction = "committed = deps.store.commitProjection<EmitOut>((projection) => {"
          if (input.split(transaction).length !== 2) throw new Error("Genesis projection fence seam changed")
          fenced = true
          return {
            contents: `import { generationFence } from ${JSON.stringify(fence)}\n` + input.replace(transaction,
              transaction + '\n        if (generationFence.getStore()?.(projection) === false) return { out: { emitted: false, rejected: "genesis-predecessor-mismatch" } }'),
            loader: "ts",
          }
        })
        builder.onLoad({ filter: /genesis-native\.ts$/ }, async ({ path: file }) => {
          if (file !== path.join(adapterDir, files.adapter[0])) return undefined
          let contents = await Bun.file(file).text()
          // Bun's compiled module URL identifies the executable. Preserve the
          // pin's fingerprints for the four verified source files at this seam.
          for (const [, expression, expected] of Object.values(files)) {
            if (contents.split(expression).length !== 2) throw new Error("Genesis identity seam changed: " + expression)
            contents = contents.replace(expression, JSON.stringify(expected))
          }
          return { contents, loader: "ts" }
        })
      },
    }],
  })
  if (!result.success || result.outputs.length !== 1) {
    throw new Error("Genesis runtime bundle must be self-contained", { cause: result.logs })
  }
  if (!fenced) throw new Error("Genesis projection fence was omitted from the bundle")
  const bytes = new Uint8Array(await result.outputs[0].arrayBuffer())
  await Bun.write(new URL("./runtime.js.gz", import.meta.url), Bun.gzipSync(bytes, { level: 9 }))
  await Bun.write(new URL("./runtime.json", import.meta.url), JSON.stringify({
    revision,
    sha256: sha256(bytes),
    implementation: Object.fromEntries(Object.entries(files).map(([key, value]) => [key, value[2]])),
  }, null, 2) + "\n")
} finally {
  await rm(scratch, { recursive: true, force: true })
}
