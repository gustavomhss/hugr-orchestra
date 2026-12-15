import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { archives } from "./archives.mjs";
import { grid, sample, sizes } from "./precision.mjs";

assert.equal(process.env.GITHUB_RUN_ATTEMPT,"1");
const protocol=createHash("sha256").update(readFileSync(new URL("../../docs/k4-v4.md",import.meta.url))).digest("hex");
const records = archives();
assert.equal(records.length,50);
const groups=Map.groupBy(records,r=>r.cell);
assert.equal(groups.size,25);
const report={kind:"K4 v4 design only",protocol,source:process.env.GITHUB_SHA,run:process.env.GITHUB_RUN_ID,
  attempt:process.env.GITHUB_RUN_ATTEMPT,cells:[]};

for (const [cell,items] of groups) {
  const ms=Math.max(...items.map(r=>r.milliseconds));
  assert(Number.isFinite(ms) && ms>0);
  const trials=[];
  for(const n of grid) {
    const rawMinutes=ms*(n+30)/1030/60000;
    const plannedMinutes=30+1.3*rawMinutes;
    const limiting=[];
    for(const r of items) {
      for(const size of sizes) {
        const ratios=sample(r.columns,n,size,true);
        const worst=ratios.reduce((a,b)=>a.ratio>=b.ratio?a:b);
        assert(Number.isFinite(worst.ratio));
        limiting.push({run:r.run,size,...worst});
      }
    }
    const worst=limiting.reduce((a,b)=>a.ratio>=b.ratio?a:b);
    trials.push({n,rawMinutes,plannedMinutes,worst,limiting});
    if (worst.ratio<1) break;
  }
  const last=trials.at(-1);
  const required=last.worst.ratio<1 ? last.n : null;
  const fits=required!==null && last.plannedMinutes<=360;
  const feasiblePairs=grid.filter(n=>30+1.3*ms*(n+30)/1030/60000<=360).at(-1)??0;
  console.log(cell,required,feasiblePairs,fits,last.worst);
  report.cells.push({cell,ms,required,feasiblePairs,fits,trials});
}
report.allFit=report.cells.every(c=>c.fits);
writeFileSync("design.json",JSON.stringify(report,null,2)+"\n",{flag:"wx"});
