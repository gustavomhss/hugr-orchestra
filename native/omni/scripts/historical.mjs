import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {judgeAgent} from "./k4-agent-judge.mjs";

const root="native/omni/docs/evidence/qualification-2026-12-03/runs/";
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
export function historical(){
  const groups=[
    ["49123962684","6399a84c85a7af4a4897cbfe1c5f9336f46cfa67","12d20195/matrix/"],
    ["49141137679","55573c69ae3328ee4d40e4aade865b8ff6aa1c20","55573c69/matrix/k4-isolated-"],
  ];
  return groups.flatMap(([run,source,prefix])=>[
    ["darwin-arm64","node","series",[-1]], ["win32-x64-msvc","rust","parallel",[4,5]],
  ].map(([target,language,mode,positions])=>{
    const path=root+prefix+[target,language,mode].join("-")+"/";
    const receipt=readFileSync(path+"receipt.json");
    const r=JSON.parse(receipt);
    assert.deepEqual([r.run,r.attempt,r.source,r.target,r.mode,r.language,r.runs.length],
      [run,"1",source,target,mode,language,1]);
    const [item]=r.runs;
    const raw=readFileSync(path+"control-"+language+"-"+mode+".jsonl","utf8");
    if(sha(raw)!==item.rawHash){
      assert(!raw.includes("\r"));
      assert.equal(sha(raw.replaceAll("\n","\r\n")),item.rawHash);
    }
    const rows=raw.trimEnd().split(/\r?\n/).map(s=>JSON.parse(s));
    const original=judgeAgent(rows,"control",mode);
    assert.deepEqual(original,item.result);
    assert.equal(original.pass,r.pass);
    const measured=rows.slice(60,2060);
    const metrics=positions.map(j=>{
      const metric=original.metrics.find(m=>m.name===(j<0?"total":"pid["+j+"]")+".p95");
      const above=row=>(j<0?row.totalNs:row.pidNs[j])>metric.limitNs;
      const arms=Object.fromEntries(["probe","std"].map(arm=>{
        const all=measured.filter(row=>row.arm===arm);
        const hits=all.filter(above);
        const summary=items=>({
          count:items.length,
          batchNs:items.reduce((sum,x)=>sum+x.totalNs,0),
          synchronousNs:items.reduce((sum,x)=>sum+x.pidNs.reduce((a,b)=>a+b,0),0),
        });
        const quarters=[0,1,2,3].map(q=>all.slice(250*q,250*(q+1)).filter(above).length);
        const first=hits.filter(x=>x.pair%2===(arm==="probe"?0:1)).length;
        return [arm,{all:summary(all),above:summary(hits),first,second:hits.length-first,quarters}];
      }));
      return {...metric,arms};
    });
    return {run,source,target,receipt:sha(receipt),raw:item.rawHash,pass:r.pass,metrics};
  }));
}
