import {test} from "node:test";
import assert from "node:assert/strict";
import {correlate} from "./schedule.mjs";

const row={host:20,tid:40,pair:0,arm:"probe",matched:true,totalNs:10000,
  events:Array.from({length:10},(_,i)=>[100+i*100,190+i*100,100+i]),
  pidNs:Array(10).fill(500),dispatch:[[0,1,1,8,2**32],...Array(9).fill([1,1,0,8,0])]};
const out=[115,0,40,20,41,100,32,1,6,7];
const back=[170,1,60,50,40,20,17,5,7,6];
const middle=[150,0,41,100,42,77,17,5,7,6];
const run=(s,r=row)=>correlate(s,[r],10000000);
test("migration and successor replacement",()=>{
  const r=run([out,middle,back]);
  assert.equal(r.totals.errors,0);
  assert.equal(r.totals.matched,1);
  assert.deepEqual(r.intervals[0].slices[0].segments,[[115,"git-1"],[150,"other"]]);
  assert.equal(r.intervals[0].slices[0].returnCpu,1);
});
test("reject lost endpoints, duplicates, ties and mismatched identities",()=>{
  for(const s of [[out],[back],[out,out,back],[out,[115,...back.slice(1)]],
    [out,[170,1,60,50,40,21,17,5,7,6]],[[115,0,40,20,40,20,32,1,6,7]]]) {
    const r=run(s);
    assert(r.totals.errors>0 && r.faults[0].neighbors.length>0 && r.transitions.length>0);
  }
});
test("counter and bitmap mismatches cannot pass on matched pairs alone",()=>{
  for(const first of [[0,1,0,8,2**32],[0,1,1,8,0],[1,1,1,8,2**32]]) {
    assert(run([out,back],{...row,dispatch:[first,...row.dispatch.slice(1)]}).totals.errors>0);
  }
});
