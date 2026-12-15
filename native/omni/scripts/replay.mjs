// Audit exactly the two archived recordings. No execution of any recorded program.
import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {join} from "node:path";
import assert from "node:assert/strict";
import {decode} from "./launcher-timeline.mjs";

import {summarize} from "./contention.mjs";
import {historical} from "./historical.mjs";

const root=process.argv[2];
const result={kind:"diagnostic replay only",run:"49436164540",source:"e84a8e74ce5bafbd51f0c798019d494fb5ebceb4",controls:historical(),hosts:{}};
for (const os of ["2022","2025"]) {
  const read=(file,expected)=>{
    const data=readFileSync(join(root,"environment-windows-"+os,file));
    const digest=createHash("sha256").update(data).digest("hex");
    assert.equal(digest,expected);
    return data.toString();
  };
  const t=JSON.parse(read("trace.json",os==="2022"?"13466dda29e57ddb545c20d1a8811cfbb8e8105377366cc5faa520122fee7fec":"f7a99d885224fa52fc5ce317bb6dad6f59326729915b072e6a399ddd354a7d7e"));
  assert.equal(t.head,result.source);
  assert.equal(t.run,result.run);
  assert.deepEqual(t.order,["original","clean","clean","original"]);
  assert.equal(t.blocks.length,4);
  const ids={bin:t.bin,tool:t.tool,gitHash:t.gitHash,input:t.input};
  assert.deepEqual(t.final,ids);
  const commands=JSON.parse(read("inputs.json",ids.input)).commands.map(c=>c.args[0]);
  const sequence=["status","log","grep","ls-files","show"];
  assert.deepEqual(commands,[...sequence,...sequence]);
  const host={cpu:t.cpus[0],blocks:[]};
  result.hosts[os]=host;
  for(const [n,b] of t.blocks.entries()){
    assert.equal(b.n,n);
    assert.equal(b.name,t.order[n]);
    assert.deepEqual(b.after,ids);
    const load=(name,digest)=>read(n+"."+name+".jsonl",digest).trim().split("\n").map(x=>JSON.parse(x));
    const rows=load("batches",b.raw);
    assert.deepEqual(rows.pop(),{end:true});
    assert.equal(rows.length,512);
    const spans=rows.flatMap((row,i)=>{
      assert(row.matched && row.events.length===10 && row.dispatch.length===10);
      assert.equal(row.pair,Math.floor(i/2));
      assert.equal(row.arm,["probe","std","std","probe"][i%4]);
      return row.events.map(([start,end],j)=>({start,end,profile:row.dispatch[j]}));
    });
    const timeline=load("timeline",b.audit);
    const check=decode(spans,timeline);
    const transitions=load("transitions",b.transitions);
    const slices=load("slices",b.slices);
    assert.equal(slices.length,5120);
    assert.equal(transitions.length,check.events);
    const byTime=new Map(timeline.map(event=>[event[0],event]));
    for(const x of transitions) {
      const span=spans[10*x.i+x.j];
      assert(x.at>=span.start && x.at<=span.end);
      assert.deepEqual(byTime.get(x.at),[x.at,x.core,x.out,x.enter,x.reason,x.state,x.oldPriority,x.newPriority]);
      byTime.delete(x.at);
    }
    for(const [i,r] of slices.entries()){
      assert.equal(r.i*10+r.j,i);
      assert.deepEqual(r.slices.map(({at,cpu,reason,resume,returnCpu})=>({at,core:cpu,reason,resume,returnCpu})),check.pairs[i]);
    }
    const count=check.pairs.reduce((sum,v)=>sum+v.length,0);
    assert.equal(count,b.totals.matched);
    assert.equal(check.self.length,b.totals.self);
    assert.equal(count+check.outside.length,b.totals.switched);
    assert.equal(b.totals.hz,10000000);
    const positions=summarize(rows,slices);
    host.blocks.push({n,positions,name:b.name,calls:spans.length,pairs:count,events:check.events,self:check.self,outside:check.outside});
    console.log(os,n,spans.length,count,check.self.length,check.outside.length);
  }
}
writeFileSync("replay.json",JSON.stringify(result,null,2)+"\n",{flag:"wx"});
