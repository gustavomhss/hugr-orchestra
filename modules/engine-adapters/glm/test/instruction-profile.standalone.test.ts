import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { existsSync } from "node:fs"
import fs from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Effect } from "effect"
import { ZCodeInstructionProfile } from "../src/instruction-profile"

// Frozen serialized contracts, independent of snap's current object construction. V2 is from
// instruction-profile.ts at 3d5ef87 (blob f2d9378af79fbe178fe9a67ea449bf08056cf2ad).
const V2_PREIMAGE = "{\"version\":2,\"configuration\":\"isolated\",\"paths\":{\"root\":\"/fixture/profiles\",\"storageRoot\":\"/fixture/storage\",\"sessionDatabase\":\"/fixture/sessions.sqlite\",\"credentialsFile\":\"/fixture/credentials.json\",\"builtinProviderConfig\":\"/fixture/builtin.json\",\"personalProviderConfig\":\"/fixture/personal.json\"},\"scope\":[\"core-existing\",\"native-existing\",\"/fixture/workspace\",\"/fixture/workspace\"],\"nativeConfig\":\"{\\\"plugins\\\":{\\\"enabled\\\":false},\\\"hooks\\\":{\\\"enabled\\\":false,\\\"events\\\":{}},\\\"features\\\":{\\\"mcp\\\":false}}\\n\"}"
const V3_PREIMAGE = "{\"version\":3,\"configuration\":\"standalone\",\"paths\":{\"root\":\"/fixture/profiles\",\"storageRoot\":\"/fixture/storage\",\"sessionDatabase\":\"/fixture/sessions.sqlite\",\"personalProviderConfig\":\"/fixture/personal.json\",\"nativeDataRoot\":\"/fixture/native\",\"coreWorkspace\":\"/fixture/core-workspace\",\"nativeExecutable\":\"/fixture/orchestra-zcode\"},\"scope\":[\"core-existing\",\"native-existing\",\"/fixture/workspace\",\"/fixture/workspace\"],\"nativeConfig\":\"{\\\"plugins\\\":{\\\"enabled\\\":false},\\\"hooks\\\":{\\\"enabled\\\":false,\\\"events\\\":{}},\\\"features\\\":{\\\"mcp\\\":false}}\\n\"}"
const workspace = { workspacePath: "/fixture/workspace", workspaceKey: "/fixture/workspace" }
const isolated = {
  configuration: "isolated" as const,
  root: "/fixture/profiles", storageRoot: "/fixture/storage", sessionDatabase: "/fixture/sessions.sqlite",
  credentialsFile: "/fixture/credentials.json", builtinProviderConfig: "/fixture/builtin.json",
  personalProviderConfig: "/fixture/personal.json",
}
function standalone(directory: string) {
  return {
    configuration: "standalone" as const,
    root: path.join(directory, "profiles"), storageRoot: path.join(directory, "storage"),
    sessionDatabase: path.join(directory, "sessions.sqlite"), personalProviderConfig: path.join(directory, "personal.json"),
    nativeDataRoot: path.join(directory, "native"), coreWorkspace: path.join(directory, "core-workspace"),
    nativeExecutable: path.join(directory, "orchestra-zcode"),
  }
}

test.skipIf(process.platform !== "linux")("standalone v3 binds native ownership while preserving the exact existing isolated v2 identity and physical HOME", () => {
  const legacy = ZCodeInstructionProfile.snap(isolated, {}, "core-existing", "native-existing", workspace)
  expect(legacy.identity).toBe(createHash("sha256").update(V2_PREIMAGE).digest("hex"))
  const options = standalone("/fixture")
  const current = ZCodeInstructionProfile.snap(options, {}, "core-existing", "native-existing", workspace)
  expect(current.identity).toBe(createHash("sha256").update(V3_PREIMAGE).digest("hex"))
  expect(current.identity).not.toBe(legacy.identity)
  expect(current.home).toBe(legacy.home)
  expect(current.file).toBe(legacy.file)
  expect(current.configFile).toBe(legacy.configFile)
  expect(ZCodeInstructionProfile.snap(options, { OWNER_HINT: "unchanged-native-owner" },
    "core-existing", "native-existing", workspace).identity).toBe(current.identity)
  for (const key of ["nativeDataRoot", "coreWorkspace", "nativeExecutable"] as const) {
    const changed = ZCodeInstructionProfile.snap({ ...options, [key]: options[key] + "-changed" }, {},
      "core-existing", "native-existing", workspace)
    expect(changed.identity, key).not.toBe(current.identity)
    expect(changed.home, key).toBe(current.home)
  }
  expect(legacy.env.ZCODE_CREDENTIALS_FILE).toBe(isolated.credentialsFile)
  expect(legacy.env.ZCODE_BUILTIN_PROVIDER_CONFIG_FILE).toBe(isolated.builtinProviderConfig)
  expect(legacy.env.ZCODE_DATA_BASE_DIR).toBeUndefined()
})

test.skipIf(process.platform !== "linux")("standalone A/B profiles preserve native account and provider ownership and remove both owned files after each scope", async () => {
  const directory = await fs.mkdtemp(path.join(tmpdir(), "zcode-standalone-profile-"))
  try {
    const options = standalone(directory)
    const nativeMarker = path.join(options.nativeDataRoot, "fixture-native-owner")
    await fs.mkdir(options.nativeDataRoot, { recursive: true })
    await fs.writeFile(nativeMarker, "NATIVE_OWNER_FIXTURE")
    await fs.writeFile(options.personalProviderConfig, "PERSONAL_PROVIDER_OWNER_FIXTURE")
    const ownerHome = path.join(directory, "owner-home")
    const env = {
      HOME: ownerHome, USERPROFILE: ownerHome, PATH: "/owner/bin", OWNER_AUTH_HINT: "fixture-owner-value",
      ZCODE_DATA_BASE_DIR: options.nativeDataRoot, ZCODE_SESSION_DB: options.sessionDatabase,
    }
    const nativeWorkspace = { workspacePath: path.join(directory, "workspace"), workspaceKey: path.join(directory, "workspace") }
    const profile = ZCodeInstructionProfile.snap(options, env, "core-session", "native-session", nativeWorkspace)
    expect(Object.isFrozen(profile)).toBe(true)
    expect(Object.isFrozen(profile.env)).toBe(true)
    expect(profile.env).toMatchObject({
      HOME: profile.home, USERPROFILE: profile.home, PATH: "/owner/bin", OWNER_AUTH_HINT: "fixture-owner-value",
      ZCODE_DATA_BASE_DIR: options.nativeDataRoot, ZCODE_STORAGE_DIR: options.storageRoot,
      ZCODE_SESSION_DB_PATH: options.sessionDatabase, ZCODE_PERSONAL_PROVIDER_CONFIG_FILE: options.personalProviderConfig,
    })
    expect(profile.env.ZCODE_SESSION_DB).toBeUndefined()
    expect(profile.env.ZCODE_CREDENTIALS_FILE).toBeUndefined()
    expect(profile.env.ZCODE_BUILTIN_PROVIDER_CONFIG_FILE).toBeUndefined()
    expect(env.HOME).toBe(ownerHome)
    expect(env.ZCODE_SESSION_DB).toBe(options.sessionDatabase)
    expect(profile.home.startsWith(options.root + path.sep)).toBe(true)
    expect(profile.file).toBe(path.join(profile.home, ".zcode", "AGENTS.md"))
    expect(profile.configFile).toBe(path.join(profile.home, ".zcode", "cli", "config.json"))

    for (const text of ["CURRENT_CORE_CONTEXT_A\n", "CURRENT_CORE_CONTEXT_B\n"]) {
      const next = ZCodeInstructionProfile.snap(options, env, "core-session", "native-session", nativeWorkspace)
      expect(next).toEqual(profile)
      await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
        yield* ZCodeInstructionProfile.open(next, text)
        expect(yield* Effect.promise(() => fs.readFile(next.file, "utf8"))).toBe(text)
        expect(JSON.parse(yield* Effect.promise(() => fs.readFile(next.configFile, "utf8")))).toEqual({
          plugins: { enabled: false }, hooks: { enabled: false, events: {} }, features: { mcp: false },
        })
        expect((yield* Effect.promise(() => fs.stat(next.file))).mode & 0o777).toBe(0o600)
        expect((yield* Effect.promise(() => fs.stat(next.configFile))).mode & 0o777).toBe(0o600)
        expect((yield* Effect.promise(() => fs.stat(next.home))).mode & 0o777).toBe(0o700)
      })))
      expect(existsSync(next.file)).toBe(false)
      expect(existsSync(next.configFile)).toBe(false)
      expect(await fs.readFile(nativeMarker, "utf8")).toBe("NATIVE_OWNER_FIXTURE")
      expect(await fs.readFile(options.personalProviderConfig, "utf8")).toBe("PERSONAL_PROVIDER_OWNER_FIXTURE")
      expect(existsSync(options.sessionDatabase)).toBe(false)
      expect(existsSync(options.storageRoot)).toBe(false)
    }
  } finally {
    await fs.rm(directory, { recursive: true, force: true })
  }
})

test.skipIf(process.platform !== "linux")("standalone rejects conflicting native routing overrides and relative ownership paths", () => {
  const options = standalone("/fixture")
  for (const env of [
    { ZCODE_DATA_BASE_DIR: "/different/native" },
    { ZCODE_STORAGE_DIR: "/different/storage" },
    { ZCODE_SESSION_DB_PATH: "/different/sessions.sqlite" },
    { ZCODE_SESSION_DB: "/different/sessions.sqlite" },
    { ZCODE_PERSONAL_PROVIDER_CONFIG_FILE: "/different/personal.json" },
    { ZCODE_CREDENTIALS_FILE: "/fixture/native/credentials.json" },
    { ZCODE_BUILTIN_PROVIDER_CONFIG_FILE: "/fixture/builtin.json" },
  ]) expect(() => ZCodeInstructionProfile.snap(options, env, "core-existing", "native-existing", workspace))
    .toThrow("Conflicting ZCode instruction profile environment")

  for (const key of ["nativeDataRoot", "coreWorkspace", "nativeExecutable"] as const)
    expect(() => ZCodeInstructionProfile.snap({ ...options, [key]: "relative-path" }, {},
      "core-existing", "native-existing", workspace)).toThrow("explicit absolute paths")
  expect(() => ZCodeInstructionProfile.snap(isolated, { ZCODE_DATA_BASE_DIR: "/fixture/native" },
    "core-existing", "native-existing", workspace)).toThrow("Conflicting ZCode instruction profile environment")
})
