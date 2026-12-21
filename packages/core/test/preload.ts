import os from "os"
import path from "path"
import { mkdtempSync, writeFileSync, rmSync } from "node:fs"
import { randomBytes } from "node:crypto"
import { protectPrivatePath } from "../src/credential/windows-acl"

process.env.ORCHESTRA_DB = ":memory:"
// Tests never read the user's release database. This preload leaves XDG at
// the real data dir, so inheritance must be off even for file databases.
process.env.ORCHESTRA_INHERIT_CREDENTIALS = "0"
// Stored credentials are sealed with a key from this file, so tests never read or write the OS keychain.
if (!process.env.ORCHESTRA_CREDENTIAL_KEY_FILE) {
  const directory = mkdtempSync(path.join(os.tmpdir(), "orchestra-test-credential-"))
  process.once("exit", () => rmSync(directory, { recursive: true, force: true }))
  // Windows mode bits do not establish confidentiality. Protect the empty parent before secret bytes are written,
  // then protect the key itself so the preload exercises the same native ACL helper as production.
  if (process.platform === "win32") protectFixture(directory, "directory")
  const file = path.join(directory, "credential.key")
  writeFileSync(file, randomBytes(32).toString("base64"), { mode: 0o600, flag: "wx" })
  if (process.platform === "win32") protectFixture(file, "file")
  process.env.ORCHESTRA_CREDENTIAL_KEY_FILE = file
}
process.env.ORCHESTRA_MODELS_PATH = path.join(import.meta.dir, "plugin", "fixtures", "models-dev.json")
process.env.ORCHESTRA_DISABLE_MODELS_FETCH = "true"

function protectFixture(target: string, kind: "directory" | "file") {
  const start = performance.now()
  try {
    protectPrivatePath(target, kind)
  } finally {
    if (process.env.CI) console.error(`Core fixture ACL ${kind} elapsed: ${Math.round(performance.now() - start)} ms`)
  }
}
