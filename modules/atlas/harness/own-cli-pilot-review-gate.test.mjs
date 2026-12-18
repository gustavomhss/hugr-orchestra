import assert from "node:assert/strict"
import { test } from "vitest"
import { createCliPilotReviewGate } from "../scripts/own-cli-pilot-review-gate.mjs"

const hex = c => c.repeat(64)
const subject = {
  path:"apps/cli/src/commands/handlers/genesis-refresh.ts",
  revision:"0bd38d75de14573af074d1fa05457e7341f1c5ea", sourceBlob:"b".repeat(40),
  scopeHash:hex("0"), generation:hex("1"), manifest:hex("2"), artifact:hex("3"),
  result:hex("4"), contract:hex("5"), inputs:hex("6"), receipt:hex("7"),
  sourceVersion:hex("8"), reviews:[hex("9"),hex("a")],
}
const mock = ref => ({ ...ref, kind:"authenticated-review", verdict:"pass", issuer:hex("b"),
  principal:ref.review === subject.reviews[0] ? hex("c") : hex("d") })
const rejected = {message:"E_CLI_REVIEW_UNVERIFIED"}
test("an injected fixture with distinct canonical principals only yields HOLD", async () => {
  const output = await createCliPilotReviewGate(mock)(subject)
  assert.deepEqual(output,{status:"HOLD",evidence:"document-level",authenticatedReviews:2})
})
test("without authenticated issuer, opt-in denies and cannot publish", async () => {
  await assert.rejects(createCliPilotReviewGate()(subject),rejected)
  await assert.rejects(createCliPilotReviewGate(() => {throw Error("sensitive")})(subject),rejected)
})
test("aliases, reused actor, mixed issuers, and changed bindings fail closed", async () => {
  for (const override of [
    {principal:" "+hex("c")},{principal:"e\u0301"},{principal:hex("c")},
    {issuer:hex("e")},{review:subject.reviews[0]},{result:hex("e")},{contract:hex("e")},
    {inputs:hex("e")},{manifest:hex("e")},{generation:hex("e")},{sourceVersion:hex("e")},
    {sourceBlob:"c".repeat(40)},{scopeHash:hex("e")},{receipt:hex("e")},{verdict:"fail"},
  ]) await assert.rejects(createCliPilotReviewGate(ref => ref.review === subject.reviews[0]
       ? mock(ref) : {...mock(ref), ...override})(subject),rejected)
  await assert.rejects(createCliPilotReviewGate(mock)({...subject,reviews:[subject.reviews[0],subject.reviews[0]]}),rejected)
  await assert.rejects(createCliPilotReviewGate(mock)({...subject,path:"apps/desktop/example.ts"}),rejected)
})
test("switching getters cannot change the checked subject sent to the resolver", async () => {
  let pathReads = 0
  let refsReads = 0
  let calls = 0
  const gate = createCliPilotReviewGate(ref => {
    calls++
    assert.equal(ref.path, subject.path)
    assert.equal(Object.isFrozen(ref), true)
    return mock(ref)
  })
  const switching = {
    ...subject,
    get path() { return ++pathReads === 1 ? subject.path : "apps/desktop/example.ts" },
    get reviews() { return ++refsReads === 1 ? subject.reviews : [hex("e"),hex("e")] },
  }
  await gate(switching)
  assert.equal(pathReads, 1)
  assert.equal(refsReads, 1)
  assert.equal(calls, 2)
  calls = 0
  const outOfScope = new Proxy(subject, { get(target, k) {
    return k === "path" ? "apps/desktop/example.ts" : Reflect.get(target, k)
  } })
  await assert.rejects(gate(outOfScope), rejected)
  assert.equal(calls, 0)
})
