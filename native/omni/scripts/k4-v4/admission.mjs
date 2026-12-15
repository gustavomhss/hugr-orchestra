// This admission is only valid for margin. The upstream job verifies and replays the
// original calibration on Linux before giving its hash-bound result to hosted VMs.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {digest, targets, lockHash} from "../lean-impact/verify.mjs";

export const control = "49621513285";
export const source = "a01f428613ff723700882f682bb8f5ee3bb29b79";
export const design = "02db444f2d3e39f1936520c9699629770e020248444d8b130db41a9739c158c0";
export const protocol = "9c5c7e6e84fcac5183559c696fcad031c021245f95f268e440ff2fbb846d7f8d";
export const runners = {"darwin-x64":"macos-15-intel","darwin-arm64":"macos-15","linux-x64-gnu":"ubuntu-24.04",
  "win32-x64-msvc":"windows-2022","win32-arm64-msvc":"windows-11-arm"};

export function gates() {
  const env = process.env;
  assert.equal(env.GITHUB_REPOSITORY, "gustavomhss/hugr-orchestra");
  assert.equal(env.GITHUB_RUN_ATTEMPT, "1");
  assert.equal(env.HUGR_PROOF_HEAD, source);
  assert.match(env.GITHUB_SHA,/^[\da-f]{40}$/);
  assert.match(env.GITHUB_RUN_ID,/^[1-9]\d*$/);
  const bytes = readFileSync("admission.json");
  assert.equal(digest(bytes), env.ADMISSION_HASH);
  const proof = JSON.parse(bytes);
  assert.deepEqual([proof.next,proof.head,proof.run,proof.source,proof.control,proof.design,proof.protocol,proof.lock],
    ["margin",env.GITHUB_SHA,env.GITHUB_RUN_ID,source,control,design,protocol,lockHash]);
  assert.deepEqual([proof.technical,proof.flows,proof.pass],[20,15,true]);
  const plan=readFileSync(new URL("../../docs/evidence/qualification-2026-12-03/runs/661ca4bf/frozen.json",import.meta.url),"utf8").replaceAll("\r\n","\n");
  assert.equal(digest(plan),design);
  assert.equal(JSON.parse(plan).protocol,protocol);
  assert.deepEqual(proof.samples,JSON.parse(plan).samples);
  assert.equal(Object.keys(proof.samples).length,25);
  assert.equal(proof.jobs.length,65);
  assert(proof.jobs.every(id=>Number.isSafeInteger(id) && id>0));
  assert.equal(new Set(proof.jobs).size,65);
  assert.equal(proof.raw.length,25);
  assert.equal(new Set(proof.raw).size,25);
  for (const hash of proof.raw) assert.match(hash,/^[0-9a-f]{64}$/);
  for (const target of targets) {
    assert.equal(proof.samples[target+"-lean"],1000);
    for (const lang of ["rust","node"]) for (const mode of ["series","parallel"]) {
      const n = proof.samples[[target,lang,mode].join("-")];
      assert([1000,2000,4000,8000,10000,12000,16000,24000,48000,64000].includes(n));
      if (target==="darwin-x64" && mode==="series") assert.equal(n,48000);
    }
  }
  return proof;
}

export function admit(target, binaries) {
  const proof = gates();
  const env = process.env;
  assert(targets.includes(target));
  assert(["A","B"].includes(env.K4_REPLICA));
  const tech = Boolean(env.HUGR_PROOF_ID);
  if (tech) {
    assert.equal(target,env.HUGR_PROOF_ID);
    assert(["rust","node"].includes(env.LANGUAGE_ID) && ["series","parallel"].includes(env.MODE_ID));
  } else assert.equal(target,env.LEAN_TARGET);
  const cell = tech ? [target,env.LANGUAGE_ID,env.MODE_ID].join("-") : target+"-lean";
  const samples = proof.samples[cell];
  assert(Number.isSafeInteger(samples) && samples>=1000 && samples<=64000);
  if (!tech) assert.equal(samples,1000);
  const bindings = proof.bindings[target];
  for (const key of tech ? ["node","qa","addon","supervisor"] : ["node","addon","supervisor"]) {
    assert.match(binaries[key],/^[0-9a-f]{64}$/);
    assert.equal(binaries[key],bindings[key],"changed binary "+key);
  }
  return {cell, samples, bindings, control, source, replica:env.K4_REPLICA, proof:env.ADMISSION_HASH};
}
