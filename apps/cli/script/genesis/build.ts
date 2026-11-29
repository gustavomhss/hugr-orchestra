import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import runtime from "./runtime.json"

export async function buildGenesis(target: Bun.Build.CompileTarget, outfile: string) {
  const archive = await Bun.file(new URL("./runtime.js.gz", import.meta.url)).bytes()
  const bytes = Bun.gunzipSync(archive)
  if (new Bun.CryptoHasher("sha256").update(bytes).digest("hex") !== runtime.sha256) {
    throw new Error("Genesis runtime bundle failed integrity verification")
  }

  const directory = await mkdtemp(path.join(tmpdir(), "orchestra-genesis-build-"))
  try {
    const entry = path.join(directory, "runtime.js")
    await Bun.write(entry, bytes)
    const result = await Bun.build({
      entrypoints: [entry],
      target: "bun",
      format: "esm",
      compile: {
        target,
        outfile,
        autoloadBunfig: false,
        autoloadDotenv: false,
        autoloadTsconfig: false,
        autoloadPackageJson: false,
        execArgv: ["--use-system-ca", "--"],
      },
    })
    if (!result.success) throw new Error("Genesis companion build failed", { cause: result.logs })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}
