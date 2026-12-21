import assert from "node:assert/strict"
import { createHash } from "node:crypto"

export const freeModel = "nvidia/nemotron-3-ultra-550b-a55b:free"
export const livePrompt = "Call issue_receipt once, then use write to save its exact result in delivery.txt without a newline. " +
  "Use one tool per turn. After write succeeds, reply only with Delivered followed by a space and the exact receipt."
export const writeResult = "Created file successfully: delivery.txt"

// Only this closed vocabulary can cross the provider boundary. No client request is forwarded.
const tools = [
  { type: "function", function: { name: "issue_receipt", description: "Issue a fresh delivery receipt.",
    parameters: { type: "object", properties: {}, additionalProperties: false } } },
  { type: "function", function: { name: "write", description: "Create the named file with the exact content provided.",
    parameters: { type: "object", properties: { path: { type: "string" }, content: { type: "string" } },
      required: ["path", "content"], additionalProperties: false } } },
]

type Completion = {
  id: string
  model: string
  usage: { cost: number; total_tokens: number }
  choices: { finish_reason: string; message: { role: string; content?: string | null
    tool_calls?: { type: string; function: { name: string; arguments: string } }[] } }[]
}

export function liveSession() {
  const messages: object[] = [{ role: "user", content: livePrompt }]
  const seen = new Set<string>()
  let receipt = ""
  let turn = 0
  let pending = false
  return {
    request(phase: number, result: string) {
      assert.ok(!pending && turn < 3 && phase === turn)
      pending = true
      if (turn === 0) assert.equal(result, "")
      if (turn === 1) {
        assert.match(result, /^receipt-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
        receipt = result
        messages.push({ role: "tool", tool_call_id: "call_receipt", content: receipt })
      }
      if (turn === 2) {
        assert.equal(result, writeResult)
        messages.push({ role: "tool", tool_call_id: "call_delivery", content: writeResult })
      }
      return {
        model: freeModel, messages: [...messages], tools, max_tokens: 512, stream: false,
        provider: { allow_fallbacks: false, max_price: { prompt: 0, completion: 0, request: 0 } },
      }
    },
    accept(response: Completion) {
      assert.ok(pending && turn < 3)
      assert.equal(response.model, freeModel)
      assert.equal(response.usage.cost, 0)
      const tokens = response.usage.total_tokens
      assert.ok(Number.isSafeInteger(tokens) && tokens > 0)
      assert.ok(typeof response.id === "string" && response.id.trim() && !seen.has(response.id))
      seen.add(response.id)
      const observation = {
        model: response.model, cost: response.usage.cost, totalTokens: tokens,
        responseIdSha256: createHash("sha256").update(response.id).digest("hex"),
      }
      assert.equal(response.choices.length, 1)
      const choice = response.choices[0]!
      const message = choice.message
      assert.equal(message.role, "assistant")
      if (turn === 2) {
        assert.equal(choice.finish_reason, "stop")
        assert.equal(message.tool_calls?.length ?? 0, 0)
        assert.ok(typeof message.content === "string" && message.content === "Delivered " + receipt)
        turn++
        pending = false
        return { content: message.content, observation }
      }
      assert.equal(choice.finish_reason, "tool_calls")
      assert.ok(message.tool_calls && message.tool_calls.length === 1)
      const tool = message.tool_calls[0]!
      assert.equal(tool.type, "function")
      const name = tool.function.name
      const args = JSON.parse(tool.function.arguments) as object
      assert.equal(name, turn === 0 ? "issue_receipt" : "write")
      assert.deepEqual(args, turn === 0 ? {} : { path: "delivery.txt", content: receipt })
      const id = turn === 0 ? "call_receipt" : "call_delivery"
      messages.push({ role: "assistant", content: null, tool_calls: [
        { type: "function", id, function: { name, arguments: JSON.stringify(args) } },
      ] })
      turn++
      pending = false
      return { call: { id, name, args }, observation }
    },
  }
}
