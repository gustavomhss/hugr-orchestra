import {test} from "node:test";
import assert from "node:assert/strict";
import {decode} from "./launcher-timeline.mjs";

const span={start:100,end:200,profile:[1,1,1,0,2**17]};
const off=[150,1,true,false,17,5],back=[180,1,false,true,16,5],same=[130,1,true,true,34,2];
const left=[[65,1,true,false,31,1],[77,1,false,true,15,5]];
const right=[[215,1,true,false,31,1],[222,1,false,true,15,5]];
const ext={...span,profile:[1,1,2,0,2**17+2**31]};
const prev={start:10,end:50,profile:[1,1,0,0,0]},next={...prev,start:250,end:300};
test("same thread still Running is retained without manufacturing a pause",()=>{
  const r=decode([span],[same,off,back]);
  assert.equal(r.self.length,1);
  assert.equal(r.events,3);
  assert.equal(r.pairs[0].length,1);
});
test("a unique outside pair never extends the observed time",()=>{
  for (const t of [[...left,off,back],[off,back,...right]]) {
    const r=decode([prev,ext,next],t);
    assert.equal(r.outside.length,1);
    assert.deepEqual(r.pairs[1],decode([span],[off,back]).pairs[0]);
  }
});
test("reject partial, ambiguous or reused events, wrong CPU, bitmap or state",()=>{
  for(const t of [[back],[off],[off,off,back],[same],[off,same,back],[[130,1,true,true,34,1],off,back],
    [[130,3,true,true,34,2],off,back],[[150,1,true,false,32,1],back],[off,[180,2,false,true,16,5]]]) {
    assert.throws(()=>decode([span],t));
  }
  assert.throws(()=>decode([prev,ext,next],[...left,off,back,...right]),/unique/);
  assert.throws(()=>decode([prev,ext,next],[off,back]),/unique/);
  assert.throws(()=>decode([ext,{...ext,start:250,end:400}],
    [off,back,...right,[300,1,true,false,17,5],[350,1,false,true,16,5]]),/shared/);
});
