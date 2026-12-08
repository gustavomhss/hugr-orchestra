import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, test } from "bun:test"
import { HARD_LIMIT_LOC, TARGET_LOC, countLoc, formatGodfileReport, runGodfileGate } from "@orchestra/script/godfile"

const repos: string[] = []

function git(cwd: string, ...args: string[]) {
  return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" })
}

function lines(count: number) {
  return Array.from({ length: count }, (_, index) => `const line${index} = ${index}`).join("\n")
}

function repo() {
  const cwd = mkdtempSync(join(tmpdir(), "godfile-"))
  repos.push(cwd)
  git(cwd, "init", "--initial-branch=main", "--quiet")
  git(cwd, "config", "user.email", "test@example.com")
  git(cwd, "config", "user.name", "Godfile Test")
  mkdirSync(join(cwd, "modules/atlas"), { recursive: true })
  writeFileSync(join(cwd, "legacy.ts"), lines(HARD_LIMIT_LOC + 1))
  writeFileSync(join(cwd, "near.ts"), lines(TARGET_LOC + 1))
  writeFileSync(join(cwd, "modules/atlas/vendor.ts"), lines(HARD_LIMIT_LOC + 1))
  git(cwd, "add", ".")
  git(cwd, "commit", "-m", "baseline")
  return cwd
}

afterEach(() => {
  while (repos.length > 0) rmSync(repos.pop()!, { recursive: true, force: true })
})

describe("godfile", () => {
  test("relocated host boundary stays governed while Atlas keeps its own LOC gate", () => {
    const cwd = mkdtempSync(join(tmpdir(), "godfile-boundary-"))
    repos.push(cwd)
    git(cwd, "init", "-q")
    mkdirSync(join(cwd, "modules/atlas/packages/kernel/src"), { recursive: true })
    writeFileSync(join(cwd, "modules/atlas/packages/kernel/src/large.ts"), lines(HARD_LIMIT_LOC + 1))
    git(cwd, "add", "--", "modules/atlas/packages/kernel/src/large.ts")
    git(cwd, "-c", "user.email=fixture@example.invalid", "-c", "user.name=Fixture", "commit", "-qm", "Atlas baseline")
    mkdirSync(join(cwd, "modules/atlas/boundary/src"), { recursive: true })
    writeFileSync(join(cwd, "modules/atlas/boundary/src/large.ts"), lines(HARD_LIMIT_LOC + 1))
    const report = runGodfileGate({ cwd, baseRef: "HEAD" })
    expect(report.errors).toEqual([expect.stringContaining("modules/atlas/boundary/src/large.ts")])
    expect(report.warnings.some((finding) => finding.file.includes("packages/kernel"))).toBeFalse()
  })

  test("counts physical non-blank lines", () => {
    expect(countLoc("one\n\n two\r\n  \nthree")).toBe(3)
  })

  test("flags target files, tolerates unchanged legacy, excludes vendored Atlas", () => {
    const report = runGodfileGate({ cwd: repo(), baseRef: "HEAD" })
    expect(report.errors).toEqual([])
    expect(report.warnings).toEqual(
      expect.arrayContaining([
        { file: "near.ts", lines: TARGET_LOC + 1, kind: "target" },
        { file: "legacy.ts", lines: HARD_LIMIT_LOC + 1, baseLines: HARD_LIMIT_LOC + 1, kind: "legacy" },
      ]),
    )
    expect(report.warnings.some((finding) => finding.file.startsWith("modules/atlas/"))).toBeFalse()
  })

  test("reads inventory beyond one MiB and checks the tracked tail and untracked source", () => {
    const cwd = repo()
    const count = 8192
    mkdirSync(join(cwd, "inventory"))
    for (let index = 0; index < count; index++) {
      writeFileSync(join(cwd, "inventory", `${String(index).padStart(4, "0")}-${"x".repeat(128)}.txt`), "")
    }
    writeFileSync(join(cwd, "zz-tail.ts"), lines(HARD_LIMIT_LOC + 1))
    git(cwd, "add", "--", "inventory", "zz-tail.ts")
    writeFileSync(join(cwd, "untracked.ts"), lines(HARD_LIMIT_LOC + 1))

    const listing = Bun.spawnSync(["git", "-C", cwd, "ls-files", "-co", "--exclude-standard", "-z"], {
      stdout: "pipe", stderr: "pipe",
    })
    expect(listing.exitCode).toBe(0)
    const output = Buffer.from(listing.stdout)
    expect(output.byteLength).toBeGreaterThan(1024 * 1024)
    expect(output.lastIndexOf("zz-tail.ts\0")).toBeGreaterThan(1024 * 1024)
    const members = output.toString("utf8").split("\0").filter(Boolean)
    expect(members).toHaveLength(count + 5)
    expect(members.at(-1)).toBe("zz-tail.ts")

    const report = runGodfileGate({ cwd, baseRef: "HEAD" })
    expect(report.checked).toBe(4)
    expect(report.errors).toHaveLength(2)
    for (const file of ["zz-tail.ts", "untracked.ts"]) {
      expect(report.errors).toContain(`${file}: ${HARD_LIMIT_LOC + 1} LOC exceeds ${HARD_LIMIT_LOC} (new file). Split file or reduce it.`)
    }
  }, 30_000)

  test("fails when a legacy hard-limit file grows", () => {
    const cwd = repo()
    writeFileSync(join(cwd, "legacy.ts"), lines(HARD_LIMIT_LOC + 2))
    expect(runGodfileGate({ cwd, baseRef: "HEAD" }).errors).toEqual(
      expect.arrayContaining([expect.stringContaining("legacy.ts")]),
    )
  })

  test("a moved legacy file keeps its base line count, and still fails when it grows", () => {
    const cwd = repo()
    mkdirSync(join(cwd, "moved"))
    git(cwd, "mv", "legacy.ts", "moved/legacy.ts")
    expect(runGodfileGate({ cwd, baseRef: "HEAD" }).warnings).toContainEqual({
      file: "moved/legacy.ts",
      lines: HARD_LIMIT_LOC + 1,
      baseLines: HARD_LIMIT_LOC + 1,
      kind: "legacy",
    })
    writeFileSync(join(cwd, "moved/legacy.ts"), lines(HARD_LIMIT_LOC + 2))
    expect(runGodfileGate({ cwd, baseRef: "HEAD" }).errors).toEqual([
      expect.stringContaining(
        `moved/legacy.ts: ${HARD_LIMIT_LOC + 2} LOC exceeds ${HARD_LIMIT_LOC} (base ${HARD_LIMIT_LOC + 1} LOC)`,
      ),
    ])
  })

  test("fails a new hard-limit file", () => {
    const cwd = repo()
    writeFileSync(join(cwd, "new.ts"), lines(HARD_LIMIT_LOC + 1))
    expect(runGodfileGate({ cwd, baseRef: "HEAD" }).errors).toEqual(
      expect.arrayContaining([expect.stringContaining("new.ts")]),
    )
  })

  test.each(["modules/atlas/vendor.ts", "vendor.txt"])(
    "a rename from %s into governed source has no legacy baseline",
    (original) => {
      const cwd = repo()
      if (original === "vendor.txt") {
        writeFileSync(join(cwd, original), lines(HARD_LIMIT_LOC + 1))
        git(cwd, "add", original)
        git(cwd, "commit", "-m", "non-source baseline")
      }
      mkdirSync(join(cwd, "src"))
      git(cwd, "mv", original, "src/vendor.ts")
      const report = runGodfileGate({ cwd, baseRef: "HEAD" })
      expect(report.errors).toEqual([
        `src/vendor.ts: ${HARD_LIMIT_LOC + 1} LOC exceeds ${HARD_LIMIT_LOC} (new file). Split file or reduce it.`,
      ])
      expect(report.warnings.some((finding) => finding.file === "src/vendor.ts")).toBeFalse()
    },
  )

  test.each([HARD_LIMIT_LOC + 1, HARD_LIMIT_LOC + 2, HARD_LIMIT_LOC + 3, HARD_LIMIT_LOC + 4])(
    "a moved legacy file retains its old waiver identity at %i LOC",
    (count) => {
      const cwd = repo()
      writeFileSync(
        join(cwd, "godfile-waivers.json"),
        JSON.stringify({
          waivers: {
            "legacy.ts": {
              maximumLines: HARD_LIMIT_LOC + 3,
              reason: "Human-authorized legacy exception",
              authorizedBy: "stakeholder",
              authorizedAt: "2026-09-08",
            },
          },
        }),
      )
      mkdirSync(join(cwd, "moved"))
      git(cwd, "mv", "legacy.ts", "moved/legacy.ts")
      writeFileSync(join(cwd, "moved/legacy.ts"), lines(count))
      const report = runGodfileGate({ cwd, baseRef: "HEAD" })
      if (count > HARD_LIMIT_LOC + 3) {
        expect(report.errors).toEqual([
          `moved/legacy.ts: ${count} LOC exceeds approved waiver maximum ${HARD_LIMIT_LOC + 3}.`,
        ])
        return
      }
      expect(report.errors).toEqual([])
      expect(report.warnings).toContainEqual({
        file: "moved/legacy.ts",
        lines: count,
        baseLines: HARD_LIMIT_LOC + 1,
        kind: count === HARD_LIMIT_LOC + 1 ? "legacy" : "waiver",
        ...(count === HARD_LIMIT_LOC + 1 ? {} : { reason: "Human-authorized legacy exception" }),
      })
      writeFileSync(join(cwd, "moved/legacy.ts"), lines(HARD_LIMIT_LOC))
      expect(runGodfileGate({ cwd, baseRef: "HEAD" }).errors).toEqual([
        "godfile-waivers.json: stale waiver for legacy.ts; reduce/remove it or restore the named legacy file.",
      ])
    },
  )

  test.each([false, true])("destination waiver takes precedence; duplicate old waiver=%s", (duplicate) => {
    const cwd = repo()
    const waiver = {
      maximumLines: HARD_LIMIT_LOC + 2,
      reason: "Destination authorization",
      authorizedBy: "stakeholder",
      authorizedAt: "2026-09-08",
    }
    writeFileSync(
      join(cwd, "godfile-waivers.json"),
      JSON.stringify({
        waivers: {
          "moved/legacy.ts": waiver,
          ...(duplicate ? { "legacy.ts": { ...waiver, maximumLines: HARD_LIMIT_LOC + 3 } } : {}),
        },
      }),
    )
    mkdirSync(join(cwd, "moved"))
    git(cwd, "mv", "legacy.ts", "moved/legacy.ts")
    writeFileSync(join(cwd, "moved/legacy.ts"), lines(HARD_LIMIT_LOC + 3))
    expect(runGodfileGate({ cwd, baseRef: "HEAD" }).errors).toEqual([
      `moved/legacy.ts: ${HARD_LIMIT_LOC + 3} LOC exceeds approved waiver maximum ${HARD_LIMIT_LOC + 2}.`,
      ...(duplicate
        ? ["godfile-waivers.json: stale waiver for legacy.ts; reduce/remove it or restore the named legacy file."]
        : []),
    ])
  })

  test("a waiver cannot supply a missing new-file baseline", () => {
    const cwd = repo()
    writeFileSync(join(cwd, "new.ts"), lines(HARD_LIMIT_LOC + 1))
    writeFileSync(
      join(cwd, "godfile-waivers.json"),
      JSON.stringify({
        waivers: {
          "new.ts": {
            maximumLines: HARD_LIMIT_LOC + 2,
            reason: "Cannot authorize a new file",
            authorizedBy: "stakeholder",
            authorizedAt: "2026-09-08",
          },
        },
      }),
    )
    expect(runGodfileGate({ cwd, baseRef: "HEAD" }).errors).toEqual([
      `new.ts: ${HARD_LIMIT_LOC + 1} LOC exceeds ${HARD_LIMIT_LOC} (new file). Split file or reduce it.`,
      "godfile-waivers.json: stale waiver for new.ts; reduce/remove it or restore the named legacy file.",
    ])
  })

  test("permits only named pre-existing files through an explicit fixed maximum", () => {
    const cwd = repo()
    writeFileSync(
      join(cwd, "godfile-waivers.json"),
      JSON.stringify({
        waivers: {
          "legacy.ts": {
            maximumLines: HARD_LIMIT_LOC + 2,
            reason: "Human-authorized legacy exception",
            authorizedBy: "stakeholder",
            authorizedAt: "2026-09-08",
          },
        },
      }),
    )
    writeFileSync(join(cwd, "legacy.ts"), lines(HARD_LIMIT_LOC + 2))

    expect(runGodfileGate({ cwd, baseRef: "HEAD" }).errors).toEqual([])
    expect(runGodfileGate({ cwd, baseRef: "HEAD" }).warnings).toEqual(
      expect.arrayContaining([
        {
          file: "legacy.ts",
          lines: HARD_LIMIT_LOC + 2,
          baseLines: HARD_LIMIT_LOC + 1,
          kind: "waiver",
          reason: "Human-authorized legacy exception",
        },
      ]),
    )

    writeFileSync(join(cwd, "legacy.ts"), lines(HARD_LIMIT_LOC + 3))
    expect(runGodfileGate({ cwd, baseRef: "HEAD" }).errors).toEqual(
      expect.arrayContaining([expect.stringContaining("approved waiver maximum")]),
    )
  })

  test("marks a valid waiver used when unchanged legacy handling accepts the file", () => {
    const cwd = repo()
    writeFileSync(
      join(cwd, "godfile-waivers.json"),
      JSON.stringify({
        waivers: {
          "legacy.ts": {
            maximumLines: HARD_LIMIT_LOC + 1,
            reason: "Human-authorized legacy exception",
            authorizedBy: "stakeholder",
            authorizedAt: "2026-09-08",
          },
        },
      }),
    )

    const report = runGodfileGate({ cwd, baseRef: "HEAD" })
    expect(report.errors).toEqual([])
    expect(report.warnings).toContainEqual({
      file: "legacy.ts",
      lines: HARD_LIMIT_LOC + 1,
      baseLines: HARD_LIMIT_LOC + 1,
      kind: "legacy",
    })
  })

  test("fails a stale or malformed waiver ledger", () => {
    const cwd = repo()
    writeFileSync(join(cwd, "godfile-waivers.json"), JSON.stringify({ waivers: {} }))
    expect(runGodfileGate({ cwd, baseRef: "HEAD" }).errors).toEqual(
      expect.arrayContaining([expect.stringContaining("expected non-empty waivers object")]),
    )

    writeFileSync(
      join(cwd, "godfile-waivers.json"),
      JSON.stringify({
        waivers: {
          "near.ts": {
            maximumLines: HARD_LIMIT_LOC + 1,
            reason: "No longer needed",
            authorizedBy: "stakeholder",
            authorizedAt: "2026-09-08",
          },
        },
      }),
    )
    expect(runGodfileGate({ cwd, baseRef: "HEAD" }).errors).toEqual(
      expect.arrayContaining([expect.stringContaining("stale waiver for near.ts")]),
    )
  })

  test("a target reduction is not growth on a topic branch that never touched the file", () => {
    const cwd = repo()
    writeFileSync(join(cwd, "legacy.ts"), lines(HARD_LIMIT_LOC + 4))
    git(cwd, "add", "legacy.ts")
    git(cwd, "commit", "-m", "legacy grows before the split")
    const split = git(cwd, "rev-parse", "HEAD").trim()
    writeFileSync(join(cwd, "legacy.ts"), lines(HARD_LIMIT_LOC + 2))
    git(cwd, "add", "legacy.ts")
    git(cwd, "commit", "-m", "target reduces the legacy file")
    git(cwd, "checkout", "-q", "-b", "topic", split)

    const report = runGodfileGate({ cwd, baseRef: "main" })
    expect(report.errors).toEqual([])
    expect(report.warnings).toContainEqual({
      file: "legacy.ts",
      lines: HARD_LIMIT_LOC + 4,
      baseLines: HARD_LIMIT_LOC + 4,
      kind: "legacy",
    })
  })

  test("an unrelated base fails closed instead of borrowing its tip as the baseline", () => {
    const cwd = repo()
    const orphan = mkdtempSync(join(tmpdir(), "godfile-orphan-"))
    repos.push(orphan)
    git(orphan, "init", "--initial-branch=orphan", "--quiet")
    git(orphan, "config", "user.email", "test@example.com")
    git(orphan, "config", "user.name", "Godfile Test")
    writeFileSync(join(orphan, "legacy.ts"), lines(HARD_LIMIT_LOC))
    git(orphan, "add", ".")
    git(orphan, "commit", "-m", "unrelated tip")
    git(cwd, "fetch", "-q", orphan, "HEAD:refs/remotes/orphan/tip")

    const report = runGodfileGate({ cwd, baseRef: "orphan/tip" })
    expect(report.errors).toEqual([expect.stringContaining("Cannot resolve merge-base")])
    expect(report.errors.some((error) => error.includes("exceeds"))).toBeFalse()
  })

  test("fails closed for a missing base and an empty source tree", () => {
    const cwd = repo()
    expect(runGodfileGate({ cwd, baseRef: "missing" }).errors[0]).toContain("Cannot resolve merge-base")

    const empty = mkdtempSync(join(tmpdir(), "godfile-empty-"))
    repos.push(empty)
    git(empty, "init", "--initial-branch=main", "--quiet")
    git(empty, "config", "user.email", "test@example.com")
    git(empty, "config", "user.name", "Godfile Test")
    writeFileSync(join(empty, "README.md"), "empty")
    git(empty, "add", ".")
    git(empty, "commit", "-m", "baseline")
    expect(runGodfileGate({ cwd: empty, baseRef: "HEAD" }).errors).toEqual(
      expect.arrayContaining([expect.stringContaining("zero source files")]),
    )
  })

  test("reports every warning and error with its file", () => {
    const output = formatGodfileReport({
      checked: 1,
      warnings: [{ file: "near.ts", lines: TARGET_LOC + 1, kind: "target" }],
      errors: ["new.ts: 751 LOC exceeds 750"],
    })
    expect(output).toContain("near.ts")
    expect(output).toContain("new.ts")
  })
})
