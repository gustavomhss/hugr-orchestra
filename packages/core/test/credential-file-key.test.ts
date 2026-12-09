import { afterAll, expect, test } from "bun:test"
import { chmodSync, linkSync, mkdirSync, mkdtempSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs"
import { rm } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { CredentialCipher } from "@orchestra/core/credential/cipher"
import { protectPrivatePath } from "../src/credential/windows-acl"
import { Effect } from "effect"
import { createHash } from "node:crypto"

const root = mkdtempSync(path.join(os.tmpdir(), "orchestra-file-key-"))
afterAll(() => rm(root, { recursive: true, force: true }))
const key = Buffer.alloc(32, 7)
const encoded = key.toString("base64")

test("creates and reuses a private key without replacing it", async () => {
  const file = path.join(root, "new.key")
  const first = await Effect.runPromise(CredentialCipher.initializeFileKey(file))
  expect(first).toHaveLength(32)
  expect(CredentialCipher.loadFileKey(file)).toEqual(first)
  if (process.platform !== "win32") expect(statSync(file).mode & 0o777).toBe(0o600)
})

test("reads a restored private key and refuses malformed or oversized files", () => {
  const file = path.join(root, "restored.key")
  writeFileSync(file, encoded, { mode: 0o600 })
  // POSIX mode bits do not establish confidentiality on Windows. A restored fixture must carry the same protected
  // file DACL required of a provisioned production key before synchronous consumers may open it.
  if (process.platform === "win32") protectPrivatePath(file, "file")
  expect(CredentialCipher.loadFileKey(file)).toEqual(key)
  writeFileSync(file, "invalid")
  expect(() => CredentialCipher.loadFileKey(file)).toThrow("not 32 bytes")
  expect(readFileSync(file, "utf8")).toBe("invalid")
  writeFileSync(file, encoded + "#")
  expect(() => CredentialCipher.loadFileKey(file)).toThrow("invalid base64")
  writeFileSync(file, encoded + " ".repeat(129))
  expect(() => CredentialCipher.loadFileKey(file)).toThrow("maximum encoded key size")
})

test("rejects directories rather than reading or replacing them", () => {
  const file = path.join(root, "directory.key")
  mkdirSync(file)
  expect(() => CredentialCipher.loadFileKey(file)).toThrow("regular file")
  expect(statSync(file).isDirectory()).toBe(true)
})

test.skipIf(process.platform === "win32")("refuses existing group-readable keys and recovers the original after fixing permissions", () => {
  const file = path.join(root, "public.key")
  writeFileSync(file, encoded, { mode: 0o600 })
  chmodSync(file, 0o644)
  expect(() => CredentialCipher.loadFileKey(file)).toThrow("no group or other permissions")
  expect(readFileSync(file, "utf8")).toBe(encoded)
  chmodSync(file, 0o600)
  expect(CredentialCipher.loadFileKey(file)).toEqual(key)
})

test.skipIf(process.platform === "win32")("refuses symlink and hardlink aliases without changing the original key", () => {
  const file = path.join(root, "original.key")
  writeFileSync(file, encoded, { mode: 0o600 })
  const symlink = path.join(root, "symlink.key")
  symlinkSync(file, symlink)
  expect(() => CredentialCipher.loadFileKey(symlink)).toThrow("regular file")
  const hardlink = path.join(root, "hardlink.key")
  linkSync(file, hardlink)
  expect(() => CredentialCipher.loadFileKey(hardlink)).toThrow("additional links")
  expect(() => CredentialCipher.loadFileKey(file)).toThrow("additional links")
  expect(readFileSync(file, "utf8")).toBe(encoded)
})

test("serializes initialization without overwriting an existing key", async () => {
  const dir = path.join(root, "concurrent")
  const file = path.join(dir, "credential.key")
  const results = await Promise.all(Array.from({ length: 12 }, () => Effect.runPromise(CredentialCipher.initializeFileKey(file))))
  expect(new Set(results.map(value => value.toString("base64"))).size).toBe(1)
  expect(CredentialCipher.loadFileKey(file)).toEqual(results[0]!)
  expect(statSync(file).nlink).toBe(1)
})

test("recovers a completed publication whose owner stopped before unlinking the staging alias", async () => {
  const dir = path.join(root, "recover-publication")
  const file = path.join(dir, "credential.key")
  const expected = await Effect.runPromise(CredentialCipher.initializeFileKey(file))
  const identity = createHash("sha256").update(path.basename(file)).digest("hex")
  const staged = path.join(dir, ".credential-key-locks", `${identity}.pending`)
  linkSync(file, staged)
  expect(statSync(file).nlink).toBe(2)
  expect(await Effect.runPromise(CredentialCipher.initializeFileKey(file))).toEqual(expected)
  expect(statSync(file).nlink).toBe(1)
})

test("a missing file cannot be minted by synchronous consumers or beside sealed credentials", async () => {
  const dir = path.join(root, "missing-sealed")
  mkdirSync(dir, { mode: 0o700 })
  const file = path.join(dir, "credential.key")
  expect(() => CredentialCipher.loadFileKey(file)).toThrow()
  writeFileSync(path.join(dir, "mcp-auth.json"), '{"token":"enc:v1:sealed"}')
  await expect(Effect.runPromise(CredentialCipher.initializeFileKey(file))).rejects.toThrow("Restore the key file")
  expect(() => statSync(file)).toThrow()
})

test.skipIf(process.platform === "win32")("refuses a group-writable key directory", async () => {
  const dir = path.join(root, "shared-dir")
  mkdirSync(dir, { mode: 0o700 })
  chmodSync(dir, 0o770)
  await expect(Effect.runPromise(CredentialCipher.initializeFileKey(path.join(dir, "credential.key")))).rejects.toThrow("not writable by group or others")
})
