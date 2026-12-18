import { createHash } from 'node:crypto'

const DEV = '0bd38d75de14573af074d1fa05457e7341f1c5ea'
const digest = /^[0-9a-f]{64}$/
const blob = /^[0-9a-f]{40}$/
const key = /^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,255}$/
const fields = ['revision','unit','generation','scope','key','manifest','artifact','result',
  'receipt','body','sourcePath','sourceBlob','sourceVersion','line','spanDigest']
const hashes = ['generation','manifest','artifact','result','receipt','body','sourceVersion','spanDigest']
const is = (regex, value) => typeof value === 'string' && regex.test(value)
const path = value => is(key, value) && value.split('/').every(x => x && x !== '.' && x !== '..')
class ValidationError extends Error {}
const fail = code => { throw new ValidationError(code) }
const reserved = new Set(['.git','.atlas','.orchestra','territory-catalog.json',
  'own-snapshot.json','own-coverage.json','relations.json','decisions'])
const regular = new Set(['100644','100755'])
const errors = new Set(['E_CAPABILITY','E_SELECTOR','E_TRUST','E_BINDING','E_REVIEW','E_BODY','E_SPAN','E_SESSION'])
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

/**
 * Private, dependency-injected admission. No CLI or disk/network access here.
 * The application composition root, not a request caller, must inject a verifier backed
 * by a trusted archive/generation capability and committed Git inventory/source reader.
 * verifier(selector) reopens and recomputes CAS kinds/versions/IDs, scope, source blob
 * and native source version. It returns only verified projections for this document.
 * This is document-level review, not claim-level, export, approval or OwnSource.
 */
export function createPrivateSelectorAdmission(verifier) {
  if (typeof verifier !== 'function') fail('E_CAPABILITY')
  const seen = new Set()
  const admit = async input => {
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        Object.keys(input).length !== fields.length || fields.some(k => !Object.hasOwn(input,k)))
      fail('E_SELECTOR')
    const s = Object.freeze(Object.fromEntries(fields.map(k => [k,input[k]])))
    if (s.revision !== DEV || !(s.unit === '.' || path(s.unit)) || !path(s.scope) || !is(key,s.key) ||
        !path(s.sourcePath) || s.sourcePath.split('/').some(part => reserved.has(part.toLowerCase())) ||
        !is(blob,s.sourceBlob) || hashes.some(k => !is(digest,s[k])) ||
        !Number.isSafeInteger(s.line) || s.line < 1 || s.line > 100000)
      fail('E_SELECTOR')
    let proof
    try { proof = await verifier(s) }
    catch { fail('E_TRUST') }
    if (proof?.origin !== 'verified-genesis' || proof.synthetic !== false ||
        proof.validity !== 'supported' || !proof.identity ||
        fields.filter(k => k !== 'line' && k !== 'spanDigest').some(k => proof.identity[k] !== s[k]) ||
        proof.inputMatches !== 1 || proof.inventoryMatches !== 1 ||
        !regular.has(proof.committedMode) || proof.inventoryMember !== true)
      fail('E_BINDING')
    if (!is(digest,proof.contractDigest) || !is(digest,proof.inputDigest) ||
        !Array.isArray(proof.reviews) || proof.reviews.length < 2 || proof.reviews.length > 32 ||
        new Set(proof.reviews.map(r => r?.reviewer)).size !== proof.reviews.length ||
        new Set(proof.reviews.map(r => r?.id)).size !== proof.reviews.length ||
        proof.reviews.some(r => !is(key,r?.reviewer) || !is(digest,r?.id) || r.verdict !== 'pass' ||
          r.result !== s.result || r.contract !== proof.contractDigest || r.inputs !== proof.inputDigest))
      fail('E_REVIEW')
    if (!(proof.bodyBytes instanceof Uint8Array) || proof.bodyBytes.length > 1024 * 1024)
      fail('E_BODY')
    let body
    try { body = new TextDecoder('utf-8', {fatal:true,ignoreBOM:true}).decode(proof.bodyBytes) }
    catch { fail('E_BODY') }
    if (body.includes('\r') || body.startsWith('\ufeff')) fail('E_BODY')
    const lines = body.split('\n')
    const line = lines[s.line - 1]
    if (!line || Buffer.byteLength(line) > 4096 || sha256(Buffer.from(line)) !== s.spanDigest)
      fail('E_SPAN')
    // Replay protection only for this admission session. The same span cannot be
    // relabeled during the session, even under a distinct file or unit.
    const before = lines.slice(0, s.line - 1).join('\n')
    const start = s.line === 1 ? 0 : Buffer.byteLength(before) + 1
    const end = start + Buffer.byteLength(line)
    const spanKey = [s.body,start,end,s.spanDigest].join(':')
    if (seen.has(spanKey) || seen.size >= 4096) fail('E_SESSION')
    seen.add(spanKey)
    return Object.freeze({ status:'HOLD', review:'needs-editorial-review', evidence:'document-level',
      unit:s.unit, selectorDigest:sha256(JSON.stringify(s)) })
  }
  return async input => {
    try { return await admit(input) }
    catch (error) {
      const code = error instanceof ValidationError && errors.has(error.message) ? error.message : 'E_TRUST'
      throw new Error(code)
    }
  }
}
