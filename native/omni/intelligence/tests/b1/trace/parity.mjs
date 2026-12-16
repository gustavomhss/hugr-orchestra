// CI only. Read the exact inputs and verdicts emitted by the Rust fixture tests.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { parseTrace } from "../../../../contracts/parse.mts"
import { replay } from "../../../../contracts/v1.mts"

const records = readFileSync(process.argv[2], "utf8").split(/\r?\n/).filter(line => line.startsWith("C2-PARITY "))
const distinct = new Set()
let rejected = 0
for (const line of records) {
  const [input, result] = JSON.parse(line.slice("C2-PARITY ".length))
  distinct.add(input)
  if (result === null) {
    assert.throws(() => parseTrace(input), TypeError)
    rejected++
    continue
  }
  const page = replay(parseTrace(input), 1)
  assert.deepEqual([page.cursor, page.missing, page.events.map(event => event.seq)], result)
}
assert.ok(distinct.size >= 30 && rejected >= 22 && records.length - rejected >= 9, "Incomplete B1 parity evidence")
console.log("Trace v1 parity", distinct.size, "distinct documents,", rejected, "rejections")
