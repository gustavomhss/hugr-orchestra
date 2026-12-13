import assert from "node:assert/strict"
import { test } from "node:test"
import { armRow } from "./summary-table.mjs"

test("Atlas summary preserves the seven columns with literal backslashes, pipes and line breaks", () => {
  const row = { arm: "A|B", code: "1", planned: 5, visited: "4", seeded: "2", quarantine: "0", partial: "left\\|right\r\nnext" }
  assert.equal(armRow(row), String.raw`| A\|B | 1 | 5 | 4 | 2 | 0 | left\\\|right next |`)
  assert.equal(armRow({ ...row, arm: "A", partial: "" }), "| A | 1 | 5 | 4 | 2 | 0 |  |")
})
