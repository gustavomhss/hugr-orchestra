import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'vitest'
import { createPrivateSelectorAdmission } from '../scripts/own-private-selector.mjs'

const hex = c => c.repeat(64)
const bodyBytes = Buffer.from('préface\nexample line\n')
const base = {
  revision:'0bd38d75de14573af074d1fa05457e7341f1c5ea', unit:'apps/cli',
  generation:hex('1'), scope:'fixture-scope', key:'example', manifest:hex('2'),
  artifact:hex('3'), result:hex('4'), receipt:hex('5'), body:hex('6'),
  sourcePath:'apps/cli/example.ts', sourceBlob:'7'.repeat(40), sourceVersion:hex('8'),
  line:2, spanDigest:createHash('sha256').update('example line').digest('hex'),
}
const project = s => ({
  // Mock the trusted boundary only; this fixture does not admit a real archive.
  origin:'verified-genesis', synthetic:false, validity:'supported', identity:s,
  inputMatches:1, inventoryMatches:1, inventoryMember:true, committedMode:'100644',
  contractDigest:hex('9'), inputDigest:hex('a'), bodyBytes,
  reviews:['b','c'].map(id => ({ id:hex(id), reviewer:'reviewer-'+id, verdict:'pass',
    result:s.result, contract:hex('9'), inputs:hex('a') })),
})
test('private reference only; rejects replay across result or generation in a session', async () => {
  const admit = createPrivateSelectorAdmission(project)
  const receipt = await admit(base)
  assert.deepEqual(Object.keys(receipt).sort(),['evidence','review','selectorDigest','status','unit'])
  assert.equal(receipt.status,'HOLD')
  await assert.rejects(admit({...base,generation:hex('d'),result:hex('e')}), {message:'E_SESSION'})
})
test('concurrent completion can consume identical bytes only once', async () => {
  const admit = createPrivateSelectorAdmission(async s => project(s))
  const rs = await Promise.allSettled([admit(base),admit(base)])
  assert.equal(rs.filter(x => x.status === 'fulfilled').length,1)
  assert.equal(rs.find(x => x.status === 'rejected').reason.message,'E_SESSION')
})
test('boundary fails closed with fixed diagnostics', async () => {
  const check = (mutate,code) => assert.rejects(
    createPrivateSelectorAdmission(s => mutate(project(s)))(base), {message:code})
  await check(p => ({...p,synthetic:true}),'E_BINDING')
  await check(p => ({...p,committedMode:'120000'}),'E_BINDING')
  await check(p => ({...p,inventoryMember:false}),'E_BINDING')
  await check(p => ({...p,identity:{...p.identity,scope:'elsewhere'}}),'E_BINDING')
  await check(p => ({...p,identity:{...p.identity,sourceVersion:hex('e')}}),'E_BINDING')
  await check(p => ({...p,reviews:[p.reviews[0],p.reviews[0]]}),'E_REVIEW')
  await check(p => ({...p,reviews:[p.reviews[0],{...p.reviews[1],inputs:hex('e')}]}),'E_REVIEW')
  await check(p => ({...p,bodyBytes:Buffer.alloc(1024*1024+1)}),'E_BODY')
  await check(p => ({...p,bodyBytes:Buffer.from('different\nother line\n')}),'E_SPAN')
  await assert.rejects(createPrivateSelectorAdmission(() => {throw Error('sensitive')})(base), {message:'E_TRUST'})
  await assert.rejects(createPrivateSelectorAdmission(project)({...base,sourcePath:'apps/.git/x'}), {message:'E_SELECTOR'})
})
