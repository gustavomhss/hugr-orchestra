import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import type { FullConfig, FullResult, Reporter, Suite, TestCase } from "@playwright/test/reporter"
import { baseline, stability, type Baseline } from "@orchestra/script/test-stability"

// A test that fails and then passes on a retry ends the run green, so nobody sees it. This reporter lists those
// tests in the log and retains a structured receipt. New flakes and critical flakes fail CI; an owned, expiring
// baseline may admit a known non-critical flake as unstable, which is never cached or accepted for release.
// A reporter owns the run output, so it writes to stdout directly.
const print = (line: string) => process.stdout.write(`${line}\n`)

export default class FlakyReporter implements Reporter {
  private root: Suite | undefined

  printsToStdio() {
    return false
  }

  onBegin(_config: FullConfig, suite: Suite) {
    this.root = suite
  }

  async onEnd(result: FullResult) {
    const cases = this.root?.allTests() ?? []
    let known: ReadonlyArray<Baseline> = []
    let baselineError: string | undefined
    try {
      known = baseline(JSON.parse(readFileSync(process.env.PLAYWRIGHT_STABILITY_BASELINE ?? new URL("../flaky-baseline.json", import.meta.url), "utf8")), Date.now())
    } catch (error) {
      baselineError = error instanceof Error ? error.message : String(error)
      print(`E2E stability baseline refused: ${baselineError}`)
    }
    const report = {
      ...stability(cases.map((test) => ({
        id: test.id, file: test.location.file.replace(/^.*[\\/]e2e[\\/]/, "e2e/"),
        title: test.titlePath().slice(3).join(" > "), critical: test.tags.includes("@critical"),
        outcome: test.outcome(), attempts: attempts(test),
      })), baselineError ? "failed" : result.status, known),
      baselineError,
      sourceSha: process.env.GITHUB_SHA ?? "", runId: Number(process.env.GITHUB_RUN_ID ?? 0),
      runAttempt: Number(process.env.GITHUB_RUN_ATTEMPT ?? 0), shard: process.env.PLAYWRIGHT_STABILITY_SHARD ?? "local",
    }
    const file = process.env.PLAYWRIGHT_STABILITY_REPORT ?? "e2e/test-results/stability.json"
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify(report, null, 2) + "\n")
    const verdict = process.env.CI && !report.admitted ? { status: "failed" as const } : undefined
    const flaky = cases.filter((test) => test.outcome() === "flaky" || attempts(test) > 1)
    if (flaky.length === 0) return verdict
    const rows = flaky.map((test) => ({
      file: test.location.file.replace(/^.*[\\/]e2e[\\/]/, "e2e/"),
      line: test.location.line,
      title: test.titlePath().slice(3).join(" > "),
      outcome: test.outcome(),
      attempts: attempts(test),
    }))
    print(`\n${rows.length} test(s) ran with retries:`)
    rows.forEach((row) => print(`  ${row.file}:${row.line} ${row.title} (${row.outcome}; ${row.attempts} attempts)`))
    if (process.env.GITHUB_ACTIONS)
      rows.forEach((row) =>
        print(`::warning file=${row.file},line=${row.line},title=Retried Playwright test::${row.title} (${row.outcome}; ${row.attempts} attempts)`),
      )
    if (!process.env.GITHUB_STEP_SUMMARY) return verdict
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      [
        `### Retried Playwright tests (${rows.length})`,
        "",
        `Stability: ${report.result}. Only clean executions can populate the pass cache or qualify a release.`,
        "",
        "| Test | Location | Outcome | Attempts |",
        "| --- | --- | --- | --- |",
        ...rows.map((row) => `| ${row.title.replaceAll("|", "\\|")} | \`${row.file}:${row.line}\` | ${row.outcome} | ${row.attempts} |`),
        "",
      ].join("\n"),
    )
    return verdict
  }
}

function attempts(test: TestCase) {
  // A retry that calls test.skip still follows an earlier failure. Counting only non-skipped results would hide it.
  return Math.max(test.results.filter((result) => result.status !== "skipped").length,
    ...test.results.map((result) => result.status === "skipped" && result.retry === 0 ? 0 : result.retry + 1))
}
