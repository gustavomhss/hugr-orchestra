// K4 v2: native CI only. No candidate code runs in the std/std control.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, release } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { prepareInputs } from "./k4-agent-inputs.mjs";
import { snapshot, settle } from "./k4-isolation.mjs";
import { judgeAgent } from "./k4-agent-judge.mjs";

const hash = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const root = fileURLToPath(new URL("../", import.meta.url));
const save = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + "\n", { flag: "wx" });
export const sources = ["qa/src/main.rs", "qa/src/k4_agent.rs", "qa/node/k4-agent.mjs", "qa/src/fetch.rs",
  "qa/workloads/agent.json", "scripts/k4-agent.mjs", "scripts/k4-agent-inputs.mjs", "scripts/k4-agent-judge.mjs",
  "scripts/k4-isolation.mjs", "docs/k4-agent.md"];

// Preserve pipes and immediate draining. Long series get a bounded buffer for both arms.
// The external jobs own preparation of the manifest and the interval calculations.
export function collectionLimits(samples) {
  if (samples === undefined) return { timeout: 60 * 60 * 1000, maxBuffer: 8 * 1024 * 1024 };
  assert(Number.isSafeInteger(samples) && samples >= 1000 && samples <= 64000);
  return { timeout: 338 * 60 * 1000, maxBuffer: Math.max(8 * 1024 * 1024, (2 * (samples + 31) + 1) * 512) };
}

export async function agentRuns(phase, binaries, env, out, languages, modes, samples) {
  if (samples !== undefined) {
    assert.equal(languages.length, 1);
    assert.equal(modes.length, 1);
  }
  assert.equal(process.env.GITHUB_ACTIONS, "true");
  assert.equal(process.env.GITHUB_RUN_ATTEMPT, "1", "K4 cannot run on a retry");
  assert(["control", "margin", "official"].includes(phase));
  const childEnv = { ...env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" };
  const inputs = prepareInputs(root, process.env.RUNNER_TEMP, childEnv);
  const gitHash = hash(inputs.git);
  const runs = [];
  for (const language of languages) {
    for (const mode of modes) {
      const name = [phase, language, mode].join("-");
      const file = (extension) => join(out, name + extension);
      const config = file(".json");
      save(config, { phase, mode, samples, commands: inputs.commands, expected: inputs.expected });
      const command = binaries[language];
      const args = [language === "rust" ? "k4-agent" : join(root, "qa/node/k4-agent.mjs"), config];
      const run = { name, language, mode, phase, samples, command, args, binaryHash: hash(command),
        configHash: hash(config), git: inputs.git, gitHash, commits: inputs.commits, started: new Date().toISOString() };
      runs.push(run);
      console.log("Starting K4 " + name);
      try {
        run.setup = [];
        await settle(run.setup);
        run.before = snapshot();
        const result = spawnSync(command, args, { cwd: root, env: childEnv, encoding: "utf8",
          ...collectionLimits(samples), killSignal: "SIGKILL",
          stdio: ["ignore", "pipe", "pipe"] });
        run.after = snapshot();
        run.finished = new Date().toISOString();
        run.status = result.status;
        writeFileSync(file(".jsonl"), result.stdout ?? "", { flag: "wx" });
        writeFileSync(file(".stderr.log"), result.stderr ?? "", { flag: "wx" });
        run.rawHash = hash(file(".jsonl"));
        if (result.error) throw result.error;
        assert.equal(result.status, 0, name + " " + (result.stderr || result.signal));
        assert.equal(hash(command), run.binaryHash);
        assert.equal(hash(config), run.configHash);
        assert.equal(hash(inputs.git), gitHash);
        run.result = judgeAgent(result.stdout.trimEnd().split(/\r?\n/).map((line) => JSON.parse(line)), phase, mode, samples);
        run.pass = run.result.pass && (phase !== "margin" || run.result.metrics.every((m) => m.marginNs > 0));
        console.log(JSON.stringify({ name, pass: run.pass, negative: run.result.negative?.pass,
          failures: run.result.metrics.filter((m) => !m.pass) }));
      } catch (error) {
        run.error = error.message;
        run.pass = false;
        console.error(run.error);
      }
      save(file(".result.json"), run);
    }
  }
  return runs;
}

// Only the control may run standalone. The qualification path verifies the staged artifacts first.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [language, mode] = process.argv.slice(2);
  assert.equal(process.argv.length, 4);
  assert(["rust", "node"].includes(language) && ["parallel", "series"].includes(mode));
  const out = join(root, "qa/out/k4-control");
  assert(!existsSync(out));
  mkdirSync(out, { recursive: true });
  const receipt = { schema: "hugr-omni-k4-control-v2", phase: "control", pass: false, source: process.env.GITHUB_SHA,
    target: process.env.HUGR_PROOF_ID, platform: process.platform, arch: process.arch, kernel: release(),
    cpu: [...new Set(cpus().map((cpu) => cpu.model))], node: process.version, run: process.env.GITHUB_RUN_ID,
    attempt: process.env.GITHUB_RUN_ATTEMPT, language, mode };
  try {
    const prefix = process.platform + "-" + process.arch;
    assert.equal(receipt.target, prefix + ({ linux: "-gnu", darwin: "", win32: "-msvc" }[process.platform]));
    assert(receipt.cpu.length && receipt.cpu.every(Boolean));
    const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" });
    assert.equal(head.status, 0);
    assert.equal(head.stdout.trim(), receipt.source);
    const rust = join(root, "target/release/omni-qa" + (process.platform === "win32" ? ".exe" : ""));
    receipt.hashes = Object.fromEntries(sources.map((path) => [path, hash(join(root, path))]));
    receipt.runs = await agentRuns("control", { rust, node: process.execPath }, process.env, out, [language], [mode]);
    receipt.pass = receipt.runs.length === 1 && receipt.runs[0].pass;
  } catch (error) {
    receipt.error = error.message;
    console.error(error);
  } finally {
    save(join(out, "receipt.json"), receipt);
    if (!receipt.pass) process.exitCode = 1;
  }
}
