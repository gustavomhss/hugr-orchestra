import { ReadEvaluationConfig } from "./read-evaluation-config"
import { ReadEvaluationSurface } from "./read-evaluation-surface"
import { ReadEvaluationDriver } from "./read-evaluation-driver"

export function report(episodes: readonly ReadEvaluationDriver.Episode[]) {
  const rows = episodes.map(ReadEvaluationDriver.summary)
  const cells = ReadEvaluationConfig.profiles.flatMap((model) =>
    Array.from({ length: 10 }, (_, index) => "R" + String(index + 1).padStart(2, "0")).flatMap((scenario) =>
      ReadEvaluationSurface.variants.map((variant) => {
        const selected = rows.filter((row) => row.model === model.id && row.scenario === scenario && row.variant === variant)
        return {
          model: model.id, scenario, variant, attempted: selected.length,
          success: selected.filter((row) => row.success).length,
          failures: selected.filter((row) => !row.success).map((row) => ({ id: row.id, status: row.status,
            answerCorrect: row.answerCorrect, evidenceCorrect: row.evidenceCorrect })),
          calls: selected.map((row) => row.calls), inputTokens: selected.map((row) => row.inputTokens),
          outputTokens: selected.map((row) => row.outputTokens), costUSD: sum(selected.map((row) => row.costUSD)),
          taskMs: selected.map((row) => row.taskMs),
        }
      })))
  const pairs = ReadEvaluationConfig.profiles.flatMap((model) =>
    ["C0", "C1"].map((control) => {
      const matching = rows.filter((row) => row.model === model.id && row.variant === "C2").flatMap((candidate) => {
        const baseline = rows.find((row) => row.model === model.id && row.variant === control &&
          row.scenario === candidate.scenario && row.repetition === candidate.repetition)
        return baseline ? [{ baseline, candidate }] : []
      })
      const successful = matching.filter((pair) => pair.baseline.success && pair.candidate.success)
      const structural = successful.filter((pair) => ["R02","R04","R05","R06","R07","R08"].includes(pair.candidate.scenario))
      const metered = successful.filter((pair) => pair.baseline.usageComplete && pair.candidate.usageComplete)
      return {
        model: model.id, control, matched: matching.length, pairedSuccesses: successful.length,
        candidateOnlySuccesses: matching.filter((pair) => !pair.baseline.success && pair.candidate.success).length,
        controlOnlySuccesses: matching.filter((pair) => pair.baseline.success && !pair.candidate.success).length,
        structuralPairedSuccesses: structural.length,
        structuralCallsSaved: structural.filter((pair) => pair.candidate.calls < pair.baseline.calls).length,
        medianCallDifference: median(successful.map((pair) => pair.candidate.calls - pair.baseline.calls)),
        medianInputTokenRatio: median(metered.map((pair) => pair.candidate.inputTokens! / Math.max(1, pair.baseline.inputTokens!))),
        medianTotalTokenRatio: median(metered.map((pair) =>
          (pair.candidate.inputTokens! + pair.candidate.outputTokens!) /
          Math.max(1, pair.baseline.inputTokens! + pair.baseline.outputTokens!))),
        pairedCostUSD: {
          control: sum(successful.map((pair) => pair.baseline.costUSD)),
          candidate: sum(successful.map((pair) => pair.candidate.costUSD)),
        },
      }
    }))
  const latency = ReadEvaluationConfig.profiles.flatMap((model) => ReadEvaluationSurface.variants.flatMap((variant) =>
    ["cold", "warm"].map((condition) => {
      const selected = rows.filter((row) => row.model === model.id && row.variant === variant && row.condition === condition)
      return { model: model.id, variant, condition, count: selected.length,
        medianTaskMs: median(selected.map((row) => row.taskMs)),
        medianToolMs: median(selected.map((row) => row.toolMs)),
        medianParserMs: median(selected.map((row) => row.parserMs)),
        medianOtherToolMs: median(selected.map((row) => row.otherToolMs)),
      }
    })))
  const basicRegressions = ReadEvaluationConfig.profiles.flatMap((model) => ["C0", "C1"].flatMap((control) => {
    const baseline = cells.find((cell) => cell.model === model.id && cell.scenario === "R01" && cell.variant === control)!
    const candidate = cells.find((cell) => cell.model === model.id && cell.scenario === "R01" && cell.variant === "C2")!
    return baseline.success === 3 && candidate.attempted === 3 && candidate.success <= 1
      ? [{ model: model.id, control, baseline: baseline.success, candidate: candidate.success }] : []
  }))
  return {
    expectedEpisodes: 180, recordedEpisodes: rows.length, complete: rows.length === 180 && rows.every((row) => row.status !== "running") && cells.every((cell) => cell.attempted === 3),
    successful: rows.filter((row) => row.success).length,
    costUSD: sum(rows.map((row) => row.costUSD)),
    failuresCostUSD: sum(rows.filter((row) => !row.success).map((row) => row.costUSD)),
    fullyMeteredEpisodes: rows.filter((row) => row.usageComplete).length,
    rows, cells, pairs, latency, basicRegressions,
    receiptViolations: episodes.flatMap((episode) => episode.violations.map((violation) => ({ episode: episode.id, ...violation }))),
    detectedPermissionLeaks: episodes.filter((episode) => episode.calls.some((call) => call.denied && call.result.type !== "error")).map((episode) => episode.id),
    notes: [
      "C0 is a generous experimental path-alias control over the corrected engine, not the historical product.",
      "C1 lacks direct outline/change/selection entry points and is an experimental subset, not a complete production contract.",
      "Paired efficiency comparisons include only both-successful episodes; all failures and their costs remain listed separately.",
      "otherToolMs includes source I/O, validation, retention and settlement after subtracting measured parser time; it is not pure I/O latency.",
      "Cold means a fresh process without parser prewarm. Warm repetitions prewarm the same unrelated TypeScript function for every variant.",
      "processElapsedMs includes process/module startup for the fresh-process live runner; totalMs starts at fixture construction and taskMs after prewarm.",
      "Provider cache placement is none; automatic provider prefix caches may still apply and reported cached input is retained separately.",
      "The fixture forces no active LSP snapshot and uses the actual tree-sitter fallback; external language-server startup is outside this measurement.",
      "This finite pilot is descriptive and does not establish statistical significance.",
    ],
  }
}

export function median(values: readonly number[]) {
  if (!values.length) return null
  const sorted = values.toSorted((a,b) => a-b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}
function sum(values: readonly number[]) { return values.reduce((total, value) => total + value, 0) }

export * as ReadEvaluationReport from "./read-evaluation-report"
