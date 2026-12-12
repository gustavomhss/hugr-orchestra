import { expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { readFile, stat } from "node:fs/promises"
import { Effect, Exit } from "effect"
import { ZCodeInstructionProfile } from "../src/instruction-profile"
import { transportFixture } from "./fixture/transport"

test.skipIf(process.platform !== "linux")("isolated instruction scopes coexist for different sessions and clean up only their own source", async () => {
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
    expect(ZCodeInstructionProfile.snap(fixture.instructionProfile, fixture.env, "core-session-a", "native-session-a", workspace))
      .toEqual(first)
    expect(Exit.isFailure(yield* Effect.scoped(ZCodeInstructionProfile.open(first, "unpaired \ud800")).pipe(Effect.exit))).toBe(true)
    expect(existsSync(first.file)).toBe(false)
    yield* Effect.scoped(Effect.gen(function* () {
      yield* ZCodeInstructionProfile.open(first, "SESSION_A_CANONICAL_INSTRUCTIONS")
      yield* Effect.scoped(Effect.gen(function* () {
        yield* ZCodeInstructionProfile.open(second, "SESSION_B_CANONICAL_INSTRUCTIONS")
        expect(yield* Effect.promise(() => readFile(first.file, "utf8"))).toBe("SESSION_A_CANONICAL_INSTRUCTIONS")
        expect(yield* Effect.promise(() => readFile(second.file, "utf8"))).toBe("SESSION_B_CANONICAL_INSTRUCTIONS")
        expect((yield* Effect.promise(() => stat(first.file))).mode & 0o777).toBe(0o600)
        expect((yield* Effect.promise(() => stat(second.home))).mode & 0o777).toBe(0o700)
        expect(existsSync(fixture.instructionProfile.credentialsFile)).toBe(false)
        expect(existsSync(fixture.instructionProfile.builtinProviderConfig)).toBe(false)
        expect(existsSync(fixture.instructionProfile.personalProviderConfig)).toBe(false)
      }))
      expect(existsSync(second.file)).toBe(false)
      expect(yield* Effect.promise(() => readFile(first.file, "utf8"))).toBe("SESSION_A_CANONICAL_INSTRUCTIONS")
    }))
    expect(existsSync(first.file)).toBe(false)
    expect(existsSync(second.file)).toBe(false)
  })))
})
