import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { refundRows, legacyCsv } from "./ledger.mjs"

const suite = JSON.parse(readFileSync(new URL("./manifest.json", import.meta.url), "utf8"))
for (const vector of suite.vectors) {
  const events = Object.freeze(vector.inputs.map((values) =>
    Object.freeze(Object.fromEntries(suite.columns.map((name, i) => [name, values[i]]))),
  ))
  for (const [api, run] of [["refundRows", refundRows], ["legacyCsv", legacyCsv]]) {
    for (let repeat = 1; repeat <= 2; repeat++) {
      const identity = { id: vector.id, api, repeat }
      try {
        if (vector.error) {
          assert.throws(() => run(events), (error) => error instanceof Error && error.message === vector.error)
        } else {
          const rows = vector.expected.map(([account, receipt, cents]) => ({ account, receipt, cents }))
          assert.deepEqual(run(events), api === "legacyCsv" ? vector.csv : rows)
        }
        console.log(JSON.stringify({ ...identity, status: "PASS" }))
      } catch (error) {
        process.exitCode = 1
        console.log(JSON.stringify({ ...identity, status: "FAIL", reason: String(error) }))
      }
    }
  }
}
