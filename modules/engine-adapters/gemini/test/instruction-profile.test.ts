import { expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { readFile, stat } from "node:fs/promises"
import path from "node:path"
import { Cause, Effect, Exit } from "effect"
import { GeminiInstructionProfile } from "../src/instruction-profile"
import { fixture } from "./fixture/process"
import { mapping, ref } from "./fixture/selection"

test.skipIf(process.platform !== "linux")("Gemini profile identity binds stable invocation and exact native conversation", async () => {
  await using active = await fixture("normal")
  const invocation = { executable: active.executable, cwd: active.directory, canonical: ref, native: mapping.native }
  const first = GeminiInstructionProfile.snap(active.instructionProfile, "core-a", invocation)
  expect(GeminiInstructionProfile.snap({ ...active.instructionProfile }, "core-a", { ...invocation })).toEqual(first)
  expect(GeminiInstructionProfile.snap(active.instructionProfile, "core-b", invocation).directory).not.toBe(first.directory)
  expect(GeminiInstructionProfile.binding(first, "native-a")).not.toBe(GeminiInstructionProfile.binding(first, "native-b"))
  expect(GeminiInstructionProfile.snap({ root: `${active.instructionProfile.root}-other` }, "core-a", invocation).identity)
    .not.toBe(first.identity)
  expect(GeminiInstructionProfile.snap(active.instructionProfile, "core-a", { ...invocation, cwd: `${active.directory}-other` }).identity)
    .not.toBe(first.identity)
  expect(GeminiInstructionProfile.snap(active.instructionProfile, "core-a", { ...invocation, executable: `${active.executable}-other` }).identity)
    .not.toBe(first.identity)
  expect(GeminiInstructionProfile.snap(active.instructionProfile, "core-a", { ...invocation, native: { ...mapping.native, thoughtLevel: "low" } }).identity)
    .not.toBe(first.identity)
  expect(() => GeminiInstructionProfile.snap(active.instructionProfile, undefined, invocation)).toThrow("Session")
  expect(() => GeminiInstructionProfile.snap({ root: "relative-root" }, "core-a", invocation)).toThrow("absolute")
  expect(() => GeminiInstructionProfile.snap({ root: path.join(active.directory, "profile") }, "core-a", invocation)).toThrow("outside")
  expect(existsSync(active.instructionProfile.root)).toBe(false)
})

test.skipIf(process.platform !== "linux")("Gemini scoped rule files preserve UTF-8, enforce 24,000 bytes and refuse native @ expansion", async () => {
  await using active = await fixture("normal")
  const invocation = { executable: active.executable, cwd: active.directory, canonical: ref, native: mapping.native }
  const first = GeminiInstructionProfile.snap(active.instructionProfile, "core-a", invocation)
  const second = GeminiInstructionProfile.snap(active.instructionProfile, "core-b", invocation)
  for (const [text, diagnostic] of [
    ["é".repeat(12_001), "24,000 UTF-8 byte"],
    ["unpaired \ud800", "valid UTF-8"],
    ["Include @[local](../shared.md)", "@includes or @file references"],
    ["Read @src/config.ts", "@includes or @file references"],
  ]) {
    const exit = await Effect.runPromise(Effect.scoped(GeminiInstructionProfile.open(first, text!)).pipe(Effect.exit))
    expect(Exit.isFailure(exit)).toBe(true)
    if (Exit.isFailure(exit)) expect(Cause.pretty(exit.cause)).toContain(diagnostic!)
    expect(existsSync(first.directory)).toBe(false)
  }
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    yield* GeminiInstructionProfile.open(first, "é".repeat(12_000))
    expect(yield* Effect.promise(() => readFile(first.file, "utf8"))).toBe("é".repeat(12_000))
    expect((yield* Effect.promise(() => stat(first.file))).size).toBe(GeminiInstructionProfile.MAX_INSTRUCTION_BYTES)
    expect((yield* Effect.promise(() => stat(first.file))).mode & 0o777).toBe(0o600)
    expect((yield* Effect.promise(() => stat(first.directory))).mode & 0o777).toBe(0o700)
    expect(Exit.isFailure(yield* Effect.scoped(GeminiInstructionProfile.open(first, "replacement")).pipe(Effect.exit))).toBe(true)
    yield* Effect.scoped(Effect.gen(function* () {
      yield* GeminiInstructionProfile.open(second, "Independent Session B")
      expect(yield* Effect.promise(() => readFile(second.file, "utf8"))).toBe("Independent Session B")
      expect(yield* Effect.promise(() => readFile(first.file, "utf8"))).toBe("é".repeat(12_000))
    }))
    expect(existsSync(second.file)).toBe(false)
    expect(existsSync(first.file)).toBe(true)
  })))
  expect(existsSync(first.file)).toBe(false)
  expect(existsSync(second.file)).toBe(false)
})
