/** Same-ID refresh through the unchanged exported Credential.Service.update call.
 * A new qualified outer gate requires current idle authority and nine sealed rows.
 * Eight rows remain encrypted "{}"; the target must already be a decoded Key.
 * Secrets enter only through stdin; only sanitized tagged metadata is returned.
 */
import { Effect } from "effect"
import { Credential } from "@orchestra/core/credential"
import { CredentialCipher } from "@orchestra/core/credential/cipher"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Database as ReadonlySQLite } from "bun:sqlite"
import { createHash } from "node:crypto"
import { openSync, writeFileSync, fsyncSync, closeSync } from "node:fs"

const ROOT = "/home/runner/work/_temp/sol-native-recovery"
const OUT = ROOT + "/operator/credential-refresh-r14"
const ID = "cred_2342217a90011cSCOUs58E33uJ"
const LABEL = "sol-native-tutubom-46773168140"
const META_SHA = "dfdc079a9180eb7b1e4bd2f7364a9eb23efe4a0e9072bc29a19e24ea4ec843b1"
const tag = "SOL_CREDENTIAL_REFRESH_R14="
const hash = (x: string) => createHash("sha256").update(x).digest("hex")
const stable = (x: unknown): string => JSON.stringify(x, (_key, item) => {
  if (item && typeof item === "object" && !Array.isArray(item))
    return Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]]))
  return item
})
function need(ok: unknown): asserts ok {
  if (!ok) throw new Error("native-rehydration-boundary-refused")
}
type Row = { id: string; integration_id: string | null; label: string; value: string }
function sealedRows() {
  const db = new ReadonlySQLite(ROOT + "/orchestra.sqlite", { readonly: true, create: false })
  try {
    const rows = db.query("SELECT id,integration_id,label,value FROM credential ORDER BY id").all() as Row[]
    need(rows.length === 9 && rows.every((row) => row.value.startsWith("enc:v1:")))
    const target = rows.filter((row) => row.id === ID)
    need(target.length === 1 && target[0].integration_id === "xai" && target[0].label === LABEL)
    return rows
  } finally { db.close() }
}
async function main() {
  const raw = await Bun.stdin.text()
  need(raw.length < 32768)
  const input = JSON.parse(raw)
  need(["inspect", "apply", "verify"].includes(input.mode))
  need(input.credentialID === ID && input.label === LABEL && input.providerID === "xai")
  need(stable(input.keyMetadata) === '{"type":"key"}' && hash(stable(input.keyMetadata)) === META_SHA)
  need(input.metadataSHA256 === META_SHA)
  need(process.env.ORCHESTRA_DB === ROOT + "/orchestra.sqlite")
  need(process.env.ORCHESTRA_INHERIT_CREDENTIALS === "0")
  need(process.env.ORCHESTRA_CREDENTIAL_KEY_FILE === ROOT + "/data/orchestra/credential.key")
  if (input.mode !== "inspect")
    need(typeof input.key === "string" && input.key.length > 0 && input.key.length < 16384 && !/[\x00-\x1f\x7f]/.test(input.key))
  // This SQL connection is read-only and precedes construction of Credential.node.
  // Refuse plaintext, so the native sealLegacy pass cannot touch any of 9 rows.
  const rawBefore = sealedRows()
  need(typeof input.beforeCiphertextSHA256 === "string" && /^[a-f0-9]{64}$/.test(input.beforeCiphertextSHA256))
  need(hash(rawBefore.find((row) => row.id === ID)!.value) === input.beforeCiphertextSHA256)
  let nativeUpdateCount = 0
  const result = await Effect.runPromise(Effect.gen(function* () {
    const credentials = yield* Credential.Service
    const rows = sealedRows()
    need(stable(rows) === stable(rawBefore))
    for (const row of rows) {
      if (row.id === ID) continue
      need(CredentialCipher.open(row.value) === "{}")
    }
    const id = Credential.ID.make(ID)
    need((yield* credentials.inheritedFrom(id)) === undefined)
    const before = yield* credentials.get(id)
    need(before && before.id === ID && before.integrationID === "xai" && before.label === LABEL
      && before.value.type === "key" && typeof before.value.key === "string" && before.value.key.length > 0)
    const { key: _oldPrivate, ...beforeMetadata } = before.value
    need(stable(beforeMetadata) === stable(input.keyMetadata) && hash(stable(beforeMetadata)) === META_SHA)
    if (input.mode === "verify") need(before.value.key === input.key)
    if (input.mode === "apply") need(before.value.key !== input.key)
    if (input.mode === "apply") {
      need(typeof input.inspectionSHA256 === "string" && /^[a-f0-9]{64}$/.test(input.inspectionSHA256))
      const value: Credential.Key = { type: "key", key: input.key }
      const marker = openSync(OUT + "/native-update-attempt.json", "wx", 0o600)
      writeFileSync(marker, JSON.stringify({
        schema: "sol-native-credential-refresh-attempt-r14", credentialID: ID,
        inspectionSHA256: input.inspectionSHA256, metadataSHA256: META_SHA,
        beforeCiphertextSHA256: input.beforeCiphertextSHA256,
        attemptedAt: new Date().toISOString(), operation: "Credential.Service.update(value)",
        nativeUpdateCount: 1,
      }) + "\n")
      fsyncSync(marker); closeSync(marker)
      const dir = openSync(OUT, "r"); fsyncSync(dir); closeSync(dir)
      nativeUpdateCount += 1
      yield* credentials.update(id, { value })
    }
    const after = yield* credentials.get(id)
    need(after && after.id === ID && after.integrationID === "xai" && after.label === LABEL
      && after.value.type === "key")
    if (input.mode === "inspect") need(after.value.key === before.value.key)
    else need(after.value.key === input.key)
    const { key: _private, ...metadata } = after.value
    need(stable(metadata) === stable(input.keyMetadata) && hash(stable(metadata)) === META_SHA)
    const afterRows = sealedRows()
    need(stable(rows.filter((r) => r.id !== ID)) === stable(afterRows.filter((r) => r.id !== ID)))
    if (input.mode === "inspect") need(stable(rows) === stable(afterRows))
    return {
      schema: "sol-native-credential-refresh-api-r14", mode: input.mode,
      credentialID: ID, providerID: "xai", label: LABEL, metadataSHA256: META_SHA,
      rawCredentialCount: 9, otherEncryptedPlaceholderCount: 8,
      targetBeforeDecodedKey: true, targetAfterDecodedKey: true,
      otherCredentialCiphertextsUnchanged: true, identityPreserved: true,
      storedKeyMatchesCandidate: input.mode !== "inspect", nativeUpdateCount,
    }
  }).pipe(Effect.provide(LayerNode.compile(Credential.node))))
  process.stdout.write(tag + JSON.stringify(result) + "\n")
}
main().catch(() => {
  process.stdout.write(tag + '{"state":"native-operation-uncertain"}\n')
  process.exitCode = 2
})
