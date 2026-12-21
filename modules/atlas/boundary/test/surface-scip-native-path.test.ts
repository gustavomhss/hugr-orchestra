import { expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { dirname, join } from "node:path"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { pathToFileURL } from "node:url"
import { create, toBinary } from "@bufbuild/protobuf"
import { IndexSchema, SymbolRole } from "@c4312/scip/scip_pb.js"
import { openSurface } from "../src/generated/surface.js"

// Controlled protobufs at the generated API used by Desktop, with real Git paths and the native host's
// path semantics. The indexer itself is exercised by the installed Desktop journey, not by these fixtures.
const symbol = "value."
const sources = {
  "src/value.ts": "export const value = 42\n",
  "src/main.ts": "import { value } from './value'\nexport const main = value\n",
}

function repository(files: Readonly<Record<string, string>> = sources) {
  const root = mkdtempSync(join(tmpdir(), "atlas-scip-native-"))
  const git = (...args: string[]) => execFileSync("git", args, {
    cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  }).trim()
  try {
    writeFileSync(join(root, ".gitignore"), ".atlas/\n")
    for (const [file, contents] of Object.entries(files)) {
      mkdirSync(dirname(join(root, file)), { recursive: true })
      writeFileSync(join(root, file), contents)
    }
    git("init", "-q")
    git("config", "core.autocrlf", "false")
    git("config", "user.name", "Atlas native path test")
    git("config", "user.email", "atlas-boundary@example.invalid")
    git("config", "commit.gpgsign", "false")
    mkdirSync(join(root, ".git/empty-hooks"))
    git("config", "core.hooksPath", join(root, ".git/empty-hooks"))
    git("add", "--", ".gitignore", ...Object.keys(files))
    git("commit", "-q", "-m", "test(atlas): native SCIP path fixture")
    const head = git("rev-parse", "HEAD")
    mkdirSync(join(root, ".atlas"))
    const surface = openSurface(root, { projectId: head, accessContextId: "native-path-fixture" })
    return {
      root, head, surface,
      read() {
        const value = surface.snapshot()
        if (value.state !== "ok") throw new Error(`Expected fixture store, got ${value.state}`)
        return value
      },
      dispose: () => rmSync(root, { recursive: true, force: true }),
    }
  } catch (error) {
    rmSync(root, { recursive: true, force: true })
    throw error
  }
}

function writeIndex(fixture: ReturnType<typeof repository>, paths: readonly string[], root?: string) {
  const artifact = root === undefined ? ".atlas/index.scip" : ".atlas/index.d/ts.scip"
  const path = join(fixture.root, artifact)
  const bytes = toBinary(IndexSchema, create(IndexSchema, {
    metadata: {
      projectRoot: pathToFileURL(fixture.root).toString(),
      toolInfo: { name: "scip-typescript", version: "0.4.0" },
    },
    documents: paths.map((relativePath, index) => ({
      relativePath,
      occurrences: [{ symbol, symbolRoles: index === 0 ? SymbolRole.Definition : 0 }],
    })),
  }))
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, bytes)
  if (root !== undefined) writeFileSync(join(fixture.root, ".atlas/index.d/roots.json"), JSON.stringify({ "ts.scip": root }))
  return { path, artifact, bytes, sha256: createHash("sha256").update(bytes).digest("hex") }
}

test("native SCIP document paths bind to Git identities, dependency edges and both bundled verification readers", () => {
  const fixture = repository()
  try {
    // This is the path.relative contract of the pinned TypeScript indexer on the actual CI host.
    const index = writeIndex(fixture, [join("src", "value.ts"), join("src", "main.ts")])
    const read = fixture.read()
    expect(read.catalog.nodes.filter((node) => node.indexed).map((node) => node.id)).toEqual(["src/main.ts", "src/value.ts"])
    for (const path of Object.keys(sources)) {
      expect(read.catalog.nodes.find((node) => node.id === path)).toMatchObject({ tracked: true, indexed: true })
    }
    expect(read.catalog.edges.filter((edge) => edge.relation === "depends-on")).toEqual([
      { from: "src/main.ts", to: "src/value.ts", relation: "depends-on", source: "code-index" },
    ])
    const query = { kind: "dependency" as const, target: symbol, scope: "src/main.ts" }
    expect(fixture.surface.verify(query)).toMatchObject({ state: "ok", ok: true, data: { verdict: "proven" } })
    expect(fixture.surface.verifyRead(query)).toMatchObject({ state: "ok", verification: { ok: true, data: { verdict: "proven" } } })
    expect(read.readManifest.code?.revision).toBe(fixture.head)
    expect(read.readManifest.index?.sourceRevision).toBeNull()
    expect(read.catalog.coverage.classification).toBe("partial")
    expect(read.catalog.coverage.reasons).not.toContain("unmapped-index-document-or-edge")
    expect(read.readManifest.index?.artifacts.find((item) => item.path === index.artifact)).toMatchObject({
      state: "available", bytes: index.bytes.length,
    })
    expect(readFileSync(index.path)).toEqual(Buffer.from(index.bytes))
    expect(createHash("sha256").update(readFileSync(index.path)).digest("hex")).toBe(index.sha256)
  } finally { fixture.dispose() }
})

test("a POSIX dump stays compatible on every native host", () => {
  const fixture = repository()
  try {
    writeIndex(fixture, ["src/value.ts", "src/main.ts"])
    const read = fixture.read()
    expect(read.catalog.coverage.extraction.indexedFiles).toBe(2)
    expect(read.catalog.edges.filter((edge) => edge.relation === "depends-on")).toEqual([
      { from: "src/main.ts", to: "src/value.ts", relation: "depends-on", source: "code-index" },
    ])
  } finally { fixture.dispose() }
})

test("a POSIX configured root rebases native document paths consistently in multi-dump readers", () => {
  const files = Object.fromEntries(Object.entries(sources).map(([path, text]) => [`packages/unit/${path}`, text]))
  const fixture = repository(files)
  try {
    const index = writeIndex(fixture, [join("src", "value.ts"), join("src", "main.ts")], "packages/unit")
    const read = fixture.read()
    expect(read.catalog.nodes.filter((node) => node.indexed).map((node) => node.id)).toEqual([
      "packages/unit/src/main.ts", "packages/unit/src/value.ts",
    ])
    expect(read.catalog.edges.filter((edge) => edge.relation === "depends-on")).toEqual([
      { from: "packages/unit/src/main.ts", to: "packages/unit/src/value.ts", relation: "depends-on", source: "code-index" },
    ])
    expect(read.readManifest.index?.extractors).toMatchObject([{ artifact: index.artifact, root: "packages/unit" }])
    expect(fixture.surface.verify({ kind: "dependency", target: symbol, scope: "packages/unit/src/main.ts" }))
      .toMatchObject({ state: "ok", ok: true, data: { verdict: "proven" } })
    expect(readFileSync(index.path)).toEqual(Buffer.from(index.bytes))
  } finally { fixture.dispose() }
})

test.if(process.platform === "win32")("Windows refuses unsafe document forms before an empty or nonempty root can hide them", () => {
  const invalid = [
    "/absolute.ts", "\\rooted.ts", "C:\\absolute.ts", "C:/drive.ts", "c:relative.ts",
    "\\\\server\\share\\unc.ts", "\\\\?\\C:\\device.ts", "\\\\.\\pipe\\device.ts",
    "../outside.ts", "..\\outside.ts", "src/../collapsed.ts", "src\\..\\collapsed.ts",
    "src/./dot.ts", "src\\.\\dot.ts", "src//empty.ts", "src\\\\empty.ts",
    "src\\nul\0.ts", "src\\trailing.ts\\", "",
  ]
  for (const root of ["", "packages/unit"]) {
    const files = Object.fromEntries(Object.entries(sources).map(([path, text]) => [root === "" ? path : `${root}/${path}`, text]))
    const fixture = repository(files)
    try {
      writeIndex(fixture, ["src\\value.ts", "src\\main.ts", ...invalid], root)
      const read = fixture.read()
      expect(read.catalog.nodes.filter((node) => node.indexed).map((node) => node.id)).toEqual(Object.keys(files).sort())
      expect(read.catalog.edges.filter((edge) => edge.relation === "depends-on")).toHaveLength(1)
      expect(read.catalog.coverage.reasons).toContain("unmapped-index-document-or-edge")
      expect(read.catalog.coverage.reasons).not.toContain("catalog-path-kind-conflict")
      expect(read.catalog.coverage.extraction.failedArtifacts).toBe(0)
    } finally { fixture.dispose() }
  }
})

test.if(process.platform === "win32")("Windows separator projection neither folds case nor decodes URI-looking components", () => {
  const fixture = repository()
  try {
    writeIndex(fixture, ["SRC\\value.ts", "src\\%2e%2e\\encoded.ts"])
    const read = fixture.read()
    expect(read.catalog.nodes.filter((node) => node.indexed).map((node) => node.id)).toEqual([
      "SRC/value.ts", "src/%2e%2e/encoded.ts",
    ])
    expect(read.catalog.nodes.find((node) => node.id === "src/value.ts")).toMatchObject({ tracked: true, indexed: false })
    expect(read.catalog.nodes.some((node) => node.id === "encoded.ts")).toBe(false)
  } finally { fixture.dispose() }
})

test.if(process.platform !== "win32")("a literal POSIX backslash file never becomes its slash-named neighbour", () => {
  const fixture = repository({ ...sources, "src\\value.ts": "export const distinct = 7\n" })
  try {
    writeIndex(fixture, ["src\\value.ts", "src\\main.ts"])
    const read = fixture.read()
    for (const path of ["src/value.ts", "src\\value.ts"]) {
      expect(read.catalog.nodes.find((node) => node.id === path)).toMatchObject({ tracked: true, indexed: false })
    }
    expect(read.catalog.coverage.extraction.indexedFiles).toBe(0)
    expect(read.catalog.edges.filter((edge) => edge.relation === "depends-on")).toEqual([])
    expect(read.catalog.coverage.reasons).toContain("unmapped-index-document-or-edge")
    expect(fixture.surface.verify({ kind: "dependency", target: symbol, scope: "src/main.ts" }))
      .toMatchObject({ state: "ok", ok: true, data: { verdict: "abstain" } })
  } finally { fixture.dispose() }
})

test("roots.json stays POSIX-only on Windows and POSIX readers", () => {
  const fixture = repository()
  try {
    writeIndex(fixture, [join("src", "value.ts"), join("src", "main.ts")], "")
    for (const root of ["packages\\unit", "C:/unit", "c:unit", "\\\\server\\unit", "../unit"]) {
      writeFileSync(join(fixture.root, ".atlas/index.d/roots.json"), JSON.stringify({ "ts.scip": root }))
      const read = fixture.read()
      expect(read.readManifest.index?.state).toBe("unreadable")
      expect(read.catalog.nodes.filter((node) => node.indexed)).toEqual([])
      expect(read.catalog.edges.filter((edge) => edge.relation === "depends-on")).toEqual([])
      expect(read.catalog.coverage.extraction.failedArtifacts).toBeGreaterThan(0)
      expect(fixture.surface.verify({ kind: "dependency", target: symbol, scope: "src/main.ts" }))
        .toMatchObject({ state: "ok", ok: true, data: { verdict: "abstain" } })
    }
  } finally { fixture.dispose() }
})
