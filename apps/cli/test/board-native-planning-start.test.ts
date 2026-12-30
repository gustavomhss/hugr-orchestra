import { expect, test } from "bun:test"
import { pilot } from "./fixture/board-native-driver-pilot"

test.skipIf(process.platform!=="linux")("explicit native Board HTTP start runs exact planning only once, returns retained outcomes and holds real cap changes",async()=>{
  const ready=await pilot("ready")
  expect(ready).toMatchObject({mode:"ready",actualHTTP:true,transportAttempts:2,receipt:{kind:"plan-ready"},lostAcknowledgmentRecovered:true,concurrentDuplicateTransport:false,duplicateTransport:false,column:"lucy-plan"})
  const clarify=await pilot("clarify")
  expect(clarify).toMatchObject({mode:"clarify",actualHTTP:true,transportAttempts:1,receipt:{kind:"admission-recorded",outcome:"CLARIFY"},lostAcknowledgmentRecovered:true,concurrentDuplicateTransport:false,duplicateTransport:false,column:"archie-plan"})
  const cap=await pilot("cap-during")
  expect(cap).toMatchObject({mode:"cap-during",actualHTTP:true,transportAttempts:2,heldBeforePlanning:true,capHeld:true,retainedAuthorityRecovered:true})
  const unknown=await pilot("unknown")
  expect(unknown).toMatchObject({mode:"unknown",actualHTTP:true,transportAttempts:1,planningPromoted:false,unknownNotRetried:true})
}, 180_000)

test.skipIf(process.platform!=="linux")("explicit native Board HTTP Lucy start records only the independent retained verdict or a genuine host blocker",async()=>{
  const review=await pilot("review")
  expect(review).toMatchObject({mode:"review",actualHTTP:true,controlledReview:true,runtimeAligned:true,lostAcknowledgmentRecovered:true,duplicateTransport:false,receipt:{kind:"plan-review-recorded"}})
  expect(review.guardedTransports).toBe(review.transportAttempts)
  if(review.receipt.disposition==="blocked"){expect(review.column).toBe("lucy-plan");expect(review.blockers.length).toBeGreaterThan(0)}
  else{expect(review.receipt.disposition).toBe("pass");expect(review.column).toBe("backend")}
  const unknown=await pilot("review-unknown")
  expect(unknown).toMatchObject({mode:"review-unknown",actualHTTP:true,transportAttempts:3,guardedTransports:3,unknownNotRetried:true,column:"lucy-plan"})
},180_000)
