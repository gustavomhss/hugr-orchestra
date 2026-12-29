import {expect,test} from "bun:test"
import {BoardNative as N} from "../src/board/native"
const p="project",w="wp",id=N.taskID(p,w,"first"),other=N.taskID(p,w,"second")
const tasks=[{id,key:"first",title:"First",goal:"A",dependsOn:[] as string[],workCard:"Five axioms A"},{id:other,key:"second",title:"Second",goal:"B",dependsOn:[id],workCard:"Five axioms B"}]
const heading="\n\n## Task decomposition (host-bound)\n```json\n", end="\n```\n"
const work=(v:unknown)=>"Work package"+heading+JSON.stringify(v,null,2)+end
test("host graph commitment binds canonical normalized task bytes and sibling DAG",()=>{
  const g=N.taskGraphFromWorkCard(p,w,"validation",work(tasks))
  expect(g?.tasks.map(t=>[t.id,t.dependsOn])).toEqual([[id,[]],[other,[id]]])
  expect(g?.tasks[0]?.definitionHash).not.toBe(g?.tasks[1]?.definitionHash)
  expect(N.taskGraphFromWorkCard(p,w,"validation","Legacy WorkCard")).toBeUndefined()
  expect(()=>N.taskGraphFromWorkCard("other",w,"validation",work(tasks))).toThrow()
  expect(()=>N.taskGraphFromWorkCard(p,w,"validation",work([tasks[0],{...tasks[1],dependsOn:[N.taskID(p,w,"foreign")]}]))).toThrow()
  expect(()=>N.taskGraphFromWorkCard(p,w,"validation",work([{...tasks[0],dependsOn:[other]},tasks[1]]))).toThrow()
  expect(()=>N.taskGraphFromWorkCard(p,w,"validation","Work package"+heading+JSON.stringify(tasks)+end)).toThrow()
  expect(()=>N.taskGraphFromWorkCard(p,w,"validation",work(tasks)+heading+JSON.stringify(tasks,null,2)+end)).toThrow()
  expect(()=>N.taskGraphFromWorkCard(p,w,"validation",work(tasks).slice(0,-end.length))).toThrow()
  expect(()=>N.taskGraphFromWorkCard(p,w,"validation",work([tasks[0],tasks[0]]))).toThrow()
})

// Golden hashes from actual Git hash-object in separate SHA-1 and SHA-256 repositories.
test("official Task commit identity is byte-deterministic across Git object formats",()=>{
 const base={gradeEventID:"fixture-grade",occurredAt:1766784000000}
 const a=N.taskAcceptedCommit({...base,tree:"1".repeat(40),baseSHA:"2".repeat(40)})
 const b=N.taskAcceptedCommit({...base,tree:"1".repeat(64),baseSHA:"2".repeat(64)})
 expect(a.commitSHA).toBe("5dc1519d6adfd6cb172c171fac09a32399df8b2b")
 expect(b.commitSHA).toBe("3b571d065128f9cea478b3640d7edb0d8e57de83c38a27c78fa7626152160ac0")
 expect(a.bytes.toString()).toContain("author Orchestra <orchestra@local.invalid> 1766784000 +0000")
 expect(N.taskAcceptedCommit({...base,tree:"1".repeat(40),baseSHA:"2".repeat(40)})).toEqual(a)
 expect(()=>N.taskAcceptedCommit({...base,tree:"1".repeat(40),baseSHA:"2".repeat(64)})).toThrow()
 expect(()=>N.taskAcceptedCommit({...base,tree:"1".repeat(40),baseSHA:"2".repeat(40),gradeEventID:"fixture\nforged"})).toThrow()
 expect(()=>N.taskAcceptedCommit({...base,tree:"1".repeat(40),baseSHA:"2".repeat(40),occurredAt:-1})).toThrow()
})

test("prerequisite basis holds missing or multiply-parented Tasks; root requires no basis",()=>{
 const graph=N.taskGraphFromWorkCard(p,w,"validation",work(tasks))!
 const rootState={template:"standard",revision:0,column:"backend",authoritySessionID:"maestro",bindings:{},bindingModels:{},reservedSeats:{},planRef:"plan",planReviewRef:"review",taskGraph:graph,taskRuns:{}} as N.NativeState
 expect(N.taskDependencyBasis(rootState,[],w as never,id)).toBeUndefined()
 expect(()=>N.taskDependencyBasis(rootState,[],w as never,other)).toThrow("Required Task not officially accepted")
 const third=N.taskID(p,w,"third"),multi=N.taskGraphFromWorkCard(p,w,"validation",work([...tasks,{id:third,key:"third",title:"Third",goal:"C",dependsOn:[id,other],workCard:"Five axioms C"}]))!
 expect(()=>N.taskDependencyBasis({...rootState,taskGraph:multi},[],w as never,third)).toThrow("Multiple predecessor integration is not qualified")
})

test("WP composition accepts only one executable linear Task chain",()=>{
 const g=N.taskGraphFromWorkCard(p,w,"validation",work(tasks))!
 const exec={...g,tasks:g.tasks.map(t=>({...t,executionBindingHash:"a".repeat(64)}))}
 expect(N.linearTaskOrder({...exec,tasks:[...exec.tasks].reverse()}).map(t=>t.id)).toEqual([id,other])
 expect(()=>N.linearTaskOrder(g)).toThrow("Reviewed executable linear Task chain required")
 const third=N.taskID(p,w,"third"),t={...exec.tasks[1]!,id:third,dependsOn:[id]}
 expect(()=>N.linearTaskOrder({...exec,tasks:[...exec.tasks,t]})).toThrow("Branching Task integration is not qualified")
 expect(()=>N.linearTaskOrder({...exec,tasks:[...exec.tasks,{...t,dependsOn:[id,other]}]})).toThrow("Reviewed executable linear Task chain required")
 expect(()=>N.linearTaskOrder({...exec,tasks:[...exec.tasks,{...t,dependsOn:[]}]})).toThrow("Reviewed executable linear Task chain required")
})
