/** Cold construction of the existing native Credential node. No Session layer. */
import { Effect } from "effect"
import { Credential } from "@orchestra/core/credential"
import { CredentialCipher } from "@orchestra/core/credential/cipher"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Database as ReadonlySQLite } from "bun:sqlite"

const ROOT = "/home/runner/work/_temp/sol-native-recovery"
const ID = "cred_2342217a90011cSCOUs58E33uJ"
const LABEL = "sol-native-tutubom-46773168140"
const TAG = "SOL_CREDENTIAL_COLD_INITIALIZATION_R13="
type Row = { id: string; integration_id: string | null; label: string; value: string }
function need(ok: unknown): asserts ok {
  if (!ok) throw new Error("cold-credential-initialization-refused")
}
function rows() {
  const db = new ReadonlySQLite(ROOT + "/orchestra.sqlite", { readonly: true, create: false })
  try {
    return db.query("SELECT id,integration_id,label,value FROM credential ORDER BY id").all() as Row[]
  } finally { db.close() }
}
async function main() {
  const input = JSON.parse(await Bun.stdin.text())
  need(input.mode === "initialize" && input.credentialID === ID)
  need(process.env.ORCHESTRA_DB === ROOT + "/orchestra.sqlite")
  need(process.env.ORCHESTRA_INHERIT_CREDENTIALS === "0")
  need(process.env.ORCHESTRA_CREDENTIAL_KEY_FILE === ROOT + "/data/orchestra/credential.key")
  const before = rows()
  need(before.length === 9 && new Set(before.map((r) => r.id)).size === 9)
  need(before.every((r) => r.value === "{}"))
  const target = before.filter((r) => r.id === ID)
  need(target.length === 1 && target[0].integration_id === "xai" && target[0].label === LABEL)
  await Effect.runPromise(Effect.gen(function* () {
    // Credential.node requires Database.node and CredentialCipher.layer. Its
    // existing sealLegacy path seals placeholders; no Session service is built.
    yield* Credential.Service
    const after = rows()
    need(after.length === before.length)
    for (let i = 0; i < after.length; i += 1) {
      need(after[i].id === before[i].id && after[i].integration_id === before[i].integration_id
        && after[i].label === before[i].label && after[i].value.startsWith("enc:v1:"))
      need(CredentialCipher.open(after[i].value) === "{}")
    }
  }).pipe(Effect.provide(LayerNode.compile(Credential.node))))
  process.stdout.write(TAG + JSON.stringify({
    schema: "sol-native-credential-cold-initialization-r13", mode: "initialize", credentialID: ID,
    rawCredentialCount: 9, sealedPlaceholderCount: 9, placeholderPlaintextsVerified: true,
    identityPreserved: true, explicitCredentialUpdateCount: 0, sessionServiceConstructed: false,
  }) + "\n")
}
main().catch(() => {
  process.stdout.write(TAG + '{"state":"native-initialization-uncertain"}\n')
  process.exitCode = 2
})
