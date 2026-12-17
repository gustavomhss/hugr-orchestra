import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { existsSync, mkdtempSync, readFileSync, rmSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { OwnExport } from "@atlas/adapter-io"
import { parse } from "../src/parse.js"
import { runOwnPreparationInvocation, runOwnExport, ownExportPorts, type OwnExportPorts } from "../src/own-export-cli.js"
import { OPS_COMMANDS } from "../src/ops-cli.js"

let tmp = ""
let calls: (readonly string[])[] = []

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "atlas-own-export-cli-"))
  calls = []
})

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true })
})

const SNAP = { schemaVersion: 1, snapshot: "atlas-own-export:abc", sourceRevision: "a".repeat(40), units: [] } as never

const ports = (result: OwnExport | undefined): OwnExportPorts => ({
  repoPath: tmp,
  exportUnits: result === undefined ? undefined : (units) => {
    calls.push(units)
    return result
  },
})

const OK: OwnExport = { ok: true, snapshot: SNAP, rebuilt: ["packages/a"], carried: ["packages/b"] }

describe("own-export-cli", () => {
  it("case 1: requires at least one unit", () => {
    const r = runOwnExport(ports(OK), [], { out: "r.json" })
    expect(r.exitCode).toBe(1)
    expect(r.stdout).toContain("own-export requires at least one <unit>")
  })

  it("case 2: requires --out", () => {
    const r1 = runOwnExport(ports(OK), ["packages/a"], {})
    expect(r1.exitCode).toBe(1)
    expect(r1.stdout).toContain("requires --out <file>")
    const r2 = runOwnExport(ports(OK), ["packages/a"], { out: "true" })
    expect(r2.exitCode).toBe(1)
    expect(r2.stdout).toContain("requires --out <file>")
  })

  it("case 3: refuses --out inside .atlas", () => {
    const r = runOwnExport(ports(OK), ["packages/a"], { out: ".atlas/r.json" })
    expect(r.exitCode).toBe(1)
    expect(r.stdout).toContain("may not be inside .atlas")
    expect(calls).toEqual([])
  })

  it("case 4: refuses when runtime is not composed", () => {
    const r = runOwnExport(ports(undefined), ["packages/a"], { out: "r.json" })
    expect(r.exitCode).toBe(1)
    expect(r.stdout).toContain("atlas runtime is not composed yet")
  })

  it("case 5: propagates a governed refusal without writing", () => {
    const r = runOwnExport(
      ports({ ok: false, reason: "Own snapshot export requires fresh reviewed packs; not FRESH: packages/a a:inv (STALE)" }),
      ["packages/a"],
      { out: "r.json" },
    )
    expect(r.exitCode).toBe(2)
    expect(r.stdout).toContain("status: rejected")
    expect(r.stdout).toContain("not FRESH: packages/a a:inv (STALE)")
    expect(existsSync(join(tmp, "r.json"))).toBe(false)
  })

  it("case 6: writes the reviewed snapshot", () => {
    const r = runOwnExport(ports(OK), ["packages/a"], { out: "r.json" })
    expect(r.exitCode).toBe(0)
    expect(readFileSync(join(tmp, "r.json"), "utf8")).toBe(`${JSON.stringify(SNAP, null, 2)}\n`)
    expect(r.stdout).toContain("rebuilt packages/a")
    expect(r.stdout).toContain("carried packages/b — unchanged from the committed OWN-SNAPSHOT.json")
    expect(calls).toEqual([["packages/a"]])
  })

  it("case 7: ownExportPorts wiring", () => {
    expect(ownExportPorts({} as never).exportUnits).toBeUndefined()
    expect(typeof ownExportPorts({ own: (() => ({})) as never } as never).exportUnits).toBe("function")
    expect(ownExportPorts({} as never).repoPath).toBe(process.cwd())
  })

  it("case 8: OPS_COMMANDS registration", () => {
    expect(typeof OPS_COMMANDS["own-export"]).toBe("function")
  })
})

it("does not replace a previously reviewed export or silently ignore --project", () => {
  const out = "candidate.json"
  writeFileSync(join(tmp, out), "previous")
  const target: OwnExportPorts = {
    repoPath: tmp,
    exportUnits: (_, project) => {
      expect(project).toBe("fixture")
      return OK
    },
  }
  expect(runOwnExport(target, ["apps/cli"], { out, project: "fixture" }).exitCode).toBe(2)
  expect(readFileSync(join(tmp, out), "utf8")).toBe("previous")
  expect(runOwnExport(target, ["apps/cli"], { out, project: "true" }).exitCode).toBe(1)
})

it("routes --prepare-review without invoking final export and requires a project", async () => {
  const outer = mkdtempSync(join(tmpdir(), "atlas-own-external-"))
  const out = join(outer, "review-preparation.json")
  let calls = 0
  const parsed = parse(["own-export", "apps/cli", "--prepare-review", "--project", "fixture", "--out", out])
  if (!parsed.ok) throw new Error("expected valid invocation")
  const ports: OwnExportPorts = {
    repoPath: tmp,
    exportUnits: () => { throw new Error("final export must not run") },
    prepareUnits: (units, project) => {
      calls++
      expect(units).toEqual(["apps/cli"])
      expect(project).toBe("fixture")
      return { ok: true, preparation: {
        kind: "atlas-own-review-preparation", version: 1, publication: "HOLD",
        sourceRevision: "a".repeat(40), projectId: project, catalogVersion: "catalog",
        minimumReciprocalReviewUnits: ["apps/cli"], units: [],
      } }
    },
  }
  try {
    expect(runOwnExport(ports, ["apps/cli"], { out, "prepare-review": "true" }).exitCode).toBe(1)
    mkdirSync(join(tmp, "docs", "atlas-ownership"), { recursive: true })
    mkdirSync(join(outer, ".atlas"))
    symlinkSync(tmp, join(outer, "repo-alias"), "junction")
    const outputs = [
      "OWN-SNAPSHOT.json", "docs/atlas-ownership/relations.json",
      join(outer, "repo-alias", "OWN-SNAPSHOT.json"), join(outer, ".atlas", "preview.json"),
    ]
    let started = 0
    const boot = async () => {
      started++
      return ports
    }
    for (const target of outputs) {
      const argv = ["own-export", "apps/cli", "--prepare-review", "--project", "fixture", "--out", target]
      expect((await runOwnPreparationInvocation(argv, tmp, boot))?.exitCode).toBe(1)
    }
    expect((await runOwnPreparationInvocation(["own-export", "---prepare-review=false"], tmp, boot))?.exitCode).toBe(1)
    expect((await runOwnPreparationInvocation(["own-export", "apps/cli", "----prepare-review=false",
      "--project", "fixture", "--out", out], tmp, boot))?.exitCode).toBe(1)
    expect(started).toBe(0)
    expect(calls).toBe(0)
    const fault = await runOwnPreparationInvocation(["own-export", "apps/cli", "---prepare-review=true",
      "--project", "fixture", "--out", out], tmp, async () => {
      throw new Error("sensitive runtime detail")
    })
    expect(fault?.exitCode).toBe(2)
    expect(fault?.stdout).not.toContain("sensitive runtime detail")
    expect(existsSync(out)).toBe(false)
    expect((await runOwnPreparationInvocation(["own-export", "apps/cli", "---prepare-review=true", "--project", "fixture", "--out", out], tmp, boot))?.exitCode).toBe(0)
    expect(started).toBe(1)
    expect(JSON.parse(readFileSync(out, "utf8"))).toMatchObject({ publication: "HOLD" })
    expect(existsSync(join(tmp, "OWN-SNAPSHOT.json"))).toBe(false)
    expect(calls).toBe(1)
  } finally {
    rmSync(outer, { recursive: true, force: true })
  }
})
