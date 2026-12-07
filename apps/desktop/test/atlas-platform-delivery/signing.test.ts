import { describe, expect, test } from "bun:test"
import type { CellResult, FrozenIdentity } from "./signing"
import { evaluateSigningPolicy, readSigningPolicy, signingModeFor, signingPlan, validateResultIdentity } from "./signing"

const mixed = [
  ["darwin-x64-dmg", "signed", "verified"],
  ["darwin-x64-zip", "signed", "verified"],
  ["darwin-arm64-dmg", "signed", "verified"],
  ["darwin-arm64-zip", "signed", "verified"],
  ["win32-x64-nsis", "functional", "unsigned"],
  ["win32-arm64-nsis", "functional", "unsigned"],
  ["linux-x64-AppImage", "functional", "not-applicable"],
  ["linux-x64-deb", "functional", "not-applicable"],
  ["linux-x64-rpm", "functional", "not-applicable"],
] as const

const observations = () => mixed.map(([cellId, signingMode, trust]) => ({
  cellId, functional: "pass", trust: String(trust), candidate: { signingMode },
}))

describe("explicit native signing policy", () => {
  test("dev requires Apple signing and declares the remaining targets functional", () => {
    expect(signingPlan("refs/heads/dev")).toEqual({ policy: "macos-signed", targets: {
      "darwin-x64": "signed", "darwin-arm64": "signed",
      "win32-x64": "functional", "win32-arm64": "functional", "linux-x64": "functional",
    } })
  })

  for (const branch of ["atlas-platform-delivery", "atlas-apple-signing"])
    test(`${branch} requests no protected signing environment`, () => {
      expect(signingPlan(`refs/heads/${branch}`)).toEqual({ policy: "functional", targets: {
        "darwin-x64": "functional", "darwin-arm64": "functional",
        "win32-x64": "functional", "win32-arm64": "functional", "linux-x64": "functional",
      } })
    })

  test("unknown policy, target or ref cannot silently select functional mode", () => {
    for (const policy of ["", "not-planned", "apple", "signed "]) expect(() => readSigningPolicy(policy)).toThrow()
    expect(() => signingModeFor("macos-signed", "linux-arm64")).toThrow()
    expect(() => signingPlan("refs/heads/unreviewed")).toThrow()
    expect(() => signingPlan("refs/tags/dev")).toThrow()
  })

  test("the mixed matrix passes its policy while global platform trust stays limited", () => {
    const result = evaluateSigningPolicy("macos-signed", observations())
    expect(result.functionalGates).toBe("pass")
    expect(result.signingPolicyGates).toBe("pass")
    expect(result.platformTrustGates).toBe("incomplete-or-limited")
    expect(result.signingRequirements).toHaveLength(9)
    expect(result.signingRequirements.every((check) => check.passed)).toBe(true)
  })

  test("the functional profile retains explicit unsigned observations", () => {
    const rows = observations().map((row) => ({ ...row, candidate: { signingMode: "functional" as const },
      trust: row.cellId.startsWith("linux-") ? "not-applicable" : "unsigned" }))
    expect(evaluateSigningPolicy("functional", rows).signingPolicyGates).toBe("pass")
    expect(evaluateSigningPolicy("functional", rows).platformTrustGates).toBe("incomplete-or-limited")
  })

  test("strict signed mode still requires both Windows signatures", () => {
    expect(signingModeFor("signed", "win32-x64")).toBe("signed")
    expect(signingModeFor("signed", "win32-arm64")).toBe("signed")
    expect(evaluateSigningPolicy("signed", observations()).signingPolicyGates).toBe("incomplete-or-failed")
    const rows = observations().map((row) => row.cellId.startsWith("win32-")
      ? { ...row, candidate: { signingMode: "signed" as const }, trust: "verified" } : row)
    expect(evaluateSigningPolicy("signed", rows).signingPolicyGates).toBe("pass")
    expect(evaluateSigningPolicy("signed", rows).platformTrustGates).toBe("pass")
  })

  for (const cellId of mixed.filter(([id]) => id.startsWith("darwin-")).map(([id]) => id))
    test(`${cellId} cannot satisfy Apple policy with limited or absent trust`, () => {
      for (const trust of ["unsigned", "failed", "not-observed", "not-applicable"]) {
        const rows = observations().map((row) => row.cellId === cellId ? { ...row, trust } : row)
        expect(evaluateSigningPolicy("macos-signed", rows).signingPolicyGates).toBe("incomplete-or-failed")
      }
    })

  test("candidate mode and Windows trust must match the declared policy", () => {
    const rows = observations().map((row) => row.cellId === "win32-x64-nsis"
      ? { ...row, candidate: { signingMode: "signed" as const } } : row)
    expect(evaluateSigningPolicy("macos-signed", rows).signingPolicyGates).toBe("incomplete-or-failed")
    for (const trust of ["not-applicable", "failed", "not-observed"]) {
      const changed = observations().map((row) => row.cellId === "win32-x64-nsis" ? { ...row, trust } : row)
      expect(evaluateSigningPolicy("macos-signed", changed).signingPolicyGates).toBe("incomplete-or-failed")
      expect(evaluateSigningPolicy("signed", changed).platformTrustGates).toBe("incomplete-or-limited")
    }
  })

  test("missing candidates, failed journeys and missing cells cannot qualify a matrix", () => {
    const missing = observations().slice(1)
    expect(evaluateSigningPolicy("macos-signed", missing).functionalGates).toBe("incomplete-or-failed")
    expect(evaluateSigningPolicy("macos-signed", missing).signingPolicyGates).toBe("incomplete-or-failed")
    const absent = observations().map((row, index) => index ? row : { ...row, candidate: null })
    expect(evaluateSigningPolicy("macos-signed", absent).signingPolicyGates).toBe("incomplete-or-failed")
    const failed = observations().map((row, index) => index ? row : { ...row, functional: "fail" })
    expect(evaluateSigningPolicy("macos-signed", failed).functionalGates).toBe("incomplete-or-failed")
  })

  test("duplicate and foreign cells are rejected", () => {
    expect(() => evaluateSigningPolicy("macos-signed", [...observations(), observations()[0]!])).toThrow()
    expect(() => evaluateSigningPolicy("macos-signed", [{ ...observations()[0]!, cellId: "foreign" }])).toThrow()
  })
})

describe("original result identity", () => {
  const identity: FrozenIdentity = { source: "1".repeat(40), tree: "2".repeat(40), version: "1.18.27", channel: "beta",
    modelsSnapshotSha256: "3".repeat(64), runId: "101", runAttempt: "1" }
  const original = (): CellResult => ({ ...identity, cellId: "darwin-x64-dmg",
    target: { platform: "darwin", arch: "x64", format: "dmg" }, candidate: { ...identity, signingMode: "signed" },
    functional: "pass", trust: "verified", independentReview: "pending" })

  test("an original same-run result is accepted without self-qualification", () => {
    expect(() => validateResultIdentity(original(), identity, "darwin-x64-dmg")).not.toThrow()
    expect(() => validateResultIdentity({ ...original(), independentReview: "approved" }, identity, "darwin-x64-dmg")).toThrow()
  })

  for (const field of ["source", "tree", "modelsSnapshotSha256", "runId", "runAttempt"] as const)
    test(`a different top-level ${field} is rejected`, () => {
      expect(() => validateResultIdentity({ ...original(), [field]: "other" }, identity, "darwin-x64-dmg")).toThrow()
    })

  for (const field of ["source", "tree", "version", "channel", "modelsSnapshotSha256", "runId", "runAttempt"] as const)
    test(`a different candidate ${field} is rejected`, () => {
      const result = original()
      const candidate = { ...result.candidate!, [field]: field === "channel" ? "prod" : "other" }
      expect(() => validateResultIdentity({ ...result, candidate }, identity, "darwin-x64-dmg")).toThrow()
    })

  test("a substituted target or missing successful candidate is rejected", () => {
    const target = { platform: "darwin" as const, arch: "arm64" as const, format: "dmg" as const }
    expect(() => validateResultIdentity({ ...original(), target }, identity, "darwin-x64-dmg")).toThrow()
    expect(() => validateResultIdentity({ ...original(), candidate: null }, identity, "darwin-x64-dmg")).toThrow()
    expect(() => validateResultIdentity({ ...original(), candidate: null, functional: "fail" }, identity, "darwin-x64-dmg")).not.toThrow()
  })
})
