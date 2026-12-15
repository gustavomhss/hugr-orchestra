// Reconstruct the recording only. No clock adjustment, time filtering, K4 verdict or workload.
import assert from "node:assert/strict";

// A QPC span sits INSIDE the two counter reads. Require a unique complete explanation
// of the counters as well. Never add outside segments to the timed interval.
export function decode(samples, timeline) {
  assert(samples.length>0 && timeline.length>0);
  const used=new Set(), outside=[], self=[], pairs=[];
  let pos=0, last=-1, events=0;
  for (const [at,cpu,out,enter,reason,state] of timeline) {
    assert(Number.isSafeInteger(at) && at>last,"ambiguous timestamp");
    assert(Number.isInteger(cpu) && cpu>=0 && cpu<4);
    assert(typeof out==="boolean" && typeof enter==="boolean" && (out || enter));
    assert(Number.isInteger(reason) && reason>=0 && reason<64);
    assert(!out || !enter || state===2,"self event without Running state");
    last=at;
  }
  for (const [index,{start,end,profile}] of samples.entries()) {
    assert(Number.isSafeInteger(start) && Number.isSafeInteger(end) && end>start);
    assert(index===0 || start>samples[index-1].end);
    const [initial,final,count,,bits]=profile;
    assert(Number.isSafeInteger(count) && count>=0 && Number.isSafeInteger(bits) && bits>=0);
    while (pos<timeline.length && timeline[pos][0]<start) pos++;
    let cpu=null,away=null,bitmap=0n,record=[];
    const first=pos;
    for (;pos<timeline.length && timeline[pos][0]<=end;pos++) {
      const [at,core,out,enter,reason]=timeline[pos];
      events++;
      if (cpu===null) cpu=core;
      if (out && enter) {
        assert(!away && core===cpu,"self event while absent or on another CPU");
        self.push({index,at,core,reason});
      } else if (out) {
        assert(!away && core===cpu,"invalid departure");
        away={at,core,reason};
        bitmap|=1n<<BigInt(reason);
      } else {
        assert(away,"orphan resume");
        record.push({...away,resume:at,returnCpu:core});
        cpu=core;
        away=null;
      }
    }
    assert(!away,"orphan departure");
    assert(count>=record.length,"too many pairs");
    const firstCpu=first===pos?null:timeline[first][1];
    if (count===record.length) {
      assert.equal(bitmap,BigInt(bits),"reason mismatch");
      assert(firstCpu===null ? initial===final : initial===firstCpu && cpu===final,"CPU mismatch");
    } else {
      // An unmatched counter can only be assigned to a whole neighboring switch pair.
      // Do not guess if more than one pair is possible or was missed.
      assert.equal(count-record.length,1,"multiple extra counters");
      const options=[];
      for(const k of [first-2,pos]) {
        const dep=timeline[k],ret=timeline[k+1];
        if(!dep || !ret || !dep[2] || dep[3] || ret[2] || !ret[3]) continue;
        const left=k<first;
        if(left && (!index || dep[0]<=samples[index-1].end || ret[0]>=start)) continue;
        if(!left && (!samples[index+1] || dep[0]<=end || ret[0]>=samples[index+1].start)) continue;
        if((bitmap | (1n<<BigInt(dep[4])))!==BigInt(bits)) continue;
        if(firstCpu===null) {
          if(dep[1]!==initial || ret[1]!==final) continue;
        } else if(left ? (dep[1]!==initial || ret[1]!==firstCpu || cpu!==final) :
                         (initial!==firstCpu || cpu!==dep[1] || ret[1]!==final)) continue;
        options.push({index,k,left,at:dep[0],resume:ret[0],from:dep[1],to:ret[1],reason:dep[4]});
      }
      assert.equal(options.length,1,"no unique adjacent pair");
      assert(!used.has(options[0].k),"shared boundary pair");
      used.add(options[0].k);
      outside.push(options[0]);
    }
    pairs.push(record);
  }
  assert.equal(events,self.length+2*pairs.reduce((n,r)=>n+r.length,0));
  return {events,self,outside,pairs};
}
