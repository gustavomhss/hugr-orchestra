import { expect, test } from "bun:test"
import { HostedToolSettlement } from "@orchestra/core/session/runner"
import { ToolSafety } from "@orchestra/core/tool-safety"
import { Effect } from "effect"

const signal = () => new AbortController().signal
const unchecked = "Authorization could not be checked"
const allowed = { allow: true as const, tool: "fixture" }

test("concurrent observations of the same native decision run one check per turn", async () => {
  const decisions = new Map<string, Promise<HostedToolSettlement.Decision>>()
  const pending = Promise.withResolvers<HostedToolSettlement.Decision>()
  let checks = 0
  const check = () => { checks++; return pending.promise }
  const a = HostedToolSettlement.decide(decisions, "one", signal(), unchecked, check)
  const b = HostedToolSettlement.decide(decisions, "one", signal(), unchecked, check)
  pending.resolve(allowed)
  expect(await Promise.all([a, b])).toEqual([allowed, allowed])
  expect(checks).toBe(1)
  expect(await HostedToolSettlement.decide(new Map(), "one", signal(), unchecked, check)).toEqual(allowed)
  expect(checks).toBe(2)
})

test("failed checks deny and an interrupted check does not become a cached permanent refusal", async () => {
  const decisions = new Map<string, Promise<HostedToolSettlement.Decision>>()
  const abort = new AbortController()
  const pending = Promise.withResolvers<HostedToolSettlement.Decision>()
  const first = HostedToolSettlement.decide(decisions, "cancelled", abort.signal, unchecked, () => pending.promise)
  const second = HostedToolSettlement.decide(decisions, "cancelled", signal(), unchecked, () => allowed)
  abort.abort()
  pending.reject(new Error("Synthetic interrupted check"))
  expect(await first).toEqual({ allow: false, reason: unchecked })
  expect(await second).toEqual(allowed)
  expect(await HostedToolSettlement.decide(decisions, "failed", signal(), unchecked, () => { throw new Error("Synthetic failed check") }))
    .toEqual({ allow: false, reason: unchecked })
  expect(await HostedToolSettlement.decide(decisions, "failed", signal(), unchecked, () => allowed))
    .toEqual({ allow: false, reason: unchecked })
})

test("only a matching authorized callback settles, once, across concurrent native notifications", async () => {
  const calls: ToolSafety.HostedOutcome[] = []
  const decisions = new Map<string, Promise<HostedToolSettlement.Decision>>([
    ["approved", Promise.resolve({ ...allowed, after: (outcome) => Effect.sync(() => { calls.push(outcome); return ["note"] }) })],
    ["denied", Promise.resolve({ allow: false, reason: "fixture denial" })],
    ["no-after", Promise.resolve(allowed)],
  ])
  const settle = HostedToolSettlement.afterOnce(decisions)
  const outcome = { succeeded: true as const, response: "fixture result" }
  for (const id of ["unknown", "denied", "no-after"]) expect(await settle(id, "fixture", outcome, signal())).toBeUndefined()
  expect(await settle("approved", "wrong", outcome, signal())).toBeUndefined()
  const aborted = new AbortController()
  aborted.abort()
  expect(await settle("approved", "fixture", outcome, aborted.signal)).toBeUndefined()
  const duplicate = await Promise.all([
    settle("approved", "fixture", outcome, signal()),
    settle("approved", "fixture", outcome, signal()),
  ])
  expect(duplicate).toContainEqual(["note"])
  expect(duplicate).toContain(undefined)
  expect(calls).toEqual([outcome])
  expect(await settle("approved", "fixture", { succeeded: false }, signal())).toBeUndefined()
})

test("a claimed callback preserves typed hook feedback and does not repeat after failure", async () => {
  let invoked = 0
  const denied = new ToolSafety.Denied({ reason: "relay-hook-repair", detail: "Fixture repair" })
  const decisions = new Map<string, Promise<HostedToolSettlement.Decision>>([
    ["repair", Promise.resolve({ ...allowed, after: () => Effect.fail(denied) })],
    ["broken", Promise.resolve({ ...allowed, after: () => Effect.sync(() => { invoked++ }).pipe(Effect.andThen(Effect.die("Synthetic hook defect"))) })],
  ])
  const settle = HostedToolSettlement.afterOnce(decisions)
  expect(await settle("repair", "fixture", { succeeded: false }, signal())).toEqual([denied.message])
  expect(await settle("repair", "fixture", { succeeded: false }, signal())).toBeUndefined()
  expect(await settle("broken", "fixture", { succeeded: false }, signal())).toBeUndefined()
  expect(await settle("broken", "fixture", { succeeded: false }, signal())).toBeUndefined()
  expect(invoked).toBe(1)
})
