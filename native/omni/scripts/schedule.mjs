// Map QPC windows to thread transitions. Keep every launcher event, including ones
// that do not fit a window. A gap or a broken chain invalidates the observation.
import assert from "node:assert/strict";

export function correlate(switches, rows, hz) {
  const {host,tid}=rows[0];
  const launches=[];
  for (const [i,row] of rows.entries()) {
    assert(row.host===host && host>0 && row.tid===tid && tid>0 && row.matched);
    assert.equal(row.pair,Math.floor(i/2));
    assert.equal(row.arm,["probe","std","std","probe"][i%4]);
    assert.equal(row.events.length,10);
    assert.equal(row.dispatch.length,10);
    assert.equal(row.pidNs.length,10);
    assert.equal(new Set(row.events.map(e=>e[2])).size,10);
    for (const [j,[start,end,pid]] of row.events.entries()) {
      assert(start>0 && end>start && pid>0 && start>(launches.at(-1)?.end??0));
      assert(row.pidNs[j]>0 && row.pidNs[j]<=row.totalNs);
      launches.push({i,j,start,end,pid,ns:row.pidNs[j]});
    }
  }
  const totals={calls:launches.length,matched:0,unpaired:0,preempted:0,switched:0,
    self:0,errors:0,hz,switches:switches.length};
  const intervals=[];
  const transitions=[];
  const faults=[];
  function classify(pid,at,launch) {
    if (pid===0) return "idle";
    if (pid===host) return "qa";
    if (pid===4294967295) return "unknown";
    const index=rows[launch.i].events.findIndex(([start,,p])=>start<=at && pid===p);
    return index<0?"other":"git-"+(index+1);
  }
  let cursor=0;
  for (const launch of launches) {
    const {i,j,start,end}=launch;
    const [initial,final,count,,bitmap]=rows[i].dispatch[j];
    let cpu=initial,away=null;
    const slices=[];
    const fault=(reason,index)=>{
      faults.push({i,j,reason,index,start,end});
      totals.errors++;
    };
    while (cursor<switches.length && switches[cursor][0]<start) cursor++;
    for (;cursor<switches.length && switches[cursor][0]<=end;cursor++) {
      const [at,core,from,oldPid,to,pid,reason,state,oldPriority,newPriority]=switches[cursor];
      const out=from===tid && oldPid===host;
      const enter=to===tid && pid===host;
      const next=classify(pid,at,launch);
      if (out || enter) {
        transitions.push({i,j,index:cursor,at,core,out,enter,reason,state,oldPriority,newPriority,next});
        if (out && enter) {
          totals.self++;
          fault("same thread on both sides",cursor);
          continue;
        }
      }
      if (enter) {
        if (!away) {
          fault("resume without departure",cursor);
          totals.unpaired++;
          continue;
        }
        if (at<=away.at) fault("nonpositive interval",cursor);
        slices.push({...away,resume:at,returnCpu:core});
        cpu=core;
        away=null;
      }
      if (out) {
        if (away) {
          fault("second departure",cursor);
          totals.unpaired++;
        }
        if (core!==cpu) fault("unexpected departure CPU",cursor);
        away={at,cpu:core,reason,state,oldPriority,newPriority,next,segments:[]};
      }
      if (away && core===away.cpu) away.segments.push([at,next]);
    }
    if (away) {
      fault("missing resume",cursor-1);
      totals.unpaired++;
    }
    if (final!==cpu) fault("end CPU mismatch",cursor);
    if (count!==slices.length) fault("switch count mismatch",cursor);
    if (Boolean(BigInt(bitmap)&(1n<<32n))!==slices.some(s=>s.reason===32)) fault("preemption mismatch",cursor);
    totals.matched+=slices.length;
    totals.preempted+=slices.filter(s=>s.reason===32).length;
    totals.switched+=count;
    intervals.push({i,j,slices});
  }
  // A CPU index and the two ownership categories suffice for adjacent events.
  // Never export unrelated thread or process IDs from the VM.
  for (const f of faults) {
    const idx=f.i*10+f.j;
    const task=launches[idx];
    f.neighbors=switches.slice(Math.max(0,f.index-4),f.index+5).map(
      ([at,cpu,from,p,to,q,reason,state])=>[at,cpu,from===tid && p===host,to===tid && q===host,
        classify(p,at,task),classify(q,at,task),reason,state]);
  }
  return {totals,intervals,transitions,faults};
}
