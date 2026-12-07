import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"

export const baseline = "8e4b0cd98dd894dac5f1130387b5b2dfaf216bd2"
export const scope = "src"
export const anchor = "src/status.ts"
export const consumer = "src/pack.ts"
export const actor = "atlas-delivery@example.invalid"
export const claim = 'Freshness has the three values "FRESH", "DRIFTED", and "STALE".'
const packagePath = "modules/atlas/packages/contracts"

export function createCorpus(source: string, destination: string, evidence: string) {
  assert.equal(existsSync(destination), false, "Every attempt needs a fresh disposable corpus")
  assert.equal(resolve(source) === resolve(destination), false)
  mkdirSync(destination, { recursive: true })
  // Windows runner temp paths can use an 8.3 alias. Supply the native long path to both Git and Desktop.
  const directory = realpathSync(destination)
  // Git for Windows does not accept Node's \\.\nul device path as its config file.
  // Keep real, empty controls outside both the project and the native application profile.
  const controls = realpathSync(mkdtempSync(join(evidence, "git-controls-")))
  const gitIsolation = { globalConfig: join(controls, "global.config"), hooks: join(controls, "hooks") }
  writeFileSync(gitIsolation.globalConfig, "", { flag: "wx", mode: 0o600 })
  mkdirSync(gitIsolation.hooks, { mode: 0o700 })
  const git = (where: string, args: string[]) => isolatedGit(where, args, gitIsolation)
  // A whole real package, including its original package/TypeScript configuration.
  // contracts has no dependency on another workspace package or an npm runtime.
  const paths = git(source, ["ls-tree", "-r", "--name-only", baseline, "--", packagePath]).toString().trim().split("\n").sort()
  assert.ok(paths.length > 0)
  const inputs = paths.map((sourcePath) => {
    assert.ok(sourcePath.startsWith(`${packagePath}/`))
    const path = sourcePath.slice(packagePath.length + 1)
    const bytes = git(source, ["show", `${baseline}:${sourcePath}`])
    assert.deepEqual(readFileSync(join(source, sourcePath)), bytes, `The delivered revision changed package input ${sourcePath}`)
    mkdirSync(dirname(join(directory, path)), { recursive: true })
    writeFileSync(join(directory, path), bytes, { flag: "wx" })
    return { path, sourcePath, bytes: bytes.length, sha256: digest(bytes), gitBlob: git(source, ["rev-parse", `${baseline}:${sourcePath}`]).toString().trim() }
  })
  const packageJSON = JSON.parse(readFileSync(join(directory, "package.json"), "utf8")) as { name: string; dependencies?: object; devDependencies?: object }
  assert.equal(packageJSON.name, "@atlas/contracts")
  assert.equal(packageJSON.dependencies, undefined)
  assert.equal(packageJSON.devDependencies, undefined)
  const config = JSON.parse(readFileSync(join(directory, "tsconfig.json"), "utf8")) as { extends: string }
  assert.equal(config.extends, "../../tsconfig.base.json")
  const supportPath = "modules/atlas/tsconfig.base.json"
  const supportBytes = git(source, ["show", `${baseline}:${supportPath}`])
  assert.deepEqual(readFileSync(join(source, supportPath)), supportBytes)
  const supportDestination = resolve(directory, config.extends)
  assert.equal(existsSync(supportDestination), false)
  writeFileSync(supportDestination, supportBytes, { flag: "wx", mode: 0o444 })
  assert.ok(readFileSync(join(directory, anchor), "utf8").includes('export type Freshness = "FRESH" | "DRIFTED" | "STALE"'))
  git(directory, ["init", "--initial-branch=atlas-corpus"])
  git(directory, ["config", "user.name", "Atlas delivery evidence import"])
  git(directory, ["config", "user.email", actor])
  git(directory, ["config", "commit.gpgsign", "false"])
  git(directory, ["config", "core.autocrlf", "false"])
  git(directory, ["add", "--", ...inputs.map((entry) => entry.path)])
  git(directory, ["commit", "-m", "test(atlas): derive disposable delivery corpus from identified source"])
  const projectId = git(directory, ["rev-parse", "HEAD"]).toString().trim()
  assert.equal(existsSync(join(directory, ".atlas")), false)
  return {
    directory, projectId, revision: projectId, sourceRevision: baseline,
    sourceTree: git(source, ["rev-parse", `${baseline}^{tree}`]).toString().trim(), inputs,
    gitIsolation: { ...gitIsolation, globalConfigBytes: readFileSync(gitIsolation.globalConfig).length,
      globalConfigSha256: digest(readFileSync(gitIsolation.globalConfig)), hooksEntries: readdirSync(gitIsolation.hooks) },
    package: { name: packageJSON.name, sourcePath: packagePath, completeTrackedPackage: true,
      expectedFiles: paths.length, copiedFiles: inputs.length, configurationModified: false,
      externalConfiguration: { sourcePath: supportPath, destination: supportDestination, bytes: supportBytes.length,
        sha256: digest(supportBytes), relativePath: config.extends } },
    knowledgeImport: { claim, anchor, slot: "invariant", actor,
      source: inputs.find((entry) => entry.path === anchor)!,
      method: "Declared advisory statement admitted by the packaged backend's territory/draft/emit API",
      modelInference: false, independentHumanRatification: false },
    limits: ["This is the complete real @atlas/contracts package, not the complete Orchestra monorepo or the owner's live checkout",
      "The package's original external base TypeScript configuration is copied byte for byte at its required relative path",
      "No store, index, fact, HTTP response or project-selection storage is preseeded"],
  }
}

export type Corpus = ReturnType<typeof createCorpus>

export function commitDeclaration(corpus: Corpus) {
  const git = (where: string, args: string[]) => isolatedGit(where, args, corpus.gitIsolation)
  git(corpus.directory, ["add", "--", ".gitignore", "TERRITORY-CATALOG.json"])
  git(corpus.directory, ["commit", "-m", "test(atlas): record declared T2 evidence-import territory"])
  corpus.revision = git(corpus.directory, ["rev-parse", "HEAD"]).toString().trim()
  assert.deepEqual(fingerprints(corpus.directory, corpus.inputs.map((entry) => entry.path)), corpus.inputs.map(({ path, bytes, sha256 }) => ({ path, bytes, sha256 })))
  return { revision: corpus.revision, files: fingerprints(corpus.directory, [".gitignore", "TERRITORY-CATALOG.json"]) }
}

export function fingerprints(directory: string, files: readonly string[]) {
  return [...files].sort().map((path) => {
    const bytes = readFileSync(join(directory, path))
    return { path, bytes: bytes.length, sha256: digest(bytes) }
  })
}

export function storeFiles(directory: string) {
  const walk = (relative: string): string[] => readdirSync(join(directory, relative), { withFileTypes: true }).flatMap((entry) => {
    const path = `${relative}/${entry.name}`
    assert.equal(entry.isSymbolicLink(), false, `Unexpected symlink in isolated Atlas store: ${path}`)
    return entry.isDirectory() ? walk(path) : entry.isFile() ? [path] : []
  })
  return fingerprints(directory, [...walk(".atlas"), "TERRITORY-CATALOG.json"])
}

export function digest(bytes: Uint8Array | string) {
  return createHash("sha256").update(bytes).digest("hex")
}

function isolatedGit(directory: string, args: string[], isolation: { globalConfig: string; hooks: string }) {
  assert.equal(lstatSync(isolation.globalConfig).isFile(), true, "The private Git config must be a regular file")
  assert.equal(readFileSync(isolation.globalConfig).length, 0, "The private Git config must stay empty")
  assert.equal(lstatSync(isolation.hooks).isDirectory(), true, "The private Git hooks path must be a real directory")
  assert.deepEqual(readdirSync(isolation.hooks), [], "The private Git hooks directory must stay empty")
  const result = spawnSync("git", ["-c", `core.hooksPath=${isolation.hooks}`, ...args], {
    cwd: directory, env: { ...process.env, GIT_CONFIG_GLOBAL: isolation.globalConfig, GIT_CONFIG_NOSYSTEM: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  })
  assert.equal(result.error, undefined, `git ${args[0]}: ${result.error?.message}`)
  assert.equal(result.signal, null, `git ${args[0]} terminated by ${result.signal}`)
  assert.equal(result.status, 0, `git ${args[0]}: ${result.stderr.toString()}`)
  return Buffer.from(result.stdout)
}
