import { expect, test } from "bun:test"
import { pilot } from "./fixture/board-native-driver-pilot"

test.skipIf(process.platform!=="linux")("explicit native Board HTTP immutable Task review retains independent blocked and uncertain outcomes",async()=>{
 const review=await pilot("task-review")
 expect(review).toMatchObject({mode:"task-review",actualHTTP:true,runtimeAligned:true,lostAcknowledgmentRecovered:true,duplicateTransport:false,column:"backend"})
 expect(["task-review-blocked","task-review-recorded"]).toContain(review.receipt.kind)
 if(review.receipt.kind==="task-review-blocked")expect(review.realHostBlockers.length).toBeGreaterThan(0)
 else expect(review.controlledVerdict).toBe(true)
 const unknown=await pilot("task-review-unknown")
 expect(unknown).toMatchObject({mode:"task-review-unknown",actualHTTP:true,unknownNotRetried:true,runtimeAligned:true,column:"backend"})
},180_000)
test.skipIf(process.platform!=="linux")("explicit native Board HTTP Task grade uses real sandbox and official signed acceptance proof",async()=>{
 const grade=await pilot("task-grade")
 expect(grade).toMatchObject({mode:"task-grade",actualHTTP:true,column:"backend"})
 if(grade.liveGradeHold){expect(grade.liveGradeHold).toBeTruthy();if(grade.pristine){expect(grade.controlledGrade).toBe(true);expect(grade.receipt.kind).toBe("task-grade-recorded");expect(grade.accepted.status).toBe("accepted")}}
 else expect(grade.controlledGrade).toBe(false)
},180_000)
