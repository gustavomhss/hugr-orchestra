// A separate process checks the observations after the test harness has exited.
// This receipt covers a process failure only. It makes no claim about power loss.
import { randomUUID, createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const positive = n => Number.isSafeInteger(n) && n > 0;

export function assessCut(facts, control, attempt) {
  const missing = reason => ({ verdict: "unproven", reason });
  for (const [v, reference] of [[facts, false], [control, true]]) {
    if (!v || !attempt || v.attempt !== attempt || v.cut !== "D05" || v.control !== reference ||
        v.request !== "C4" || typeof v.installation !== "string" || !v.installation ||
        v.faultConfirmed !== true || !positive(v.owner) || !positive(v.obligation) ||
        !positive(v.effectPid) || v.sameInstallation !== true) return missing("identity or interruption");
    if (v.effects !== 1 || v.recordingSuspended !== !reference ||
        v.attemptsBefore !== Number(reference)) return missing("effect window");
    if (v.effectsAfter > 1) return { verdict: "failed", reason: "duplicate effect" };
    if (v.state === "absent" || v.sameObligation === false) return { verdict: "failed", reason: "lost obligation" };
    if (v.denied === false) return { verdict: "failed", reason: "early credit" };
    if (v.live === true) return { verdict: "failed", reason: "stale custody" };
    if (v.effectsAfter !== 1 || v.state !== "present" || v.sameObligation !== true ||
        v.attemptsAfter !== v.attemptsBefore || v.startKnown !== reference ||
        v.live !== false || v.denied !== true) return missing("incomplete recovery");
  }
  if (facts.installation === control.installation) return missing("control reused the installation");
  return { verdict: "proven", cut: "D05", fault: "process" };
}

// The map describes observed facts, independent of how the harness arranges the interruption.
const activation = { reference: "active", effects: 0 };
const admission = { request: "C4", admissionsBefore: 1, debitsBefore: 2, dispatched: false, effects: 0 };
const wal = { request: "C4", sameObligation: true, walCreated: true, effects: 0 };
const recovery = { request: "C4", sameObligation: true, live: false, effects: 1, effectsAfter: 1, denied: true };
const expected = {
  D01: activation, "D02-before": activation, "D02-after": activation,
  D03: { ...admission, state: "absent", debitsAfter: 0 },
  D04: { ...admission, state: "present", debitsAfter: 2 },
  D06: { ...recovery, interruptions: 1, exitCode: 7 },
  "D07-checkpoint": { ...wal, checkpointBlocked: true, reused: false },
  "D07-reuse": { ...wal, checkpointBlocked: false, reused: true },
  D08: { ...recovery, interruptions: 2, exitCode: null },
};

export function assessProcess(proof) {
  const { facts, control, attempt, observations } = proof;
  const d05 = assessCut(facts, control, attempt);
  if (d05.verdict !== "proven") return d05;
  const seen = new Set([facts.installation, control.installation]);
  for (const [name, criteria] of Object.entries(expected)) {
    const sample = observations[name];
    const incomplete = reason => ({ verdict: "unproven", cut: name, reason });
    if (!sample || sample.attempt !== attempt || sample.cut !== name.slice(0, 3) ||
        sample.faultConfirmed !== true || typeof sample.installation !== "string" || !sample.installation ||
        seen.has(sample.installation)) return incomplete("identity or interruption");
    seen.add(sample.installation);
    if ((criteria === activation || name.startsWith("D07")) && sample.phase !== name) return incomplete("phase");
    if ("interruptions" in criteria && (!positive(sample.owner) || !positive(sample.obligation))) {
      return incomplete("missing obligation");
    }
    for (const [key, value] of Object.entries({ sameInstallation: true, ...criteria })) {
      if (!Object.hasOwn(sample, key)) return incomplete(key);
      if (sample[key] !== value) return { verdict: "failed", cut: name, reason: key };
    }
  }
  return { verdict: "proven", fault: "process", observations: seen.size };
}

// Cargo can relink the debug DLL when enabling dev-only features. Pin the
// installed wheel before Cargo starts, independently of that output directory.
function installedWheel() {
  const receipt = join(process.env.CARGO_TARGET_DIR ?? "target", "debug", "fabric-python", "candidate.json");
  const { sha256 } = JSON.parse(readFileSync(receipt, "utf8"));
  if (typeof sha256 !== "string" || !/^[0-9a-f]{64}$/.test(sha256)) throw new Error("Invalid wheel receipt");
  return sha256;
}

export function workspaceTests(command, args, filtered) {
  if (filtered) {
    const run = spawnSync(command, args, { stdio: "inherit" });
    return run.status === 0 ? null : "filtered tests failed";
  }
  let wheel;
  try {
    wheel = installedWheel();
  } catch (error) {
    // Keep collecting diagnostics for independent tests even after a failed install.
    console.error("No verified wheel for the workspace observer", error.message);
  }
  const attempt = randomUUID();
  const dir = mkdtempSync(join(tmpdir(), "fabric-cut-"));
  try {
    const run = spawnSync(command, args, { stdio: "inherit",
      env: { ...process.env, FABRIC_CUT_ATTEMPT: attempt, FABRIC_CUT_DIR: dir,
        FABRIC_PYTHON_WHEEL_SHA256: wheel ?? "" } });
    const proof = { run: process.env.GITHUB_RUN_ID, sha: process.env.GITHUB_SHA,
      platform: process.platform, arch: process.arch, attempt, wheel, exit: run.status };
    try {
      const load = file => JSON.parse(readFileSync(join(dir, file), "utf8"));
      proof.facts = load("d05.json");
      proof.control = load("d05-control.json");
      proof.observations = {};
      for (const name of Object.keys(expected)) proof.observations[name] = load(name.toLowerCase() + ".json");
      proof.assessment = assessProcess(proof);
    } catch (error) {
      proof.assessment = { verdict: "unproven", reason: error.message };
    }
    proof.sha256 = createHash("sha256").update(JSON.stringify(proof)).digest("hex");
    console.log("FABRIC_PROCESS_CUT=" + JSON.stringify(proof));
    if (run.status !== 0) return "cargo test failed: " + (run.error?.message ?? run.signal ?? run.status);
    if (!wheel) return "missing installed Python wheel receipt";
    return proof.assessment.verdict === "proven" ? null : proof.assessment.reason;
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}
