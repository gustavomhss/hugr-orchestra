import { expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { readFile, rename, stat, writeFile } from "node:fs/promises"
import path from "node:path"
import { Effect, Exit } from "effect"
import { ZCodeInstructionProfile } from "../src/instruction-profile"
import { transportFixture } from "./fixture/transport"

test.skipIf(process.platform !== "linux")("isolated profile scopes own separate instructions and native configuration through cleanup", async () => {
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const fixture = yield* Effect.acquireRelease(
      Effect.promise(() => transportFixture("normal")),
      (owned) => Effect.promise(() => owned[Symbol.asyncDispose]()),
    )
    const workspace = { workspacePath: fixture.directory, workspaceKey: fixture.directory }
    const first = ZCodeInstructionProfile.snap(fixture.instructionProfile, fixture.env, "core-session-a", "native-session-a", workspace)
    const second = ZCodeInstructionProfile.snap(fixture.instructionProfile, fixture.env, "core-session-b", "native-session-b", workspace)
    expect(first.home).not.toBe(second.home)
    expect(first.identity).not.toBe(second.identity)
    expect(first.configFile).toBe(path.join(first.home, ".zcode", "cli", "config.json"))
    expect(first.configFile).not.toBe(second.configFile)
    expect(ZCodeInstructionProfile.snap(fixture.instructionProfile, fixture.env, "core-session-a", "native-session-a", workspace))
      .toEqual(first)
    expect(Exit.isFailure(yield* Effect.scoped(ZCodeInstructionProfile.open(first, "unpaired \ud800")).pipe(Effect.exit))).toBe(true)
    expect(existsSync(first.file)).toBe(false)
    expect(existsSync(first.configFile)).toBe(false)
    yield* Effect.scoped(Effect.gen(function* () {
      yield* ZCodeInstructionProfile.open(first, "SESSION_A_CANONICAL_INSTRUCTIONS")
      yield* Effect.scoped(Effect.gen(function* () {
        yield* ZCodeInstructionProfile.open(second, "SESSION_B_CANONICAL_INSTRUCTIONS")
        expect(yield* Effect.promise(() => readFile(first.file, "utf8"))).toBe("SESSION_A_CANONICAL_INSTRUCTIONS")
        expect(yield* Effect.promise(() => readFile(second.file, "utf8"))).toBe("SESSION_B_CANONICAL_INSTRUCTIONS")
        for (const profile of [first, second]) {
          expect(JSON.parse(yield* Effect.promise(() => readFile(profile.configFile, "utf8")))).toEqual({
            plugins: { enabled: false }, hooks: { enabled: false, events: {} }, features: { mcp: false },
          })
          expect((yield* Effect.promise(() => stat(profile.configFile))).mode & 0o777).toBe(0o600)
          expect((yield* Effect.promise(() => stat(path.dirname(profile.configFile)))).mode & 0o777).toBe(0o700)
        }
        expect((yield* Effect.promise(() => stat(first.file))).mode & 0o777).toBe(0o600)
        expect((yield* Effect.promise(() => stat(second.home))).mode & 0o777).toBe(0o700)
        expect(existsSync(fixture.instructionProfile.credentialsFile)).toBe(false)
        expect(existsSync(fixture.instructionProfile.builtinProviderConfig)).toBe(false)
        expect(existsSync(fixture.instructionProfile.personalProviderConfig)).toBe(false)
      }))
      expect(existsSync(second.file)).toBe(false)
      expect(existsSync(second.configFile)).toBe(false)
      expect(existsSync(first.configFile)).toBe(true)
      expect(yield* Effect.promise(() => readFile(first.file, "utf8"))).toBe("SESSION_A_CANONICAL_INSTRUCTIONS")
    }))
    expect(existsSync(first.file)).toBe(false)
    expect(existsSync(second.file)).toBe(false)
    expect(existsSync(first.configFile)).toBe(false)
    expect(existsSync(second.configFile)).toBe(false)
  })))
})

test.skipIf(process.platform !== "linux")("isolated profile cleanup preserves a replacement native config and reports the ownership failure", async () => {
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const fixture = yield* Effect.acquireRelease(
      Effect.promise(() => transportFixture("normal")),
      (owned) => Effect.promise(() => owned[Symbol.asyncDispose]()),
    )
    const profile = ZCodeInstructionProfile.snap(fixture.instructionProfile, fixture.env, "core-session", "native-session",
      { workspacePath: fixture.directory, workspaceKey: fixture.directory })
    const result = yield* Effect.scoped(Effect.gen(function* () {
      yield* ZCodeInstructionProfile.open(profile, "OWNED_INSTRUCTIONS")
      yield* Effect.promise(async () => {
        await rename(profile.configFile, profile.configFile + ".owned")
        await writeFile(profile.configFile, "CALLER_OWNED_CONFIG")
      })
    })).pipe(Effect.exit)
    expect(Exit.isFailure(result)).toBe(true)
    expect(yield* Effect.promise(() => readFile(profile.configFile, "utf8"))).toBe("CALLER_OWNED_CONFIG")
    expect(existsSync(profile.file)).toBe(false)
  })))
})
