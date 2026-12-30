import { expect, test } from "bun:test"
import { pilot } from "./fixture/board-native-driver-pilot"

test.skipIf(process.platform!=="linux")("explicit native Board HTTP General assessment requires retained signed chain and separate official closure",async()=>{
 const ready=await pilot("wp-start")
 expect(ready).toMatchObject({mode:"wp-start",actualHTTP:true,column:"finished",controlledGrade:true,controlledGeneral:true,actualPackageCommands:0,generalCalls:1,lostAcknowledgmentRecovered:true,receipt:{kind:"wp-assessment-recorded",verdict:"ready",coverage:"declared-controls-only"},closed:{kind:"wp-officially-closed",status:"officially-closed"}})
},240_000)
test.skipIf(process.platform!=="linux")("explicit native Board HTTP General uncertainty never automatically redispatches",async()=>{
 const unknown=await pilot("wp-unknown")
 expect(unknown).toMatchObject({mode:"wp-unknown",actualHTTP:true,column:"integration",unknownNotRetried:true,controlledGrade:true,controlledGeneral:true,generalCalls:1})
},240_000)
