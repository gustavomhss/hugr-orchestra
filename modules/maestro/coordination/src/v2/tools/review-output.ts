export * as MaestroReviewOutput from "./review-output"

import type { MaestroToolResult } from "@orchestra/schema/maestro-tool-result"
import type { MaestroToolOutput } from "./output"

type Receipt = Pick<MaestroToolResult.Review, "verdict" | "findings" | "routingDigest" | "catalogDigest" | "items"> & {
  readonly id: string
}

// Only a receipt already committed by the host supplies these fields. Display text stays byte-for-byte
// compatible with existing model output; findings no longer need to be recovered from that text by a UI.
export function recorded(
  receipt: Receipt,
  text: string,
  childSessionID?: string,
): MaestroToolOutput.Result<MaestroToolResult.Review> {
  return {
    record: {
      schema: "maestro-review-result-v1",
      reviewReceiptID: receipt.id,
      verdict: receipt.verdict,
      findings: receipt.findings,
      ...(childSessionID ? { childSessionID } : {}),
      ...(receipt.routingDigest ? { routingDigest: receipt.routingDigest } : {}),
      ...(receipt.catalogDigest ? { catalogDigest: receipt.catalogDigest } : {}),
      ...(receipt.items ? { items: receipt.items } : {}),
    },
    text,
  }
}

export function retained(text: string): MaestroToolOutput.Result<MaestroToolResult.ReviewText> {
  return { record: { schema: "maestro-review-text-v1" }, text }
}
