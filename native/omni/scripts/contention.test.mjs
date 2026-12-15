import {test} from "node:test";
import assert from "node:assert/strict";
import {account} from "./contention.mjs";
const row={pidNs:[1,9000],events:[[],[100,200]]};
const slice={at:110,resume:190,reason:32,next:"git-1",segments:[[110,"git-1"],[170,"git-2"],[180,"qa"]]};
const check=(...slices)=>account(row,{j:1,slices});
test("charge both timer edges conservatively and separate child positions",()=>{
  assert.deepEqual(check(slice),{ns:9000,slack:1000,away:8000,preempted:8000,preceding:6000,
    current:1000,minEarlier:5000,minAway:7000,owners:{"git-1":6000,"git-2":1000,qa:1000}});
  assert.equal(check({...slice,reason:17}).minEarlier,0);
  assert.equal(check().minAway,0);
});
test("reject impossible owners, overlaps, gaps and malformed endpoints",()=>{
  for(const change of [{segments:[[110,"git-3"]],next:"git-3"},{segments:[[111,"git-1"]]},
    {segments:[[110,"git-1"],[109,"qa"]]},{resume:201},{segments:[]}]){
    assert.throws(()=>check({...slice,...change}));
  }
  assert.throws(()=>check(slice,slice));
});
