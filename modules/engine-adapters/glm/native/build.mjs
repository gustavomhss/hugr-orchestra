import { createHash } from "node:crypto"
import { chmod, copyFile, mkdir, readFile, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { dirname, resolve } from "node:path"
import { parseArgs } from "node:util"
import { pathToFileURL } from "node:url"
import { CLI_VERSION, SOURCE } from "./policy.mjs"

// Original source-module exports are bound to this revision, not an npm API.
const sourceFiles = {
  "LICENSE": "550d8df4cfc74878663a511caa97852f15fd9592",
  "pnpm-lock.yaml": "a3169c3b7bcd0710d7c18a4386976d885380a76b",
  "config/provider/zcode-builtin.json": "2584dc613c5b5335e4f54501a7b85a383d354099",
  "apps/zcode-cli/packages/bootstrap/package.json": "c9766b40a4accde63f11219f82cd080a82563fc5",
  "apps/zcode-cli/packages/bootstrap/src/index.ts": "61dac927e6f624c18590a91ba5c5de21e4ba3056",
  "apps/zcode-cli/packages/bootstrap/src/zcode-protocol/server.ts": "7fd24f47fb5549119dec026a82d95f3d4f0edb2c",
  "apps/zcode-cli/packages/bootstrap/src/zcode-protocol/transport.ts": "0771beb95c1fc3f4a15aef9c9c6af81a7ab40790",
  "apps/zcode-cli/packages/bootstrap/src/zcode-protocol/storage-startup.ts": "131aed2a03c86b910115f968dc8fe4ee16e8071c",
  "apps/zcode-cli/packages/bootstrap/src/zcode-protocol/runtime-cleanup.ts": "d77ee93c7ab1acc6e3c159e7b3f11052ee313d02",
  "apps/zcode-cli/packages/bootstrap/src/app/session-store.ts": "0e0c44f61c705ee3b220c9dc35c81804ccf34739",
  "apps/zcode-cli/packages/cli/src/provider-runtime-env.ts": "6d74a159cf8b3d82c00fd1dfe44250ce685030f3",
  "apps/zcode-cli/packages/cli/scripts/build.mjs": "76c3b2f806fe71ba0711de44ef1f13510a4afa48",
}

async function main() {
  const { values } = parseArgs({
    options: { source: { type: "string" }, output: { type: "string" } }, strict: true,
  })
  if (!values.source) throw new Error("--source must name the built, detached official source checkout")
  const source = resolve(values.source)
  if ((await readFile(resolve(source, ".git/HEAD"), "utf8")).trim() !== SOURCE)
    throw new Error("The native source checkout must be detached at the exact supported commit")
  for (const [file, expected] of Object.entries(sourceFiles)) {
    const bytes = await readFile(resolve(source, file))
    const actual = createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex")
    if (actual !== expected) throw new Error(`Pinned native entry-module identity differs: ${file}`)
  }
  const cliDirectory = resolve(source, "apps/zcode-cli/packages/cli")
  const bootstrap = resolve(source, "apps/zcode-cli/packages/bootstrap/dist")
  const adapters = resolve(source, "apps/zcode-cli/packages/adapters/dist")
  if (JSON.parse(await readFile(resolve(source, "apps/zcode-cli/package.json"), "utf8")).version !== CLI_VERSION)
    throw new Error("Native CLI version differs from the pinned contract")
  const output = resolve(values.output ?? resolve(cliDirectory, "dist"))
  // Overlay a complete official CLI runtime. A standalone JavaScript file is not the distribution.
  await readFile(resolve(output, "zcode.cjs"))
  await readFile(resolve(output, "provider/zcode-builtin.json"))
  const requireFromNative = createRequire(resolve(cliDirectory, "package.json"))
  const { build } = requireFromNative("esbuild")
  const nativeBuild = await import(pathToFileURL(resolve(cliDirectory, "scripts/build.mjs")).href)
  const outfile = resolve(output, "orchestra-zcode.cjs")
  await mkdir(dirname(outfile), { recursive: true })
  await bundle(build, nativeBuild, { source, cliDirectory, bootstrap, adapters, outfile })
  await chmod(outfile, 0o755)
  await copyFile(resolve(source, "LICENSE"), resolve(output, "ZCODE-LICENSE.txt"))
  await copyFile(resolve(import.meta.dirname, "NOTICE"), resolve(output, "ORCHESTRA-ZCODE-NOTICE.txt"))
  const sha256 = createHash("sha256").update(await readFile(outfile)).digest("hex")
  const manifest = {
    schema: 1, source: SOURCE, cliVersion: CLI_VERSION, wrapper: "orchestra-zcode.cjs", sha256,
    contract: "pinned-original-source-module-composition",
    sourceVerification: "detached-head-and-entry-module-blobs", sourceFiles,
  }
  await writeFile(resolve(output, "orchestra-zcode.json"), JSON.stringify(manifest, null, 2) + "\n")
  process.stdout.write(JSON.stringify({ source: SOURCE, cliVersion: CLI_VERSION, wrapperSha256: sha256 }) + "\n")
}

async function bundle(build, nativeBuild, paths) {
  await build({
    absWorkingDir: paths.source,
    entryPoints: [resolve(import.meta.dirname, "entry.mjs")],
    outfile: paths.outfile, bundle: true, platform: "node", format: "cjs", target: "node22",
    banner: { js: "#!/usr/bin/env node" },
    define: { __CLI_VERSION__: JSON.stringify(CLI_VERSION) },
    external: nativeBuild.resolveBuildExternal(),
    alias: {
      ...nativeBuild.resolveBuildAliases(),
      "@orchestra/zcode-native/bootstrap": resolve(paths.bootstrap, "index.js"),
      "@orchestra/zcode-native/config": resolve(paths.adapters, "config/index.js"),
      "@orchestra/zcode-native/logging": resolve(paths.adapters, "logging/index.js"),
      "@orchestra/zcode-native/core": resolve(paths.source, "apps/zcode-cli/packages/core/dist/index.js"),
      "@orchestra/zcode-native/provider-env": resolve(paths.cliDirectory, "src/provider-runtime-env.ts"),
      "@orchestra/zcode-native/server": resolve(paths.bootstrap, "zcode-protocol/server.js"),
      "@orchestra/zcode-native/transport": resolve(paths.bootstrap, "zcode-protocol/transport.js"),
      "@orchestra/zcode-native/storage-startup": resolve(paths.bootstrap, "zcode-protocol/storage-startup.js"),
      "@orchestra/zcode-native/session-store": resolve(paths.bootstrap, "app/session-store.js"),
      "@orchestra/zcode-native/cleanup": resolve(paths.bootstrap, "zcode-protocol/runtime-cleanup.js"),
    },
    metafile: true,
    plugins: [nativeBuild.createZodDedupePlugin({ expectedV4Version: await nativeBuild.readZodBuildVersion() })],
    legalComments: "eof", sourcemap: false, logLevel: "info",
  })
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Native wrapper build failed"}\n`)
  process.exitCode = 1
})
