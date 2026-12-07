// Canonical Core test-ci snapshot only; this file is not part of product G.
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFile, realpath } from "node:fs/promises"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { test } from "bun:test"

const root = path.resolve(import.meta.dirname, "../../..")
const candidate = "70b056ebace7ebde5fdecb5e5f507cf37b2a2fd9"
const productTree = "1d8610ab9fff065e06795515f15eedf42f2ef90c"
const freeze = "614081bb674a7316b71aafcbde0697fcbde1d7ad"
const wrapper = "packages/core/test/modular-copy-host-identity.test.ts"
const request = ".ci-run.json"
const expectedRequest = { package: "core", directory: "packages/core", runner: "bun",
  args: ["./test/modular-copy-host-identity.test.ts", "--timeout", "300000"], env: {} }
const sourcePins = {
  "packages/core/src/project-copy.ts": "aa567d066a034db2c5a04aeead1a9074635a49d2",
  "packages/core/src/project-copy/service.ts": "c58839494a7272b2fdc6186acb34e1593a104772",
  "packages/core/src/project-copy/error.ts": "308d1bdfb2bc1c48add78b0fc2128aa0db56802f",
  "packages/core/src/project-copy/strategies.ts": "30436ea6271897a775927e74fd33fb49f0a61345",
  "packages/core/src/project/copy.ts": "364b75af824fc453596d68f93e24062e8ef46793",
  "packages/core/src/project/copy-error.ts": "a1c71fdffc1ad50dac31cfcaf46b8b12eaf92ecf",
  "packages/core/src/project/copy-strategies.ts": "7228c5c7bfa86c0a5a455160f1e06ac9305e2178",
  "packages/core/src/host/session-execution.ts": "968240f2f934c15699f612730beb578a1ec340ae",
  "packages/core/src/session/execution/local.ts": "6a4b4a2ac9e5a319ed7606347356af136c26fc7a",
  "packages/core/src/location-services.ts": "9afd78a62598b3ae38b557fbcc0e023b54f01e82",
  "packages/server/src/handlers/project-copy.ts": "2354273a934981693e87ac7b10950b485f3c0782",
  "packages/server/src/routes.ts": "70ad073d310d48ddf01435807714645bf1650cf5",
  "packages/core/package.json": "c342fec525cc15c26b523cad55d101b062c6add3",
  "packages/core/src/effect/app-node.ts": "e8112f921ad7a7dcefbf6985c24995df1855c96b",
  "packages/core/src/effect/layer-node.ts": "a61e5a75d80911111c24a1204e10e03edbf64bca",
  "packages/schema/src/project-copy.ts": "850b87bcb35654013ad247ebf0fe0c0b03943739",
  "packages/schema/src/project-directories.ts": "e6cbde86499bcc38afa52c55f5381ce337d110b9",
  "packages/core/src/schema.ts": "c2dbf663b11e95b54e2ea5fd61c580d7b273bd91",
  "packages/core/src/project.ts": "bbedbbf34cbc5b431538db37993c0cc0830fa393",
  "packages/core/src/project/directories.ts": "8f5057bf77715e9f712f40ed99adadaaf00c14b3",
  "packages/core/src/session/execution.ts": "3ed950f9413ae75e7d4cacb0323a983097d37575",
  "packages/core/src/session/schema.ts": "7f9d46d97a61d7e661f319ec2eb5c47e663d64cd",
  "packages/core/src/session/execution/fence.ts": "d015eb408fcab75ed66f3b0f7103b7c6b7fb5e70"
}
const provenancePins = {
  ".github/workflows/test-ci.yml": "a245135c6e892559c17ab3dd0b01c6445b9eb558",
  "packages/core/bunfig.toml": "73901b177ab7f2ddb0ed6ab75802cf6904698649",
  "packages/core/test/preload.ts": "d23f2798fbbcf7fec5d91544e99907907f91f566",
  "script/test-guard.ts": "75361bc45c254c9c61703fafa7b9b8648c68d5e3",
  "script/test-omni-control.ts": "f4ce0a8f298d79a874262010bc2ac19ebf67a5dd",
  "bun.lock": "5c32b20707d94637fe3cc0867d403975b82afbbd"
}
const frozenPins = {
  "packages/core/src/project/copy.ts": "9cfd7e0e0cac1fbc7ab10a976bbea71959dbd948",
  "packages/core/src/project/copy-error.ts": "308d1bdfb2bc1c48add78b0fc2128aa0db56802f",
  "packages/core/src/project/copy-strategies.ts": "fa94021cc1ea49fa62a3f4c1b04a6dfe4d026518",
  "packages/core/src/session/execution/local.ts": "82570dac923da9734aba868d279631ba6384b064"
}
const hash = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex")
const blob = (bytes: Uint8Array) => createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex")
function git(...args: string[]) {
  const result = Bun.spawnSync(["timeout", "--signal=TERM", "--kill-after=2s", "120s", "git", "--no-replace-objects", ...args], {
    cwd: root, stdout: "pipe", stderr: "pipe",
  })
  assert.equal(result.exitCode, 0, result.stderr.toString())
  return result.stdout
}
const text = (...args: string[]) => git(...args).toString().trim()

test("frozen ProjectCopy and Local provider bindings keep their schemas, errors, ownership and consumers", async () => {
  assert.equal(process.platform, "linux")
  assert.equal(process.env.CI, "true")
  assert.equal(process.env.GITHUB_ACTIONS, "false")
  assert.equal(process.env.RUNNER_OS, "Linux")
  assert.match(process.env.GITHUB_REF_NAME ?? "", /^ci-run-linux-/)
  assert.equal(process.env.GUARDRAIL_APPROVED ?? "", "")
  const observedHead = text("rev-parse", "HEAD")
  assert.equal(observedHead, process.env.GITHUB_SHA)
  const observedRefs = text("for-each-ref", "--format=%(refname) %(objectname)")
  const shallowBefore = text("rev-parse", "--is-shallow-repository")
  assert.ok(["true", "false"].includes(shallowBefore))
  // Core requests lack the canonical Script history step. Fetch only this actual snapshot's bounded ancestry.
  if (shallowBefore === "true") git("fetch", "--no-tags", "--no-write-fetch-head", "--depth=32", "origin", observedHead)
  assert.equal(text("rev-parse", "HEAD"), observedHead)
  assert.equal(text("for-each-ref", "--format=%(refname) %(objectname)"), observedRefs)
  assert.deepEqual(text("rev-list", "--parents", "-n", "1", "HEAD").split(" "), [observedHead, candidate])
  const snapshotTree = text("rev-parse", "HEAD^{tree}")
  assert.equal(text("rev-parse", candidate + "^{tree}"), productTree)
  git("merge-base", "--is-ancestor", freeze, candidate)
  assert.deepEqual(text("diff", "--name-only", candidate, "HEAD", "--").split("\n").sort(), [request, wrapper].sort())
  assert.equal(text("ls-tree", "--name-only", candidate, "--", request, wrapper), "")
  for (const file of [request, wrapper]) assert.match(text("ls-tree", "HEAD", "--", file), /^100644 blob /)
  assert.equal(await readFile(path.join(root, request), "utf8"), JSON.stringify(expectedRequest))
  assert.equal(text("status", "--porcelain=v1", "--untracked-files=no"), "")
  const deltaArgs = ["diff", "--no-ext-diff", "--no-textconv", "--binary", "--no-renames", candidate, "HEAD", "--"]
  const deltaSha256 = hash(git(...deltaArgs))
  for (const [file, expected] of Object.entries({ ...sourcePins, ...provenancePins })) assert.equal(blob(await readFile(path.join(root, file))), expected, file)
  const coreManifest = JSON.parse(await readFile(path.join(root, "packages/core/package.json"), "utf8"))
  const privateExportKeys = ["./project/copy-error", "./project/copy-strategies", "./project-copy/service",
    "./project-copy/error", "./project-copy/strategies", "./session/execution/fence"]
  assert.ok(Object.keys(coreManifest.exports).every((key) => !key.includes("*")), "Private leaves must not be exposed by a wildcard")
  for (const key of privateExportKeys) assert.equal(Object.hasOwn(coreManifest.exports, key), false, key)
  const frozenSources: Record<string, string> = {}
  for (const [file, expected] of Object.entries(frozenPins)) {
    const bytes = git("show", freeze + ":" + file)
    assert.equal(blob(bytes), expected, file)
    frozenSources[file] = bytes.toString()
  }
  const { default: ts } = await import("typescript")
  function frozenRuntimeExports(file: string) {
    const source = ts.createSourceFile(file, frozenSources[file]!, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
    assert.equal(source.parseDiagnostics.length, 0, file)
    const names = new Set<string>()
    for (const statement of source.statements) {
      if (ts.isExportDeclaration(statement)) {
        if (statement.isTypeOnly) continue
        const clause = statement.exportClause
        assert.ok(clause, "Unqualified star export requires explicit review")
        if (ts.isNamespaceExport(clause)) names.add(clause.name.text)
        else for (const element of clause.elements) if (!element.isTypeOnly) names.add(element.name.text)
        continue
      }
      if (!ts.canHaveModifiers(statement) || !ts.getModifiers(statement)?.some((item) => item.kind === ts.SyntaxKind.ExportKeyword)) continue
      if (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) continue
      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) { assert.ok(ts.isIdentifier(declaration.name)); names.add(declaration.name.text) }
      } else if (ts.isClassDeclaration(statement) || ts.isFunctionDeclaration(statement)) {
        assert.ok(statement.name); names.add(statement.name.text)
      } else throw new Error("Unreviewed frozen export declaration: " + statement.getText(source))
    }
    return [...names].sort()
  }
  const expectedCopyKeys = frozenRuntimeExports("packages/core/src/project/copy.ts")
  assert.deepEqual(expectedCopyKeys, ["Copy", "CreateInput", "DestinationExistsError", "DirectoryUnavailableError", "DuplicateStrategyError", "Event",
    "InvalidDirectoryError", "ListEntry", "NAME_SYSTEM", "ProjectCopy", "RefreshInput", "RefreshResult", "RemoveInput", "Service",
    "SourceDirectoryNotFoundError", "StrategyID", "StrategyUnavailableError", "locationLayer", "nameFromReply", "namePrompt", "node", "refreshAfterBoot", "refreshNode"].sort())
  const expectedLocalKeys = frozenRuntimeExports("packages/core/src/session/execution/local.ts")
  assert.deepEqual(expectedLocalKeys, ["SessionExecutionLocal", "node"])
  console.log("COPY_HOST_IDENTITY_ADMISSION " + JSON.stringify({ candidate, productTree, snapshot: observedHead, snapshotTree, freeze,
    wrapper, wrapperSha256: hash(await readFile(path.join(root, wrapper))), request: expectedRequest, requestSha256: hash(await readFile(path.join(root, request))),
    deltaSha256, deltaEncoding: "SHA-256 of exact git diff bytes", sourcePins, provenancePins, frozenPins,
    privateLeafExports: { omittedKeys: privateExportKeys, wildcardExportsAbsent: true },
    history: { shallowBefore, fetchDepth: 32, boundedSeconds: 120, fetchedOnlyIfShallow: shallowBefore === "true", refsUnchanged: true },
    frozenRuntimeExports: { copy: expectedCopyKeys, local: expectedLocalKeys }, bun: Bun.version, typescript: ts.version }))
  const resolve = async (specifier: string, relative: string) => {
    const actual = await realpath(Bun.resolveSync(specifier, import.meta.dir))
    assert.equal(actual, await realpath(path.join(root, relative)))
    return { specifier, resolved: actual }
  }
  const resolutions = []
  try {
    assert.equal(process.env.ORCHESTRA_DB, ":memory:")
    const { Schema } = await import("effect")
    const oldCopy = await import("@orchestra/core/project/copy")
    const copy = await import("@orchestra/core/project-copy")
    const canonicalCopy = await import(pathToFileURL(path.join(root, "packages/core/src/project-copy/service.ts")).href)
    for (const module of [oldCopy, copy, canonicalCopy]) assert.deepEqual(Object.keys(module).sort(), expectedCopyKeys)
    for (const name of expectedCopyKeys) { assert.strictEqual(oldCopy[name], canonicalCopy[name], name); assert.strictEqual(copy[name], canonicalCopy[name], name) }
    assert.strictEqual(copy.ProjectCopy, canonicalCopy)
    assert.strictEqual(copy.ProjectCopy.ProjectCopy, canonicalCopy)
    resolutions.push(await resolve("@orchestra/core/project/copy", "packages/core/src/project/copy.ts"), await resolve("@orchestra/core/project-copy", "packages/core/src/project-copy.ts"))
    const oldError = await import(pathToFileURL(path.join(root, "packages/core/src/project/copy-error.ts")).href)
    const canonicalError = await import(pathToFileURL(path.join(root, "packages/core/src/project-copy/error.ts")).href)
    const oldStrategies = await import(pathToFileURL(path.join(root, "packages/core/src/project/copy-strategies.ts")).href)
    const canonicalStrategies = await import(pathToFileURL(path.join(root, "packages/core/src/project-copy/strategies.ts")).href)
    for (const module of [oldError, canonicalError]) assert.deepEqual(Object.keys(module).sort(), frozenRuntimeExports("packages/core/src/project/copy-error.ts"))
    for (const module of [oldStrategies, canonicalStrategies]) assert.deepEqual(Object.keys(module).sort(), frozenRuntimeExports("packages/core/src/project/copy-strategies.ts"))
    assert.strictEqual(oldError.DirectoryUnavailableError, canonicalError.DirectoryUnavailableError)
    assert.strictEqual(copy.DirectoryUnavailableError, canonicalError.DirectoryUnavailableError)
    assert.strictEqual(oldStrategies.makeGitWorktreeStrategy, canonicalStrategies.makeGitWorktreeStrategy)
    const schemaCopy = await import("@orchestra/schema/project-copy")
    const schemaDirectories = await import("@orchestra/schema/project-directories")
    for (const name of ["StrategyID", "CreateInput", "RemoveInput", "Copy"]) assert.strictEqual(copy[name], schemaCopy[name], name)
    assert.strictEqual(copy.Event, schemaDirectories.Event)
    const { AbsolutePath } = await import("@orchestra/core/schema")
    const { Project } = await import("@orchestra/core/project")
    const directory = AbsolutePath.make("/tmp/a45-identity")
    const projectID = Project.ID.make("a45-identity")
    const strategy = copy.StrategyID.make("git_worktree")
    const samples = {
      StrategyID: strategy,
      CreateInput: { projectID, strategy, sourceDirectory: directory, directory, name: "identity" },
      RemoveInput: { projectID, directory, force: true }, Copy: { directory },
      RefreshInput: { projectID }, RefreshResult: { updated: [directory], removed: [] }, ListEntry: { directory, type: "root" },
    }
    const schemas = []
    for (const [name, sample] of Object.entries(samples)) {
      assert.ok(copy[name].ast)
      assert.strictEqual(oldCopy[name].ast, copy[name].ast)
      assert.strictEqual(canonicalCopy[name].ast, copy[name].ast)
      assert.equal(Schema.is(copy[name])(sample), true, name)
      assert.deepEqual(Schema.decodeUnknownSync(copy[name])(sample), sample, name)
      schemas.push({ name, strictSchemaAndAstIdentity: true, actualSchemaAcceptedAndDecoded: true })
    }
    const identifiers = { CreateInput: "ProjectCopy.CreateInput", RemoveInput: "ProjectCopy.RemoveInput", Copy: "ProjectCopy.Copy",
      RefreshInput: "ProjectCopy.RefreshInput", RefreshResult: "ProjectCopy.RefreshResult", ListEntry: "ProjectCopy.ListEntry" }
    const identifierEvidence = []
    for (const [name, expected] of Object.entries(identifiers)) {
      assert.equal(copy[name].ast.annotations?.identifier, expected)
      identifierEvidence.push({ name, expected, actual: copy[name].ast.annotations.identifier })
    }
    const errorInputs = {
      SourceDirectoryNotFoundError: { directory }, DestinationExistsError: { directory }, DirectoryUnavailableError: { directory },
      InvalidDirectoryError: { directory }, StrategyUnavailableError: { strategy }, DuplicateStrategyError: { strategy },
    }
    const errors = []
    const constructors = new Set()
    for (const [name, input] of Object.entries(errorInputs)) {
      const constructor = copy[name], instance = new constructor(input)
      assert.strictEqual(constructor, oldCopy[name]); assert.strictEqual(constructor, canonicalCopy[name])
      assert.strictEqual(constructor.ast, oldCopy[name].ast)
      assert.strictEqual(Object.getPrototypeOf(instance), constructor.prototype)
      assert.ok(instance instanceof oldCopy[name] && instance instanceof canonicalCopy[name])
      assert.equal(instance._tag, "ProjectCopy." + name)
      assert.equal(constructor.identifier, instance._tag)
      assert.equal(constructor.ast.annotations?.identifier, instance._tag)
      assert.equal(Schema.is(constructor)(instance), true)
      const decoded = Schema.decodeUnknownSync(constructor)({ ...input, _tag: instance._tag })
      assert.ok(decoded instanceof constructor)
      assert.equal(decoded._tag, instance._tag)
      assert.throws(() => Schema.decodeUnknownSync(constructor)({ ...input, _tag: "Wrong.Identity" }))
      constructors.add(constructor)
      errors.push({ name, tag: instance._tag, identifier: constructor.identifier, astIdentifier: constructor.ast.annotations.identifier,
        strictConstructorAndAstIdentity: true, classAndSchemaAccepted: true, actualSchemaDecoding: true, wrongTagRejected: true })
    }
    assert.equal(constructors.size, 6)
    const { Node } = await import("@orchestra/core/effect/app-node")
    const { FSUtil } = await import("@orchestra/core/fs-util")
    const { Git } = await import("@orchestra/core/git")
    const { ProjectDirectories } = await import("@orchestra/core/project/directories")
    const { EventV2 } = await import("@orchestra/core/event")
    const { Database } = await import("@orchestra/core/database/database")
    const { Location } = await import("@orchestra/core/location")
    assert.equal(copy.Service.key, "@orchestra/ProjectCopy")
    assert.strictEqual(copy.node.service, copy.Service)
    assert.equal(copy.node.name, copy.Service.key)
    assert.equal(copy.node.kind, "layer")
    assert.strictEqual(copy.node.tag, Node.tags.values.location)
    assert.strictEqual(copy.node.implementation, copy.locationLayer)
    const copyDependencies = [FSUtil.node, Git.node, ProjectDirectories.node, EventV2.node, Database.node]
    assert.equal(copy.node.dependencies.length, copyDependencies.length)
    copyDependencies.forEach((node, index) => assert.strictEqual(copy.node.dependencies[index], node))
    assert.strictEqual(ProjectDirectories.node.tag, Node.tags.values.global)
    assert.equal(copy.refreshNode.kind, "layer")
    assert.equal(copy.refreshNode.name, "project-copy-refresh")
    assert.strictEqual(copy.refreshNode.tag, Node.tags.values.location)
    assert.equal(copy.refreshNode.dependencies.length, 2)
    assert.strictEqual(copy.refreshNode.dependencies[0], copy.node)
    assert.strictEqual(copy.refreshNode.dependencies[1], Location.node)
    const { locationServices } = await import("@orchestra/core/location-services")
    assert.strictEqual(locationServices.dependencies[12], copy.node)
    assert.strictEqual(locationServices.dependencies[13], copy.refreshNode)
    assert.equal(locationServices.dependencies.filter((node) => node === copy.node).length, 1)
    assert.equal(locationServices.dependencies.filter((node) => node === copy.refreshNode).length, 1)
    const oldLocal = await import("@orchestra/core/session/execution/local")
    const local = await import("@orchestra/core/host/session-execution")
    const canonicalLocal = await import(pathToFileURL(path.join(root, "packages/core/src/host/session-execution.ts")).href)
    for (const module of [oldLocal, local, canonicalLocal]) assert.deepEqual(Object.keys(module).sort(), expectedLocalKeys)
    for (const name of expectedLocalKeys) { assert.strictEqual(oldLocal[name], canonicalLocal[name]); assert.strictEqual(local[name], canonicalLocal[name]) }
    assert.strictEqual(local, canonicalLocal)
    assert.strictEqual(local.SessionExecutionLocal, canonicalLocal)
    assert.strictEqual(local.SessionExecutionLocal.SessionExecutionLocal, canonicalLocal)
    resolutions.push(await resolve("@orchestra/core/session/execution/local", "packages/core/src/session/execution/local.ts"),
      await resolve("@orchestra/core/host/session-execution", "packages/core/src/host/session-execution.ts"))
    const { SessionExecution } = await import("@orchestra/core/session/execution")
    const { SessionStore } = await import("@orchestra/core/session/store")
    const { LocationServiceMap } = await import("@orchestra/core/location-service-map")
    const { SessionExecutionFence } = await import(pathToFileURL(path.join(root, "packages/core/src/session/execution/fence.ts")).href)
    const { SessionSchema } = await import("@orchestra/core/session/schema")
    assert.equal(SessionExecution.Service.key, "@orchestra/v2/SessionExecution")
    assert.equal(SessionExecution.node.kind, "unbound")
    assert.equal(local.node.kind, "layer")
    assert.notStrictEqual(local.node, SessionExecution.node)
    assert.strictEqual(local.node.service, SessionExecution.Service)
    assert.strictEqual(SessionExecution.node.service, SessionExecution.Service)
    assert.equal(local.node.name, SessionExecution.Service.key)
    assert.strictEqual(local.node.tag, Node.tags.values.global)
    assert.strictEqual(SessionExecution.node.tag, Node.tags.values.global)
    assert.ok(local.node.implementation)
    assert.notStrictEqual(local.node.implementation, SessionExecution.noopLayer)
    const localDependencies = [SessionStore.node, LocationServiceMap.node, Database.node, SessionExecutionFence.node]
    assert.equal(local.node.dependencies.length, localDependencies.length)
    localDependencies.forEach((node, index) => assert.strictEqual(local.node.dependencies[index], node))
    const missing = new SessionExecution.MissingSessionError({ sessionID: SessionSchema.ID.make("ses_a46_identity") })
    assert.equal(missing._tag, "SessionExecution.MissingSessionError")
    assert.equal(SessionExecution.MissingSessionError.identifier, missing._tag)
    assert.equal(SessionExecution.MissingSessionError.ast.annotations?.identifier, missing._tag)
    assert.equal(Schema.is(SessionExecution.MissingSessionError)(missing), true)
    const { Host } = await import("@orchestra/core/host")
    assert.throws(() => Host.merge([{ id: "identity-control", nodes: [local.node] }]), /Host contribution may not own @orchestra\/v2\/SessionExecution/)
    console.log("COPY_HOST_IDENTITY_RESULT " + JSON.stringify({ candidate, productTree, snapshot: observedHead, resolutions,
      copy: { exportKeys: expectedCopyKeys, canonicalNamespaceSelfIdentity: true, schemas, identifierEvidence, errors,
        strategyFunctionIdentity: true, schemaEventIdentity: true, serviceKey: copy.Service.key, tag: copy.node.tag,
        nodeDependencies: copy.node.dependencies.map((node) => node.name), refreshDependencies: copy.refreshNode.dependencies.map((node) => node.name),
        locationConsumerPositions: [12, 13], oneNodeAndRefreshConsumer: true },
      local: { exportKeys: expectedLocalKeys, canonicalNamespaceSelfIdentity: true, nodeIdentity: true, serviceKey: local.node.service.key,
        tag: local.node.tag, nodeDependencies: local.node.dependencies.map((node) => node.name), portKind: SessionExecution.node.kind,
        providerKind: local.node.kind, distinctFromNoopImplementation: true, missingSessionSchemaTag: missing._tag, hostRejectsProviderContribution: true },
      limits: "Binding/schema/node identity and real Host reservation only. No replacement service, layer acquisition, native spawn or lifecycle claim; real Core/Server suites and graph witness qualify those separately." }))
  } finally {
    const after = { head: text("rev-parse", "HEAD"), tree: text("rev-parse", "HEAD^{tree}"), parent: text("rev-parse", "HEAD^"),
      trackedStatus: text("status", "--porcelain=v1", "--untracked-files=no"), deltaSha256: hash(git(...deltaArgs)) }
    console.log("COPY_HOST_IDENTITY_FINISH " + JSON.stringify({ candidate, productTree, snapshotTree, after }))
    assert.equal(after.head, observedHead)
    assert.equal(after.tree, snapshotTree)
    assert.equal(after.parent, candidate)
    assert.equal(after.trackedStatus, "")
    assert.equal(after.deltaSha256, deltaSha256)
  }
}, 300_000)
