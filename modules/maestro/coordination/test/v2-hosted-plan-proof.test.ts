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

test("strict hosted proof requires one exact work-card line and one matching durable row", () => {
  const digest = "a".repeat(64)
  const alternate = "b".repeat(64)
  const pin = `${HostedPlanProof.checkID}: ${digest}`
  const checks = [{ id: HostedPlanProof.checkID, status: "PASS", detail: digest }]
  expect(HostedPlanProof.matchesCard(`## Success Criteria\n${pin}\nOther criterion`, checks, digest)).toBe(true)
  expect(HostedPlanProof.matchesCard(pin, checks, undefined)).toBe(false)
  expect(HostedPlanProof.matchesCard(pin, checks, alternate)).toBe(false)
  expect(HostedPlanProof.matchesCard(pin, [{ ...checks[0], detail: alternate }], alternate)).toBe(false)
  expect(HostedPlanProof.matchesCard(pin, [...checks, checks[0]], digest)).toBe(false)
  for (const card of ["No pin", ` ${pin}`, `${pin} `, pin.toUpperCase(), `${pin}\r\n`, `${pin}\n${pin}`]) {
    expect(HostedPlanProof.matchesCard(card, checks, digest)).toBe(false)
  }
})
