export * as CredentialCipher from "./cipher"

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto"
import { closeSync, constants, existsSync, fstatSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, realpathSync, unlinkSync, writeFileSync } from "node:fs"
import path from "node:path"
import { Context, Effect, Layer, Option } from "effect"
import { makeGlobalNode } from "../effect/app-node"
import { Flag } from "../flag/flag"
import { CredentialKeychain } from "./keychain"
import { Flock } from "../util/flock"
import { assertPrivatePath as assertWindowsPrivatePath, protectPrivatePath as protectWindowsPrivatePath } from "./windows-acl"

/**
 * Secrets at rest (stored credentials, MCP OAuth tokens) are sealed with AES-256-GCM under one 32-byte data key.
 * The key lives in the OS keychain; without one it lives in a private key file in the data directory. POSIX requires
 * owner-only mode; Windows requires a protected DACL granting access only to the current user, LocalSystem and local
 * Administrators. Sealed text is `enc:v1:` plus base64 of iv, auth tag and ciphertext, so plaintext written before
 * encryption stays readable.
 *
 * The key is process-wide state because the credential column seals and opens synchronously inside drizzle's row
 * mapping. The layer initializes it; the synchronous override only opens an already provisioned file.
 */
export const PREFIX = "enc:v1:"
const KEYCHAIN = { service: "ai.hugr.orchestra", name: "credential-key" }

// The first key seals; every key is tried when opening, so rows sealed under the key-file fallback stay readable
// once the keychain answers again.
let loaded: Buffer[] | undefined

export const isSealed = (text: string) => text.startsWith(PREFIX)

export function seal(plain: string, key = keys()[0]) {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", key, iv)
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()])
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64")
}

/** Returns the plaintext, or undefined when no loaded key opens the sealed text. */
export function open(text: string) {
  const raw = Buffer.from(text.slice(PREFIX.length), "base64")
  return keys().reduce<string | undefined>((plain, key) => plain ?? attempt(key, raw), undefined)
}

export interface Interface {
  readonly seal: (plain: string) => string
  readonly open: (text: string) => string | undefined
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/CredentialCipher") {}

export const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    if (!loaded) loaded = yield* load()
    return Service.of({ seal: (plain) => seal(plain), open })
  }),
)

export const node = makeGlobalNode({ service: Service, layer, deps: [] })

function load() {
  return Effect.gen(function* () {
    const file = Flag.ORCHESTRA_CREDENTIAL_KEY_FILE
    if (file) {
      return [yield* initializeFileKey(file).pipe(Effect.orDie)]
    }
    const { Global } = yield* Effect.promise(() => import("../global"))
    const fallback = path.join(Global.Path.data, "credential.key")
    const keychain = yield* Effect.tryPromise((signal) => keychainKey(fallback, signal)).pipe(
      Effect.timeout("10 seconds"),
      Effect.option,
    )
    if (Option.isSome(keychain)) {
      const existing = existsSync(fallback) ? [yield* initializeFileKey(fallback, false).pipe(Effect.orDie)] : []
      return [keychain.value, ...existing]
    }
    yield* Effect.logWarning(
      "OS keychain unavailable: stored credentials are encrypted with a key file in the data directory, which is weaker",
      { path: fallback },
    )
    return [yield* initializeFileKey(fallback).pipe(Effect.orDie)]
  })
}

/**
 * A missing key file next to sealed data means the key was lost, not that this is a first start. Creating a new key
 * would seal new rows under it while every old row stays unreadable, so stop and say what to restore.
 */
export async function refuseNewKey(file: string) {
  if (existsSync(file)) return
  const dir = path.dirname(file)
  if (!(await hasSealedData(dir))) return
  throw new Error(
    `The credential key file ${file} is missing, but stored credentials in ${dir} are encrypted with it. Restore the key file or the OS keychain entry; a new key is not created because it could not open them.`,
  )
}

async function hasSealedData(dir: string) {
  const auth = path.join(dir, "mcp-auth.json")
  if (existsSync(auth) && readFileSync(auth, "utf8").includes(`"${PREFIX}`)) return true
  const db = path.join(dir, "orchestra.db")
  if (!existsSync(db) || typeof Bun === "undefined") return false
  const { Database } = await import("bun:sqlite")
  const sqlite = new Database(db, { readonly: true })
  try {
    return sqlite.query("SELECT 1 FROM credential WHERE value LIKE ? LIMIT 1").get(`${PREFIX}%`) !== null
  } catch (error) {
    // A database that has not been migrated yet has no credential table. Any other failure
    // (locked, unreadable, wrong shape) must not look like "nothing sealed": the caller would
    // mint a new key and leave the old rows unreadable.
    if (error instanceof Error && /no such table/i.test(error.message)) return false
    throw error
  } finally {
    sqlite.close()
  }
}

function keys() {
  if (loaded) return loaded
  const file = Flag.ORCHESTRA_CREDENTIAL_KEY_FILE
  if (!file) throw new Error("The credential key is not loaded; build the CredentialCipher layer first")
  loaded = [loadFileKey(file)]
  return loaded
}

async function keychainKey(fallback: string, signal: AbortSignal) {
  if (typeof Bun === "undefined") throw new Error("The OS keychain needs the Bun runtime")
  // Linux keychains are the Secret Service on the D-Bus session bus; without a bus (headless, CI, bare WSL) the
  // native lookup can stall for a long time before it fails, so skip it and use the key file.
  if (process.platform === "linux" && !process.env.DBUS_SESSION_BUS_ADDRESS) throw new Error("No Secret Service session bus")
  return CredentialKeychain.load({
    signal,
    beforeCreate: () => refuseNewKey(fallback),
    store: {
      get: () => Bun.secrets.get(KEYCHAIN),
      set: (value) => Bun.secrets.set({ ...KEYCHAIN, value }),
    },
  })
}

/** Serialize initializers with the existing crash-released OS lease; publish complete bytes without overwriting a winner. */
export const initializeFileKey = (requested: string, create = true) => Effect.scoped(Effect.gen(function* () {
  const directory = yield* Effect.try({ try: () => {
    const parent = path.dirname(path.resolve(requested))
    // Recursive mkdir reports whether this call actually created the path. Unlike a preceding existsSync probe, that
    // result cannot misclassify a directory that another actor creates between the check and the mkdir operation.
    const created = create && mkdirSync(parent, { recursive: true, mode: 0o700 }) !== undefined
    const canonical = realpathSync(parent)
    const info = lstatSync(canonical)
    if (!info.isDirectory()) throw new Error("Credential key directory must be a directory")
    if (process.platform === "win32") {
      // A directory created by this call is made stable immediately. A pre-existing or concurrently created directory
      // is never silently rewritten: it must already grant access only to the account, LocalSystem and Administrators.
      if (created) protectWindowsPrivatePath(canonical, "directory")
      else assertWindowsPrivatePath(canonical, "directory")
    } else if (info.uid !== process.getuid?.() || (info.mode & 0o022) !== 0) {
      throw new Error("Credential key directory must be owned by your user and not writable by group or others")
    }
    return canonical
  }, catch: (error) => error })
  const file = path.join(directory, path.basename(requested))
  const locks = path.join(directory, ".credential-key-locks")
  yield* Effect.try({ try: () => {
    let created = false
    try {
      // The parent is already canonical and present, so a non-recursive mkdir gives an atomic created-vs-existing
      // decision. EEXIST means the path must be validated before any ACL is rewritten.
      mkdirSync(locks, { mode: 0o700 })
      created = true
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error
    }
    const info = lstatSync(locks)
    if (!info.isDirectory()) throw new Error("Credential key lock directory must be a directory")
    if (process.platform === "win32") {
      // Validate before hardening an existing path, so an attacker-owned or broadly shared directory is never repaired
      // in place and then trusted. The protected DACL also gives a staged key private ACLs before bytes are written.
      if (!created) assertWindowsPrivatePath(locks, "directory")
      protectWindowsPrivatePath(locks, "directory")
    } else if (info.uid !== process.getuid?.() || (info.mode & 0o077) !== 0) {
      throw new Error("Credential key lock directory must be private")
    }
  }, catch: (error) => error })
  const identity = createHash("sha256").update(path.basename(file)).digest("hex")
  yield* Flock.exclusive(`credential-file:${identity}`, { dir: locks, timeoutMs: 10_000 })
  const staged = path.join(locks, `${identity}.pending`)
  // Refuse to mint or discard an unpublished recovery candidate when sealed data has lost its key.
  if (create) yield* Effect.tryPromise({ try: () => refuseNewKey(file), catch: (error) => error })
  return yield* Effect.try({ try: () => {
    const previous = present(staged)
    if (previous) {
      const destination = present(file)
      const own = previous.isFile() && (() => {
        if (process.platform === "win32") {
          assertWindowsPrivatePath(staged, "file")
          return true
        }
        return previous.uid === process.getuid?.() && (previous.mode & 0o077) === 0
      })()
      const published = destination?.isFile() && destination.dev === previous.dev && destination.ino === previous.ino
      if (!own || (previous.nlink !== 1 && !(published && previous.nlink === 2)))
        throw new Error("Credential key staging file is not private or has unexpected links")
      // A crash after link but before unlink leaves this exact alias; remove only the private staging name.
      unlinkSync(staged)
    }
    if (!present(file) && create) {
      const descriptor = openSync(staged, "wx", 0o600)
      try {
        // The staging directory is already protected, but an explicit protected file DACL prevents later parent ACL
        // changes from widening access after the inode is hard-linked into the data directory.
        if (process.platform === "win32") protectWindowsPrivatePath(staged, "file")
        writeFileSync(descriptor, randomBytes(32).toString("base64"))
        fsyncSync(descriptor)
      } finally { closeSync(descriptor) }
      try {
        // Hard-link publication is atomic and cannot replace an existing file, even from an older initializer.
        linkSync(staged, file)
      } catch (error) {
        if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error
      } finally { unlinkSync(staged) }
    }
    // A pre-existing safe file from an older release is migrated to a protected DACL without changing its bytes.
    if (process.platform === "win32") {
      const candidate = present(file)
      if (candidate) {
        if (!candidate.isFile() || candidate.nlink !== 1)
          throw new Error("Credential key must be a regular file with exactly one link before ACL migration")
        assertWindowsPrivatePath(file, "file")
        protectWindowsPrivatePath(file, "file")
      }
    }
    return loadFileKey(file)
  }, catch: (error) => error })
}))

function present(file: string) {
  try { return lstatSync(file) }
  catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined
    throw error
  }
}

/** Synchronous consumers never initialize a missing key. */
export function loadFileKey(requested: string) {
  // Resolve the parent once and then use that canonical path, so a directory link cannot redirect the ACL check and
  // the subsequent descriptor open to different objects. The key path itself remains lstat-checked below.
  const resolved = path.resolve(requested)
  const directory = realpathSync(path.dirname(resolved))
  const file = path.join(directory, path.basename(resolved))
  if (process.platform === "win32") assertWindowsPrivatePath(directory, "directory")
  const before = lstatSync(file)
  if (!before.isFile()) throw new Error("Credential key must be a regular file, not a link or special file")
  if (process.platform === "win32") assertWindowsPrivatePath(file, "file", true)
  // Validate the opened descriptor, not just the path. Nonblocking open also prevents a raced FIFO from hanging startup.
  const descriptor = openSync(file, constants.O_RDONLY |
    (process.platform === "win32" ? 0 : constants.O_NOFOLLOW | constants.O_NONBLOCK))
  try {
    const info = fstatSync(descriptor)
    if (!info.isFile() || info.dev !== before.dev || info.ino !== before.ino || info.nlink !== 1)
      throw new Error("Credential key file identity changed or has additional links")
    if (process.platform !== "win32" && ((info.mode & 0o077) !== 0 || info.uid !== process.getuid?.()))
      throw new Error("Credential key file must be owned by your user and have no group or other permissions. Restore private permissions (0600) without replacing the key.")
    const bytes = Buffer.alloc(129)
    let offset = 0
    while (offset < bytes.length) {
      const count = readSync(descriptor, bytes, offset, bytes.length - offset, null)
      if (count === 0) break
      offset += count
    }
    if (offset === bytes.length) throw new Error("Credential key file exceeds the maximum encoded key size")
    return decodeKey(bytes.subarray(0, offset).toString("utf8"))
  } finally {
    closeSync(descriptor)
  }
}

function decodeKey(text: string) {
  const encoded = text.trim()
  const key = Buffer.from(encoded, "base64")
  if (key.length !== 32) throw new Error("The credential key is not 32 bytes")
  if (encoded !== key.toString("base64") && encoded !== key.toString("base64").replace(/=+$/, ""))
    throw new Error("The credential key has invalid base64 encoding")
  return key
}

function attempt(key: Buffer, raw: Buffer) {
  // A wrong key, tampered data or a truncated envelope fails here, mostly at the GCM tag check.
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12))
    decipher.setAuthTag(raw.subarray(12, 28))
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8")
  } catch {
    return undefined
  }
}
