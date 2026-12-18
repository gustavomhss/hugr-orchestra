import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const revision = '0bd38d75de14573af074d1fa05457e7341f1c5ea'
const ids = Array.from({ length: 92 }, (_, n) => 'unit-' + String(n).padStart(2, '0'))
const blob = 'a'.repeat(40)
const rows = ids.map((id, n) => n === 0
  ? { id, kind: 'fixture-span', blob, statement: 'synthetic-stop' }
  : { id, kind: 'gap', reason: 'missing-span' })
const script = fileURLToPath(new URL('./own-candidate-preview.mjs', import.meta.url))
const base = { revision, synthetic: true, rows }
function run(input = base, args = ['--synthetic-fixture']) {
  return spawnSync(process.execPath, [script, ...args],
    { input: JSON.stringify(input), encoding: 'utf8' })
}
function refuses(result, error) {
  assert.equal(result.status, 1)
  assert.equal(result.stdout, '')
  assert.equal(result.stderr, error + '\n')
}
const result = run()
assert.equal(result.status, 0, result.stderr)
assert.deepEqual(run({ ...base, rows: [...rows].reverse() }).stdout, result.stdout)
const output = JSON.parse(result.stdout)
assert.equal(output.publication, 'HOLD')
assert.equal(output.rows.length, 92)
assert.equal(output.rows.filter(r => r.status === 'held' && !Object.hasOwn(r, 'markdown')).length, 91)
assert.equal(output.rows[0].status, 'needs-editorial-review')
assert.match(output.rows[0].markdown, /Synthetic fixture/)
for (const [first, expected] of [
  [{ ...rows[0], blob: 'b'.repeat(40) }, 'E_BINDING'],
  [{ ...rows[0], blob: [blob] }, 'E_BINDING'],
  [{ ...rows[0], statement: 'unknown' }, 'E_BINDING'],
  [{ ...rows[0], privateBody: 'fixture-only' }, 'E_SHAPE'],
  [{ ...rows[0], approved: true }, 'E_SHAPE'],
  [{ ...rows[0], id: rows[1].id }, 'E_UNIT'],
]) refuses(run({ ...base, rows: [first, ...rows.slice(1)] }), expected)
refuses(run({ ...base, revision: 'unexpected' }), 'E_SCOPE')
refuses(run({ ...base, synthetic: false }), 'E_SCOPE')
refuses(run({ ...base, rows: rows.slice(1) }), 'E_COVERAGE')
refuses(run({ ...base, payload: 'x'.repeat(64 * 1024) }), 'E_SIZE')
refuses(run(base, ['arbitrary-file.json']), 'E_FLAGS')
