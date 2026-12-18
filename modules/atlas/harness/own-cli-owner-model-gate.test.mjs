import assert from "node:assert/strict"
import { test } from "vitest"
import { createCliOwnerModelGate } from "../scripts/own-cli-owner-model-gate.mjs"
const h = c => c.repeat(64)
const subject = {
  repository:"gustavomhss/hugr-orchestra", path:"apps/cli/src/commands/handlers/genesis-refresh.ts",
  revision:"0bd38d75de14573af074d1fa05457e7341f1c5ea", sourceBlob:"b".repeat(40),
  candidate:h("0"),generation:h("1"),manifest:h("2"),scope:h("3"),artifact:h("4"),result:h("5"),
  contract:h("6"),inputs:h("7"),receipt:h("8"),sourceVersion:h("9"),requestSha256:h("7"),ownerApproval:h("a"),
  modelReviews:[h("b"),h("c")],
}
const owner = req => ({...req,kind:"authenticated-github-owner-approval",approved:true,
  role:"repository-owner",principal:h("d")})
const model = req => ({...req,kind:"verified-host-model-review",verdict:"pass",
  run:req.review===h("b")?h("1"):h("2"),case:req.review===h("b")?h("3"):h("4"),source:req.review===h("b")?h("5"):h("6"),evaluationContext:req.review===h("b")?h("7"):h("8")})
const independence = () => true // Mock ratified host verifier; no real authority.
const error = {message:"E_CLI_PILOT_UNVERIFIED"}
test("one authenticated owner and two host-proven technical controls still HOLD",async()=>{
  assert.deepEqual(await createCliOwnerModelGate({verifyHostIndependence:independence,verifyOwner:owner,verifyHostReview:model})(subject),
    {status:"HOLD",candidate:h("0"),authenticatedHumanApprovals:1,independentTechnicalCorroborations:2})
})
test("unavailable capability, wrong owner proof or untrusted claimed identity refuse",async()=>{
  await assert.rejects(createCliOwnerModelGate()(subject),error)
  for(const delta of [{candidate:h("e")},{requestSha256:h("c")},{role:"member"},{approval:h("f")},{principal:"claimed-name"}])
    await assert.rejects(createCliOwnerModelGate({verifyHostIndependence:independence,verifyOwner:r=>({...owner(r),...delta}),verifyHostReview:model})(subject),error)
})
test("refused on duplicate evidence, rebound receipt, non-pass model or out-of-scope request",async()=>{
  for(const delta of [{run:h("1")},{case:h("3")},{source:h("5")},{review:h("b")},
    {candidate:h("e")},{requestSha256:h("c")},{evaluationContext:h("7")},{result:h("e")},{contract:h("e")},{inputs:h("e")},{verdict:"hold"}])
    await assert.rejects(createCliOwnerModelGate({verifyHostIndependence:independence,verifyOwner:owner,
      verifyHostReview:r=>r.review===h("b")?model(r):{...model(r),...delta}})(subject),error)
  let calls=0
  const gate=createCliOwnerModelGate({verifyHostIndependence:independence,verifyOwner:r=>{calls++;return owner(r)},verifyHostReview:model})
  await assert.rejects(gate({...subject,path:"apps/desktop/main.ts"}),error)
  assert.equal(calls,0)
})
test("joint host independence capability is required even for different identifiers", async()=>{
  await assert.rejects(createCliOwnerModelGate({verifyOwner:owner,verifyHostReview:model})(subject),error)
  await assert.rejects(createCliOwnerModelGate({verifyOwner:owner,verifyHostReview:model,
    verifyHostIndependence:()=>false})(subject),error)
})
