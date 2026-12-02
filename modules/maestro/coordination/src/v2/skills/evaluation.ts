export * as SkillEvaluation from "./evaluation"

import { createHash } from "node:crypto"
import { DateTime } from "effect"
import type { SessionDiagnostics } from "@orchestra/core/session/diagnostics"
import { SessionMessage } from "@orchestra/core/session"
import { TaskTool } from "@orchestra/core/tool/task"
import { SkillEvaluationSchema } from "./evaluation-schema"

export const digest = (text: string) => createHash("sha256").update(text).digest("hex")
type Messages = ReadonlyArray<SessionMessage.Message>
export type Observation = ReturnType<typeof observe>
export type Measured = { evidence: Observation; diagnostics: SessionDiagnostics.Summary }

/** Keeps hashes and deterministic assertion verdicts, never prompt/response/tool bytes. */
export function observe(messages: Messages, skill: string, assertions: readonly SkillEvaluationSchema.Assertion[]) {
  const issues: string[] = []
  const prompts = messages.filter((message) => message.type === "user")
  const prompt = prompts[0]
  if (prompts.length !== 1) issues.push("requires-one-fresh-prompt")
  if (prompt?.files?.length || prompt?.agents?.length) issues.push("attachments-not-qualified")
  if (prompt?.promptContext?.reminders.length) issues.push("host-reminders-not-qualified")
  if (messages.some((message) => message.type !== "user" && message.type !== "assistant"))
    issues.push("extra-context-or-compacted-history")
  const assistants = messages.filter((message) => message.type === "assistant")
  if (assistants.some((message) => !message.time.completed || message.error)) issues.push("unfinished-or-failed-turn")
  const models = [...new Set(assistants.map((message) => JSON.stringify(message.model)))].sort()
  const agents = [...new Set(assistants.map((message) => message.agent))].sort()
  if (models.length !== 1 || agents.length !== 1) issues.push("mixed-or-missing-executor")
  const reply = prompt && TaskTool.completedReply(messages, prompt.id)
  if (!reply) issues.push("no-completed-final-response")
  if (reply && reply.finish !== "stop") issues.push("final-response-truncated-or-nonterminal")
  const text =
    reply?.content
      .filter((part) => part.type === "text")
      .map((part) => part.text)
      .join("\n") ?? ""
  const loaded: { name: string; sha256: string }[] = []
  let attempts = 0
  for (const message of assistants)
    for (const part of message.content) {
      if (part.type !== "tool") continue
      if (part.name === TaskTool.name) issues.push("delegated-execution-not-qualified")
      if (part.state.status === "pending" || part.state.status === "running") issues.push("unfinished-tool")
      if (part.name !== "skill") continue
      if (part.state.status === "pending") continue
      const name = part.state.input.name
      if (name === skill) attempts++
      if (part.state.status !== "completed") continue
      if (typeof name !== "string" || part.provider?.executed || part.time.pruned || part.state.outputPaths?.length) {
        issues.push("unverified-skill-load")
        continue
      }
      const content = part.state.content
        .filter((item) => item.type === "text")
        .map((item) => item.text)
        .join("\n")
      if (!content.startsWith(`<skill_content name="${name}">`) || !content.endsWith("</skill_content>")) {
        issues.push("skill-content-not-retained")
        continue
      }
      loaded.push({ name, sha256: digest(content) })
    }
  const start = prompt && DateTime.toEpochMillis(prompt.time.created)
  const end = reply?.time.completed && DateTime.toEpochMillis(reply.time.completed)
  return {
    issues: [...new Set(issues)],
    promptSHA256: prompt ? digest(prompt.text) : null,
    responseSHA256: reply ? digest(text) : null,
    model: models.length === 1 ? models[0] : null,
    agent: agents.length === 1 ? agents[0] : null,
    loaded,
    attemptedTargetLoads: attempts,
    wallTimeMs: start !== undefined && end !== undefined && end >= start ? end - start : null,
    assertions: assertions.map((assertion) => ({ id: assertion.id, passed: !!reply && check(text, assertion) })),
    messageIDs: messages.map((message) => message.id),
  }
}

export function check(text: string, assertion: SkillEvaluationSchema.Assertion) {
  if (assertion.kind === "contains") return text.includes(assertion.value)
  if (assertion.kind === "excludes") return !text.includes(assertion.value)
  if (assertion.kind === "equals") return text === assertion.value
  if (assertion.kind !== "json-equals") return false
  try {
    let value = SkillEvaluationSchema.parseJSON(text)
    for (const segment of assertion.path) {
      if (value === null || typeof value !== "object" || !Object.hasOwn(value, segment)) return false
      value = (value as Record<string, unknown>)[segment]
    }
    return canonical(value) === canonical(SkillEvaluationSchema.parseJSON(assertion.expectedJSON))
  } catch {
    return false
  }
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`
  if (value && typeof value === "object")
    return `{${Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
      .join(",")}}`
  return JSON.stringify(value)
}

export function metrics(run: Measured) {
  const summary = run.diagnostics
  const accounting = summary.accounting
  return {
    assertionRate: run.evidence.assertions.filter((item) => item.passed).length / run.evidence.assertions.length,
    inputTokens: accounting.unknownUsageTurns ? null : accounting.tokens.input,
    outputTokens: accounting.unknownUsageTurns ? null : accounting.tokens.output,
    reasoningTokens: accounting.unknownUsageTurns ? null : accounting.tokens.reasoning,
    cacheReadTokens: accounting.unknownUsageTurns ? null : accounting.tokens.cacheRead,
    cacheWriteTokens: accounting.unknownUsageTurns ? null : accounting.tokens.cacheWrite,
    costUSD: accounting.costUSD.unknownTurns ? null : accounting.costUSD.provider + accounting.costUSD.catalog,
    completedTurnDurationMs: summary.unknownDurationTurns ? null : summary.completedTurnDurationMs,
    wallTimeMs: run.evidence.wallTimeMs,
  }
}

export function pair(
  suite: SkillEvaluationSchema.Suite,
  item: SkillEvaluationSchema.Case,
  baseline: Measured,
  candidate: Measured,
) {
  const issues = [
    ...baseline.evidence.issues.map((issue) => `baseline:${issue}`),
    ...candidate.evidence.issues.map((issue) => `candidate:${issue}`),
  ]
  for (const [variant, run] of [
    ["baseline", baseline],
    ["candidate", candidate],
  ] as const) {
    if (run.evidence.promptSHA256 !== item.inputSHA256) issues.push(`${variant}:prompt-digest-mismatch`)
    const sha = variant === "baseline" ? suite.baselineSHA256 : suite.candidateSHA256
    const loads = run.evidence.loaded.filter((load) => load.name === suite.skill)
    if (loads.some((load) => load.sha256 !== sha)) issues.push(`${variant}:skill-version-mismatch`)
    const coverage = run.diagnostics.coverage
    if (coverage.turnsTruncated || coverage.toolsTruncated || coverage.legacyMessagesExcluded)
      issues.push(`${variant}:accounting-history-incomplete`)
    if (run.diagnostics.turns.incomplete) issues.push(`${variant}:incomplete-turns`)
  }
  if (baseline.evidence.model !== candidate.evidence.model || baseline.evidence.agent !== candidate.evidence.agent)
    issues.push("executor-mismatch")
  const other = (run: Measured) =>
    canonical(
      run.evidence.loaded
        .filter((load) => load.name !== suite.skill)
        .sort((a, b) => a.name.localeCompare(b.name) || a.sha256.localeCompare(b.sha256)),
    )
  if (other(baseline) !== other(candidate)) issues.push("other-skill-content-mismatch")
  const loaded = (run: Measured) => run.evidence.loaded.some((load) => load.name === suite.skill)
  const baseMetrics = metrics(baseline)
  const candidateMetrics = metrics(candidate)
  return {
    caseID: item.id,
    split: item.split,
    status: issues.length ? ("incomplete" as const) : ("measured" as const),
    issues: [...new Set(issues)],
    expectedTrigger: item.shouldTrigger,
    baseline: {
      sessionID: baseline.diagnostics.sessionID,
      evidence: baseline.evidence,
      metrics: baseMetrics,
      triggered: loaded(baseline),
      accounting: baseline.diagnostics.accounting,
    },
    candidate: {
      sessionID: candidate.diagnostics.sessionID,
      evidence: candidate.evidence,
      metrics: candidateMetrics,
      triggered: loaded(candidate),
      accounting: candidate.diagnostics.accounting,
    },
  }
}
export type Pair = ReturnType<typeof pair>

export function statistics(values: readonly (number | null)[]) {
  const known = values.filter((value): value is number => value !== null && Number.isFinite(value))
  const mean = known.length ? known.reduce((total, value) => total + value, 0) / known.length : null
  return {
    samples: known.length,
    unknown: values.length - known.length,
    mean,
    standardDeviation:
      known.length < 2 || mean === null
        ? null
        : Math.sqrt(known.reduce((total, value) => total + (value - mean) ** 2, 0) / (known.length - 1)),
  }
}

export function summarize(pairs: readonly Pair[]) {
  return (["training", "holdout"] as const).map((split) => {
    const selected = pairs.filter((pair) => pair.split === split)
    const valid = selected.filter((pair) => pair.status === "measured")
    const names = [
      "assertionRate",
      "inputTokens",
      "outputTokens",
      "reasoningTokens",
      "cacheReadTokens",
      "cacheWriteTokens",
      "costUSD",
      "completedTurnDurationMs",
      "wallTimeMs",
    ] as const
    const trigger = (variant: "baseline" | "candidate") => ({
      truePositive: valid.filter((pair) => pair.expectedTrigger && pair[variant].triggered).length,
      falseNegative: valid.filter((pair) => pair.expectedTrigger && !pair[variant].triggered).length,
      falsePositive: valid.filter((pair) => !pair.expectedTrigger && pair[variant].triggered).length,
      trueNegative: valid.filter((pair) => !pair.expectedTrigger && !pair[variant].triggered).length,
    })
    return {
      split,
      pairs: selected.length,
      measured: valid.length,
      incomplete: selected.length - valid.length,
      triggers: { baseline: trigger("baseline"), candidate: trigger("candidate") },
      metrics: Object.fromEntries(
        names.map((name) => [
          name,
          {
            baseline: statistics(valid.map((pair) => pair.baseline.metrics[name])),
            candidate: statistics(valid.map((pair) => pair.candidate.metrics[name])),
            pairedDelta: statistics(
              valid.map((pair) => {
                const before = pair.baseline.metrics[name],
                  after = pair.candidate.metrics[name]
                return before === null || after === null ? null : after - before
              }),
            ),
          },
        ]),
      ),
    }
  })
}
