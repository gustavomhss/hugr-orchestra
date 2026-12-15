import assert from "node:assert/strict";
import test from "node:test";
import {capacity,estimate,minutes} from "./capacity.mjs";

test("full quiet window charged just once, thirty minutes of logistics intact",()=>{
  assert.equal(minutes.prepare+minutes.transfer+minutes.audit,30);
  const rust=estimate(230246,333616);
  assert.deepEqual(estimate(300000,333616).vmMs,rust.vmMs);
  assert.equal(estimate(300001,333616).vmMs,rust.vmMs+1);
  assert.equal(rust.onceMs,300000);
  assert.equal(rust.totalMs-rust.reservedMs,30*60000);
  assert.equal(rust.reservedMs,Math.ceil((300000+333616*48030/1030)*1.3));
  assert.equal(rust.fits,true);
  assert.equal(estimate(15000,340000).fits,false);
  assert.throws(()=>estimate(230246,333616,47999));
  assert.throws(()=>estimate(0,333616));
  assert.throws(()=>estimate(300000,NaN));
});

test("preserve both Intel receipts and apply three ARM64 and one Windows x64 revision",()=>{
  const result=capacity();
  const revised=result.cells.filter(row=>!row.retained);
  assert.equal(result.cells.length,25);
  assert.deepEqual(revised.filter(r=>r.forecast).map(r=>[r.cell,r.pairs,r.vmMs]),[
    ["darwin-arm64-rust-parallel",8000,1972843],
    ["win32-arm64-msvc-rust-series",16000,14937605],
    ["win32-arm64-msvc-rust-parallel",12000,6684509],
    ["win32-x64-msvc-node-parallel",8000,4588633],
  ]);
  assert.deepEqual(revised.filter(r=>!r.forecast).map(r=>[r.cell,r.pairs,r.seriesMs]),[
    ["darwin-x64-node-series",48000,292959],["darwin-x64-rust-series",48000,333616],
  ]);
  assert(revised.every(r=>r.spareMs>0 && r.fits));
  assert(result.allFit);
});
