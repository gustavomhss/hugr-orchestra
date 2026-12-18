import { readSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const DEV = '0bd38d75de14573af074d1fa05457e7341f1c5ea'
const IDS = Array.from({ length: 92 }, (_, i) => 'unit-' + String(i).padStart(2, '0'))
const WITNESS = 'a'.repeat(40)
const MAX_INPUT = 64 * 1024
const STATEMENTS = new Map([
  ['synthetic-stop', 'In this fixture, stop when the synthetic guard rejects.'],
])
const GAPS = new Set(['missing-span', 'source-drift', 'needs-editorial-review'])
const ERRORS = new Set(['E_FLAGS', 'E_SIZE', 'E_SHAPE', 'E_SCOPE', 'E_COVERAGE', 'E_UNIT', 'E_GAP', 'E_BINDING'])

function exact(x, keys) {
  if (!x || Array.isArray(x) || typeof x !== 'object' ||
      Object.keys(x).length !== keys.length ||
      keys.some(key => !Object.hasOwn(x, key))) throw Error('E_SHAPE')
}
function inputFromStdin() {
  const bytes = Buffer.alloc(MAX_INPUT + 1)
  let total = 0
  while (total < bytes.length) {
    const size = readSync(0, bytes, total, bytes.length - total, null)
    if (size === 0) break
    total += size
  }
  if (total > MAX_INPUT) throw Error('E_SIZE')
  return bytes.subarray(0, total)
}

export function preview(bytes, args) {
  if (args.length !== 1 || args[0] !== '--synthetic-fixture') throw Error('E_FLAGS')
  if (!(bytes instanceof Uint8Array) || bytes.byteLength > MAX_INPUT) throw Error('E_SIZE')
  let input
  try { input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) }
  catch { throw Error('E_INPUT') }
  exact(input, ['revision', 'synthetic', 'rows'])
  if (input.revision !== DEV || input.synthetic !== true) throw Error('E_SCOPE')
  if (!Array.isArray(input.rows) || input.rows.length !== IDS.length) throw Error('E_COVERAGE')
  const rows = new Map()
  for (const row of input.rows) {
    const gap = row?.kind === 'gap'
    exact(row, gap ? ['id', 'kind', 'reason'] : ['id', 'kind', 'blob', 'statement'])
    if (typeof row.id !== 'string' || !IDS.includes(row.id) || rows.has(row.id)) throw Error('E_UNIT')
    if (gap) {
      if (!GAPS.has(row.reason)) throw Error('E_GAP')
      rows.set(row.id, { id: row.id, status: 'held', reason: row.reason })
    } else {
      if (row.kind !== 'fixture-span' || typeof row.blob !== 'string' ||
          row.blob !== WITNESS || !STATEMENTS.has(row.statement)) throw Error('E_BINDING')
      rows.set(row.id, { id: row.id, status: 'needs-editorial-review',
        markdown: ['# ' + row.id, '', 'Synthetic fixture; not an authority or a skill for installation.', '',
          STATEMENTS.get(row.statement), ''].join('\n') })
    }
  }
  return JSON.stringify({ revision: DEV, synthetic: true, publication: 'HOLD',
    rows: IDS.map(id => rows.get(id)) }, null, 2) + '\n'
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const args = process.argv.slice(2)
    if (args.length !== 1 || args[0] !== '--synthetic-fixture') throw Error('E_FLAGS')
    process.stdout.write(preview(inputFromStdin(), args))
  } catch (e) {
    process.stderr.write((ERRORS.has(e?.message) ? e.message : 'E_INPUT') + '\n')
    process.exitCode = 1
  }
}
