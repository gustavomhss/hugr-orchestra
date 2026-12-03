export * as CredentialCipher from "./cipher"

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { Context, Effect, Exit, Layer, Option } from "effect"
import { makeGlobalNode } from "../effect/app-node"
import { Flag } from "../flag/flag"
import { CredentialKeychain } from "./keychain"

/**
 * Secrets at rest (stored credentials, MCP OAuth tokens) are sealed with AES-256-GCM under one 32-byte data key.
 * The key lives in the OS keychain; without one it lives in a 0600 key file in the data directory. Sealed text is
 * `enc:v1:` plus base64 of iv, auth tag and ciphertext, so plaintext written before encryption stays readable.
 *
 * The key is process-wide state because the credential column seals and opens synchronously inside drizzle's row
 * mapping. The layer loads it; without the layer only ORCHESTRA_CREDENTIAL_KEY_FILE can supply it.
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
    const started = performance.now()
    CredentialKeychain.trace("credential-initialize-start")
    if (!loaded) loaded = yield* (CredentialKeychain.tracingEnabled()
      ? load().pipe(Effect.onExit((exit) => Effect.sync(() =>
        CredentialKeychain.trace(Exit.isSuccess(exit) ? "credential-initialize-success" : "credential-initialize-failed", started),
      )))
      : load())
    else CredentialKeychain.trace("credential-initialize-reused", started)
    return Service.of({ seal: (plain) => seal(plain), open })
  }),
)

export const node = makeGlobalNode({ service: Service, layer, deps: [] })

function load() {
  return Effect.gen(function* () {
    const file = Flag.ORCHESTRA_CREDENTIAL_KEY_FILE
    if (file) {
      CredentialKeychain.trace("credential-explicit-file-selected")
      yield* Effect.promise(() => refuseNewKey(file))
      return [fileKey(file)]
    }
    const { Global } = yield* Effect.promise(() => import("../global"))
    const fallback = path.join(Global.Path.data, "credential.key")
    const state = { settled: false, aborted: false }
    const started = performance.now()
    CredentialKeychain.trace("credential-keychain-request-start")
    const keychain = yield* Effect.tryPromise((signal) => {
      if (!CredentialKeychain.tracingEnabled()) return keychainKey(fallback, signal)
      const abort = () => { state.aborted = true }
      signal.addEventListener("abort", abort, { once: true })
      if (signal.aborted) abort()
      return keychainKey(fallback, signal).finally(() => {
        state.settled = true
        signal.removeEventListener("abort", abort)
      })
    }).pipe(
      Effect.timeout("10 seconds"),
      Effect.option,
    )
    if (Option.isSome(keychain)) {
      CredentialKeychain.trace("credential-keychain-request-success", started)
      return [keychain.value, ...(existsSync(fallback) ? [fileKey(fallback)] : [])]
    }
    CredentialKeychain.trace(state.aborted || !state.settled
      ? CredentialKeychain.nativePending() ? "credential-keychain-deadline-native-pending" : "credential-keychain-deadline-other"
      : "credential-keychain-request-failed", started)
    CredentialKeychain.trace("credential-keychain-fallback-selected")
    yield* Effect.logWarning(
      "OS keychain unavailable: stored credentials are encrypted with a key file in the data directory, which is weaker",
      { path: fallback },
    )
    yield* Effect.promise(() => refuseNewKey(fallback))
    return [fileKey(fallback)]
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
  loaded = [fileKey(file)]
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

function fileKey(file: string) {
  if (!existsSync(file)) {
    mkdirSync(path.dirname(file), { recursive: true })
    // "wx" never replaces a key another process created first.
    try {
      writeFileSync(file, randomBytes(32).toString("base64"), { mode: 0o600, flag: "wx" })
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error
    }
  }
  return decodeKey(readFileSync(file, "utf8"))
}

function decodeKey(text: string) {
  const key = Buffer.from(text.trim(), "base64")
  if (key.length !== 32) throw new Error("The credential key is not 32 bytes")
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
