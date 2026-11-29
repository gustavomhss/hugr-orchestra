import { expect, test } from "bun:test"
import { HostedPlanProof } from "../src/v2/tools/hosted-plan-proof"

test("hosted plan proof pins the durable exact payload and reuses only matching status evidence", () => {
  const digest = "e".repeat(64)
  const durable = [
    { id: "01-baseline-linux", status: "PASS", detail: "Actual Linux baseline" },
    { id: HostedPlanProof.checkID, status: "PASS", detail: digest },
  ]
  expect(HostedPlanProof.digest(durable)).toBe(digest)
  expect(HostedPlanProof.digest([durable[0], { ...durable[1], detail: digest + "\n" }])).toBeUndefined()
  expect(HostedPlanProof.evidence([{ ...durable[0], detail: "Reworded" }, durable[1]], durable)).toBe(durable)
  expect(HostedPlanProof.evidence([durable[0], { ...durable[1], status: "HOLD" }], durable)).toBeUndefined()
  expect(HostedPlanProof.evidence([durable[0], durable[0]], durable)).toBeUndefined()
  expect(HostedPlanProof.evidence([durable[0]], durable)).toBeUndefined()
})
