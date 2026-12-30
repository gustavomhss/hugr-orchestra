import { expect, test } from "bun:test"
import { pilot } from "./fixture/board-native-driver-pilot"

test.skipIf(process.platform!=="linux")("explicit native Board HTTP Task start preserves delegated authority, local-tool scope and retained uncertainty",async()=>{
  const ready=await pilot("task-ready")
  expect(ready).toMatchObject({mode:"task-ready",actualHTTP:true,transportAttempts:4,guardedTransports:2,controlledPlanApproval:true,exactChildCustody:true,lostAcknowledgmentRecovered:true,duplicateTransport:false,column:"backend",receipt:{kind:"task-turn-recorded",status:"recorded-ungraded"}})
  const unknown=await pilot("task-unknown")
  expect(unknown).toMatchObject({mode:"task-unknown",actualHTTP:true,transportAttempts:3,guardedTransports:1,controlledPlanApproval:true,exactChildCustody:true,lostAcknowledgmentRecovered:true,duplicateTransport:false,column:"backend",receipt:{kind:"task-turn-held",status:"outcome-unconfirmed"}})
},180_000)
