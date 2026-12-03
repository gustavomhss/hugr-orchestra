import { ReadEvaluationBudget } from "./read-evaluation-budget"
import { ReadEvaluationConfig } from "./read-evaluation-config"

export type Attempt = {
  id: string
  request: unknown
  requestBytes: number
  sent: boolean
  milliseconds: number
  status?: number
  response?: string
  error?: string
  usage?: ReadEvaluationBudget.Meter
  charge?: ReadEvaluationBudget.Charge
}

export function transport(input: {
  episode: string
  profile: ReadEvaluationConfig.Profile
  budget: ReturnType<typeof ReadEvaluationBudget.budget>
  attempts: Attempt[]
  secret: string
  fetch?: typeof globalThis.fetch
}) {
  const underlying = input.fetch ?? globalThis.fetch
  const send = async (...args: Parameters<typeof globalThis.fetch>): Promise<Response> => {
    const request = new Request(args[0], args[1])
    if (request.url !== "https://openrouter.ai/api/v1/chat/completions")
      throw new Error("Unexpected evaluation provider endpoint")
    const body = await request.clone().text()
    const parsed: unknown = JSON.parse(body)
    if (record(parsed)?.model !== input.profile.id) throw new Error("Unexpected evaluation model")
    const attempt: Attempt = {
      id: input.episode + "-http-" + input.attempts.length,
      request: parsed, requestBytes: Buffer.byteLength(body), milliseconds: 0, sent: false,
    }
    input.attempts.push(attempt)
    const started = performance.now()
    try {
      const spent = input.attempts.reduce((sum, item) => sum + (item.charge?.charged ?? 0), 0)
      if (spent + ReadEvaluationBudget.upperBound(attempt.requestBytes, input.profile) > ReadEvaluationConfig.settings.maxEpisodeUSD)
        throw new Error("episode-budget-exhausted")
      attempt.charge = await input.budget.reserve(attempt.id, attempt.requestBytes)
      attempt.sent = true
      const response = await underlying(request)
      attempt.status = response.status
      const raw = await boundedText(response.clone(), ReadEvaluationConfig.settings.maxResponseBytes)
      attempt.response = redact(raw, input.secret)
      attempt.usage = usage(raw)
      await input.budget.settle(attempt.charge, attempt.usage)
      return response
    } catch (error) {
      attempt.error = redact(error instanceof Error ? error.message : "transport-failure", input.secret).slice(0,500)
      throw error
    } finally {
      attempt.milliseconds = performance.now() - started
    }
  }
  // Supplying FetchHttpClient.Fetch keeps this recorder local to the evaluation Effect context.
  return Object.assign(send, { preconnect: underlying.preconnect })
}

export function usage(raw: string): ReadEvaluationBudget.Meter | undefined {
  let result: ReadEvaluationBudget.Meter | undefined
  const rows = raw.startsWith("data:") || raw.includes("\ndata:")
    ? raw.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim())
    : [raw]
  for (const row of rows) {
    if (row === "[DONE]") continue
    let value: unknown
    try { value = JSON.parse(row) } catch { continue }
    const item = record(value)
    const meter = record(item?.usage)
    if (!meter) continue
    const inputTokens = finite(meter.prompt_tokens)
    const outputTokens = finite(meter.completion_tokens)
    const cost = finite(meter.cost)
    const cachedInputTokens = finite(record(meter.prompt_tokens_details)?.cached_tokens)
    result = { ...result,
      ...(inputTokens !== undefined ? { inputTokens } : {}),
      ...(outputTokens !== undefined ? { outputTokens } : {}),
      ...(cost !== undefined ? { cost } : {}),
      ...(cachedInputTokens !== undefined ? { cachedInputTokens } : {}),
    }
  }
  return result
}

export function redact(value: string, secret: string) {
  return secret ? value.split(secret).join("<redacted>") : value
}

async function boundedText(response: Response, maximum: number) {
  if (!response.body) return ""
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  try {
    while (true) {
      const next = await reader.read()
      if (next.done) break
      bytes += next.value.length
      if (bytes > maximum) {
        void reader.cancel()
        throw new Error("provider-response-byte-cap")
      }
      chunks.push(next.value)
    }
    return Buffer.concat(chunks).toString("utf8")
  } finally {
    reader.releaseLock()
  }
}

function finite(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined
}
function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

export * as ReadEvaluationTransport from "./read-evaluation-transport"
