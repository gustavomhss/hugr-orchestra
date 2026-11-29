import { deepStrictEqual, equal, ok } from "node:assert/strict"
import { Database } from "bun:sqlite"
import { Effect } from "effect"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"
import { AuthoringStore } from "@orchestra/relay/authoring/store"
import { Project } from "@orchestra/core/project"
import { WorkflowRelayV2 } from "../../src/v2/workflow/relay"

const input = Bun.argv[2]
const authoring = Bun.argv[3]
const nativeDB = Bun.argv[4]
const planID = Bun.argv[5]
if (process.env.GITHUB_ACTIONS !== "true" || process.env.RUNNER_OS !== "Linux" ||
    process.platform !== "linux" || !input || !authoring || !nativeDB)
  throw new Error("A verified Actions Linux checkout and copied authoring store are required.")

const manifest = await Bun.file(input).json()
ok(/^[a-f0-9]{40}$/.test(manifest.head) && /^[a-f0-9]{40}$/.test(manifest.tree))
equal(manifest.originalSource, "e1efeec56ffc06ecfadfd902911f1a42d6de13fd")
equal(manifest.originalTest, "58d6e3c06a221e6ff4cdde12e36c7f2bdaa92e17")
equal(manifest.guardBase, "d9785b747627c52e97b7647e94872973fb840c80")
equal(manifest.worktree, "/home/runner/work/hugr-orchestra/hugr-orchestra")
const projectID = Project.ID.make("6d2de99a197af9c167f4291bc31321b4dd341c0c")
const documentID = "894f3fb3-d039-4286-95b0-bc612a133ea1"
const parameters = {
  SOL_PLAN_HEAD: manifest.head,
  SOL_PLAN_TREE: manifest.tree,
  SOL_BASE_SOURCE_BLOB: manifest.originalSource,
  SOL_BASE_TEST_BLOB: manifest.originalTest,
  SOL_GUARD_BASE: manifest.guardBase,
  SOL_WORKTREE: manifest.worktree,
}
const writePaths = ["packages/tui/src/util/error.ts", "packages/tui/test/util/error.test.ts"]
const materialized = await Effect.runPromise(RelayWorkflowBinding.acquire({
  projectID,
  documentID,
  parameters,
  writePaths,
  port: {
    projectID,
    acceptance: WorkflowRelayV2.ACCEPTANCE_CONTROLS,
    use: (read) => Effect.scoped(AuthoringStore.open(authoring, projectID).pipe(Effect.flatMap(read))),
    skills: () => Effect.die("The pinned publication uses no external skills."),
  },
}))
const publication = materialized.definition.publication
equal(publication.activeVersionID, "ccb17349-52dd-41a1-ab0b-a87e673b80c4")
equal(publication.livePublicationChecksum, "88cf3683a770f2d90d7a3b85f10ca15e7244feddf2c02f59977b149fbcca0a56")
equal(publication.immutableVersionBodyChecksum, "2dbd699ea7e0be4e7ff74732143dd271549a00fd2586aebbf5bbf73e685ebc6a")
deepStrictEqual(materialized.definition.parameters, parameters)
deepStrictEqual(materialized.definition.writePaths, writePaths)
deepStrictEqual(materialized.sprint.work_packages.map((step) => ({ id: step.id, controls: (step.checklist ?? []).map((control) => control.id) })), [
  { id: "candidate.contract", controls: [] },
  { id: "candidate.prepare", controls: ["git-pin-and-exact-overlay"] },
  { id: "acceptance.verify", controls: ["tui-typecheck", "repo-guards", "diagnostic-regression-judge", "package-verification", "cold-review"] },
])
const terminal = materialized.sprint.work_packages.at(-1)?.checklist
ok(terminal)
deepStrictEqual(terminal.map((control) => control.host_check ?? (control.judge ? "judge" : "command")),
  ["command", "command", "judge", "package-verification", "cold-review"])
if (planID) {
  using db = new Database(nativeDB, { readonly: true, strict: true })
  const entry = db.query<{ data: string; aggregate_id: string }, [string]>("select data, aggregate_id from event where id = ?").get(planID)
  equal(entry?.aggregate_id, "ses_ddcdd167effe1eV28PIu3oGtEJ")
  ok(entry)
  deepStrictEqual(JSON.parse(entry.data).workflowBinding, materialized.definition)
}
console.log(JSON.stringify({
  result: "PASS",
  method: "Read-only exact published Relay acquisition through the installed Orchestra binding code",
  nativePlanCompared: planID ?? null,
  definition: materialized.definition,
  controls: materialized.sprint.work_packages.map((step) => ({
    id: step.id,
    checkIDs: (step.checklist ?? []).map((control) => control.id),
  })),
  actions: { run: process.env.GITHUB_RUN_ID, attempt: process.env.GITHUB_RUN_ATTEMPT, job: process.env.ORCHESTRA_REVIEW_CI_JOB_ID },
}))
