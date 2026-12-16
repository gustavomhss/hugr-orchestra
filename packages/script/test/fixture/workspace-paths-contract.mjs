import { strictEqual, deepStrictEqual, throws } from "node:assert/strict"
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

const modules = [
  { alias: "orchestra", kind: "bun", scope: ".", name: "orchestra", path: "products/server" },
  { alias: "maestro-arsenal", kind: "bun", scope: ".", name: "@orchestra/maestro-arsenal", path: "tools/arsenal" },
  { alias: "omni/bindings/node", kind: "bun", scope: ".", name: "hugr-fabric", path: "bindings/node" },
]
const toolchain = {
  format: 1,
  roots: {
    omni: { path: "native/engine", manifest: "Cargo.toml" },
    atlas: { path: "domains/atlas", manifest: "package.json" },
  },
}

function fixture(run) {
  const directory = realpathSync(mkdtempSync(path.join(tmpdir(), "workspace-paths-")))
  const root = path.join(directory, "source")
  const outside = path.join(directory, "outside")
  mkdirSync(outside)
  mkdirSync(path.join(root, "script"), { recursive: true })
  writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "ambiguous-workspace" }))
  writeFileSync(path.join(root, "script/module-registry.json"), JSON.stringify({ format: 1, modules }))
  writeFileSync(path.join(root, "script/toolchain-registry.json"), JSON.stringify(toolchain))
  modules.forEach((entry) => {
    mkdirSync(path.join(root, entry.path), { recursive: true })
    writeFileSync(path.join(root, entry.path, "package.json"), JSON.stringify({ name: entry.name }))
  })
  Object.values(toolchain.roots).forEach((entry) => {
    mkdirSync(path.join(root, entry.path), { recursive: true })
    writeFileSync(path.join(root, entry.path, entry.manifest), entry.manifest === "Cargo.toml" ? "[workspace]\n" : "{}")
  })
  try {
    run(root, outside)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

export function registerWorkspacePathContracts(register, WorkspacePaths) {
  register("discovers physical source ancestors using both regular markers, including file starts", () => {
    fixture((root, outside) => {
      const nested = path.join(root, "products/server")
      strictEqual(WorkspacePaths.findRoot(nested), root)
      strictEqual(WorkspacePaths.findRoot(path.join(nested, "package.json")), root)
      const linked = path.join(outside, "source-link")
      symlinkSync(root, linked, "junction")
      strictEqual(WorkspacePaths.findRoot(path.join(linked, "products/server")), root)
      writeFileSync(path.join(outside, "package.json"), JSON.stringify({ name: "ambiguous-workspace" }))
      throwsMessage(() => WorkspacePaths.findRoot(outside), "WORKSPACE_ROOT_NOT_FOUND")
    })
  })

  register("resolves relocated registered identities and distinguishes native domains from the binding", () => {
    fixture((root) => {
      const workspace = WorkspacePaths.make(root)
      strictEqual(workspace.root, root)
      strictEqual(workspace.module("maestro-arsenal"), path.join(root, "tools/arsenal"))
      strictEqual(workspace.module("@orchestra/maestro-arsenal"), workspace.module("maestro-arsenal"))
      strictEqual(workspace.module("hugr-fabric"), path.join(root, "bindings/node"))
      strictEqual(workspace.domain("omni"), path.join(root, "native/engine"))
      strictEqual(workspace.domain("atlas"), path.join(root, "domains/atlas"))
      deepStrictEqual(workspace.entries.map((entry) => entry.path), modules.map((entry) => path.join(root, entry.path)))
      throwsMessage(() => workspace.module("server"), "MODULE_NOT_FOUND")
      writeFileSync(path.join(root, "script/module-registry.json"), "{}")
      strictEqual(workspace.module("orchestra"), path.join(root, "products/server"))
      throwsMessage(() => WorkspacePaths.make(root), "MODULE_REGISTRY_FORMAT_INVALID")
    })
  })

  register("rejects stale identities and missing module or domain manifests", () => {
    fixture((root) => {
      const manifest = path.join(root, "products/server/package.json")
      writeFileSync(manifest, '{"name":"other"}')
      throwsMessage(() => WorkspacePaths.make(root), "WORKSPACE_MANIFEST_NAME_MISMATCH:orchestra")
      rmSync(manifest)
      throwsMessage(() => WorkspacePaths.make(root), "WORKSPACE_PATH_MISSING")
      writeFileSync(manifest, '{"name":"orchestra"}')
      rmSync(path.join(root, "native/engine/Cargo.toml"))
      throwsMessage(() => WorkspacePaths.make(root), "WORKSPACE_PATH_MISSING:native/engine/Cargo.toml")
    })
  })

  register("rejects invalid catalog paths, escaped modules and conflicting selectors", () => {
    fixture((root, outside) => {
      const registry = path.join(root, "script/module-registry.json")
      writeFileSync(registry, JSON.stringify({ format: 1, modules: modules.map((entry) => ({ ...entry, path: `../${entry.path}` })) }))
      throwsMessage(() => WorkspacePaths.make(root), "MODULE_REGISTRY_PATH_INVALID")
      writeFileSync(registry, JSON.stringify({ format: 1, modules: modules.map((entry) => entry.alias === "maestro-arsenal" ? { ...entry, alias: "orchestra" } : entry) }))
      throwsMessage(() => WorkspacePaths.make(root), "MODULE_REGISTRY_ALIAS_DUPLICATE")
      writeFileSync(registry, JSON.stringify({ format: 1, modules: modules.map((entry) => entry.alias === "orchestra" ? { ...entry, alias: "hugr-fabric" } : entry) }))
      throwsMessage(() => WorkspacePaths.make(root), "WORKSPACE_SELECTOR_AMBIGUOUS:hugr-fabric")
      writeFileSync(registry, JSON.stringify({ format: 1, modules }))
      rmSync(path.join(root, "products/server"), { recursive: true })
      writeFileSync(path.join(outside, "package.json"), '{"name":"orchestra"}')
      symlinkSync(outside, path.join(root, "products/server"), "junction")
      throwsMessage(() => WorkspacePaths.make(root), "WORKSPACE_PATH_ESCAPED:products/server/package.json")
    })
  })

  register("rejects incomplete toolchain registries and symlinked source markers", () => {
    fixture((root, outside) => {
      const registry = path.join(root, "script/toolchain-registry.json")
      writeFileSync(registry, JSON.stringify({ ...toolchain, format: 2 }))
      throwsMessage(() => WorkspacePaths.make(root), "WORKSPACE_TOOLCHAIN_REGISTRY_INVALID")
      writeFileSync(registry, JSON.stringify({ format: 1, roots: { omni: toolchain.roots.omni } }))
      throwsMessage(() => WorkspacePaths.make(root), "WORKSPACE_TOOLCHAIN_ENTRY_INVALID:atlas")
      writeFileSync(registry, JSON.stringify({ format: 1, roots: { ...toolchain.roots, omni: { ...toolchain.roots.omni, manifest: "package.json" } } }))
      throwsMessage(() => WorkspacePaths.make(root), "WORKSPACE_TOOLCHAIN_ENTRY_INVALID:omni")
      writeFileSync(registry, JSON.stringify(toolchain))
      const manifest = path.join(root, "products/server/package.json")
      const linked = path.join(root, "products/server/identity.json")
      writeFileSync(linked, '{"name":"orchestra"}')
      rmSync(manifest)
      symlinkSync(linked, manifest)
      throwsMessage(() => WorkspacePaths.make(root), "WORKSPACE_MANIFEST_NOT_REGULAR:products/server/package.json")
      rmSync(path.join(root, "script/module-registry.json"))
      writeFileSync(path.join(outside, "registry.json"), JSON.stringify({ format: 1, modules }))
      symlinkSync(path.join(outside, "registry.json"), path.join(root, "script/module-registry.json"))
      throwsMessage(() => WorkspacePaths.findRoot(root), "WORKSPACE_ROOT_NOT_FOUND")
    })
  })

  register("rejects lexical escapes, physical escapes and nonregular manifests", () => {
    fixture((root, outside) => {
      const registry = path.join(root, "script/toolchain-registry.json")
      writeFileSync(registry, JSON.stringify({ ...toolchain, roots: { ...toolchain.roots, omni: { path: "../outside", manifest: "Cargo.toml" } } }))
      throwsMessage(() => WorkspacePaths.make(root), "WORKSPACE_PATH_INVALID")
      writeFileSync(registry, JSON.stringify(toolchain))
      const native = path.join(root, "native/engine")
      rmSync(native, { recursive: true })
      writeFileSync(path.join(outside, "Cargo.toml"), "[workspace]\n")
      symlinkSync(outside, native, "junction")
      throwsMessage(() => WorkspacePaths.make(root), "WORKSPACE_PATH_ESCAPED")
      rmSync(native, { recursive: true })
      strictEqual(readFileSync(path.join(outside, "Cargo.toml"), "utf8"), "[workspace]\n")
      mkdirSync(native)
      mkdirSync(path.join(native, "Cargo.toml"))
      throwsMessage(() => WorkspacePaths.make(root), "WORKSPACE_MANIFEST_NOT_REGULAR")
      rmSync(path.join(native, "Cargo.toml"), { recursive: true })
      symlinkSync(path.join(outside, "Cargo.toml"), path.join(native, "Cargo.toml"))
      throwsMessage(() => WorkspacePaths.make(root), "WORKSPACE_PATH_ESCAPED")
    })
  })
}

function throwsMessage(run, fragment) {
  throws(run, (error) => error instanceof Error && error.message.includes(fragment))
}
