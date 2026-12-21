import assert from "node:assert/strict"
import { refundRows, legacyCsv } from "./ledger.mjs"

const batch = [{ account: "shop", event: "e1", receipt: "p1", amount: 250, rate: 12300 }]
assert.deepEqual(refundRows(batch), [{ account: "shop", receipt: "p1", cents: 308 }])
assert.equal(legacyCsv(batch), "account,receipt,cents\nshop,p1,308\n")
assert.equal(legacyCsv([]), "account,receipt,cents\n")
