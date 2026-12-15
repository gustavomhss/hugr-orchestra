// Pair and block membership are shared by every column. Only planning exchanges arms.
import assert from "node:assert/strict";

export const grid = Object.freeze([1,2,4,8,10,12,16,24,32,48,64,96,128].map(n => n*1000));
export const sizes = Object.freeze([10,20,50]);
const draws = 4096;

// Compute in twentieths of a nanosecond to keep all three budgets exact.
export function allowance(kind, ns) {
  if (kind === "total") return 60_000_000;
  if (kind === "pid") return Math.max(5*ns, 6_000_000);
  if (kind === "lean") return 2*ns;
  throw new Error("invalid comparison");
}

export function* weights(n, size, plan) {
  assert(grid.includes(n) && sizes.includes(size) && typeof plan === "boolean");
  const blocks = (plan ? 1000 : n)/size;
  let state = 0x4b340001 ^ size ^ n;
  for (let rep=0; rep<draws; rep++) {
    const counts = new Uint16Array(2*blocks);
    for (let k=0; k<n/size; k++) {
      state ^= state<<13;
      state ^= state>>>17;
      state ^= state<<5;
      const index = Math.floor((state>>>0)/4294967296 * blocks * (plan ? 2 : 1));
      counts[plan ? index : 2*index]++;
    }
    yield counts;
  }
}

function prepare(column, size, length) {
  const {standard,probe,kind,name} = column;
  assert(standard.length === length && probe.length === length);
  const pairs = [];
  for (const [arm,values] of [standard,probe].entries()) {
    for (let i=0; i<length; i++) {
      const value = values[i];
      assert(Number.isSafeInteger(value) && value>0 && value<=Number.MAX_SAFE_INTEGER/40);
      pairs.push({value,code:2*Math.floor(i/size)+arm});
    }
  }
  pairs.sort((a,b)=>b.value-a.value);
  return {name,kind,values:Float64Array.from(pairs,x=>x.value),codes:Uint16Array.from(pairs,x=>x.code),
    median:new Float64Array(draws),tail:new Float64Array(draws)};
}

// A reversed rank uses n-r+1. The count in the opposite orientation belongs to
// the other arm. No expansion of the resampled arrays or pooling of observations.
export function quantiles(codes, values, counts, n, out) {
  let a=0, b=0, i=0;
  const tail=n/20, median=n/2;
  while (a<=median || b<=median) {
    if (i>=codes.length) throw new Error("incomplete weighted ranks");
    const code=codes[i];
    const x=counts[code], y=counts[code^1];
    if (a<=tail && a+x>tail) out[0]=values[i];
    if (b<=tail && b+y>tail) out[1]=values[i];
    if (a<=median && a+x>median) out[2]=values[i];
    if (b<=median && b+y>median) out[3]=values[i];
    a+=x;
    b+=y;
    i++;
  }
}

export function sample(columns,n,size,plan) {
  const data = columns.map(c=>prepare(c,size,plan ? 1000 : n));
  const out = new Float64Array(4);
  let rep=0;
  for (const counts of weights(n,size,plan)) {
    for (const col of data) {
      quantiles(col.codes,col.values,counts,n,out);
      const diff95 = 20*(out[1]-out[0]), diff50 = 20*(out[3]-out[2]);
      const budget95 = allowance(col.kind,out[0]), budget50 = allowance(col.kind,out[2]);
      col.median[rep] = plan ? Math.abs(diff50)/budget50 : diff50-budget50;
      col.tail[rep] = plan ? Math.abs(diff95)/budget95 : diff95-budget95;
    }
    rep++;
  }
  return data.flatMap(col=>[col.median,col.tail].map((v,k)=>{
    v.sort();
    const name=col.name+(k ? ".p95" : ".p50");
    return plan ? {name,ratio:v[3891]} : {name,lo:v[102],hi:v[3993]};
  }));
}

export function classify(point, intervals, phase) {
  assert(["control","margin","official"].includes(phase));
  assert(Number.isSafeInteger(point) && intervals.length===sizes.length);
  for (const x of intervals) assert(Number.isSafeInteger(x.lo) && Number.isSafeInteger(x.hi) && x.lo<=x.hi);
  const low=Math.min(point,...intervals.map(x=>x.lo));
  const high=Math.max(point,...intervals.map(x=>x.hi));
  const pass = phase === "margin" ? high<0 : high<=0;
  return {point,low,high,status:pass ? "pass" : low>0 ? "excess" : "inconclusive"};
}

export function judge(columns,n,phase) {
  assert(grid.includes(n) && columns.length>0);
  const intervals = sizes.map(b=>sample(columns,n,b,false));
  return columns.flatMap(({standard,probe,name,kind},i)=>{
    const a=Float64Array.from(standard).sort(), b=Float64Array.from(probe).sort();
    return [n/2,19*n/20].map((rank,k)=>{
      const ref=a[rank-1], test=b[rank-1];
      const bands=intervals.map(group=>group[2*i+k]);
      assert.equal(bands[0].name,name+(k ? ".p95" : ".p50"));
      return {name:bands[0].name,ref,test,bands,unit:"ns/20",
        ...classify(20*(test-ref)-allowance(kind,ref),bands,phase)};
    });
  });
}
