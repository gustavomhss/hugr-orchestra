import { afterAll, expect, test } from "bun:test"
import { chmodSync, linkSync, mkdirSync, mkdtempSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs"
import { rm } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { CredentialCipher } from "@orchestra/core/credential/cipher"

const root = mkdtempSync(path.join(os.tmpdir(), "orchestra-file-key-"))
afterAll(() => rm(root, { recursive: true, force: true }))
const key = Buffer.alloc(32, 7)
const encoded = key.toString("base64")

test("creates and reuses a private key without replacing it", () => {
  const file = path.join(root, "new.key")
  const first = CredentialCipher.loadFileKey(file)
  expect(first).toHaveLength(32)
  expect(CredentialCipher.loadFileKey(file)).toEqual(first)
  if (process.platform !== "win32") expect(statSync(file).mode & 0o777).toBe(0o600)
})

test("reads a restored private key and refuses malformed or oversized files", () => {
  const file = path.join(root, "restored.key")
  writeFileSync(file, encoded, { mode: 0o600 })
  expect(CredentialCipher.loadFileKey(file)).toEqual(key)
  writeFileSync(file, "invalid")
  expect(() => CredentialCipher.loadFileKey(file)).toThrow("not 32 bytes")
  expect(readFileSync(file, "utf8")).toBe("invalid")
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
