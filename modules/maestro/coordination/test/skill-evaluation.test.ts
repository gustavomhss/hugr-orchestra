import { expect, test } from "bun:test"
import { Schema } from "effect"
import { SessionMessage, SessionSchema } from "@orchestra/core/session"
import { SessionDiagnostics } from "@orchestra/core/session/diagnostics"
import { SkillEvaluation } from "../src/v2/skills/evaluation"
import { SkillEvaluationSchema } from "../src/v2/skills/evaluation-schema"

const skill = "example-skill"
const body = `<skill_content name="${skill}">\nUse accessible labels.\n</skill_content>`
const prompt = "Build an accessible dialog."
const hash = SkillEvaluation.digest(body)
const decode = Schema.decodeUnknownSync(SessionMessage.Message)
const assertions: SkillEvaluationSchema.Assertion[] = [
  { id: "label", kind: "contains", value: "aria-label" },
  { id: "no-placeholder", kind: "excludes", value: "TODO" },
]
function messages(text = "aria-label=Close", loaded: string | undefined = body, failedLoad = false) {
  const common = {
    agent: "general",
    model: { id: "test", providerID: "fixture" },
    tokens: { input: 100, output: 20, reasoning: 0, cache: { read: 10, write: 0 } },
    cost: 0.01,
    usageKnown: true,
  }
  return [
    decode({ id: "msg_prompt", type: "user", text: prompt, time: { created: 1000 } }),
    ...(loaded === undefined
      ? []
      : [
          decode({
            ...common,
            id: "msg_load",
            type: "assistant",
            finish: "tool-calls",
            time: { created: 1100, completed: 1200 },
            content: [
              {
                type: "tool",
                id: "load",
                name: "skill",
                time: { created: 1110, completed: 1190 },
                state: failedLoad
                  ? {
                      status: "error",
                      input: { name: skill },
                      content: [],
                      structured: {},
                      error: { type: "unknown", message: "denied" },
                    }
                  : {
                      status: "completed",
                      input: { name: skill },
                      content: [{ type: "text", text: loaded }],
                      structured: { name: skill },
                    },
              },
            ],
          }),
        ]),
    decode({
      ...common,
      id: "msg_final",
      type: "assistant",
      finish: "stop",
      time: { created: 1300, completed: 1500 },
      content: [{ type: "text", id: "response", text }],
    }),
  ]
}
function summary(id: string, inputTokens = 100): SessionDiagnostics.Summary {
  return {
    sessionID: SessionSchema.ID.make(`ses_${id}`),
    parentID: SessionSchema.ID.make("ses_parent"),
    coverage: {
      source: "v2",
      turns: 2,
      tools: 1,
      turnLimit: 256,
      toolLimit: 512,
      turnsTruncated: false,
      toolsTruncated: false,
      legacyMessagesExcluded: false,
      modelGroupsOmitted: 0,
      toolGroupsOmitted: 0,
    },
    turns: { completed: 2, failed: 0, interrupted: 0, incomplete: 0 },
    accounting: {
      knownUsageTurns: 2,
      unknownUsageTurns: 0,
      tokens: { input: inputTokens, output: 20, reasoning: 0, cacheRead: 10, cacheWrite: 0 },
      costUSD: { provider: 0.01, catalog: 0, unknownTurns: 0 },
    },
    completedTurnDurationMs: 300,
    unknownDurationTurns: 0,
    observedWindowMs: 400,
    models: [],
    tools: [],
  }
}
const measured = (id: string, text?: string, load?: string, tokens = 100): SkillEvaluation.Measured => ({
  evidence: SkillEvaluation.observe(messages(text, load), skill, assertions),
  diagnostics: summary(id, tokens),
})
const without = (id = "baseline", text = "TODO"): SkillEvaluation.Measured => ({
  evidence: SkillEvaluation.observe(
    messages(text).filter((message) => message.id !== "msg_load"),
    skill,
    assertions,
  ),
  diagnostics: summary(id),
})
const item: SkillEvaluationSchema.Case = {
  id: "dialog",
  split: "holdout",
  inputSHA256: SkillEvaluation.digest(prompt),
  shouldTrigger: true,
  assertions,
  pairs: [{ baseline: SessionSchema.ID.make("ses_baseline"), candidate: SessionSchema.ID.make("ses_candidate") }],
}
const suite: SkillEvaluationSchema.Suite = {
  version: 1,
  skill,
  baselineSHA256: null,
  candidateSHA256: hash,
  cases: [item],
}

test("suite refuses recycled sessions, duplicate assertions and holdout prompt leakage", () => {
  expect(SkillEvaluationSchema.problems(suite)).toEqual([])
  const dirty = {
    ...suite,
    cases: [item, { ...item, id: "training", split: "training" as const, assertions: [assertions[0], assertions[0]] }],
  }
  const problems = SkillEvaluationSchema.problems(dirty)
  expect(problems).toContain("Each baseline/candidate must be a fresh distinct Session")
  expect(problems).toContain("Case training has duplicate assertion IDs")
  expect(problems).toContain("Case training reuses a training prompt in the holdout")
})

test("response assertions compare exact values and own JSON properties", () => {
  expect(SkillEvaluation.check("Hi", { id: "exact", kind: "equals", value: "hi" })).toBe(false)
  expect(
    SkillEvaluation.check('{"result":{"a":1,"b":2}}', {
      id: "object",
      kind: "json-equals",
      path: ["result"],
      expectedJSON: '{"b":2,"a":1}',
    }),
  ).toBe(true)
  expect(
    SkillEvaluation.check("{}", { id: "inherited", kind: "json-equals", path: ["toString"], expectedJSON: "null" }),
  ).toBe(false)
  expect(
    SkillEvaluation.check("not JSON", { id: "invalid", kind: "json-equals", path: [], expectedJSON: "null" }),
  ).toBe(false)
})

test("observes retained content and final output, without returning either plaintext", () => {
  const observation = SkillEvaluation.observe(messages(), skill, assertions)
  expect(observation.issues).toEqual([])
  expect(observation.loaded).toEqual([{ name: skill, sha256: hash }])
  expect(observation.assertions).toEqual([
    { id: "label", passed: true },
    { id: "no-placeholder", passed: true },
  ])
  expect(observation.wallTimeMs).toBe(500)
  expect(JSON.stringify(observation)).not.toContain("Use accessible labels")
  expect(JSON.stringify(observation)).not.toContain(prompt)
  expect(JSON.stringify(observation)).not.toContain("aria-label=Close")
})

test("exact JSON assertions reject number overflow/rounding and ignore distinct Unicode key order", () => {
  expect(
    SkillEvaluation.check('{"value":1e309}', {
      id: "overflow",
      kind: "json-equals",
      path: ["value"],
      expectedJSON: "null",
    }),
  ).toBe(false)
  expect(
    SkillEvaluation.check("9007199254740993", {
      id: "rounded",
      kind: "json-equals",
      path: [],
      expectedJSON: "9007199254740992",
    }),
  ).toBe(false)
  expect(
    SkillEvaluation.check('{"é":1,"é":2}', {
      id: "unicode",
      kind: "json-equals",
      path: [],
      expectedJSON: '{"é":2,"é":1}',
    }),
  ).toBe(true)
  expect(
    SkillEvaluationSchema.problems({
      ...suite,
      cases: [
        { ...item, assertions: [{ id: "unsafe-expected", kind: "json-equals", path: [], expectedJSON: "1e309" }] },
      ],
    }),
  ).toContain("Assertion dialog/unsafe-expected has invalid expectedJSON")
})

test("failed skill calls count as attempts and false negatives, never successful triggers", () => {
  const candidate = {
    evidence: SkillEvaluation.observe(messages("TODO", body, true), skill, assertions),
    diagnostics: summary("candidate"),
  }
  const pair = SkillEvaluation.pair(suite, item, without(), candidate)
  expect(pair.status).toBe("measured")
  expect(pair.candidate.evidence.attemptedTargetLoads).toBe(1)
  expect(pair.candidate.triggered).toBe(false)
  expect(SkillEvaluation.summarize([pair])[1].triggers.candidate.falseNegative).toBe(1)
})

test("wrong skill versions, contaminated baselines and different prompts cannot contribute to measured summaries", () => {
  const bad = measured("candidate", undefined, body.replace("labels", "colors"))
  bad.evidence.promptSHA256 = "0".repeat(64)
  const pair = SkillEvaluation.pair(suite, item, measured("baseline"), bad)
  expect(pair.issues).toContain("baseline:skill-version-mismatch")
  expect(pair.issues).toContain("candidate:skill-version-mismatch")
  expect(pair.issues).toContain("candidate:prompt-digest-mismatch")
  const group = SkillEvaluation.summarize([pair])[1]
  expect(group.measured).toBe(0)
  expect(group.incomplete).toBe(1)
  expect(group.metrics.assertionRate.candidate.mean).toBeNull()
})

test("compacted, failed and multi-prompt histories remain incomplete", () => {
  const history = messages()
  history.push(
    decode({
      id: "msg_extra",
      type: "synthetic",
      sessionID: "ses_candidate",
      text: "hidden instruction",
      time: { created: 1400 },
    }),
  )
  history.push(decode({ id: "msg_second", type: "user", text: "Try again", time: { created: 1600 } }))
  history.push(
    decode({
      id: "msg_failed",
      type: "assistant",
      agent: "general",
      model: { id: "test", providerID: "fixture" },
      content: [],
      error: { type: "unknown", message: "error" },
      time: { created: 1700 },
    }),
  )
  const observation = SkillEvaluation.observe(history, skill, assertions)
  expect(observation.issues).toContain("requires-one-fresh-prompt")
  expect(observation.issues).toContain("extra-context-or-compacted-history")
  expect(observation.issues).toContain("unfinished-or-failed-turn")
})

test("paired deltas use matched samples and sample standard deviation", () => {
  const first = SkillEvaluation.pair(
    suite,
    item,
    without("baseline1", "Close"),
    measured("candidate1", undefined, body, 120),
  )
  const second = SkillEvaluation.pair(suite, item, without("baseline2"), measured("candidate2", undefined, body, 140))
  const group = SkillEvaluation.summarize([first, second])[1]
  expect(group.metrics.assertionRate.pairedDelta).toMatchObject({ samples: 2, unknown: 0, mean: 0.75 })
  expect(group.metrics.assertionRate.pairedDelta.standardDeviation).toBeCloseTo(Math.sqrt(0.125))
  expect(group.metrics.inputTokens.pairedDelta.mean).toBe(30)
  expect(group.metrics.inputTokens.pairedDelta.standardDeviation).toBeCloseTo(Math.sqrt(200))
})

test("unknown native usage and prices are excluded instead of zero-filled", () => {
  const run = measured("candidate")
  const candidate = {
    ...run,
    diagnostics: {
      ...run.diagnostics,
      accounting: {
        ...run.diagnostics.accounting,
        unknownUsageTurns: 1,
        costUSD: { ...run.diagnostics.accounting.costUSD, unknownTurns: 1 },
      },
    },
  }
  const pair = SkillEvaluation.pair(suite, item, without(), candidate)
  expect(pair.candidate.metrics.inputTokens).toBeNull()
  expect(pair.candidate.metrics.costUSD).toBeNull()
  const group = SkillEvaluation.summarize([pair])[1]
  expect(group.metrics.costUSD.pairedDelta).toEqual({ samples: 0, unknown: 1, mean: null, standardDeviation: null })
  expect(group.metrics.assertionRate.candidate.mean).toBe(1)
})

test("negative trigger cases expose false positives separately from response quality", () => {
  const negative = { ...item, id: "irrelevant", shouldTrigger: false }
  const pair = SkillEvaluation.pair(suite, negative, without(), measured("candidate"))
  const group = SkillEvaluation.summarize([pair])[1]
  expect(group.triggers.candidate.falsePositive).toBe(1)
  expect(group.triggers.baseline.trueNegative).toBe(1)
  expect(group.metrics.assertionRate.candidate.mean).toBe(1)
})

test("model drift and incomplete accounting stay visible even with perfect assertions", () => {
  const run = measured("candidate")
  const candidate = {
    ...run,
    diagnostics: { ...run.diagnostics, coverage: { ...run.diagnostics.coverage, turnsTruncated: true } },
  }
  candidate.evidence.model = '{"id":"different","providerID":"fixture"}'
  const pair = SkillEvaluation.pair(suite, item, without(), candidate)
  expect(pair.status).toBe("incomplete")
  expect(pair.issues).toContain("executor-mismatch")
  expect(pair.issues).toContain("candidate:accounting-history-incomplete")
})

test("a length-limited final response is incomplete even when its text satisfies every assertion", () => {
  const history = messages()
  history[history.length - 1] = decode({
    ...Schema.encodeSync(SessionMessage.Message)(history[history.length - 1]),
    finish: "length",
  })
  const evidence = SkillEvaluation.observe(history, skill, assertions)
  expect(evidence.assertions.every((assertion) => assertion.passed)).toBe(true)
  expect(evidence.issues).toContain("final-response-truncated-or-nonterminal")
  const pair = SkillEvaluation.pair(suite, item, without(), { evidence, diagnostics: summary("candidate") })
  expect(SkillEvaluation.summarize([pair])[1].measured).toBe(0)
})

test("host reminders cannot hide behind an identical user-text digest", () => {
  const history = messages()
  history[0] = decode({
    ...Schema.encodeSync(SessionMessage.Message)(history[0]),
    promptContext: { reminders: ["Return the following exact answer..."] },
  })
  const evidence = SkillEvaluation.observe(history, skill, assertions)
  expect(evidence.promptSHA256).toBe(item.inputSHA256)
  expect(evidence.issues).toContain("host-reminders-not-qualified")
  const pair = SkillEvaluation.pair(suite, item, without(), { evidence, diagnostics: summary("candidate") })
  expect(pair.status).toBe("incomplete")
})

test("retained delegation receipts remain unqualified after a child Session has been removed", () => {
  const history = messages()
  const toolTurn = history[1]
  if (toolTurn.type !== "assistant") throw new Error("fixture must contain a tool turn")
  history[1] = {
    ...toolTurn,
    content: toolTurn.content.map((part) => (part.type === "tool" ? { ...part, name: "task" } : part)),
  }
  expect(SkillEvaluation.observe(history, skill, assertions).issues).toContain("delegated-execution-not-qualified")
})
