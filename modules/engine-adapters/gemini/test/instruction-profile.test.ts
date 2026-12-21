import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { existsSync } from "node:fs"
import { mkdir, readFile, rename, stat, symlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { Cause, Effect, Exit } from "effect"
import { GeminiInstructionProfile } from "../src/instruction-profile"
import { fixture } from "./fixture/process"
import { mapping, ref } from "./fixture/selection"

// Frozen v1 serialization from 3d5ef87, blob abf36c7daa04bfdec546ea239aeb5a931443082c.
const V1_PREIMAGE = '{"version":1,"root":"/fixture/profiles","scope":["core-a","/fixture/native"],"executable":"/fixture/agy","canonical":["fixture-google","fixture-canonical-model","fixture-canonical-variant"],"native":["fixture-pro","high"]}'
const MANAGED_SOURCE = '---\nname: <agent-name>\ndescription: Run the current Orchestra Core turn.\nmainAgent: true\nsubagent: false\ntools: []\ncommandExecutionPolicy: "off"\ninheritMcp: false\ninheritCustomizations: false\nexcludeDefaultComponents: false\nskills: []\nplugins: []\nrules:\n  - <rule-file>\n---\n\n# System Prompt\n\nFollow the current Orchestra Core instructions supplied by the explicitly bound rule.\n'

test.skipIf(process.platform !== "linux")("managed Gemini profile binds its policy and Core workspace without changing legacy v1 identity", () => {
  const invocation = { executable: "/fixture/agy", cwd: "/fixture/native", canonical: ref, native: mapping.native }
  const legacy = GeminiInstructionProfile.snap({ root: "/fixture/profiles" }, "core-a", invocation)
  expect(legacy.identity).toBe(createHash("sha256").update(V1_PREIMAGE).digest("hex"))
  expect(legacy.file).toBe(path.join(legacy.directory, "AGENTS.md"))
  expect(Object.hasOwn(legacy, "agentName")).toBe(false)
  expect(Object.hasOwn(legacy, "ruleFile")).toBe(false)

  const options = { root: "/fixture/profiles", mode: "managed" as const, coreWorkspace: "/fixture/core" }
  const managed = GeminiInstructionProfile.snap(options, "core-a", invocation)
  const scopeHash = createHash("sha256").update('["core-a","/fixture/native"]').digest("hex")
  const agentName = `orchestra-core-${scopeHash.slice(0, 32)}`
  expect(managed.agentName).toBe(agentName)
  expect(managed.directory).toBe(path.join(options.root, scopeHash))
  expect(managed.directory).toBe(legacy.directory)
  expect(managed.file).toBe(path.join(managed.directory, ".agents", "agents", `${agentName}.md`))
  expect(managed.ruleFile).toBe(path.join(managed.directory, "AGENTS.md"))
  expect(managed.identity).toBe(createHash("sha256").update(JSON.stringify({
    version: 3, mode: "managed", root: "/fixture/profiles", scope: ["core-a", "/fixture/native"],
    coreWorkspace: "/fixture/core", executable: "/fixture/agy",
    canonical: ["fixture-google", "fixture-canonical-model", "fixture-canonical-variant"],
    native: ["fixture-pro", "high"], source: MANAGED_SOURCE.replace("<agent-name>", agentName)
      .replace("<rule-file>", JSON.stringify(managed.ruleFile)),
  })).digest("hex"))
  expect(managed.identity).not.toBe(legacy.identity)
  expect(GeminiInstructionProfile.binding(managed, "native-a"))
    .not.toBe(GeminiInstructionProfile.binding(legacy, "native-a"))
  expect(Object.isFrozen(managed)).toBe(true)
  expect(GeminiInstructionProfile.snap({ ...options }, "core-a", { ...invocation })).toEqual(managed)
  const otherCore = GeminiInstructionProfile.snap({ ...options, coreWorkspace: "/fixture/other-core" }, "core-a", invocation)
  expect(otherCore.identity).not.toBe(managed.identity)
  expect(otherCore.file).toBe(managed.file)
  for (const changed of [
    { ...invocation, cwd: "/fixture/other-native" },
    { ...invocation, executable: "/fixture/other-agy" },
    { ...invocation, canonical: { ...ref, variant: undefined } },
    { ...invocation, native: { ...mapping.native, model: "fixture-other-model" } },
    { ...invocation, native: { ...mapping.native, thoughtLevel: "low" } },
  ]) expect(GeminiInstructionProfile.snap(options, "core-a", changed).identity).not.toBe(managed.identity)
  expect(GeminiInstructionProfile.snap(options, "core-b", invocation).agentName).not.toBe(managed.agentName)
  expect(() => GeminiInstructionProfile.snap({ ...options, coreWorkspace: "relative-core" }, "core-a", invocation))
    .toThrow("explicit absolute paths")
  expect(() => GeminiInstructionProfile.snap({ ...options, root: "/fixture/native/profiles" }, "core-a", invocation))
    .toThrow("outside")
})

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

test.skipIf(process.platform !== "linux")("managed Gemini keeps a static agent, refreshes its explicit rule across A/B and removes only its owned files", async () => {
  await using active = await fixture("normal")
  const options = { ...active.instructionProfile, mode: "managed" as const, coreWorkspace: `${active.directory}-core` }
  const invocation = { executable: active.executable, cwd: active.directory, canonical: ref, native: mapping.native }
  const profile = GeminiInstructionProfile.snap(options, "core-a", invocation)
  const neighbor = path.join(path.dirname(profile.file), "owner-neighbor.md")
  const nativeOwner = path.join(active.directory, "native-owner")
  await writeFile(nativeOwner, "NATIVE_OWNER_FIXTURE")
  const source = MANAGED_SOURCE.replace("<agent-name>", profile.agentName!)
    .replace("<rule-file>", JSON.stringify(profile.ruleFile))

  for (const text of ["  CURRENT_CORE_CONTEXT_A\nOlá, ação. 🚀\n\n# Current section\n", "é".repeat(12_000)]) {
    const next = GeminiInstructionProfile.snap(options, "core-a", invocation)
    expect(next).toEqual(profile)
    await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      yield* GeminiInstructionProfile.open(next, text)
      expect(yield* Effect.promise(() => readFile(next.file, "utf8"))).toBe(source)
      expect(yield* Effect.promise(() => readFile(next.ruleFile!, "utf8"))).toBe(text)
      expect((yield* Effect.promise(() => stat(next.file))).size).toBe(Buffer.byteLength(source, "utf8"))
      expect((yield* Effect.promise(() => stat(next.ruleFile!))).size).toBe(Buffer.byteLength(text, "utf8"))
      expect((yield* Effect.promise(() => stat(next.file))).mode & 0o777).toBe(0o600)
      expect((yield* Effect.promise(() => stat(next.ruleFile!))).mode & 0o777).toBe(0o600)
      for (const directory of [next.directory, path.join(next.directory, ".agents"), path.dirname(next.file)])
        expect((yield* Effect.promise(() => stat(directory))).mode & 0o777).toBe(0o700)
      expect(existsSync(path.join(next.directory, "AGENTS.md"))).toBe(true)
      yield* Effect.promise(() => writeFile(neighbor, "UNOWNED_NEIGHBOR_FIXTURE"))
      const collision = yield* Effect.scoped(GeminiInstructionProfile.open(next, "replacement")).pipe(Effect.exit)
      expect(Exit.isFailure(collision)).toBe(true)
      if (Exit.isFailure(collision)) expect(Cause.pretty(collision.cause)).toContain("already exists")
      expect(yield* Effect.promise(() => readFile(next.file, "utf8"))).toBe(source)
      expect(yield* Effect.promise(() => readFile(next.ruleFile!, "utf8"))).toBe(text)
    })))
    expect(existsSync(next.file)).toBe(false)
    expect(existsSync(next.ruleFile!)).toBe(false)
    expect(await readFile(neighbor, "utf8")).toBe("UNOWNED_NEIGHBOR_FIXTURE")
    expect(await readFile(nativeOwner, "utf8")).toBe("NATIVE_OWNER_FIXTURE")
  }
  await writeFile(profile.ruleFile!, "PREEXISTING_RULE_OWNER")
  const ruleCollision = await Effect.runPromise(Effect.scoped(GeminiInstructionProfile.open(profile, "replacement")).pipe(Effect.exit))
  expect(Exit.isFailure(ruleCollision)).toBe(true)
  expect(existsSync(profile.file)).toBe(false)
  expect(await readFile(profile.ruleFile!, "utf8")).toBe("PREEXISTING_RULE_OWNER")
})

test.skipIf(process.platform !== "linux")("managed Gemini validates canonical text before writes and refuses a non-owned directory", async () => {
  await using active = await fixture("normal")
  const profile = GeminiInstructionProfile.snap({ ...active.instructionProfile, mode: "managed", coreWorkspace: `${active.directory}-core` },
    "core-a", { executable: active.executable, cwd: active.directory, canonical: ref, native: mapping.native })
  for (const [text, diagnostic] of [
    ["é".repeat(12_001), "24,000 UTF-8 byte"],
    ["unpaired \ud800", "valid UTF-8"],
    ["Read @src/config.ts", "@includes or @file references"],
  ]) {
    const exit = await Effect.runPromise(Effect.scoped(GeminiInstructionProfile.open(profile, text!)).pipe(Effect.exit))
    expect(Exit.isFailure(exit)).toBe(true)
    if (Exit.isFailure(exit)) expect(Cause.pretty(exit.cause)).toContain(diagnostic!)
    expect(existsSync(profile.directory)).toBe(false)
  }
  await mkdir(profile.directory, { recursive: true, mode: 0o700 })
  await symlink(active.directory, path.join(profile.directory, ".agents"))
  const refused = await Effect.runPromise(Effect.scoped(GeminiInstructionProfile.open(profile, "CURRENT_CORE_CONTEXT")).pipe(Effect.exit))
  expect(Exit.isFailure(refused)).toBe(true)
  if (Exit.isFailure(refused)) expect(Cause.pretty(refused.cause)).toContain("preparation failed")
  expect(existsSync(path.join(active.directory, "agents"))).toBe(false)
})

test.skipIf(process.platform !== "linux")("managed Gemini cleanup checks both source inodes and preserves replacement files", async () => {
  await using active = await fixture("normal")
  for (const kind of ["file", "ruleFile"] as const) {
    const profile = GeminiInstructionProfile.snap({ ...active.instructionProfile, mode: "managed", coreWorkspace: `${active.directory}-core` },
      `core-${kind}`, { executable: active.executable, cwd: active.directory, canonical: ref, native: mapping.native })
    const file = profile[kind]!
    const moved = `${file}.original`
    const exit = await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      yield* GeminiInstructionProfile.open(profile, "CURRENT_CORE_CONTEXT")
      yield* Effect.promise(() => rename(file, moved))
      yield* Effect.promise(() => writeFile(file, "NEW_OWNER_FIXTURE"))
    })).pipe(Effect.exit))
    expect(Exit.isFailure(exit)).toBe(true)
    if (Exit.isFailure(exit)) expect(Cause.pretty(exit.cause)).toContain("cleanup failed")
    expect(await readFile(file, "utf8")).toBe("NEW_OWNER_FIXTURE")
    expect(await readFile(moved, "utf8")).toBe(kind === "ruleFile" ? "CURRENT_CORE_CONTEXT"
      : MANAGED_SOURCE.replace("<agent-name>", profile.agentName!).replace("<rule-file>", JSON.stringify(profile.ruleFile)))
    expect(existsSync(kind === "file" ? profile.ruleFile! : profile.file)).toBe(false)
  }
})

