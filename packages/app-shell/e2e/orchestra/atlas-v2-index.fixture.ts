import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import type { runAtlasCorpusIndex } from "./atlas-v2-index.runtime"

export const ATLAS_CORPUS_CONSUMER = "packages/app-shell/src/orchestra/chapters/agents.tsx"
const anchor = "packages/app-shell/src/orchestra/chapters/atlas/atlas-route.ts"
const profileFiles = ["package.json", "tsconfig.json"] as const

/**
 * Explicit integration-only compiler profile over unchanged repository files. Commit these two support files with
 * the copied inputs; they are corpus configuration, not source-project files or a simulation of dependency edges.
 */
export function prepareAtlasCorpusIndex(directory: string, sourceFiles: readonly string[]) {
  assert.equal(sourceFiles.includes(anchor), true, "The corpus must contain the real Atlas route source")
  assert.equal(sourceFiles.includes(ATLAS_CORPUS_CONSUMER), true, "The corpus must contain the real external consumer")
  const profile = {
    compilerOptions: {
      target: "ES2022",
      module: "ESNext",
      moduleResolution: "Bundler",
      jsx: "preserve",
      skipLibCheck: true,
      noEmit: true,
      strict: false,
      types: [],
      baseUrl: ".",
      paths: { "@/*": ["packages/app-shell/src/*"] },
    },
    files: [...sourceFiles].sort(),
  }
  for (const file of profileFiles) assert.equal(existsSync(join(directory, file)), false, `Refusing to replace ${file}`)
  writeFileSync(join(directory, "package.json"), JSON.stringify({ name: "atlas-integration-corpus", version: "0.0.0", private: true, type: "module" }, null, 2) + "\n")
  writeFileSync(join(directory, "tsconfig.json"), JSON.stringify(profile, null, 2) + "\n")
  return {
    files: profileFiles,
    profile: { kind: "declared-integration-compiler-profile", productionConfiguration: false, configuration: profile, artifacts: fingerprints(directory, profileFiles) },
  }
}

/**
 * Core runs in Bun, outside Playwright's Node/Babel transform. The child calls the actual index port with Npm and
 * AppProcess, then records the decoded SCIP result. This test-only launcher never starts the indexer directly.
 * Must run after native install and before draft/emit so the admitted facts see this index.
 */
export async function indexAtlasCorpus(directory: string, projectId: string) {
  const profile = JSON.parse(readFileSync(join(directory, "tsconfig.json"), "utf8")) as { files: string[] }
  const before = fingerprints(directory, [...profileFiles, ...profile.files])
  const entry = fileURLToPath(new URL("./atlas-v2-index.runtime.ts", import.meta.url))
  const receiptPath = join(dirname(directory), "atlas-index-receipt.json")
  assert.equal(existsSync(receiptPath), false, "Refusing to reuse a prior indexing receipt")
  execFileSync(process.versions.bun ? process.execPath : "bun", [entry, directory, projectId, receiptPath, ATLAS_CORPUS_CONSUMER, anchor], {
    cwd: directory,
    env: { ...process.env, BUN_BE_BUN: "1" },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 540_000,
    maxBuffer: 4_000_000,
  })
  const receipt = JSON.parse(readFileSync(receiptPath, "utf8")) as Awaited<ReturnType<typeof runAtlasCorpusIndex>>
  assert.equal(receipt.kind, "native-scip-indexing-on-derived-corpus")
  assert.equal(receipt.port, "Atlas.open.index")
  assert.equal(receipt.runtime.engine, "bun")
  assert.deepEqual(receipt.binding, { directory, projectId, consumer: ATLAS_CORPUS_CONSUMER, anchor })
  assert.deepEqual(receipt.inputs, before, "The Bun process must index the exact prepared inputs")
  assert.deepEqual(fingerprints(directory, [...profileFiles, ...profile.files]), before, "Indexing must not rewrite any copied source or compiler profile")
  assert.deepEqual(receipt.artifact, fingerprints(directory, [".atlas/index.scip"])[0], "The receipt must identify the SCIP artifact actually returned to Playwright")
  return receipt
}

function fingerprints(directory: string, files: readonly string[]) {
  return files.map((path) => {
    const bytes = readFileSync(join(directory, path))
    return { path, bytes: bytes.byteLength, sha256: createHash("sha256").update(bytes).digest("hex") }
  })
}
