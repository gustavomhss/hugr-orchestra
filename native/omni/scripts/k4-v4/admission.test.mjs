// Synthetic manifests only. No process or benchmark is launched by these tests.
import assert from "node:assert/strict";
import {readFileSync,mkdtempSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import test from "node:test";
import {digest,lockHash} from "../lean-impact/verify.mjs";
import {admit,control,source,design,protocol} from "./admission.mjs";

test("reject changed source, missing controls, repeated VMs, smaller N and binary drift", t=>{
  const cwd = process.cwd(), env = process.env;
  const dir = mkdtempSync(join(tmpdir(),"omni-v4-admission-"));
  const target = "darwin-x64";
  const head = "1".repeat(40);
  process.chdir(dir);
  t.after(()=>{process.chdir(cwd); process.env=env; rmSync(dir,{recursive:true,force:true});});
  process.env = {...env,GITHUB_SHA:head,GITHUB_REPOSITORY:"gustavomhss/hugr-orchestra",GITHUB_RUN_ID:"123",
    GITHUB_RUN_ATTEMPT:"1",K4_REPLICA:"A",HUGR_PROOF_HEAD:source,HUGR_PROOF_ID:target,LANGUAGE_ID:"rust",MODE_ID:"series"};
  const binaries = Object.fromEntries(["node","qa","addon","supervisor"].map(key=>[key,digest(key)]));
  const data = new URL("../../docs/evidence/qualification-2026-12-03/runs/7f8f3406/frozen.json",import.meta.url);
  const {samples}=JSON.parse(readFileSync(data,"utf8"));
  assert.equal(samples["darwin-arm64-rust-parallel"],8000);
  assert.equal(samples["win32-arm64-msvc-rust-series"],16000);
  assert.equal(samples["win32-arm64-msvc-rust-parallel"],12000);
  assert.equal(samples["win32-x64-msvc-node-parallel"],8000);
  const fixture = {head,run:"123",next:"margin",control,source,design,protocol,lock:lockHash,pass:true,
    technical:20,flows:15,samples,jobs:Array.from({length:65},(_,i)=>i+1),
    bindings:{[target]:binaries},raw:Array.from({length:25},(_,i)=>digest(String(i)))};
  function load(edit=()=>{}) {
    const proof = structuredClone(fixture);
    edit(proof);
    const bytes = JSON.stringify(proof);
    writeFileSync("admission.json",bytes);
    process.env.ADMISSION_HASH = digest(bytes);
  }
  const read = ()=>admit(target,binaries);
  for (const edit of [r=>r.next="official",r=>r.run="456",r=>r.source=head,r=>r.pass=false,
    r=>r.technical=19,r=>r.flows=14,r=>r.samples["darwin-x64-rust-series"]=24000,
    r=>r.samples["darwin-arm64-rust-parallel"]=1000,r=>r.samples["win32-arm64-msvc-rust-series"]=2000,
    r=>r.samples["win32-arm64-msvc-rust-parallel"]=4000,r=>r.samples["darwin-arm64-node-parallel"]=8000,
    r=>r.samples["win32-x64-msvc-node-parallel"]=1000,
    r=>r.jobs[1]=r.jobs[0],r=>r.raw[0]=r.raw[3],r=>r.bindings[target].qa=digest("wrong")]) {
    load(edit);
    assert.throws(read);
  }
  load();
  assert.equal(read().samples,48000);
  process.env.K4_REPLICA="B";
  assert.equal(read().replica,"B");
  process.env.ADMISSION_HASH=digest("tampered");
  assert.throws(read);
  load();
  process.env.GITHUB_RUN_ATTEMPT="2";
  assert.throws(read);
});
