import os from "os"
import path from "path"
import { mkdtempSync, writeFileSync, rmSync } from "node:fs"
import { randomBytes } from "node:crypto"
import { protectPrivatePath } from "../src/credential/windows-acl"

process.env.ORCHESTRA_DB = ":memory:"
// Tests never read the user's release database or inherit its credentials.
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
  // Pair the generated process-local key with its own data home. Otherwise
  // repeat test processes try to open the previous process's sealed MCP seed.
  // Explicit inherited key/data environments keep their existing custody.
  process.env.XDG_DATA_HOME = path.join(directory, "data")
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
