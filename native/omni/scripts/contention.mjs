// Offline accounting only. Time on the original CPU is not a counterfactual K4 score.
import assert from "node:assert/strict";

export function account(row, sample) {
  const {j,slices}=sample;
  const ns=row.pidNs[j], [start,end]=row.events[j];
  const outer=(end-start)*100; // 10 MHz, verified at the block boundary.
  assert(Number.isSafeInteger(ns) && ns>0 && outer>=ns);
  const slack=outer-ns;
  let away=0, preempted=0, preceding=0, current=0, last=start;
  const owners={};
  for(const {at,resume,reason,segments,next} of slices){
    assert(at>=last && resume>at && resume<=end);
    last=resume;
    away+=(resume-at)*100;
    assert.deepEqual(segments[0],[at,next]);
    for(const [k,[from,owner]] of segments.entries()){
      const until=segments[k+1]?.[0]??resume;
      assert(Number.isSafeInteger(from) && from>=at && until>=from && until<=resume);
      const idx=/^git-([1-9]|10)$/.exec(owner);
      if(idx) assert(Number(idx[1])<=j+1,"future child");
      else assert(["idle","other","qa","unknown"].includes(owner));
      if(reason!==32) continue;
      const duration=(until-from)*100;
      preempted+=duration;
      owners[owner]=(owners[owner]??0)+duration;
      if(idx && Number(idx[1])===j+1) current+=duration;
      else if(idx) preceding+=duration;
    }
  }
  assert(preempted<=away && away<=outer);
  // Even if both timer edges overlap these intervals, they cannot consume more than slack.
  const minEarlier=Math.max(0,preceding-slack);
  const minAway=Math.max(0,away-slack);
  return {ns,slack,away,preempted,preceding,current,minEarlier,minAway,owners};
}

export function summarize(rows,samples) {
  return Array.from({length:10},(_,j)=>{
    const calls=samples.filter(s=>s.j===j).map(s=>account(rows[s.i],s));
    assert.equal(calls.length,512);
    function totals(group) {
      const sum={calls:group.length,owners:{},earlierMajority:0,awayMajority:0};
      for (const {owners,...times} of group){
        for(const [key,n] of Object.entries(times)) sum[key]=(sum[key]??0)+n;
        for(const [key,n] of Object.entries(owners)) sum.owners[key]=(sum.owners[key]??0)+n;
        if(times.minEarlier*2>times.ns) sum.earlierMajority++;
        if(times.minAway*2>times.ns) sum.awayMajority++;
      }
      return sum;
    }
    return {position:j+1,all:totals(calls),over3ms:totals(calls.filter(c=>c.ns>3_000_000))};
  });
}
