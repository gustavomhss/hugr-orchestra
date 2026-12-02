import { expect, test } from "bun:test"
import { Effect, Schema } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionSchema } from "@orchestra/core/session/schema"
import { Tool } from "@orchestra/core/tool/tool"
import { MaestroToolResult } from "@orchestra/schema/maestro-tool-result"
import { MaestroToolOutput } from "../src/v2/tools/output"
import { MaestroReviewOutput } from "../src/v2/tools/review-output"

const settle = (
  output: ReturnType<typeof MaestroReviewOutput.recorded> | ReturnType<typeof MaestroReviewOutput.retained>,
) =>
  Effect.runPromise(
    Tool.settle(
      Tool.make({
        description: "Confirmed review receipt transport",
        input: Schema.Struct({}),
        ...MaestroToolOutput.projection(MaestroToolResult.ReviewOutput),
        execute: () => Effect.succeed(output),
      }),
      { type: "tool-call", id: "call_review", name: "maestro_request_review", input: {} },
      {
        sessionID: SessionSchema.ID.make("ses_parent"),
        assistantMessageID: SessionMessage.ID.make("msg_parent"),
        agent: AgentV2.ID.make("maestro"),
        toolCallID: "call_review",
      },
    ),
  )

test("native settlement transports confirmed findings independently from the exact multiline model text", async () => {
  const finding = { path: "src/drain.ts", line: 41, message: "Two wakes can publish the same result." }
  const text = "FIX_FIRST: evt_review\n- src/drain.ts:41: Two wakes can publish the same result."
  const output = await settle(
    MaestroReviewOutput.recorded(
      {
        id: "evt_review",
        verdict: "FIX_FIRST",
        findings: [finding],
        routingDigest: "a".repeat(64),
      },
      text,
      "ses_lucy",
    ),
  )
  expect(output.content).toEqual([{ type: "text", text }])
  expect(output.structured).toEqual({
    schema: "maestro-review-result-v1",
    reviewReceiptID: "evt_review",
    verdict: "FIX_FIRST",
    findings: [finding],
    routingDigest: "a".repeat(64),
    childSessionID: "ses_lucy",
  })
  expect(Schema.decodeUnknownSync(MaestroToolResult.Review)(output.structured).findings).toEqual([finding])
})

test("a non-receipt report retains text without a fabricated verdict, receipt or duplicated text payload", async () => {
  const text = "LUCY_NO_RECEIPT: APPROVE: evt_in_model_prose\nIndependent report retained."
  const output = await settle(MaestroReviewOutput.retained(text))
  expect(output.content).toEqual([{ type: "text", text }])
  expect(output.structured).toEqual({ schema: "maestro-review-text-v1" })
})
