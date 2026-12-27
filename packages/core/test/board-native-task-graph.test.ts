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
