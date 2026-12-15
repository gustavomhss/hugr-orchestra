import assert from "node:assert/strict";
import {test} from "node:test";
import {allowance, classify, judge, quantiles, sample, weights} from "./precision.mjs";

test("twentieths preserve the PID crossover, total and Lean budgets",()=>{
  assert.equal(allowance("total",9),60_000_000);
  assert.equal(allowance("pid",1_199_999),6_000_000);
  assert.equal(allowance("pid",1_200_001),6_000_005);
  assert.equal(allowance("lean",101),202);
  assert.throws(()=>allowance("other",100));
});

test("weighted ranks match explicit resampling under both orientations",()=>{
  for (const size of [10,20,50]) for(const plan of [true,false]) {
    const n=plan?4000:1000;
    const gen=weights(n,size,plan);
    for (let t=0;t<3;t++){
      const counts=gen.next().value;
      const expanded=[[],[]],codes=[],values=[];
      for (let i=1999;i>=0;i--) {
        const code=2*Math.floor((i%1000)/size)+(i>=1000?1:0);
        codes.push(code);
        values.push(i);
        for (const arm of [0,1]) for(let j=0;j<counts[code^arm];j++) expanded[arm].push(i);
      }
      assert(expanded.every(v=>v.length===n));
      if(!plan) assert(expanded[0].every(i=>i<1000));
      const out=[];
      quantiles(codes,values,counts,n,out);
      assert.deepEqual(out,[n/20,n/2].flatMap(k=>expanded.map(v=>v[k])));
    }
  }
});

test("real samples preserve the direction and detect 1 ns at either rank",()=>{
  const make = (name,change) => ({
    name,kind:"lean",standard:Array(1000).fill(1000),
    probe:Array.from({length:1000},(_,i)=>1100+change(i)),
  });
  const columns=[make("equal",()=>0),make("above",()=>1),make("tail",i=>Number(i%5===0)),make("inside",()=>-1)];
  const results=judge(columns,1000,"margin");
  assert.deepEqual(results.map(m=>m.status),["inconclusive","inconclusive","excess","excess","inconclusive","excess","pass","pass"]);
  assert.equal(results[2].point,20);
  assert.equal(results[6].point,-20);
  assert.equal(classify(0,results[0].bands,"official").status,"pass");
  assert.equal(classify(1,results[0].bands,"official").status,"inconclusive");
  assert.throws(()=>classify(-1,[],"margin"));
  assert.throws(()=>judge([{...columns[0],probe:[]}],1000,"margin"));
});

test("equal A/A series have zero simulated dispersion even with duplicate ranks",()=>{
  const series=Array.from({length:1000},(_,i)=>1+i%5);
  const result=sample([{kind:"total",name:"batch",standard:series,probe:series}],2000,20,true);
  assert.deepEqual(result.map(m=>m.ratio),[0,0]);
});

test("totally separated arms preserve both medians without stale output",()=>{
  const a=Array(1000).fill(100), b=Array(1000).fill(1000);
  const result=judge([{kind:"lean",name:"first",standard:a,probe:b},
    {kind:"lean",name:"second",standard:b,probe:a}],1000,"official");
  assert.deepEqual(result.map(r=>[r.point,r.low,r.high]),[17800,17800,-20000,-20000].map(n=>[n,n,n]));
});
