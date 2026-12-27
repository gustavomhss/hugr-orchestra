// The omni positive control (script/test-omni-control.ts) as Bun runs it: each case is a real `bun test` over a
// throwaway directory whose bunfig preloads only the control. Omni.count() stands in for a spawn, so no case needs the
// addon. The closed source ledger pins request-selected test:ci scope, suite-scoped distribution qualification,
// and declared scope for the strict Linux Desktop sidecar and musl guest. Native lanes still require their positive spawn controls.
import { expect, test } from "bun:test"
import { YAML } from "bun"
import { createHash } from "node:crypto"
import { mkdtemp, rm } from "node:fs/promises"
import { readFileSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import ts from "typescript"
import { inspectRivetAssignments as inspectRivetScope, qualifyBoardScope, requireScope, someNode } from "./fixture/rivet-omni-scope"

const root = path.resolve(import.meta.dir, "../../..")
const omni = JSON.stringify(path.join(root, "packages/core/src/omni.ts"))
const expectations = JSON.stringify(path.join(root, "packages/core/test/fixture/omni-expect.ts"))
const head = `import { test } from "bun:test"\nimport { Omni } from ${omni}\nimport { expectSpawn } from ${expectations}\n`
const plain = `${head}test("plain", () => {})\n`
const silent = `${head}test("declares and spawns nothing", () => { expectSpawn(import.meta.path) })\n`
const spawning = `${head}test("declares and spawns", () => { expectSpawn(import.meta.path); Omni.count("spawns") })\n`
const other = `${head}test("spawns without declaring", () => { Omni.count("spawns") })\n`
const delegated = `${head}test("delegates", () => { Omni.count("delegations") })\n`
const mixed = `${head}test("declares and spawns", () => { expectSpawn(import.meta.path); Omni.count("spawns") })\ntest("plain", () => {})\n`
const skipped = `${head}test.skipIf(true)("declares", () => { expectSpawn(import.meta.path) })\ntest("plain", () => {})\n`
const nonce = "0123456789abcdef0123456789abcdef"

async function control(files: Record<string, string>, env: Record<string, string | undefined>, args: string[] = []) {
  const dir = await mkdtemp(path.join(tmpdir(), "omni-control-"))
  try {
    await Bun.write(path.join(dir, "bunfig.toml"),
      `[test]\npreload = [${JSON.stringify(path.join(root, "script/test-omni-control.ts"))}]\n`)
    await Promise.all(Object.entries(files).map(([name, body]) => Bun.write(path.join(dir, name), body)))
    // This run's own preload marked it as the outermost run; the child must be an outermost run of its own.
    const childEnv: Record<string, string | undefined> = { ...process.env, ORCHESTRA_OMNI_CONTROL_RUN: undefined,
      ORCHESTRA_OMNI_CONTROL: undefined, ORCHESTRA_OMNI_CONTROL_NONCE: undefined, ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: "1", ...env }
    const result = Bun.spawnSync([process.execPath, "test", ...Object.keys(files).map((file) => `./${file}`), ...args], {
      cwd: dir, env: Object.fromEntries(Object.entries(childEnv).filter((entry): entry is [string, string] => entry[1] !== undefined)),
    })
    return { code: result.exitCode, output: `${result.stdout.toString()}\n${result.stderr.toString()}` }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

const declared = { ORCHESTRA_OMNI_CONTROL: "declared" }

test("declared: a run in which no declaring test ran and nothing spawned is not applicable and passes", async () => {
  const run = await control({ "plain.test.ts": plain }, declared)
  expect(run.output).toContain("omni positive control: not applicable (focused: no declaring test ran)")
  expect(run.code).toBe(0)
}, 60_000)

test("declared: a declaring test that made no omni spawn fails the run and names its file", async () => {
  const run = await control({ "silent.test.ts": silent, "plain.test.ts": plain }, declared)
  // The path is relative to the run's cwd; Windows may spell the temp directory in its short 8.3 form.
  expect(run.output).toMatch(/omni positive control: FAIL \(declared: 1 test\(s\) in [^)]*silent\.test\.ts\)\. [^\n]*silent\.test\.ts: 1 of 1 declaring test\(s\) made no omni spawn of their own/)
  expect(run.code).not.toBe(0)
}, 60_000)

test("declared: another file's spawn does not satisfy a declaring test that made none", async () => {
  // Named files run in the given order: the other file's spawn is counted before the declaring test starts.
  const run = await control({ "other.test.ts": other, "silent.test.ts": silent }, declared)
  expect(run.output).toMatch(/silent\.test\.ts: 1 of 1 declaring test\(s\) made no omni spawn of their own/)
  expect(run.code).not.toBe(0)
}, 60_000)

test("declared: a declaring test that spawned passes", async () => {
  const run = await control({ "spawning.test.ts": spawning }, declared)
  expect(run.output).toMatch(/omni positive control: pass \(declared: 1 test\(s\) in [^)]*spawning\.test\.ts\); 1 omni spawn\(s\), 0 delegated\./)
  expect(run.code).toBe(0)
}, 60_000)

test("declared: a -t filter or skipIf that leaves a file's declaring tests unrun leaves nothing expected", async () => {
  const filtered = await control({ "mixed.test.ts": mixed }, declared, ["-t", "plain"])
  expect(filtered.output).toContain("omni positive control: not applicable (focused: no declaring test ran)")
  expect(filtered.code).toBe(0)
  const skip = await control({ "skipped.test.ts": skipped }, declared)
  expect(skip.output).toContain("omni positive control: not applicable (focused: no declaring test ran)")
  expect(skip.code).toBe(0)
}, 60_000)

test("declared: a delegation without any omni spawn fails even when nothing is declared", async () => {
  const run = await control({ "delegated.test.ts": delegated }, declared)
  expect(run.output).toContain("omni positive control: FAIL (focused: no declaring test ran)")
  expect(run.output).toContain("delegated 1 spawn(s) to legacy")
  expect(run.code).not.toBe(0)
}, 60_000)

test("suite (unset, as in test.yml and whole-package test:ci): a run that made no omni spawn fails", async () => {
  const run = await control({ "plain.test.ts": plain }, {})
  expect(run.output).toContain("omni positive control: FAIL (suite: every run must spawn through omni)")
  expect(run.code).not.toBe(0)
}, 60_000)

test("suite: a declaring test that made no omni spawn fails even though another test spawned", async () => {
  const run = await control({ "other.test.ts": other, "silent.test.ts": silent }, {})
  expect(run.output).toMatch(/omni positive control: FAIL \(suite: every run must spawn through omni\)\. [^\n]*silent\.test\.ts: 1 of 1/)
  expect(run.code).not.toBe(0)
}, 60_000)

test("the nonce tags exactly one verdict line and is gone from the environment before any test loads", async () => {
  const leak = `import { test } from "bun:test"\ntest("leak", () => { console.log("seen nonce: " + String(process.env.ORCHESTRA_OMNI_CONTROL_NONCE)) })\n`
  const passing = await control({ "leak.test.ts": leak, "spawning.test.ts": spawning }, { ...declared, ORCHESTRA_OMNI_CONTROL_NONCE: nonce })
  expect(passing.output).toContain("seen nonce: undefined")
  expect(passing.output.split(`omni positive control [${nonce}]: `).length - 1).toBe(1)
  expect(passing.output).toContain(`omni positive control [${nonce}]: pass (declared`)
  expect(passing.code).toBe(0)
  const failing = await control({ "silent.test.ts": silent }, { ...declared, ORCHESTRA_OMNI_CONTROL_NONCE: nonce })
  expect(failing.output.split(`omni positive control [${nonce}]: `).length - 1).toBe(1)
  expect(failing.output).toContain(`omni positive control [${nonce}]: FAIL (declared`)
  expect(failing.code).not.toBe(0)
}, 60_000)

test("an invalid scope or nonce fails the run before a test starts", async () => {
  const scope = await control({ "plain.test.ts": plain }, { ORCHESTRA_OMNI_CONTROL: "focused" })
  expect(scope.output).toContain('ORCHESTRA_OMNI_CONTROL="focused" is not suite or declared')
  expect(scope.code).not.toBe(0)
  const empty = await control({ "plain.test.ts": plain }, { ORCHESTRA_OMNI_CONTROL: "" })
  expect(empty.output).toContain('ORCHESTRA_OMNI_CONTROL="" is not suite or declared')
  expect(empty.code).not.toBe(0)
  const bad = await control({ "plain.test.ts": plain }, { ...declared, ORCHESTRA_OMNI_CONTROL_NONCE: "fake" })
  expect(bad.output).toContain("ORCHESTRA_OMNI_CONTROL_NONCE is not 32 lowercase hex digits")
  expect(bad.code).not.toBe(0)
  // A typo reads as legacy in core's flag parser, which would turn the control off; it fails instead.
  const typo = await control({ "plain.test.ts": plain }, { ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: "strick" })
  expect(typo.output).toContain('ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER="strick" is not 0, 1 or strict')
  expect(typo.code).not.toBe(0)
}, 60_000)

test("legacy rollback checks nothing and says so", async () => {
  const run = await control({ "silent.test.ts": silent }, { ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: "0" })
  expect(run.output).toContain("omni positive control: off (legacy rollback); nothing checked.")
  expect(run.code).toBe(0)
}, 60_000)

// Raw bytes, not a parser: a mention in a comment is a false alarm cleared by reading it, never a miss. Spelling the
// name in pieces (string concatenation, a computed key) is not detected; that would be deliberate, not an accident.
const scopeVariable = /ORCHESTRA_OMNI_CONTROL(?![A-Z0-9_])/g
const spawnerVariable = /ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER(?![A-Z0-9_])/g
const siteWorkflow = ".github/workflows/site-proof-preflight.yml"
const sidecarWorkflow = ".github/workflows/omni.yml"
const activityWorkflow = ".github/workflows/omni-desktop-smoke.yml"
const atlasRuntimeWorkflow = ".github/workflows/atlas-runtime-checks.yml"
const atlasGenesisWorkflow = ".github/workflows/atlas-genesis-bundle.yml"
const atlasGenesisNativeWorkflow = ".github/workflows/atlas-genesis-desktop-native.yml"
const rivetDriver = "script/guards/rivet-working-memory/run.ts"
const rivetContract = "script/guards/rivet-working-memory/contract.ts"
const boardHelper = "packages/core/test/fixture/board-rivet-isolated-effect.ts"
// Copied log data, recognized only at this path with every original byte intact; never an environment authorization.
const scopeReceipt = {
  path: "docs/specs/atlas-2/execution/evidence/r21-native-quality-review.json",
  sha256: "3ec8e276f4ac274f744c3ef72927fb621b728f956ad9d569e338388833ed89da",
  text: "2026-12-02T00:47:18.9446209Z   ORCHESTRA_OMNI_CONTROL: declared",
  body: "ORCHESTRA_OMNI_CONTROL: declared",
}
const mentions: Record<string, string> = {
  "packages/core/test/omni-control.ts": "the control reads its scope",
  "packages/core/script/test-browser.ts": "aggregates declared VM receipts while preserving the parent suite scope",
  "packages/core/test/browser-suite-control.test.ts": "qualifies the isolated browser aggregate with real positive and negative child runs",
  ".github/workflows/test-ci.yml": "the Run tests step sets the scope from the request (pinned below)",
  ".github/workflows/test.yml": "the focused hosted sandbox and process-query proofs run single files outside the lanes' suite scope, so they declare",
  [siteWorkflow]: "only the named Maestro and CLI preflight commands may select declared scope",
  [sidecarWorkflow]: "the focused Linux Desktop sidecar proof runs its declaring supervisor tests in strict mode (pinned below)",
  [activityWorkflow]: "the focused Activity Monitor Stop and Move proof runs declaring Core tests (pinned below)",
  [atlasRuntimeWorkflow]: "the focused Atlas runtime and npm entrypoint proof declares enabled native spawning (pinned below)",
  [atlasGenesisWorkflow]: "the focused Genesis registry and portable-install proof declares only its selected tests (pinned below)",
  [atlasGenesisNativeWorkflow]: "the focused unsigned Desktop Genesis packaging and companion proof declares its scope (pinned below)",
  [rivetDriver]: "the base-owned Rivet judge runs only selected native tests with an independently checked nonce-bound declared receipt (pinned below)",
  [boardHelper]: "only independent Board and synthetic Bun test children declare, with private environment and actual native invocation receipts (pinned below)",
  "turbo.json": "globalEnv keys cached turbo results by the scope (pinned below)",
  ".github/workflows/distribution-bundle.yml": "native qualification requires suite-wide spawns; focused ABI steps declare (pinned below)",
  "apps/cli/test/fixture/distribution-musl/bootstrap.sh": "strict owned musl guest runs its declaring test (pinned below)",
  "packages/core/test/distribution-bundle-workflow.test.ts": "pins the native workflow's positive suite value and declared steps",
  "packages/core/test/fixture/distribution-bundle.ts": "records the scope a bundle run saw in its evidence",
  "packages/core/test/test-omni-control.test.ts": "this guard and its fixtures",
  "packages/core/test/fixture/omni-control-isolate.ts": "actual negative and positive isolated child preload controls use declared scope",
  "packages/script/test/test-plan.test.ts": "asserts Desktop shards do not override suite scope with declared",
  "native/omni/campaign/package.json": "the campaign package's test script declares the control, as its tests spawn through omni",
  "apps/desktop/package.json": "only its dedicated browser script declares scope; unit, Node and default commands retain their scope",
  "packages/session-ui/package.json": "only its dedicated browser script declares scope; src unit and default commands retain their scope",
  "AGENTS.md": "documents the control",
}

const ALLOWED_ASSIGNMENTS = {
  ".github/workflows/test-ci.yml": { ORCHESTRA_OMNI_CONTROL: "${{ steps.request.outputs.omni_control }}" },
  ".github/workflows/distribution-bundle.yml": { ORCHESTRA_OMNI_CONTROL: "suite" },
  [siteWorkflow]: { ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: "1", ORCHESTRA_OMNI_CONTROL: "declared" },
  [sidecarWorkflow]: { ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: "strict", ORCHESTRA_OMNI_CONTROL: "declared" },
  [activityWorkflow]: { ORCHESTRA_OMNI_CONTROL: "declared" },
  [atlasRuntimeWorkflow]: { ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: "1", ORCHESTRA_OMNI_CONTROL: "declared" },
  [atlasGenesisWorkflow]: { ORCHESTRA_OMNI_CONTROL: "declared" },
  [atlasGenesisNativeWorkflow]: { ORCHESTRA_OMNI_CONTROL: "declared" },
  [rivetDriver]: { ORCHESTRA_OMNI_CONTROL: "declared" },
  "apps/cli/test/fixture/distribution-musl/bootstrap.sh": {
    ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: "strict",
    ORCHESTRA_OMNI_CONTROL: "declared",
  },
} as const
const bundlePin = "packages/core/test/distribution-bundle-workflow.test.ts"
// Focused qualification steps that run only their own declaring tests; every other step inherits the job's suite scope.
const DECLARED_STEPS = [
  "Prove native POSIX ABI", "Prove source ABI producers", "Prove Desktop ABI consumer",
  "Prove Schema ELF ABI", "Prove packaged parser ABI",
]
const muslGuest = "apps/cli/test/fixture/distribution-musl-guest.test.ts"
const browserCommands = {
  "apps/desktop/package.json": "ORCHESTRA_OMNI_CONTROL=declared bun run ../../script/test-browser.ts ./test-browser --path-ignore-patterns 'src/**/*.node.test.ts'",
  "packages/session-ui/package.json": "ORCHESTRA_OMNI_CONTROL=declared bun run ../../script/test-browser.ts ./test-browser",
} as const

test("only the ledgered files mention the control's scope variable, and test-ci.yml sets it only from the request", () => {
  const listing = Bun.spawnSync(["git", "ls-files", "-z"], { cwd: root })
  expect(listing.exitCode).toBe(0)
  const tracked = listing.stdout.toString().split("\0").filter(Boolean)
  expect(tracked.length).toBeGreaterThan(1000)
  const sources = scopeSources(tracked)
  const found = inspectScopeSources(sources)
  expect(found[".github/workflows/test-ci.yml"]).toBe(1)
  expect(found["turbo.json"]).toBe(1)
  expect(found["apps/desktop/package.json"]).toBe(1)
  expect(found["packages/session-ui/package.json"]).toBe(1)
  expect(found[rivetDriver]).toBe(1)
  inspectRivetAssignments(sources[rivetDriver], readFileSync(path.join(root, rivetContract), "utf8"))
  expect(found[boardHelper]).toBe(1)
  qualifyBoardScope(root, sources[boardHelper], { scopeVariable, declaredAssignment: 'ORCHESTRA_OMNI_CONTROL: "declared"' })
  inspectBrowserAssignments(sources)
  expect(readFileSync(path.join(root, "turbo.json"), "utf8")).toMatch(/"globalEnv":\s*\[[^\]]*"ORCHESTRA_OMNI_CONTROL"[^\]]*\]/)
  const workflow = YAML.parse(readFileSync(path.join(root, ".github/workflows/test-ci.yml"), "utf8")) as {
    env?: Record<string, string>
    jobs: Record<string, { env?: Record<string, string>; steps: { name: string; id?: string; run?: string; env?: Record<string, string> }[] }>
  }
  const steps = workflow.jobs.test!.steps
  const run = steps.findIndex((step) => step.name === "Run tests")
  expect(steps[run]?.env?.ORCHESTRA_OMNI_CONTROL).toBe(
    ALLOWED_ASSIGNMENTS[".github/workflows/test-ci.yml"].ORCHESTRA_OMNI_CONTROL,
  )
  expect(steps.find((step) => step.id === "request")?.run).toContain("omni_control=${omniControlScope(request)}")
  const nonce = steps.findIndex((step) => step.name === "Omni control nonce")
  expect(nonce).toBeGreaterThan(-1)
  expect(nonce).toBeLessThan(run)
  expect(steps[nonce]?.run).toContain('echo "omni control nonce: $nonce"')
  expect(steps[nonce]?.run).toContain('echo "ORCHESTRA_OMNI_CONTROL_NONCE=$nonce" >> "$GITHUB_ENV"')
  inspectSiteAssignments(sources[siteWorkflow])
  inspectNativeAssignments(sources, readFileSync(path.join(root, muslGuest), "utf8"))
})

test("site preflight refuses ambient, disabled, redirected and expanded Omni scope", () => {
  const source = readFileSync(path.join(root, siteWorkflow), "utf8")
  inspectSiteAssignments(source)
  const first = "ORCHESTRA_OMNI_CONTROL=declared bun test --timeout 30000 ./test/v2-conductor.test.ts -t"
  for (const [before, after] of [
    [first, "bun test --timeout 30000 ./test/v2-conductor.test.ts -t"],
    [first, "ORCHESTRA_OMNI_CONTROL=off bun test"],
    [first, first.replace("v2-conductor", "another")],
    ["          cd apps/cli", "          cd packages/core"],
    ["          cd apps/cli", "          cd apps/cli\n          export ORCHESTRA_OMNI_CONTROL=declared"],
    ["id: board", "id: unrelated"],
    ['ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: "1"', 'ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: "0"'],
  ] as const) {
    expect(source.split(before)).toHaveLength(2)
    expect(() => inspectSiteAssignments(source.replace(before, after))).toThrow(`OMNI_SITE_SCOPE: ${siteWorkflow}`)
  }
})

test("native scope and strict-mode mutations of real source fail by exact path", () => {
  const sources = Object.fromEntries(Object.keys(mentions).map((file) => [
    file, readFileSync(path.join(root, file), "utf8").replaceAll("\r\n", "\n"),
  ]))
  const guest = readFileSync(path.join(root, muslGuest), "utf8")
  inspectNativeAssignments(sources, guest)
  const workflow = ".github/workflows/distribution-bundle.yml"
  const musl = "apps/cli/test/fixture/distribution-musl/bootstrap.sh"
  const mutations = [
    ...["declared", "off", "0", "1"].map((value) => [workflow, "ORCHESTRA_OMNI_CONTROL: suite", `ORCHESTRA_OMNI_CONTROL: ${value}`, "OMNI_BUNDLE_SCOPE"]),
    [sidecarWorkflow, "\n      ORCHESTRA_OMNI_CONTROL: declared", "\n      ORCHESTRA_OMNI_CONTROL: suite", "OMNI_SIDECAR_SCOPE"],
    [sidecarWorkflow, "\n          ORCHESTRA_OMNI_CONTROL: declared", "\n          ORCHESTRA_OMNI_CONTROL: suite", "OMNI_SIDECAR_SCOPE"],
    [sidecarWorkflow, "  desktop-activity-arm:", "  another-arm-job:", "OMNI_SIDECAR_SCOPE"],
    [sidecarWorkflow, "run: bun test ./test/activity-artifact-move.test.ts", "run: bun test ./test/other.test.ts", "OMNI_SIDECAR_SCOPE"],
    [sidecarWorkflow, "  desktop-linux-sidecar:", "  another-job:", "OMNI_SIDECAR_SCOPE"],
    [sidecarWorkflow, "\npermissions:\n", "\nenv:\n  ORCHESTRA_OMNI_CONTROL: declared\n\npermissions:\n", "OMNI_SIDECAR_SCOPE"],
    [sidecarWorkflow, "ORCHESTRA_OMNI_CONTROL,ORCHESTRA_ACTIVITY_SIDECAR_CI", "ORCHESTRA_ACTIVITY_SIDECAR_CI", "OMNI_SIDECAR_SCOPE"],
    [sidecarWorkflow, "ORCHESTRA_OMNI_CONTROL,ORCHESTRA_ACTIVITY_SIDECAR_CI", "ORCHESTRA_OMNI_CONTROL,ORCHESTRA_OMNI_CONTROL,ORCHESTRA_ACTIVITY_SIDECAR_CI", "OMNI_SIDECAR_SCOPE"],
    [sidecarWorkflow, "ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: strict", 'ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: "1"', "OMNI_SIDECAR_STRICT"],
    [sidecarWorkflow, "ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER,ORCHESTRA_OMNI_CONTROL", "ORCHESTRA_OMNI_CONTROL", "OMNI_SIDECAR_STRICT"],
    [sidecarWorkflow, "\npermissions:\n", '\nenv:\n  ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: "0"\n\npermissions:\n', "OMNI_SIDECAR_STRICT"],
    [activityWorkflow, "ORCHESTRA_OMNI_CONTROL: declared", "ORCHESTRA_OMNI_CONTROL: suite", "OMNI_ACTIVITY_SCOPE"],
    [activityWorkflow, "  activity-monitor-core:", "  other-monitor-job:", "OMNI_ACTIVITY_SCOPE"],
    [activityWorkflow, "Prove Stop enrollment and Move custody", "Another custody step", "OMNI_ACTIVITY_SCOPE"],
    [activityWorkflow, "working-directory: packages/core\n        env:", "working-directory: packages/script\n        env:", "OMNI_ACTIVITY_SCOPE"],
    [activityWorkflow, "./test/activity-artifact-move.test.ts", "./test/other.test.ts", "OMNI_ACTIVITY_SCOPE"],
    [activityWorkflow, "\npermissions:\n", "\nenv:\n  ORCHESTRA_OMNI_CONTROL: declared\n\npermissions:\n", "OMNI_ACTIVITY_SCOPE"],
    [activityWorkflow, "\npermissions:\n", '\nenv:\n  ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: "0"\n\npermissions:\n', "OMNI_ACTIVITY_SCOPE"],
    [atlasRuntimeWorkflow, "  runtime:\n", "  another-runtime:\n", "OMNI_ATLAS_RUNTIME_SCOPE"],
    [atlasRuntimeWorkflow, "ORCHESTRA_OMNI_CONTROL: declared", "ORCHESTRA_OMNI_CONTROL: suite", "OMNI_ATLAS_RUNTIME_SCOPE"],
    [atlasRuntimeWorkflow, "ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: \"1\"", "ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: \"0\"", "OMNI_ATLAS_RUNTIME_SCOPE"],
    [atlasRuntimeWorkflow, "        working-directory: packages/core\n        run: |\n          set -euo pipefail\n          nonce=", "        working-directory: packages/script\n        run: |\n          set -euo pipefail\n          nonce=", "OMNI_ATLAS_RUNTIME_SCOPE"],
    [atlasRuntimeWorkflow, "      - name: Run focused runtime and npm entrypoint tests once\n", "      - name: Run focused runtime and npm entrypoint tests once\n        run: true\n      - name: Run focused runtime and npm entrypoint tests once\n", "OMNI_ATLAS_RUNTIME_SCOPE"],
    [atlasRuntimeWorkflow, "      - name: Run focused runtime and npm entrypoint tests once\n", "      - name: Run focused runtime and npm entrypoint tests once\n        if: false\n", "OMNI_ATLAS_RUNTIME_SCOPE"],
    [atlasRuntimeWorkflow, "      - name: Run focused runtime and npm entrypoint tests once\n", "      - name: Run focused runtime and npm entrypoint tests once\n        continue-on-error: true\n", "OMNI_ATLAS_RUNTIME_SCOPE"],
    [atlasRuntimeWorkflow, "  runtime:\n", "  runtime:\n    if: false\n", "OMNI_ATLAS_RUNTIME_SCOPE"],
    [atlasRuntimeWorkflow, "  runtime:\n", "  runtime:\n    continue-on-error: true\n", "OMNI_ATLAS_RUNTIME_SCOPE"],
    [atlasRuntimeWorkflow, "        shell: bash\n", "        shell: pwsh\n", "OMNI_ATLAS_RUNTIME_SCOPE"],
    [atlasRuntimeWorkflow, "files=(./test/atlas-node-runtime.test.ts ./test/npm-entrypoint.test.ts)", "files=(./test/atlas-node-runtime.test.ts ./test/npm-entrypoint.test.ts ./test/other.test.ts)", "OMNI_ATLAS_RUNTIME_COMMAND"],
    [atlasRuntimeWorkflow, "          files+=(../../apps/desktop/test/atlas-platform-delivery/signing.test.ts)\n", "", "OMNI_ATLAS_RUNTIME_COMMAND"],
    [atlasRuntimeWorkflow, "          files+=(../../apps/desktop/test/atlas-platform-delivery/signing.test.ts)\n", "          files+=(../../apps/desktop/test/atlas-platform-delivery/other.test.ts)\n", "OMNI_ATLAS_RUNTIME_COMMAND"],
    [atlasRuntimeWorkflow, "          nonce=$(node -p 'require(\"node:crypto\").randomBytes(16).toString(\"hex\")')\n", "", "OMNI_ATLAS_RUNTIME_COMMAND"],
    [atlasRuntimeWorkflow, "ORCHESTRA_OMNI_CONTROL_NONCE=\"$nonce\" bun test", "ORCHESTRA_OMNI_CONTROL_NONCE=\"different\" bun test", "OMNI_ATLAS_RUNTIME_COMMAND"],
    [atlasRuntimeWorkflow, "          if ! grep -E \"^omni positive control \\[$nonce\\]: (pass|not applicable)\" \"$ATLAS_RUNTIME_EVIDENCE/tests.log\"; then\n", "          if false; then\n", "OMNI_ATLAS_RUNTIME_COMMAND"],
    [atlasRuntimeWorkflow, "            exit 1\n", "            exit 0\n", "OMNI_ATLAS_RUNTIME_COMMAND"],
    [atlasRuntimeWorkflow, "        run: |\n          set -euo pipefail\n          nonce=", "        run: |\n          nonce=", "OMNI_ATLAS_RUNTIME_COMMAND"],
    [atlasGenesisWorkflow, "ORCHESTRA_OMNI_CONTROL: declared", "ORCHESTRA_OMNI_CONTROL: suite", "OMNI_GENESIS_SCOPE"],
    [atlasGenesisWorkflow, "ORCHESTRA_OMNI_CONTROL: declared", "ORCHESTRA_OMNI_CONTROL: off", "OMNI_GENESIS_SCOPE"],
    [atlasGenesisWorkflow, "  install:\n", "  another-install:\n", "OMNI_GENESIS_SCOPE"],
    [atlasGenesisWorkflow, "      - name: Test registry and portable install\n", "      - name: Test registry and portable install\n        if: false\n", "OMNI_GENESIS_SCOPE"],
    [atlasGenesisWorkflow, "      - name: Test registry and portable install\n", "      - name: Test registry and portable install\n        continue-on-error: true\n", "OMNI_GENESIS_SCOPE"],
    [atlasGenesisWorkflow, "test/atlas-genesis-bundle.test.ts", "test/other.test.ts", "OMNI_GENESIS_SCOPE"],
    [atlasGenesisWorkflow, "          (cd modules/atlas/boundary && bun test test/genesis-knowledge.test.ts)\n", "", "OMNI_GENESIS_SCOPE"],
    [atlasGenesisWorkflow, "      ORCHESTRA_OMNI_CONTROL: declared\n", "      ORCHESTRA_OMNI_CONTROL: declared\n      ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: \"0\"\n", "OMNI_GENESIS_SCOPE"],
    [atlasGenesisWorkflow, "          (cd apps/desktop && bun test scripts/cli-staging.test.ts)\n", "", "OMNI_GENESIS_SCOPE"],
    [atlasGenesisWorkflow, "bun test test/genesis-refresh.test.ts ", "bun test ", "OMNI_GENESIS_SCOPE"],
    [atlasGenesisWorkflow, "          (cd apps/cli && bun test test/genesis-refresh.test.ts test/genesis-generation-companion.test.ts test/attach-genesis-artifacts.test.ts)\n", "", "OMNI_GENESIS_SCOPE"],
    [atlasGenesisNativeWorkflow, "ORCHESTRA_OMNI_CONTROL: declared", "ORCHESTRA_OMNI_CONTROL: suite", "OMNI_GENESIS_NATIVE_SCOPE"],
    [atlasGenesisNativeWorkflow, "ORCHESTRA_OMNI_CONTROL: declared", "ORCHESTRA_OMNI_CONTROL: off", "OMNI_GENESIS_NATIVE_SCOPE"],
    [atlasGenesisNativeWorkflow, "  packaged-linux:\n", "  other-job:\n", "OMNI_GENESIS_NATIVE_SCOPE"],
    [atlasGenesisNativeWorkflow, "      - name: Prove packaged and installed Genesis companion\n", "      - name: Prove packaged and installed Genesis companion\n        if: false\n", "OMNI_GENESIS_NATIVE_SCOPE"],
    [atlasGenesisNativeWorkflow, "      - name: Build actual unsigned Desktop package\n", "      - name: Build actual unsigned Desktop package\n        continue-on-error: true\n", "OMNI_GENESIS_NATIVE_SCOPE"],
    [atlasGenesisNativeWorkflow, "run: bun test/omni-smoke/genesis.ts", "run: echo skipped", "OMNI_GENESIS_NATIVE_SCOPE"],
    [atlasGenesisNativeWorkflow, "run: bun test/omni-smoke/build.ts", "run: echo skipped", "OMNI_GENESIS_NATIVE_SCOPE"],
    [atlasGenesisNativeWorkflow, "      ORCHESTRA_OMNI_CONTROL: declared\n", "      ORCHESTRA_OMNI_CONTROL: declared\n      ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: \"0\"\n", "OMNI_GENESIS_NATIVE_SCOPE"],
    ...["suite", "off"].map((value) => [musl, "ORCHESTRA_OMNI_CONTROL=declared", `ORCHESTRA_OMNI_CONTROL=${value}`, "OMNI_MUSL_ASSIGNMENTS"]),
    [musl, "ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER=strict", "ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER=1", "OMNI_MUSL_ASSIGNMENTS"],
    [musl, "bun test --preload /proof/source/script/test-omni-control.ts", "bun test", "OMNI_MUSL_COMMAND"],
    [workflow, 'GITHUB_ACTIONS=false ORCHESTRA_OMNI_CONTROL_NONCE="$nonce" bun test', 'GITHUB_ACTIONS=false ORCHESTRA_OMNI_CONTROL_NONCE="$nonce" ORCHESTRA_OMNI_CONTROL=declared bun test', "OMNI_BUNDLE_STEP_SCOPE"],
    [workflow, "ORCHESTRA_OMNI_CONTROL=declared bun test --timeout 120000 ./test/elf.test.ts", "ORCHESTRA_OMNI_CONTROL=off bun test --timeout 120000 ./test/elf.test.ts", "OMNI_BUNDLE_STEP_SCOPE"],
    ...["declared", "off", "0", "1"].map((value) => [bundlePin, 'job.env.ORCHESTRA_OMNI_CONTROL === "suite"', `job.env.ORCHESTRA_OMNI_CONTROL === "${value}"`, "OMNI_BUNDLE_PIN"]),
  ]
  mutations.forEach(([file, before, after, failure]) => {
    requireScope(sources[file].split(before).length === 2, `OMNI_MUTATION_TARGET: ${file}: ${JSON.stringify(before)}`)
    expect(() => inspectNativeAssignments({ ...sources, [file]: sources[file].replace(before, after) }, guest)).toThrow(`${failure}: ${file}`)
  })
  const relocated = sources[atlasRuntimeWorkflow].replace("      ORCHESTRA_OMNI_CONTROL: declared\n", "")
    .replace("\npermissions:\n", "\nenv:\n  ORCHESTRA_OMNI_CONTROL: declared\n\npermissions:\n")
  expect(() => inspectNativeAssignments({ ...sources, [atlasRuntimeWorkflow]: relocated }, guest)).toThrow(`OMNI_ATLAS_RUNTIME_SCOPE: ${atlasRuntimeWorkflow}`)
  expect(guest.split("expectSpawn(import.meta.path)")).toHaveLength(2)
  expect(() => inspectNativeAssignments(sources, guest.replace("expectSpawn(import.meta.path)", "// expectSpawn(import.meta.path)"))).toThrow(`OMNI_MUSL_GUEST_DECLARE: ${muslGuest}`)
  expect(() => inspectNativeAssignments(sources, guest.replace('import { expectSpawn }', 'import type { expectSpawn }'))).toThrow(`OMNI_MUSL_GUEST_IMPORT: ${muslGuest}`)
})

test("only the two owned browser scripts declare scope, and scope or routing mutations fail by exact path", () => {
  const sources = Object.fromEntries(Object.keys(mentions).map((file) => [
    file, readFileSync(path.join(root, file), "utf8").replaceAll("\r\n", "\n"),
  ]))
  inspectBrowserAssignments(sources)
  const reject = (file: string, edits: [string, string][], failure = "OMNI_BROWSER_SCRIPT_SCOPE") => {
    const mutated = edits.reduce((text, [before, after]) => {
      requireScope(text.split(before).length === 2, "OMNI_MUTATION_TARGET: " + file + ": " + JSON.stringify(before))
      return text.replace(before, after)
    }, sources[file])
    expect(() => inspectBrowserAssignments({ ...sources, [file]: mutated })).toThrow(failure + ": " + file)
  }
  Object.entries(browserCommands).forEach(([file, command]) => {
    const prefix = "ORCHESTRA_OMNI_CONTROL=declared "
    const quoted = JSON.stringify(command)
    requireScope(command.startsWith(prefix), "OMNI_MUTATION_TARGET: " + file + ": browser prefix")
    const plain = command.slice(prefix.length)
    for (const changed of [
      plain,
      prefix + command,
      command.replace("=declared ", "=suite "),
      command.replace("=declared ", "=off "),
      command.replace(/\.\/test-browser(?= |$)/, "./src"),
      command.replace("../../script/test-browser.ts", "../../script/other-browser.ts"),
    ])
      reject(file, [[quoted, JSON.stringify(changed)]])
    const stable = file === "apps/desktop/package.json" ? {
      test: "bun run test:bun && bun run test:node && bun run test:browser",
      "test:bun": "bun test",
      "test:node": 'node --experimental-strip-types --test "src/**/*.node.test.ts"',
    } : {
      test: "bun test src --only-failures && bun run test:browser",
    }
    Object.entries(stable).forEach(([name, value]) => {
      const before = JSON.stringify(name) + ": " + JSON.stringify(value)
      const after = JSON.stringify(name) + ": " + JSON.stringify(prefix + value)
      reject(file, [[before, after]])
      reject(file, [[quoted, JSON.stringify(plain)], [before, after]])
    })
    reject(file, [['"scripts": {', '"scripts": {\n    "test:unit": "ORCHESTRA_OMNI_CONTROL=declared bun test",']])
  })

  const workflow = ".github/workflows/test.yml"
  const browser = "              (cd apps/desktop && GITHUB_ACTIONS=false bun run test:browser)\n"
  const node = "              GITHUB_ACTIONS=false bun turbo run test:node --filter=@orchestra/desktop --log-order=stream\n"
  reject(workflow, [[browser, ""]], "OMNI_BROWSER_WORKFLOW_SCOPE")
  reject(workflow, [[browser, browser + browser]], "OMNI_BROWSER_WORKFLOW_SCOPE")
  reject(workflow, [[node + browser, browser + node]], "OMNI_BROWSER_WORKFLOW_SCOPE")
  reject(workflow, [["GITHUB_ACTIONS=false bun turbo run test:bun", "GITHUB_ACTIONS=false ORCHESTRA_OMNI_CONTROL=declared bun turbo run test:bun"]], "OMNI_BROWSER_WORKFLOW_SCOPE")
})

test("scope extraction has known-file controls and rejects empty, missing, unledgered and stale sources", () => {
  expect(() => scopeSources([])).toThrow("OMNI_SCOPE_LIST_EMPTY")
  expect(() => inspectScopeSources({})).toThrow("OMNI_SCOPE_EXTRACTION_EMPTY")
  const sources = Object.fromEntries(Object.keys(mentions).map((file) => [file, readFileSync(path.join(root, file), "utf8")]))
  sources[scopeReceipt.path] = readFileSync(path.join(root, scopeReceipt.path), "latin1")
  expect(inspectScopeSources(sources)["packages/core/test/omni-control.ts"]).toBeGreaterThan(0)
  expect(() => inspectScopeSources(Object.fromEntries(Object.keys(sources).map((file) => [file, ""])))).toThrow("OMNI_SCOPE_EXTRACTION_EMPTY")
  const workflow = ".github/workflows/distribution-bundle.yml"
  expect(() => inspectScopeSources(Object.fromEntries(Object.entries(sources).filter(([file]) => file !== workflow)))).toThrow(`OMNI_SCOPE_STALE: ${workflow}`)
  expect(() => inspectScopeSources({ ...sources, "packages/probe/unledgered.ts": "ORCHESTRA_OMNI_CONTROL=declared" })).toThrow("OMNI_SCOPE_UNLEDGERED: packages/probe/unledgered.ts")
  expect(inspectScopeSources({ ...sources, [workflow]: `${sources[workflow]}\n# no-op control\n` })[workflow]).toBe(inspectScopeSources(sources)[workflow])
  const renamed = { ...sources }
  renamed[".github/workflows/atlas-runtime-renamed.yml"] = renamed[atlasRuntimeWorkflow]
  delete renamed[atlasRuntimeWorkflow]
  expect(() => inspectScopeSources(renamed)).toThrow("OMNI_SCOPE_UNLEDGERED: .github/workflows/atlas-runtime-renamed.yml")
})

test("Rivet focused declared scope requires actual selected child, fresh nonce and fail-closed receipt", () => {
  const source = readFileSync(path.join(root, rivetDriver), "utf8")
  const contract = readFileSync(path.join(root, rivetContract), "utf8")
  inspectRivetAssignments(source, contract)
  const reject = (before: string, after: string) => {
    requireScope(source.split(before).length === 2, "OMNI_MUTATION_TARGET: " + rivetDriver + ": " + before)
    expect(() => inspectRivetAssignments(source.replace(before, after), contract)).toThrow("OMNI_RIVET_SCOPE: " + rivetDriver)
  }
  const scope = 'ORCHESTRA_OMNI_CONTROL: "declared"'
  for (const value of ["suite", "off", ""]) reject(scope, 'ORCHESTRA_OMNI_CONTROL: "' + value + '"')
  reject(scope, 'NO_SCOPE: "declared"')
  reject(scope, scope + ", " + scope)
  reject("ORCHESTRA_OMNI_CONTROL_NONCE: nonce", 'ORCHESTRA_OMNI_CONTROL_NONCE: "other"')
  reject("ORCHESTRA_OMNI_CONTROL_NONCE: nonce", "NO_NONCE: nonce")
  reject('const nonce = randomBytes(16).toString("hex")', 'const nonce = "fixed"')
  const last = 'ORCHESTRA_EXPERIMENTAL_DISABLE_FILEWATCHER: String(process.platform === "win32")'
  reject(last, last + ", ...process.env")
  reject("const selectedFiles = named ? [named.file] : group.files", "const selectedFiles = group.files")
  reject("...arguments_, ...(named", "...(named")
  reject('cwd: path.join(cwd, group.cwd)', 'cwd')
  reject('line.includes(`omni positive control [${nonce}]:`)', 'line.includes("omni positive control")')
  reject("verdicts.length === 1", "verdicts.length >= 0")
  reject("/: (pass|not applicable) /u.test(verdicts[0])", "true")
  reject("return { code: result.exitCode, passed, failed: !!failed, omni }", "return { code: result.exitCode, passed, failed: !!failed, omni: true }")
  for (const name of ["result", "baseline", "altered", "restored"]) reject("!" + name + ".omni", "false")

  for (const cwd of ["packages/core", "packages/server", "apps/cli"]) {
    const start = contract.indexOf('  { cwd: "' + cwd + '"')
    const end = contract.indexOf("\n  { cwd:", start + 1)
    const entry = contract.slice(start, end === -1 ? contract.indexOf("\n]", start) : end)
    requireScope(start >= 0 && entry.split("omni: true").length === 2, "OMNI_MUTATION_TARGET: " + rivetContract + ": " + cwd)
    const changed = contract.replace(entry, entry.replace("omni: true", "omni: false"))
    expect(() => inspectRivetAssignments(source, changed)).toThrow("OMNI_RIVET_GROUPS: " + rivetContract)
  }
})

test("only the exact mandatory historical receipt is classified as log data", () => {
  const sources = Object.fromEntries(Object.keys(mentions).map((file) => [file, readFileSync(path.join(root, file), "utf8")]))
  const receipt = readFileSync(path.join(root, scopeReceipt.path), "latin1")
  sources[scopeReceipt.path] = receipt
  const found = inspectScopeSources(sources)
  expect(Object.keys(found)).toHaveLength(25)
  expect(found[siteWorkflow]).toBe(8)
  expect(found[scopeReceipt.path]).toBeUndefined()
  const missing = { ...sources }
  delete missing[scopeReceipt.path]
  expect(() => inspectScopeSources(missing)).toThrow(`OMNI_SCOPE_RECEIPT_MISSING: ${scopeReceipt.path}`)
  expect(() => inspectScopeSources({ [scopeReceipt.path]: receipt })).toThrow("OMNI_SCOPE_EXTRACTION_EMPTY")
  for (const text of [
    `${receipt}\n`,
    receipt.replace(scopeReceipt.text, `${scopeReceipt.text}!`),
    receipt.replace('"body": "ORCHESTRA_OMNI_CONTROL: declared"', '"removed": true'),
    receipt.replaceAll("ORCHESTRA_OMNI_CONTROL", "REMOVED_SCOPE_TOKEN"),
  ]) {
    expect(text).not.toBe(receipt)
    expect(() => inspectScopeSources({ ...sources, [scopeReceipt.path]: text })).toThrow(`OMNI_SCOPE_RECEIPT_CHANGED: ${scopeReceipt.path}`)
  }
  const copy = "docs/probe/receipt-copy.json"
  expect(() => inspectScopeSources({ ...sources, [copy]: receipt })).toThrow(`OMNI_SCOPE_UNLEDGERED: ${copy}`)
  for (const [file, text] of [
    ["script/unledgered-scope.ts", 'process.env.ORCHESTRA_OMNI_CONTROL = "declared"\n'],
    [".github/workflows/unledgered-scope.yml", "env:\n  ORCHESTRA_OMNI_CONTROL: declared\n"],
  ])
    expect(() => inspectScopeSources({ ...sources, [file]: text })).toThrow(`OMNI_SCOPE_UNLEDGERED: ${file}`)
})

function scopeSources(tracked: readonly string[]) {
  requireScope(tracked.length > 0, "OMNI_SCOPE_LIST_EMPTY")
  return Object.fromEntries(tracked.flatMap((file) => {
    // Submodules and symlinks to directories have no file content of their own.
    if (!statSync(path.join(root, file), { throwIfNoEntry: false })?.isFile()) return []
    const text = readFileSync(path.join(root, file), "latin1")
    return text.match(scopeVariable)?.length ? [[file, text]] : []
  }))
}

function inspectScopeSources(sources: Record<string, string>) {
  const found = Object.fromEntries(Object.entries(sources).flatMap(([file, text]) => {
    const count = text.match(scopeVariable)?.length ?? 0
    return count > 0 ? [[file, count]] : []
  }))
  requireScope(Object.keys(found).length > 0, "OMNI_SCOPE_EXTRACTION_EMPTY")
  const historical = sources[scopeReceipt.path]
  requireScope(Object.hasOwn(sources, scopeReceipt.path) && typeof historical === "string", `OMNI_SCOPE_RECEIPT_MISSING: ${scopeReceipt.path}`)
  const bytes = Buffer.from(historical, "latin1")
  requireScope(bytes.length === 19_995 && createHash("sha256").update(bytes).digest("hex") === scopeReceipt.sha256,
    `OMNI_SCOPE_RECEIPT_CHANGED: ${scopeReceipt.path}`)
  const receipt = JSON.parse(bytes.toString("utf8")) as { omni?: { exportedScope?: { text?: unknown; body?: unknown } } }
  requireScope(receipt.omni?.exportedScope?.text === scopeReceipt.text && receipt.omni?.exportedScope?.body === scopeReceipt.body &&
    found[scopeReceipt.path] === 2, `OMNI_SCOPE_RECEIPT_FIELDS: ${scopeReceipt.path}`)
  delete found[scopeReceipt.path]
  requireScope(Object.keys(found).length > 0, "OMNI_SCOPE_EXTRACTION_EMPTY")
  Object.keys(found).forEach((file) => requireScope(Object.hasOwn(mentions, file), `OMNI_SCOPE_UNLEDGERED: ${file}`))
  Object.keys(mentions).forEach((file) => requireScope(Object.hasOwn(found, file), `OMNI_SCOPE_STALE: ${file}`))
  expect(Object.keys(found).toSorted()).toEqual(Object.keys(mentions).toSorted())
  return found
}

function inspectRivetAssignments(source: string, contract: string) {
  inspectRivetScope(source, contract, { rivetDriver, rivetContract, scopeVariable, spawnerVariable,
    declaredAssignment: `ORCHESTRA_OMNI_CONTROL: "${ALLOWED_ASSIGNMENTS[rivetDriver].ORCHESTRA_OMNI_CONTROL}"` })
}

function inspectBrowserAssignments(sources: Record<string, string>) {
  Object.entries(browserCommands).forEach(([file, command]) => {
    const failure = "OMNI_BROWSER_SCRIPT_SCOPE: " + file
    requireScope(sources[file]?.trim(), failure)
    const manifest: unknown = JSON.parse(sources[file])
    requireScope(manifest && typeof manifest === "object" && "scripts" in manifest &&
      manifest.scripts && typeof manifest.scripts === "object" && !Array.isArray(manifest.scripts), failure)
    const scripts = new Map(Object.entries(manifest.scripts))
    requireScope(
      scripts.get("test:browser") === command &&
        sources[file].match(scopeVariable)?.length === 1 && !sources[file].match(spawnerVariable) &&
        [...scripts].every(([name, value]) => typeof value === "string" && (name === "test:browser" || !value.match(scopeVariable))),
      failure,
    )
    const expected = file === "apps/desktop/package.json" ? {
      test: "bun run test:bun && bun run test:node && bun run test:browser",
      "test:bun": "bun test",
      "test:node": 'node --experimental-strip-types --test "src/**/*.node.test.ts"',
    } : {
      test: "bun test src --only-failures && bun run test:browser",
    }
    requireScope(Object.entries(expected).every(([name, value]) => scripts.get(name) === value), failure)
  })

  const file = ".github/workflows/test.yml"
  const source = sources[file]?.replaceAll("\r\n", "\n") ?? ""
  const start = '          if [ -n "$DESKTOP" ]; then\n'
  const end = "          # Boundary's existing test task"
  requireScope(source.split(start).length === 2, "OMNI_BROWSER_WORKFLOW_SCOPE: " + file)
  const remainder = source.split(start)[1] ?? ""
  requireScope(remainder.split(end).length === 2, "OMNI_BROWSER_WORKFLOW_SCOPE: " + file)
  const desktop = remainder.split(end)[0] ?? ""
  const node = [
    '            if [ "$DESKTOP" = "node" ]; then',
    "              GITHUB_ACTIONS=false bun turbo run test:node --filter=@orchestra/desktop --log-order=stream",
    "              (cd apps/desktop && GITHUB_ACTIONS=false bun run test:browser)",
    "              exit 0",
    "            fi",
  ].join("\n")
  requireScope(desktop.startsWith(node + "\n") &&
    desktop.split("bun run test:browser").length === 2 && !desktop.match(scopeVariable),
    "OMNI_BROWSER_WORKFLOW_SCOPE: " + file)
}

// The board proof runs in suite mode. A shell export here would also reach the review tool and future commands.
function inspectSiteAssignments(source: string) {
  const workflow = YAML.parse(source) as {
    jobs?: { preflight?: { env?: Record<string, unknown>; steps?: { id?: string; run?: string; "working-directory"?: string }[] } }
  }
  const job = workflow.jobs?.preflight
  const steps = job?.steps?.filter((step) => step.id === "board") ?? []
  const lines = steps[0]?.run?.split("\n").filter((line) => line.trimStart().startsWith("cd ") || line.match(scopeVariable))
  const commands = [
    "cd ../../modules/maestro/coordination",
    "if ORCHESTRA_OMNI_CONTROL=declared bun test --timeout 30000 ./test/v2-conductor.test.ts -t \"$regression\" > \"$logs/conductor-before.log\" 2>&1; then",
    "ORCHESTRA_OMNI_CONTROL=declared bun test --timeout 30000 ./test/v2-conductor.test.ts ./test/v2-conductor-concurrency.test.ts 2>&1 | tee \"$logs/conductor.log\"",
    "if ORCHESTRA_OMNI_CONTROL=declared bun test --timeout 30000 ./test/lucy-stage-contract.test.ts > \"$logs/lucy-before.log\" 2>&1; then",
    "if ORCHESTRA_OMNI_CONTROL=declared bun test --timeout 30000 ./test/lucy-review-card.test.ts -t 'native PR drafts bind all host check fields' > \"$logs/binding-before.log\" 2>&1; then",
    "ORCHESTRA_OMNI_CONTROL=declared bun test --timeout 30000 ./test/lucy-stage-contract.test.ts ./test/lucy-review-result.test.ts ./test/lucy-review-card.test.ts ./test/v2-review-fanout.test.ts 2>&1 | tee \"$logs/lucy.log\"",
    "ORCHESTRA_OMNI_CONTROL=declared bun test --timeout 30000 ./test/lucy-check-policy.test.ts ./test/lucy-check-binding.test.ts ./test/lucy-pr-entry.test.ts ./test/lucy-durable-fanout.test.ts 2>&1 | tee \"$logs/pr-binding.log\"",
    "cd \"$GITHUB_WORKSPACE\"",
    "cd apps/cli",
    "ORCHESTRA_OMNI_CONTROL=declared bun test --timeout 30000 ./src/turn.test.ts ./src/turn-ancestry.test.ts ./src/commands/handlers/run.test.ts 2>&1 | tee \"$logs/turn.log\"",
    "BUN_CONFIG_HTTP_IDLE_TIMEOUT=2 ORCHESTRA_OMNI_CONTROL=declared bun test --timeout 30000 ./src/turn-transport.test.ts 2>&1 | tee \"$logs/transport.log\"",
  ]
  requireScope(
    steps.length === 1 && steps[0]?.["working-directory"] === "packages/core" &&
      job?.env?.ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER === ALLOWED_ASSIGNMENTS[siteWorkflow].ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER &&
      source.match(spawnerVariable)?.length === 1 && source.match(scopeVariable)?.length === 8 &&
      lines?.length === commands.length && commands.every((command, index) => lines[index] === command),
    `OMNI_SITE_SCOPE: ${siteWorkflow}`,
  )
}

function inspectNativeAssignments(sources: Record<string, string>, guest: string) {
  Object.keys(ALLOWED_ASSIGNMENTS).forEach((file) =>
    requireScope(sources[file]?.trim(), `OMNI_ASSIGNMENTS_SOURCE_EMPTY: ${file}`),
  )
  const omniWorkflow = YAML.parse(sources[sidecarWorkflow]) as {
    jobs?: Record<string, { env?: Record<string, unknown>; steps?: { name?: string; run?: string; env?: Record<string, unknown>; "working-directory"?: string }[] }>
  }
  const sidecarJob = omniWorkflow?.jobs?.["desktop-linux-sidecar"]
  const moveSteps = omniWorkflow?.jobs?.["desktop-activity-arm"]?.steps?.filter((step) => step.name === "Exercise the artifact Move ledger on GitHub Actions") ?? []
  const move = moveSteps.length === 1 ? moveSteps[0] : undefined
  const sidecar = sidecarJob?.env
  const stopSteps = sidecarJob?.steps?.filter((step) => step.name === "Prove real protected Desktop Stop by Query") ?? []
  const preserve = stopSteps.length === 1 ? stopSteps[0]?.run?.match(/sudo --preserve-env=([^\s]+)/g) ?? [] : []
  const preserved = preserve.length === 1 ? preserve[0].slice("sudo --preserve-env=".length).split(",") : []
  requireScope(
    sidecar?.ORCHESTRA_OMNI_CONTROL === ALLOWED_ASSIGNMENTS[sidecarWorkflow].ORCHESTRA_OMNI_CONTROL &&
      preserved.filter((name) => name === "ORCHESTRA_OMNI_CONTROL").length === 1 &&
      move?.env?.ORCHESTRA_OMNI_CONTROL === "declared" &&
      move?.["working-directory"] === "packages/core" &&
      move?.run === "bun test ./test/activity-artifact-move.test.ts" &&
      sources[sidecarWorkflow].match(scopeVariable)?.length === 3,
    `OMNI_SIDECAR_SCOPE: ${sidecarWorkflow}`,
  )
  requireScope(
    sidecar?.ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER === ALLOWED_ASSIGNMENTS[sidecarWorkflow].ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER &&
      preserved.filter((name) => name === "ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER").length === 1 &&
      sources[sidecarWorkflow].match(spawnerVariable)?.length === 2,
    `OMNI_SIDECAR_STRICT: ${sidecarWorkflow}`,
  )
  const activity = YAML.parse(sources[activityWorkflow]) as typeof omniWorkflow
  const custodySteps = activity?.jobs?.["activity-monitor-core"]?.steps?.filter((step) => step.name === "Prove Stop enrollment and Move custody") ?? []
  const custody = custodySteps.length === 1 ? custodySteps[0] : undefined
  requireScope(
    custody?.env?.ORCHESTRA_OMNI_CONTROL === ALLOWED_ASSIGNMENTS[activityWorkflow].ORCHESTRA_OMNI_CONTROL &&
      custody?.["working-directory"] === "packages/core" &&
      custody?.run?.trim() === [
        "bun test",
        "./test/activity-stop-owned-cohort.test.ts",
        "./test/activity-stop-query-source.test.ts",
        "./test/activity-stop-query-composition.test.ts",
        "./test/activity-arm-proof.test.ts",
        "./test/activity-artifact-move.test.ts",
      ].join(" ") &&
      sources[activityWorkflow].match(scopeVariable)?.length === 1 &&
      !sources[activityWorkflow].match(spawnerVariable),
    `OMNI_ACTIVITY_SCOPE: ${activityWorkflow}`,
  )
  const atlasRuntime = YAML.parse(sources[atlasRuntimeWorkflow]) as {
    jobs?: { runtime?: { env?: Record<string, unknown>; if?: unknown; "continue-on-error"?: unknown;
      defaults?: { run?: { shell?: string } };
      steps?: { name?: string; run?: string; if?: unknown; shell?: string; "working-directory"?: string; "continue-on-error"?: unknown }[] } }
  }
  const runtimeJob = atlasRuntime?.jobs?.runtime
  const runtimeSteps = runtimeJob?.steps?.filter((step) => step.name === "Run focused runtime and npm entrypoint tests once") ?? []
  const runtimeStep = runtimeSteps.length === 1 ? runtimeSteps[0] : undefined
  requireScope(
    runtimeJob && runtimeJob.env?.ORCHESTRA_OMNI_CONTROL === ALLOWED_ASSIGNMENTS[atlasRuntimeWorkflow].ORCHESTRA_OMNI_CONTROL &&
      runtimeJob?.env?.ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER === ALLOWED_ASSIGNMENTS[atlasRuntimeWorkflow].ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER &&
      sources[atlasRuntimeWorkflow].match(scopeVariable)?.length === 1 && sources[atlasRuntimeWorkflow].match(spawnerVariable)?.length === 1 &&
      runtimeJob.if === undefined && runtimeJob["continue-on-error"] === undefined && runtimeJob.defaults?.run?.shell === "bash" &&
      runtimeStep && runtimeStep["working-directory"] === "packages/core" && runtimeStep.if === undefined &&
      runtimeStep["continue-on-error"] === undefined && runtimeStep.shell === undefined && typeof runtimeStep.run === "string",
    `OMNI_ATLAS_RUNTIME_SCOPE: ${atlasRuntimeWorkflow}`,
  )
  // Reviewed 7ed64a9 body: exact test selection, nonce, pipefail, captured log and nonce-bound failure check.
  requireScope(createHash("sha256").update(runtimeStep.run.replaceAll("\r\n", "\n")).digest("hex") ===
    "5d841f7d17e2ffc880577c457d5860e9a848a5fecd670000791f74fcc7424024", `OMNI_ATLAS_RUNTIME_COMMAND: ${atlasRuntimeWorkflow}`)
  const genesis = YAML.parse(sources[atlasGenesisWorkflow]) as {
    env?: unknown; defaults?: unknown;
    jobs?: Record<string, { env?: Record<string, unknown>; if?: unknown; "continue-on-error"?: unknown;
      defaults?: unknown; "runs-on"?: unknown;
      steps?: { name?: string; run?: string; if?: unknown; shell?: unknown; env?: unknown; "continue-on-error"?: unknown }[] }>
  }
  const install = genesis?.jobs?.install
  const genesisSteps = install?.steps ?? []
  const genesisRuns = genesisSteps.filter((step) => step.run !== undefined)
  requireScope(
    install?.env?.ORCHESTRA_OMNI_CONTROL === ALLOWED_ASSIGNMENTS[atlasGenesisWorkflow].ORCHESTRA_OMNI_CONTROL &&
      sources[atlasGenesisWorkflow].match(scopeVariable)?.length === 1 && !sources[atlasGenesisWorkflow].match(spawnerVariable) &&
      genesis.env === undefined && genesis.defaults === undefined &&
      install["runs-on"] === "ubuntu-24.04-arm" && install.if === undefined &&
      install["continue-on-error"] === undefined && install.defaults === undefined &&
      genesisSteps.length === 4 && genesisRuns.length === 2 &&
      genesisRuns.every((step) => step.if === undefined && step["continue-on-error"] === undefined && step.shell === undefined && step.env === undefined) &&
      genesisRuns[0]?.name === "Test registry and portable install" &&
      genesisRuns[0]?.run?.trim() === [
        "(cd packages/core && bun test test/atlas-genesis-configuration.test.ts test/atlas-genesis-bundle.test.ts)",
        "(cd modules/atlas/boundary && bun test test/genesis-knowledge.test.ts)",
        "(cd apps/desktop && bun test scripts/cli-staging.test.ts)",
        "(cd apps/cli && bun test test/genesis-refresh.test.ts test/genesis-generation-companion.test.ts test/attach-genesis-artifacts.test.ts)",
      ].join("\n") &&
      genesisRuns[1]?.name === "Typecheck affected workspaces" &&
      genesisRuns[1]?.run?.trim() === [
        "bun run --cwd packages/core typecheck",
        "bun run --cwd apps/cli typecheck",
        "bun run --cwd apps/desktop typecheck",
      ].join("\n"),
    `OMNI_GENESIS_SCOPE: ${atlasGenesisWorkflow}`,
  )
  const nativeGenesis = YAML.parse(sources[atlasGenesisNativeWorkflow]) as typeof genesis
  const nativeJob = nativeGenesis?.jobs?.["packaged-linux"]
  const nativeSteps = nativeJob?.steps ?? []
  const nativeRuns = nativeSteps.filter((step) => step.run !== undefined)
  requireScope(
    nativeJob?.env?.ORCHESTRA_OMNI_CONTROL === ALLOWED_ASSIGNMENTS[atlasGenesisNativeWorkflow].ORCHESTRA_OMNI_CONTROL &&
      sources[atlasGenesisNativeWorkflow].match(scopeVariable)?.length === 1 && !sources[atlasGenesisNativeWorkflow].match(spawnerVariable) &&
      nativeGenesis.env === undefined && nativeGenesis.defaults === undefined &&
      nativeJob["runs-on"] === "ubuntu-24.04" && nativeJob.if === undefined &&
      nativeJob["continue-on-error"] === undefined && nativeJob.defaults === undefined &&
      Object.keys(nativeGenesis.jobs ?? {}).length === 1 && nativeSteps.length === 6 && nativeRuns.length === 2 &&
      nativeRuns.every((step) => step.if === undefined && step["continue-on-error"] === undefined && step.shell === undefined && step.env === undefined &&
        (step as { "working-directory"?: string })["working-directory"] === "apps/desktop") &&
      nativeRuns[0]?.name === "Build actual unsigned Desktop package" &&
      nativeRuns[0]?.run === "bun test/omni-smoke/build.ts" &&
      nativeRuns[1]?.name === "Prove packaged and installed Genesis companion" &&
      nativeRuns[1]?.run === "bun test/omni-smoke/genesis.ts",
    `OMNI_GENESIS_NATIVE_SCOPE: ${atlasGenesisNativeWorkflow}`,
  )
  const workflow = ".github/workflows/distribution-bundle.yml"
  const bundle = YAML.parse(sources[workflow]) as {
    jobs?: { qualification?: { env?: Record<string, unknown>; steps?: { name?: string; run?: string }[] } }
  }
  requireScope(
    bundle?.jobs?.qualification?.env?.ORCHESTRA_OMNI_CONTROL === ALLOWED_ASSIGNMENTS[workflow].ORCHESTRA_OMNI_CONTROL,
    `OMNI_BUNDLE_SCOPE: ${workflow}`,
  )
  // Besides the job's suite scope, exactly the named focused steps declare, once each, inline before their bun test.
  const steps = bundle?.jobs?.qualification?.steps ?? []
  requireScope(
    steps.every((step) => {
      const run = step.run ?? ""
      const count = run.match(scopeVariable)?.length ?? 0
      if (!DECLARED_STEPS.includes(step.name ?? "")) return count === 0
      return count === 1 && run.match(/ORCHESTRA_OMNI_CONTROL=declared bun test /g)?.length === 1
    }) &&
      DECLARED_STEPS.every((name) => steps.filter((step) => step.name === name).length === 1) &&
      sources[workflow].match(scopeVariable)?.length === DECLARED_STEPS.length + 1,
    `OMNI_BUNDLE_STEP_SCOPE: ${workflow}`,
  )
  const musl = "apps/cli/test/fixture/distribution-musl/bootstrap.sh"
  requireScope(
    /^[ \t]*ORCHESTRA_MUSL_GUEST=owned ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER=strict ORCHESTRA_OMNI_CONTROL=declared \\\r?$/m.test(sources[musl]) &&
      sources[musl].match(scopeVariable)?.length === 1 &&
      sources[musl].match(spawnerVariable)?.length === 1,
    `OMNI_MUSL_ASSIGNMENTS: ${musl}`,
  )
  const muslInvocations = sources[musl].match(/^exec env -i(?:[^\n]*\\\r?\n)*[^\n]*/gm) ?? []
  requireScope(
    muslInvocations.length === 1 && muslInvocations[0].replace(/\\\r?\n[ \t]*/g, " ").trim().split(/\s+/).join(" ") === [
      "exec", "env", "-i", "CI=true", "HOME=/proof/home", "TMPDIR=/proof/tmp", 'PATH="$PATH"', "BUN_INSTALL_CACHE_DIR=/proof/bun-cache",
      "ORCHESTRA_MUSL_GUEST=owned", ...Object.entries(ALLOWED_ASSIGNMENTS[musl]).map(([name, value]) => `${name}=${value}`),
      "bun", "test", "--preload", "/proof/source/script/test-omni-control.ts", "--timeout", "3600000",
      "./test/fixture/distribution-musl-guest.test.ts",
    ].join(" "),
    `OMNI_MUSL_COMMAND: ${musl}`,
  )
  const parsed = ts.createSourceFile(bundlePin, sources[bundlePin] ?? "", ts.ScriptTarget.Latest, true)
  const inspect = parsed.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === "inspect")
  requireScope(inspect && someNode(inspect, (node) => {
    if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression) || node.expression.text !== "check" ||
      !node.arguments[1] || !ts.isStringLiteral(node.arguments[1]) || node.arguments[1].text !== "BUNDLE_MATRIX_WIRING")
      return false
    return someNode(node.arguments[0], (child) => ts.isBinaryExpression(child) &&
      child.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken &&
      child.left.getText(parsed) === "job.env.ORCHESTRA_OMNI_CONTROL" && ts.isStringLiteral(child.right) &&
      child.right.text === ALLOWED_ASSIGNMENTS[workflow].ORCHESTRA_OMNI_CONTROL)
  }), `OMNI_BUNDLE_PIN: ${bundlePin}`)
  // The pin also spells the declared steps it pins; nothing else in it may name the variable.
  requireScope((sources[bundlePin].match(scopeVariable)?.length ?? 0) ===
    (sources[bundlePin].match(/ORCHESTRA_OMNI_CONTROL=declared bun test /g)?.length ?? 0) + 1, `OMNI_BUNDLE_PIN: ${bundlePin}`)
  const source = ts.createSourceFile(muslGuest, guest, ts.ScriptTarget.Latest, true)
  requireScope(source.statements.some((node) => {
    if (!ts.isImportDeclaration(node) || node.importClause?.isTypeOnly || !ts.isStringLiteral(node.moduleSpecifier) ||
      node.moduleSpecifier.text !== "@orchestra/core/test/fixture/omni-expect") return false
    const bindings = node.importClause?.namedBindings
    return bindings && ts.isNamedImports(bindings) && bindings.elements.some((binding) =>
      binding.name.text === "expectSpawn" && !binding.propertyName && !binding.isTypeOnly)
  }), `OMNI_MUSL_GUEST_IMPORT: ${muslGuest}`)
  requireScope(source.statements.some((node) => {
    if (!ts.isExpressionStatement(node) || !ts.isCallExpression(node.expression) || !ts.isIdentifier(node.expression.expression) || node.expression.expression.text !== "test") return false
    const callback = node.expression.arguments[1]
    if (!callback || !ts.isArrowFunction(callback) || !ts.isBlock(callback.body)) return false
    const first = callback.body.statements[0]
    return first && ts.isExpressionStatement(first) && ts.isCallExpression(first.expression) && ts.isIdentifier(first.expression.expression) && first.expression.expression.text === "expectSpawn" && first.expression.arguments.length === 1 && first.expression.arguments[0].getText(source) === "import.meta.path"
  }), `OMNI_MUSL_GUEST_DECLARE: ${muslGuest}`)
}
