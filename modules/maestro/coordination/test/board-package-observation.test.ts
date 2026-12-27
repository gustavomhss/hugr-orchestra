import {expect,test} from "bun:test"
import {createHash} from "node:crypto"
import {Effect} from "effect"
import {WorkflowSettlementV2} from "../src/v2/workflow/settlement"

const xml=(tests:number,failures:number,skipped:number,assertions:number,cases:string)=>`<testsuites tests="${tests}" failures="${failures}" skipped="${skipped}" assertions="${assertions}"><testsuite tests="${tests}" failures="${failures}" skipped="${skipped}" assertions="${assertions}">${cases}</testsuite></testsuites>`
const a='<testcase file="src/schema/schema.test.ts" name="schema contract" assertions="1"/>'
const b='<testcase file="src/export/export.test.ts" name="API to export" assertions="1"/>'
test("strict controlled Bun JUnit inventory preserves case identity and byte digest",async()=>{
 const raw=xml(2,0,0,2,a+b),parsed=await Effect.runPromise(WorkflowSettlementV2.parsePackageReport(raw,0))
 expect(parsed.outcome).toEqual({status:"pass",exitCode:0})
 expect(parsed.report).toEqual({sha256:createHash("sha256").update(raw,"utf8").digest("hex"),cases:[{file:"src/schema/schema.test.ts",name:"schema contract",assertions:1,status:"pass"},{file:"src/export/export.test.ts",name:"API to export",assertions:1,status:"pass"}]})
 expect((await Effect.runPromise(WorkflowSettlementV2.parsePackageReport(raw,1))).outcome.status).toBe("fail")
 expect((await Effect.runPromise(WorkflowSettlementV2.parsePackageReport(xml(2,0,0,2,a),0))).outcome.status).toBe("acquisition-error")
 expect((await Effect.runPromise(WorkflowSettlementV2.parsePackageReport(xml(1,0,1,0,'<testcase file="src/export/export.test.ts" name="API to export" assertions="0"><skipped/></testcase>'),0))).outcome.status).toBe("skip")
 expect((await Effect.runPromise(WorkflowSettlementV2.parsePackageReport(xml(1,1,0,1,'<testcase file="src/export/export.test.ts" name="API to export" assertions="1"><failure/></testcase>'),0))).outcome.status).toBe("fail")
 expect((await Effect.runPromise(WorkflowSettlementV2.parsePackageReport(raw.replace('file="src/schema/schema.test.ts"',''),0))).outcome.status).toBe("acquisition-error")
 expect((await Effect.runPromise(WorkflowSettlementV2.parsePackageReport(raw,Number.NaN))).report).toBeUndefined()
})
