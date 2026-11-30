import { deepStrictEqual, equal, ok, throws } from "node:assert/strict"
import { createHash } from "node:crypto"
import { lstatSync, readFileSync, readlinkSync, realpathSync } from "node:fs"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Database } from "bun:sqlite"
import { Effect, Layer, Schema } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { GitCli } from "@orchestra/core/git-cli"
import { AppProcess } from "@orchestra/core/process"
import { Project } from "@orchestra/core/project"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"
import { AuthoringStore } from "@orchestra/relay/authoring/store"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import type { RelaySprint } from "@orchestra/schema/relay-sprint"
import { GovernanceRecordsV2 } from "../../src/v2/governance/records"
import { WorkflowRelayV2 } from "../../src/v2/workflow/relay"
import { SolWorkflowCatalog } from "./verify-sol-workflow-catalog"

const input = Bun.argv[2]
const authoring = Bun.argv[3]
const nativeDB = Bun.argv[4]
const planID = Bun.argv[5]
const expectedSession = Bun.argv[6]
const checkSyntheticNativeBinding = process.env.ORCHESTRA_SOL_NATIVE_BINDING_NEGATIVE === "1"
const checkNativeSessionScope = process.env.ORCHESTRA_SOL_NATIVE_SESSION_NEGATIVE === "1"
if (
  process.env.GITHUB_ACTIONS !== "true" || process.env.RUNNER_OS !== "Linux" ||
  process.platform !== "linux" || !input || !authoring || !nativeDB
) throw new Error("A verified Actions Linux checkout and copied authoring store are required.")
if (Boolean(planID) !== Boolean(expectedSession) || Bun.argv.length > 7)
  throw new Error("Pass both the native plan ID and its expected Session ID, or omit both for preflight.")
if ((checkSyntheticNativeBinding || checkNativeSessionScope) && !planID)
  throw new Error("The native plan controls require a real positive native plan ID and Session.")

const sha = Schema.String.check(Schema.isPattern(/^[a-f0-9]{40}$/))
const manifest = Schema.decodeUnknownSync(Schema.Struct({
  head: sha,
  tree: sha,
  originalSource: sha,
  originalTest: sha,
  guardBase: sha,
  worktree: Schema.String,
}))(await Bun.file(input).json(), { onExcessProperty: "error" })
const worktree = "/home/runner/work/hugr-orchestra/hugr-orchestra"
const originalSource = "e1efeec56ffc06ecfadfd902911f1a42d6de13fd"
const originalTest = "58d6e3c06a221e6ff4cdde12e36c7f2bdaa92e17"
const guardBase = "d9785b747627c52e97b7647e94872973fb840c80"
const writePaths = ["packages/tui/src/util/error.ts", "packages/tui/test/util/error.test.ts"]
equal(manifest.worktree, worktree)
equal(manifest.originalSource, originalSource, "Manifest original source blob does not match the pin")
equal(manifest.originalTest, originalTest, "Manifest original test blob does not match the pin")
equal(manifest.guardBase, guardBase, "Manifest guard base does not match the pin")

const gitLayer = AppNodeBuilder.build(GitCli.node) as Layer.Layer<GitCli.Service>
await verifyCheckout()

const projectID = Project.ID.make("6d2de99a197af9c167f4291bc31321b4dd341c0c")
const documentID = "894f3fb3-d039-4286-95b0-bc612a133ea1"
const nativeBindingMismatch = "Native workflow binding differs from the acquired materialization"
const nativeSessionMismatch = "Native plan does not belong to the expected Session"

const catalogPins = planID && expectedSession ? SolWorkflowCatalog.requireNativeCatalogPins(
  process.env.ORCHESTRA_SOL_CATALOG_AFTER_SEQ, process.env.ORCHESTRA_SOL_CATALOG_CALL_EVENT,
) : undefined
const nativePlan = planID && expectedSession ? readPositiveNativePlan(nativeDB, planID, expectedSession) : undefined
// Require actual native discovery in the original Session before this new plan binds any literal values.
const nativeCatalogDiscovery = nativePlan && expectedSession && catalogPins ? SolWorkflowCatalog.readNativeWorkflowCatalog(nativeDB, {
  sessionID: expectedSession,
  planID: nativePlan.id,
  caseHead: manifest.head,
  caseTree: manifest.tree,
  ...catalogPins,
}) : undefined
const parameters = {
  SOL_PLAN_HEAD: manifest.head,
  SOL_PLAN_TREE: manifest.tree,
  SOL_BASE_SOURCE_BLOB: originalSource,
  SOL_BASE_TEST_BLOB: originalTest,
  SOL_GUARD_BASE: guardBase,
  SOL_WORKTREE: worktree,
}
if (nativeCatalogDiscovery) deepStrictEqual(Object.keys(parameters).toSorted(), nativeCatalogDiscovery.parameterNames)
const port = {
  projectID,
  acceptance: WorkflowRelayV2.ACCEPTANCE_CONTROLS,
  use: <A, E>(read: (store: Pick<AuthoringStore.Interface, "get" | "version" | "documents">) => Effect.Effect<A, E>) =>
    Effect.scoped(AuthoringStore.open(authoring, projectID).pipe(Effect.flatMap(read))),
  skills: () => Effect.die("The pinned publication uses no external skills."),
} satisfies RelayWorkflowBinding.PublicationPort
const discovered = (await Effect.runPromise(RelayWorkflowBinding.catalog(port))).find((entry) => entry.id === documentID)
ok(discovered && !discovered.reason, "The exact SOL publication must be runnable in discovery")
equal(discovered.publishedVersionID, SolWorkflowCatalog.versionID)
const materialized = await Effect.runPromise(RelayWorkflowBinding.acquire({
  projectID,
  documentID,
  parameters,
  writePaths,
  port,
}))
const publication = materialized.definition.publication
equal(publication.projectID, projectID)
equal(publication.documentID, documentID)
equal(publication.activeVersionID, "ccb17349-52dd-41a1-ab0b-a87e673b80c4")
equal(publication.livePublicationChecksum, "88cf3683a770f2d90d7a3b85f10ca15e7244feddf2c02f59977b149fbcca0a56")
equal(publication.immutableVersionBodyChecksum, "2dbd699ea7e0be4e7ff74732143dd271549a00fd2586aebbf5bbf73e685ebc6a")
deepStrictEqual(materialized.definition.parameters, parameters)
deepStrictEqual(materialized.definition.writePaths, writePaths)
deepStrictEqual(materialized.definition.resolvedSkills, [])
equal(materialized.definition.knowledge, undefined)
verifySprint(materialized.sprint)
deepStrictEqual(materialized.bytes, Buffer.from(JSON.stringify(materialized.sprint)))
deepStrictEqual(materialized.definition.materialization, {
  schemaIdentifier: "RelaySprint.Sprint",
  digest: "a4638baede7d8abd5e4831edd96478ac6f85d2982f97e4936b7476dcf9d3c634",
  byteLength: 25388,
})
equal(RelayWorkflowBinding.digest(materialized.bytes), materialized.definition.materialization.digest)
equal(materialized.bytes.length, materialized.definition.materialization.byteLength)
if (nativePlan) deepStrictEqual(nativePlan.workflowBinding, materialized.definition, nativeBindingMismatch)
const nativeControls = (checkSyntheticNativeBinding || checkNativeSessionScope) && nativePlan && nativeCatalogDiscovery
  ? await verifyNativeControls(input, authoring, nativeDB, nativePlan, nativeCatalogDiscovery)
  : null
const negativeControls = process.env.ORCHESTRA_SOL_MATERIALIZATION_NEGATIVE === "1"
  ? verifyRejectedChanges(materialized.sprint)
  : []
await verifyCheckout()

console.log(JSON.stringify({
  result: "PASS",
  method: "Read-only exact checkout and published Relay acquisition through the installed Orchestra binding code",
  nativePlanCompared: planID ?? null,
  nativeSessionCompared: expectedSession ?? null,
  nativeCatalogDiscovery: nativeCatalogDiscovery ?? null,
  nativeCatalogPinControls: nativeControls?.catalogPins ?? null,
  syntheticNativeBindingControl: nativeControls?.binding ?? null,
  nativeSessionLookupControl: nativeControls?.session ?? null,
  negativeControls,
  definition: materialized.definition,
  controls: materialized.sprint.work_packages.map((step) => ({
    id: step.id,
    checkIDs: (step.checklist ?? []).map((control) => control.id),
  })),
  actions: { run: process.env.GITHUB_RUN_ID, attempt: process.env.GITHUB_RUN_ATTEMPT, job: process.env.ORCHESTRA_REVIEW_CI_JOB_ID },
}))

function verifyCheckout() {
  return Effect.runPromise(Effect.gen(function* () {
    const cli = yield* GitCli.Service
    const gitBytes = (args: string[]) => cli.run(args, { cwd: worktree, env: { GIT_NO_REPLACE_OBJECTS: "1" } }).pipe(Effect.map((result) => {
      ok(result.exitCode === 0 && !result.truncated, `Cannot verify Git state with ${args[0]}`)
      return result.stdout
    }))
    const git = (args: string[]) => gitBytes(args).pipe(Effect.map((bytes) => bytes.toString("utf8").trim()))
    equal(yield* git(["rev-parse", "--show-toplevel"]), worktree, "Canonical Git worktree root mismatch")
    equal(yield* git(["rev-parse", "HEAD"]), manifest.head, "Checkout HEAD does not match the manifest")
    equal(yield* git(["rev-parse", "HEAD^{tree}"]), manifest.tree, "Checkout tree does not match the manifest")
    ok((yield* git(["status", "--porcelain=v1", "--untracked-files=all", "--ignore-submodules=none"])) === "",
      "Canonical checkout contains staged, unstaged or visible untracked changes")
    equal(yield* git(["merge-base", guardBase, "HEAD"]), guardBase, "Pinned guard base is not an ancestor")
    const expectedBlobs = [originalSource, originalTest].join("\n")
    for (const revision of ["HEAD", guardBase]) {
      equal(yield* git(["rev-parse", ...writePaths.map((file) => `${revision}:${file}`)]), expectedBlobs,
        "Pinned original blobs do not match")
    }
    equal(yield* git(["hash-object", "--no-filters", "--", ...writePaths]), expectedBlobs,
      "The checkout does not contain the original file bytes")
    verifyTrackedCheckout(
      yield* gitBytes(["ls-tree", "-r", "-z", "--full-tree", "HEAD"]),
      yield* gitBytes(["ls-files", "--stage", "-v", "-z"]),
    )
  }).pipe(Effect.provide(gitLayer)))
}

function verifyTrackedCheckout(tree: Buffer, index: Buffer) {
  const paths = new TextDecoder("utf-8", { fatal: true })
  const records = (bytes: Buffer) => {
    ok(bytes.at(-1) === 0, "Tracked checkout manifest must be nonempty and NUL-terminated")
    return paths.decode(bytes).slice(0, -1).split("\0")
  }
  const staged = records(index)
  ok(staged.every((entry) => entry.startsWith("H ")),
    "Canonical checkout contains assume-unchanged or skip-worktree index entries")
  const committed = records(tree).map((record) => {
    const separator = record.indexOf("\t")
    const entry = /^(100644|100755|120000) blob ([a-f0-9]{40})$/.exec(record.slice(0, separator))
    ok(entry?.[1] && entry[2] && separator >= 0, "Unsupported tracked entry in the canonical Git tree")
    return { mode: entry[1], blob: entry[2], name: record.slice(separator + 1) }
  })
  deepStrictEqual(staged.toSorted(), committed.map((entry) => `H ${entry.mode} ${entry.blob} 0\t${entry.name}`).toSorted(),
    "Canonical checkout index does not match the pinned tree")
  const checkedDirectories = new Set<string>()
  for (const entry of committed) {
    const file = path.resolve(worktree, entry.name)
    const directory = path.dirname(file)
    ok(entry.name && path.relative(worktree, file) === entry.name && !entry.name.startsWith("../"),
      "Invalid tracked path in the canonical Git tree")
    if (!checkedDirectories.has(directory)) {
      equal(realpathSync(directory), directory, "Tracked checkout directory is not physical")
      checkedDirectories.add(directory)
    }
    const stat = lstatSync(file)
    const mode = stat.isSymbolicLink() ? "120000" : !stat.isFile() ? undefined : stat.mode & 0o100 ? "100755" : "100644"
    equal(mode, entry.mode, `Canonical checkout tracked file type or mode differs at ${entry.name}`)
    const contents = stat.isSymbolicLink() ? readlinkSync(file, { encoding: "buffer" }) : readFileSync(file)
    equal(createHash("sha1").update(`blob ${contents.length}\0`).update(contents).digest("hex"), entry.blob,
      `Canonical checkout tracked raw bytes differ at ${entry.name}`)
  }
}

function readPositiveNativePlan(database: string, id: string, sessionID: string) {
  using db = new Database(database, { readonly: true, strict: true })
  return readNativePlan(db, id, sessionID)
}

function readNativePlan(db: Database, id: string, sessionID: string) {
  const entry = db.query<{ data: string; type: string; project_id: string }, [string, string]>(
    "select event.data, event.type, session.project_id from event join session on session.id = event.aggregate_id " +
    "where event.id = ? and event.aggregate_id = ?",
  ).get(id, sessionID)
  ok(entry, nativeSessionMismatch)
  equal(entry.project_id, projectID, "Native Session does not belong to the isolated project")
  equal(entry.type, "maestro.plan_revision.recorded.3")
  const plan = Schema.decodeUnknownSync(MaestroEvent.PlanRevision.RecordedV3.data)(JSON.parse(entry.data),
    { onExcessProperty: "error" })
  equal(plan.id, id)
  equal(plan.sessionID, sessionID)
  const { id: revisionID, revisionHash, createdAt: _, ...body } = plan
  equal(revisionID, `evt_maestro_plan_revision_${revisionHash}`)
  equal(GovernanceRecordsV2.hash(body), revisionHash)
  ok(plan.workflowBinding, "Native plan does not carry a workflow binding")
  return { ...plan, workflowBinding: plan.workflowBinding }
}

async function verifyNativeControls(
  manifestPath: string,
  authoringPath: string,
  database: string,
  realPlan: ReturnType<typeof readNativePlan>,
  realCatalog: ReturnType<typeof SolWorkflowCatalog.readNativeWorkflowCatalog>,
) {
  const directory = await mkdtemp(path.join(tmpdir(), "sol-native-binding-control-"))
  try {
    const copy = path.join(directory, "synthetic-native.sqlite")
    // The live database is a read-only snapshot source. Only the disposable copy receives a synthetic record.
    {
      using source = new Database(database, { readonly: true, strict: true })
      source.query("vacuum into ?").run(copy)
    }
    return {
      catalogPins: await verifyRejectedCatalogPins(manifestPath, authoringPath, copy, realCatalog),
      session: checkNativeSessionScope ? await verifyRejectedNativeSession(manifestPath, authoringPath, copy, realPlan) : null,
      binding: checkSyntheticNativeBinding ? await verifyRejectedNativeBinding(manifestPath, authoringPath, copy, realPlan) : null,
    }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

async function verifyRejectedCatalogPins(
  manifestPath: string,
  authoringPath: string,
  copy: string,
  current: ReturnType<typeof SolWorkflowCatalog.readNativeWorkflowCatalog>,
) {
  const historical = SolWorkflowCatalog.readHistoricalNativeCatalogCall(copy, current)
  const changedCallEvent = { afterSeq: current.afterSeq, callEventID: historical.call.id }
  const changedAfterSeq = { afterSeq: current.call.seq, callEventID: current.callEventID }
  for (const pins of [changedCallEvent, changedAfterSeq]) {
    await requireNativeVerifierRefusal(
      manifestPath, authoringPath, copy, current.planID, current.sessionID, SolWorkflowCatalog.catalogCallOutsideWindow, pins,
    )
  }
  const restored = SolWorkflowCatalog.readNativeWorkflowCatalog(copy, {
    sessionID: current.sessionID,
    planID: current.planID,
    caseHead: current.caseHead,
    caseTree: current.caseTree,
    afterSeq: current.afterSeq,
    callEventID: current.callEventID,
  })
  deepStrictEqual(restored, current)
  const result = "REJECTED_AT_PINNED_CATALOG_WINDOW"
  return {
    planID: current.planID,
    sessionID: current.sessionID,
    caseHead: current.caseHead,
    caseTree: current.caseTree,
    changedCallEvent: {
      ...changedCallEvent,
      result,
      callSeq: historical.call.seq,
      successEventID: historical.success.id,
      successSeq: historical.success.seq,
    },
    changedAfterSeq: { ...changedAfterSeq, result },
    restored: { result: restored.result, afterSeq: restored.afterSeq, callEventID: restored.callEventID },
  }
}

async function verifyRejectedNativeSession(
  manifestPath: string,
  authoringPath: string,
  copy: string,
  realPlan: ReturnType<typeof readNativePlan>,
) {
  let comparisonPreparedInCopy = false
  {
    using db = new Database(copy, { strict: true })
    const other = selectComparisonSession(db, realPlan.sessionID)
    ok(other, "The copied store needs another actual Session in the isolated project")
    if (other.archivedAt === null) {
      // Exercise archive-aware lookup even when every real comparison Session is still open.
      // Only the disposable copy is changed, and it keeps the existing Session identity.
      equal(db.query("update session set time_archived = time_updated where id = ?").run(other.id).changes, 1)
      comparisonPreparedInCopy = true
    }
  }
  using db = new Database(copy, { readonly: true, strict: true })
  deepStrictEqual(readNativePlan(db, realPlan.id, realPlan.sessionID), realPlan)
  const other = selectComparisonSession(db, realPlan.sessionID)
  ok(other && other.archivedAt !== null, "The copied store must exercise a real archived comparison Session")
  // Passing the original unchanged plan to another valid Session must fail at the lookup,
  // even if a global lookup would still be rejected by the plan body's later Session check.
  await requireNativeVerifierRefusal(manifestPath, authoringPath, copy, realPlan.id, other.id, nativeSessionMismatch)
  return {
    scope: "synthetic-review-evidence-only",
    result: "REJECTED_AT_SESSION_SCOPED_LOOKUP",
    originalPlanID: realPlan.id,
    originalSessionID: realPlan.sessionID,
    otherSessionID: other.id,
    otherSessionArchived: true,
    comparisonPreparedInCopy,
    projectID,
  }
}

function selectComparisonSession(db: Database, original: string) {
  return db.query<{ id: string; archivedAt: number | null }, [string, string]>(
    "select id, time_archived as archivedAt from session where project_id = ? and id <> ? " +
    "order by time_archived is null, id limit 1",
  ).get(projectID, original)
}

async function verifyRejectedNativeBinding(
  manifestPath: string,
  authoringPath: string,
  copy: string,
  realPlan: ReturnType<typeof readNativePlan>,
) {
  const { id: originalID, revisionHash: _, createdAt, ...body } = realPlan
  const changedBody = {
    ...body,
    workflowBinding: { ...body.workflowBinding, writePaths: body.workflowBinding.writePaths.toReversed() },
  }
  const revisionHash = GovernanceRecordsV2.hash(changedBody)
  const syntheticID = `evt_maestro_plan_revision_${revisionHash}`
  ok(syntheticID !== originalID, "The synthetic plan must have a different binding")
  const synthetic = { ...changedBody, id: syntheticID, revisionHash, createdAt }
  {
    using db = new Database(copy, { strict: true })
    const inserted = db.query(
      "insert into event (id, aggregate_id, seq, type, data) " +
      "select ?, original.aggregate_id, " +
      "(select max(seq) + 1 from event where aggregate_id = original.aggregate_id), original.type, ? " +
      "from event as original where original.id = ?",
    ).run(syntheticID, JSON.stringify(synthetic), originalID)
    equal(inserted.changes, 1)
    deepStrictEqual(readNativePlan(db, syntheticID, realPlan.sessionID), synthetic)
  }
  await requireNativeVerifierRefusal(manifestPath, authoringPath, copy, syntheticID, realPlan.sessionID, nativeBindingMismatch)
  return {
    scope: "synthetic-review-evidence-only",
    result: "REJECTED_AT_NATIVE_BINDING_COMPARISON",
    originalPlanID: originalID,
    syntheticPlanID: syntheticID,
    sessionID: realPlan.sessionID,
    projectID,
    change: "workflowBinding.writePaths order",
  }
}

async function requireNativeVerifierRefusal(
  manifestPath: string,
  authoringPath: string,
  copy: string,
  id: string,
  sessionID: string,
  expectedFailure: string,
  pins?: ReturnType<typeof SolWorkflowCatalog.requireNativeCatalogPins>,
) {
  // Re-enter the same verifier CLI to check the exact gate, not merely that some later step rejects.
  const rejected = await Effect.runPromise(Effect.gen(function* () {
    const processes = yield* AppProcess.Service
    return yield* processes.run(ChildProcess.make(process.execPath,
      [import.meta.path, manifestPath, authoringPath, copy, id, sessionID], {
        env: {
          HOME: process.env.HOME,
          PATH: process.env.PATH,
          GITHUB_ACTIONS: process.env.GITHUB_ACTIONS,
          GITHUB_RUN_ID: process.env.GITHUB_RUN_ID,
          GITHUB_RUN_ATTEMPT: process.env.GITHUB_RUN_ATTEMPT,
          RUNNER_OS: process.env.RUNNER_OS,
          ORCHESTRA_REVIEW_CI_JOB_ID: process.env.ORCHESTRA_REVIEW_CI_JOB_ID,
          ORCHESTRA_SOL_CATALOG_AFTER_SEQ: pins ? String(pins.afterSeq) : process.env.ORCHESTRA_SOL_CATALOG_AFTER_SEQ,
          ORCHESTRA_SOL_CATALOG_CALL_EVENT: pins?.callEventID ?? process.env.ORCHESTRA_SOL_CATALOG_CALL_EVENT,
          ORCHESTRA_SOL_NATIVE_BINDING_NEGATIVE: "0",
          ORCHESTRA_SOL_NATIVE_SESSION_NEGATIVE: "0",
          ORCHESTRA_SOL_MATERIALIZATION_NEGATIVE: "0",
          GIT_OPTIONAL_LOCKS: "0",
        },
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
      }), { maxOutputBytes: 32768, timeout: "60 seconds" })
  }).pipe(Effect.provide(AppNodeBuilder.build(AppProcess.node) as Layer.Layer<AppProcess.Service>)))
  equal(rejected.exitCode, 1, `The actual verifier must reject at: ${expectedFailure}`)
  ok(!rejected.stdoutTruncated && !rejected.stderrTruncated)
  const error = rejected.stderr.toString("utf8")
  ok(error.includes("AssertionError") && error.includes(expectedFailure),
    `The actual verifier did not reject at: ${expectedFailure}`)
  ok(!rejected.stdout.toString("utf8").includes('"result":"PASS"'))
}

function verifySprint(sprint: RelaySprint.Sprint) {
  const last = sprint.work_packages.at(-1)
  ok(last?.checklist)
  // Host additions are checked against literal bodies, independently of the runtime controls passed to acquisition.
  deepStrictEqual(last.checklist.slice(-2), [
    { id: "package-verification", host_check: "package-verification" },
    { id: "cold-review", host_check: "cold-review" },
  ])
  const authored = {
    ...sprint,
    work_packages: [...sprint.work_packages.slice(0, -1), { ...last, checklist: last.checklist.slice(0, -2) }],
  }
  const canonical = JSON.stringify(authored, (_, value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, Reflect.get(value, key)]))
      : value)
  // This digest is from the immutable authored compiled Sprint export, before either host control is attached.
  equal(RelayWorkflowBinding.digest(Buffer.from(canonical)),
    "059b18da01eafba3caec0d5d82606c0d9797aafbf8df0d773d277a086d32b402",
    "Materialized authored Sprint differs from the approved compiled Sprint")
}

function verifyRejectedChanges(sprint: RelaySprint.Sprint) {
  const last = sprint.work_packages.at(-1)
  const originalChecklist = last?.checklist
  ok(last && originalChecklist)
  const otherCommand = originalChecklist.find((control) => control.id === "repo-guards")?.cmd
  ok(otherCommand)
  const changes: ReadonlyArray<readonly [string, string, (control: RelaySprint.Control) => RelaySprint.Control]> = [
    ["judge-lost-blocking", "diagnostic-regression-judge", ({ blocking: _, ...control }) => control],
    ["judge-lost-diff", "diagnostic-regression-judge", (control) => ({ ...control, diff: false })],
    ["judge-context-changed", "diagnostic-regression-judge", (control) => ({ ...control, context: writePaths })],
    ["terminal-command-swapped", "tui-typecheck", (control) => ({ ...control, cmd: otherCommand })],
  ]
  return changes.map(([name, id, change]) => {
    ok(originalChecklist.some((control) => control.id === id))
    const checklist = originalChecklist.map((control) => control.id === id ? change(control) : control)
    throws(() => verifySprint({
      ...sprint,
      work_packages: [...sprint.work_packages.slice(0, -1), { ...last, checklist }],
    }), /Materialized authored Sprint differs/)
    return name
  })
}
