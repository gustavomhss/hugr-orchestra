import assert from 'node:assert/strict'
import { test } from 'vitest'
import { preview } from '../scripts/own-candidate-preview.mjs'

const revision = '0bd38d75de14573af074d1fa05457e7341f1c5ea'
const ids = Array.from({ length: 92 }, (_, n) => 'unit-' + String(n).padStart(2, '0'))
const blob = 'a'.repeat(40)
const rows = ids.map((id, n) => n === 0
  ? { id, kind: 'fixture-span', blob, statement: 'synthetic-stop' }
  : { id, kind: 'gap', reason: 'missing-span' })
const base = { revision, synthetic: true, rows }
function run(input = base, args = ['--synthetic-fixture']) {
  return preview(Buffer.from(JSON.stringify(input)), args)
}

test('synthetic preview is deterministic and has exactly 92 fixture units', () => {
  const result = run()
  assert.equal(run({ ...base, rows: [...rows].reverse() }), result)
  const output = JSON.parse(result)
  assert.equal(output.publication, 'HOLD')
  assert.equal(output.rows.length, 92)
  assert.equal(output.rows.filter(r => r.status === 'held' && !Object.hasOwn(r, 'markdown')).length, 91)
  assert.equal(output.rows[0].status, 'needs-editorial-review')
  assert.match(output.rows[0].markdown, /Synthetic fixture/)
})

test('synthetic preview refuses invalid inputs', () => {
  for (const [first, expected] of [
    [{ ...rows[0], blob: 'b'.repeat(40) }, 'E_BINDING'],
    [{ ...rows[0], blob: [blob] }, 'E_BINDING'],
    [{ ...rows[0], statement: 'unknown' }, 'E_BINDING'],
    [{ ...rows[0], privateBody: 'fixture-only' }, 'E_SHAPE'],
    [{ ...rows[0], approved: true }, 'E_SHAPE'],
    [{ ...rows[0], id: rows[1].id }, 'E_UNIT'],
  ]) assert.throws(() => run({ ...base, rows: [first, ...rows.slice(1)] }), { message: expected })
  assert.throws(() => run({ ...base, revision: 'unexpected' }), { message: 'E_SCOPE' })
  assert.throws(() => run({ ...base, synthetic: false }), { message: 'E_SCOPE' })
  assert.throws(() => run({ ...base, rows: rows.slice(1) }), { message: 'E_COVERAGE' })
  assert.throws(() => run({ ...base, payload: 'x'.repeat(64 * 1024) }), { message: 'E_SIZE' })
  assert.throws(() => run(base, ['arbitrary-file.json']), { message: 'E_FLAGS' })
})
