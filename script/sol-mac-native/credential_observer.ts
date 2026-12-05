import { Effect, Layer, Option, Schema } from "effect"
import { NodeServices } from "@effect/platform-node"
import { EffectDrizzleSqlite } from "@orchestra/effect-drizzle-sqlite"
import { eq } from "drizzle-orm"
import { Database } from "bun:sqlite"
import { createHash } from "node:crypto"
import { Credential } from "../../packages/core/src/credential"
import { CredentialCipher } from "../../packages/core/src/credential/cipher"
import { CredentialTable } from "../../packages/core/src/credential/sql"
import { layer } from "../../packages/core/src/database/sqlite.bun"

function need(value: unknown): asserts value {
  if (!value) throw new Error("credential observation refused")
}

async function main() {
  const raw = await Bun.stdin.text()
  need(raw.length <= 32768)
  const input = JSON.parse(raw)
  need(typeof input.key === "string" && input.key.length > 0 && input.key.length < 16384 && typeof input.credentialID === "string" && typeof input.expiry === "number" && Number.isFinite(input.expiry))
  need(typeof input.database === "string" && process.env.ORCHESTRA_DB === input.database && process.env.ORCHESTRA_INHERIT_CREDENTIALS === "0")
  const db = new Database(input.database, { readonly: true, create: false })
  const row = db.query("SELECT integration_id,value FROM credential WHERE id=?").get(input.credentialID) as { integration_id: string | null; value: string } | null
  need(row && row.integration_id === "xai" && typeof row.value === "string" && row.value.startsWith("enc:v1:"))
  const cipherSHA256 = createHash("sha256").update(row.value).digest("hex")
  const equality = await Effect.runPromise(Effect.gen(function* () {
    yield* CredentialCipher.Service
    const reader = yield* EffectDrizzleSqlite.makeWithDefaults()
    const rows = yield* reader.select().from(CredentialTable).where(eq(CredentialTable.id, Credential.ID.make(input.credentialID))).all()
    need(rows.length === 1 && rows[0].integration_id === "xai")
    const decoded = Schema.decodeUnknownOption(Credential.Value)(rows[0].value)
    return Option.isSome(decoded) && decoded.value.type === "key" && decoded.value.key === input.key
  }).pipe(Effect.provide(Layer.mergeAll(layer({ filename: input.database, readonly: true, readwrite: false, create: false, disableWAL: true }), CredentialCipher.layer).pipe(Layer.provideMerge(NodeServices.layer)))))
  const after = db.query("SELECT value FROM credential WHERE id=?").get(input.credentialID) as { value: string } | null
  db.close()
  need(after && createHash("sha256").update(after.value).digest("hex") === cipherSHA256)
  process.stdout.write(JSON.stringify({ equality, cipherSHA256, credentialID: input.credentialID, expiry: input.expiry }) + "\n")
}
main().catch(() => { process.stderr.write("credential observation refused\n"); process.exitCode = 1 })
