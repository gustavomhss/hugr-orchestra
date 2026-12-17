import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { OwnExport } from "@atlas/adapter-io"
import { runRepair, repairPorts, type RepairPorts } from "../src/repair-cli.js"
import { runTool, type ToolRun } from "../src/repair-run.js"
import { OPS_COMMANDS } from "../src/ops-cli.js"

const HEAD = "0123456789abcdef0123456789abcdef01234567"
const CANDIDATE = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
const BRANCH = "atlas-repair-0123456789ab"
const SNAP = { schemaVersion: 1, snapshot: `atlas-own-export:${HEAD}`, sourceRevision: HEAD, units: [] } as never
const OK: OwnExport = { ok: true, snapshot: SNAP, rebuilt: ["packages/a"], carried: [] }
const WORK = { units: [{ unit: "packages/a", stale: ["packages/a/src/x.ts"] }] }
const clean = (): ToolRun => ({ ok: true, output: "" })

let tmp = ""
let calls: { command: string; args: readonly string[] }[] = []

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "atlas-repair-test-"))
  calls = []
  writeFileSync(join(tmp, "w.json"), JSON.stringify(WORK))
})

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true })
})

const ports = (
  over: Partial<RepairPorts> = {},
  answer: (command: string, args: readonly string[]) => ToolRun = clean,
): RepairPorts => ({
  repoPath: tmp,
  exportUnits: () => OK,
  head: () => HEAD,
  tempDir: () => tmp,
  node: "node-bin",
  run: (command, args) => {
    calls.push({ command, args })
    const result = answer(command, args)
    if (command === "git" && result.ok && !result.output) {
      if (args[0] === "rev-parse" && args[1] === "HEAD") return { ok: true, output: CANDIDATE }
      if (args[0] === "ls-remote" && args.at(-1) === "refs/heads/dev")
        return { ok: true, output: `${HEAD}\trefs/heads/dev\n` }
      if (args[0] === "ls-remote" && args[1] === "--heads" && calls.some((call) => call.args[0] === "push"))
        return { ok: true, output: `${CANDIDATE}\t${args.at(-1)}\n` }
    }
    return result
  },
  ...over,
})

const line = (c: { command: string; args: readonly string[] }) => [c.command, ...c.args].join(" ")

describe("repair-cli", () => {
  it("case 1: requires --worklist", () => {
    const r = runRepair(ports(), {})
    expect(r.exitCode).toBe(1)
    expect(r.stdout).toContain("repair requires --worklist <file>")
    expect(calls).toEqual([])
  })

  it("case 2: cannot read worklist", () => {
    const r = runRepair(ports(), { worklist: "missing.json" })
    expect(r.exitCode).toBe(1)
    expect(r.stdout).toContain("cannot read the worklist")
  })

  it("case 3: not a worklist", () => {
    writeFileSync(join(tmp, "w.json"), JSON.stringify({ units: [{ unit: 1 }] }))
    const r = runRepair(ports(), { worklist: "w.json" })
    expect(r.exitCode).toBe(1)
    expect(r.stdout).toContain("is not a worklist")
  })

  it("case 4: nothing to repair", () => {
    writeFileSync(join(tmp, "w.json"), JSON.stringify({ units: [] }))
    const r = runRepair(ports(), { worklist: "w.json" })
    expect(r.exitCode).toBe(0)
    expect(r.stdout).toContain("nothing to repair")
    expect(calls).toEqual([])
  })

  it("case 5: not composed", () => {
    const r = runRepair(ports({ exportUnits: undefined }), { worklist: "w.json" })
    expect(r.exitCode).toBe(1)
    expect(r.stdout).toContain("atlas runtime is not composed yet")
  })

  it("case 6: dirty tree", () => {
    const answer = (command: string, args: readonly string[]): ToolRun =>
      command === "git" && args[0] === "status" ? { ok: true, output: " M packages/a/src/x.ts\n" } : clean()
    const r = runRepair(ports({}, answer), { worklist: "w.json" })
    expect(r.exitCode).toBe(2)
    expect(r.stdout).toContain("uncommitted changes")
    expect(calls.map(line)).toEqual(["git status --porcelain -- ."])
  })

  it("case 7: own-export refused", () => {
    const r = runRepair(
      ports({
        exportUnits: () => ({
          ok: false,
          reason: "Own snapshot export requires fresh reviewed packs; not FRESH: packages/a a:inv (STALE)",
        }),
      }),
      { worklist: "w.json" },
    )
    expect(r.exitCode).toBe(2)
    expect(r.stdout).toContain("own-export refused")
    expect(r.stdout).toContain("not FRESH: packages/a a:inv (STALE)")
    expect(calls.some((c) => c.command === "node-bin")).toBe(false)
  })

  it("case 8: materializer refused", () => {
    const answer = (command: string): ToolRun =>
      command === "node-bin" ? { ok: false, output: "materialize-own-snapshot: current source blob mismatch" } : clean()
    const r = runRepair(ports({}, answer as (command: string, args: readonly string[]) => ToolRun), { worklist: "w.json" })
    expect(r.exitCode).toBe(2)
    expect(r.stdout).toContain("the materializer refused, and nothing was changed")
    expect(r.stdout).toContain("current source blob mismatch")
    expect(calls.some((c) => c.command === "git" && c.args[0] === "checkout")).toBe(false)
  })

  it("case 9: isolated module publication pins dev and stages only the two Own paths", () => {
    const answer = (command: string, args: readonly string[]): ToolRun =>
      command === "gh" && args[1] === "create" ? { ok: true, output: "https://github.test/pr/7\n" } : clean()
    const r = runRepair(ports({}, answer), { worklist: "w.json" })
    expect(r.exitCode).toBe(0)
    expect(calls.slice(0, -1).map(line)).toEqual([
      "git status --porcelain -- .",
      "git rev-parse --show-prefix",
      "git ls-remote --exit-code origin refs/heads/dev",
      `gh pr list --state open --base dev --head ${BRANCH} --json url,isCrossRepository --jq .[] | select(.isCrossRepository == false) | .url`,
      `git worktree add --detach ${join(tmp, "checkout")} ${HEAD}`,
      `node-bin ${join(tmp, "scripts/materialize-own-snapshot.mjs")} ${join(tmp, "reviewed-snapshot.json")}`,
      "git add --all -- OWN-SNAPSHOT.json .orchestra/skills/own",
      "git commit -m chore(atlas): refresh Own snapshot for 1 unit(s)",
      "git rev-parse HEAD",
      `git ls-remote --heads origin refs/heads/${BRANCH}`,
      "git ls-remote --exit-code origin refs/heads/dev",
      `git ls-remote --heads origin refs/heads/${BRANCH}`,
      `git push origin ${CANDIDATE}:refs/heads/${BRANCH}`,
      `git worktree remove --force ${join(tmp, "checkout")}`,
      `git ls-remote --heads origin refs/heads/${BRANCH}`,
      "git ls-remote --exit-code origin refs/heads/dev",
    ])
    expect(calls.at(-1)?.command).toBe("gh")
    expect(calls.at(-1)?.args.slice(0, 6)).toEqual(["pr", "create", "--base", "dev", "--head", BRANCH])
    expect(calls.at(-1)?.args.at(-1)).toContain("- `packages/a`: packages/a/src/x.ts")
    expect(r.stdout).toContain(`branch: ${BRANCH}`)
    expect(r.stdout).toContain("repaired packages/a")
    expect(r.stdout).toContain("pr: https://github.test/pr/7")
    expect(existsSync(join(tmp, "reviewed-snapshot.json"))).toBe(false)
  })

  it("requires the host project and invokes the embedded materializer", () => {
    const port = ports({ host: true, exportUnits: (_, project) => {
      expect(project).toBe("host")
      return OK
    } })
    expect(runRepair(port, { worklist: "w.json" }).exitCode).toBe(1)
    expect(runRepair(port, { worklist: "w.json", project: "host" }).exitCode).toBe(0)
    expect(calls.find((c) => c.command === "node-bin")?.args[0]).toBe(join(tmp, "modules/atlas/scripts/materialize-own-snapshot.mjs"))
    expect(calls.at(-1)?.args).toContain(BRANCH + "-host")
  })

  it("does not duplicate a pending PR or export again", () => {
    const port = ports({ exportUnits: () => { throw new Error("unexpected export") } }, (command) =>
      command === "gh" ? { ok: true, output: "https://github.test/pr/7" } : clean())
    const result = runRepair(port, { worklist: "w.json" })
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain("already open")
    expect(calls.at(-1)?.args[1]).toBe("list")
  })

  it("rejects a worklist bound to a different commit before any write", () => {
    writeFileSync(join(tmp, "w.json"), JSON.stringify({ ...WORK, head: "a".repeat(40) }))
    expect(runRepair(ports(), { worklist: "w.json" }).exitCode).toBe(2)
    expect(calls).toEqual([])
  })

  it.each([2, 3])("stops if dev advances at publication check %i", (at) => {
    let checks = 0
    const port = ports({}, (_, args) =>
      args[0] === "ls-remote" && args.at(-1) === "refs/heads/dev" && ++checks === at ? { ok: true, output: "changed" } : clean())
    expect(runRepair(port, { worklist: "w.json" }).exitCode).toBe(2)
    expect(calls.some((c) => c.args[0] === "push")).toBe(at === 3)
    expect(calls.some((c) => c.args[1] === "create")).toBe(false)
    expect(calls.some((c) => c.args[1] === "remove")).toBe(true)
  })

  it("accepts the root unit but not the root as a stale file", () => {
    const port = ports({ exportUnits: (units) => {
      expect(units).toEqual(["."])
      return { ok: false, reason: "stopped at export" }
    } })
    writeFileSync(join(tmp, "w.json"), JSON.stringify({ units: [{ unit: ".", stale: ["README.md"] }] }))
    expect(runRepair(port, { worklist: "w.json" }).stdout).toContain("stopped at export")
    writeFileSync(join(tmp, "w.json"), JSON.stringify({ units: [{ unit: ".", stale: ["."] }] }))
    expect(runRepair(port, { worklist: "w.json" }).exitCode).toBe(1)
  })

  it("refuses a third party's repair branch before push or PR creation", () => {
    const tip = "c".repeat(40)
    const ref = "refs/heads/" + BRANCH
    const port = ports({}, (_, args) => {
      if (args[0] === "ls-remote" && args.at(-1) === ref) return { ok: true, output: `${tip}\t${ref}` }
      if (args[0] === "rev-list") return { ok: true, output: `${tip} ${HEAD}` }
      if (args[0] === "rev-parse" && args[1] === `${tip}^{tree}`) return { ok: true, output: "d".repeat(40) }
      if (args[0] === "rev-parse" && args[1] === `${CANDIDATE}^{tree}`) return { ok: true, output: "e".repeat(40) }
      return clean()
    })
    expect(runRepair(port, { worklist: "w.json" }).stdout).toContain("existing repair branch differs")
    expect(calls.some((call) => call.args[0] === "push" || call.args[1] === "create")).toBe(false)
  })

  it("case 10: git commit fails", () => {
    const answer = (command: string, args: readonly string[]): ToolRun =>
      command === "git" && args[0] === "commit" ? { ok: false, output: "nothing to commit" } : clean()
    const r = runRepair(ports({}, answer), { worklist: "w.json" })
    expect(r.exitCode).toBe(2)
    expect(r.stdout).toContain("git commit failed: nothing to commit")
    expect(calls.some((c) => c.args[1] === "remove")).toBe(true)
    expect(calls.some((c) => c.command === "git" && c.args[0] === "push")).toBe(false)
    expect(calls.some((c) => c.command === "gh" && c.args[1] === "create")).toBe(false)
  })

  it("case 11: gh fails", () => {
    const answer = (command: string, args: readonly string[]): ToolRun =>
      command === "gh" && args[1] === "create" ? { ok: false, output: "gh: not logged in" } : clean()
    const r = runRepair(ports({}, answer as (command: string, args: readonly string[]) => ToolRun), { worklist: "w.json" })
    expect(r.exitCode).toBe(2)
    expect(r.stdout).toContain("gh pr create failed")
    expect(r.stdout).toContain("open the PR by hand")
  })

  it("case 12: wiring", () => {
    expect(repairPorts({}).exportUnits).toBeUndefined()
    expect(repairPorts({}).node).toBe(process.execPath)
    expect(typeof OPS_COMMANDS.repair).toBe("function")
  })

  it("case 13: runTool", () => {
    const ok = runTool(process.execPath, ["-e", "process.stdout.write('hi')"], tmp)
    expect(ok).toEqual({ ok: true, output: "hi" })
    const bad = runTool(process.execPath, ["-e", "process.stderr.write('bad'); process.exit(3)"], tmp)
    expect(bad.ok).toBe(false)
    expect(bad.output).toContain("bad")
  })
})

it.runIf(process.platform === "linux")("verifies pre-merge and post-merge repair against a disposable Git fixture", () => {
  const repo = join(tmp, "repo")
  const remote = join(tmp, "origin.git")
  const atlasRoot = fileURLToPath(new URL("../../../", import.meta.url))
  const anchor = "packages/genesis/src/index.ts"
  mkdirSync(join(repo, "packages/genesis/src"), { recursive: true })
  mkdirSync(join(repo, "scripts"))
  mkdirSync(join(repo, "harness/gates"), { recursive: true })
  for (const script of ["scripts/git-source-root.mjs", "scripts/materialize-own-snapshot.mjs", "harness/gates/own-snapshot-guard.mjs"])
    copyFileSync(join(atlasRoot, script), join(repo, script))
  symlinkSync(join(atlasRoot, "packages/retrieval"), join(repo, "packages/retrieval"))
  writeFileSync(join(repo, ".gitignore"), "/packages/retrieval\n")
  const git = (...args: string[]) => {
    const result = runTool("git", args, repo)
    expect(result.ok, result.output).toBe(true)
    return result.output.trim()
  }
  git("init", "-b", "dev")
  git("init", "--bare", remote)
  git("remote", "add", "origin", remote)
  git("config", "user.email", "fixture@example.invalid")
  git("config", "user.name", "Repair fixture")
  writeFileSync(join(repo, anchor), "before\n")
  git("add", ".")
  git("commit", "-m", "fixture")
  // Exercise the real projection contract. Neither a store nor GitHub credentials are needed.
  const snapshot = () => {
    const seed = JSON.parse(readFileSync(join(atlasRoot, "OWN-SNAPSHOT.json"), "utf8"))
    seed.sourceRevision = git("rev-parse", "HEAD")
    seed.units[0].sourceBlobs = { [anchor]: git("rev-parse", "HEAD:" + anchor) }
    seed.units[0].pack.shape.contents = [anchor]
    return seed
  }
  const reviewed = join(tmp, "seed.json")
  writeFileSync(reviewed, JSON.stringify(snapshot()))
  const initial = runTool(process.execPath, ["scripts/materialize-own-snapshot.mjs", reviewed], repo)
  expect(initial.ok, initial.output).toBe(true)
  git("add", "OWN-SNAPSHOT.json", ".orchestra/skills/own")
  git("commit", "-m", "commit the initial projection")
  git("checkout", "-b", "fixture-source-pr")
  writeFileSync(join(repo, anchor), "after\n")
  git("add", anchor)
  git("commit", "-m", "make the projection stale")
  const prHead = git("rev-parse", "HEAD")
  const guard = "harness/gates/own-snapshot-guard.mjs"
  const stalePR = runTool(process.execPath, [guard], repo)
  expect(stalePR.ok).toBe(false)
  expect(stalePR.output).toContain("source blob drift")
  // Synthetic reviewed fixture only; no live authority or source facts are claimed by this test.
  const reviewedPR = join(tmp, "reviewed-pr.json")
  const input = snapshot()
  expect(input.sourceRevision).toBe(prHead)
  writeFileSync(reviewedPR, JSON.stringify(input))
  const ownBytes = (dir: string): [string, Buffer][] =>
    readdirSync(join(repo, dir), { withFileTypes: true }).flatMap<[string, Buffer]>((entry) => {
      const path = join(dir, entry.name)
      return entry.isDirectory() ? ownBytes(path) : [[path, readFileSync(join(repo, path))]]
    }).sort(([a], [b]) => a.localeCompare(b))
  const materializePR = () => {
    const materialized = runTool(process.execPath, ["scripts/materialize-own-snapshot.mjs", reviewedPR], repo)
    expect(materialized.ok, materialized.output).toBe(true)
    const freshPR = runTool(process.execPath, [guard], repo)
    expect(freshPR.ok, freshPR.output).toBe(true)
    return [readFileSync(join(repo, "OWN-SNAPSHOT.json")), ownBytes(".orchestra/skills/own")]
  }
  const firstProjection = materializePR()
  expect(materializePR()).toEqual(firstProjection)
  git("add", "OWN-SNAPSHOT.json", ".orchestra/skills/own")
  git("commit", "-m", "repair Own on the source PR")
  const verifiedPR = runTool(process.execPath, [guard], repo)
  expect(verifiedPR.ok, verifiedPR.output).toBe(true)

  // Exercise the fallback where a source change reached dev without the repair.
  git("checkout", "dev")
  git("cherry-pick", prHead)
  git("push", "origin", "dev")
  const worklist = join(tmp, "stale.json")
  expect(runTool(process.execPath, [guard, "--worklist", worklist], repo).ok).toBe(false)
  expect(JSON.parse(readFileSync(worklist, "utf8"))).toEqual({ units: [{ unit: "packages/genesis", stale: [anchor] }] })
  const base = git("rev-parse", "HEAD")
  let prs = 0
  let attempts = 0
  let branchPushes = 0
  const port: RepairPorts = {
    repoPath: repo,
    head: () => git("rev-parse", "HEAD"),
    node: process.execPath,
    tempDir: () => mkdtempSync(join(tmp, "review-")),
    exportUnits: (units) => ({ ok: true, rebuilt: units, carried: [], snapshot: snapshot() }),
    run: (command, args, cwd = repo) => {
      if (command !== "gh") {
        if (args[0] === "push") branchPushes++
        // Different local commit IDs on retry, even when both trees are exactly equal.
        if (args[0] === "commit") return runTool(command, [...args, "--date", `2001-01-01T00:00:0${attempts}Z`], cwd)
        return runTool(command, args, cwd)
      }
      if (args[1] === "create") {
        if (attempts++ === 0) return { ok: false, output: "fixture PR service temporarily unavailable" }
        prs++
      }
      return { ok: true, output: prs ? "https://example.invalid/pr/1" : "" }
    },
  }
  const failedPR = runRepair(port, { worklist })
  expect(failedPR.exitCode, failedPR.stdout).toBe(2)
  expect(failedPR.stdout).toContain("gh pr create failed")
  const result = runRepair(port, { worklist })
  expect(result.exitCode, result.stdout).toBe(0)
  expect(runRepair(port, { worklist }).exitCode).toBe(0)
  expect(branchPushes).toBe(1)
  expect(attempts).toBe(2)
  expect(prs).toBe(1)
  expect(git("rev-parse", "HEAD")).toBe(base)
  expect(git("status", "--porcelain")).toBe("")
  git("checkout", "--detach", "origin/atlas-repair-" + base.slice(0, 12))
  const final = runTool(process.execPath, [guard], repo)
  expect(final.ok, final.output).toBe(true)
}, 30_000)
