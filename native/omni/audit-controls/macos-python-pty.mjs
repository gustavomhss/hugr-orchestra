#!/usr/bin/env node
// Compare the existing QA-C Python conversation on direct OS and staged Omni PTYs.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";
import { TerminalStream } from "../qa/node/terminal-stream.mjs";
import { artifactTarget, stagedArtifact, verifyArtifact } from "../scripts/k4-ci.mjs";
import { checked, identities, source } from "../scripts/qa-ci/identity.mjs";

const STEP = 20_000;
const TASK = STEP * 8;
const LIMIT = 1024 * 1024;
const root = fileURLToPath(new URL("../", import.meta.url));
const json = (path) => JSON.parse(readFileSync(path, "utf8"));

function watched() {
  const deferred = Promise.withResolvers();
  deferred.promise.catch(() => {});
  return deferred;
}

async function bounded(promise, ms, step) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${step} exceeded its deadline`)), Math.max(0, ms));
    })]);
  } finally {
    clearTimeout(timer);
  }
}

function direct(program, args, env, log) {
  const adapter = fileURLToPath(new URL("./macos-python-pty.py", import.meta.url));
  const proc = spawn(program, [adapter, program, ...args], { cwd: root, env: { ...process.env, ...env } });
  const output = new PassThrough({ objectMode: true });
  const ready = watched();
  const exit = watched();
  const closed = watched();
  const pending = new Map();
  let id = 0;
  let ended = false;
  let cleaned = false;
  let stderr = "";
  const fail = (error) => {
    ready.reject(error);
    exit.reject(error);
    for (const ack of pending.values()) ack.reject(error);
    output.destroy(error);
    proc.stdin.end();
  };
  output.on("error", () => {});
  proc.on("error", fail);
  proc.stdin.on("error", fail);
  proc.stderr.setEncoding("utf8");
  proc.stderr.on("data", (text) => { stderr = (stderr + text).slice(-8192); });
  const events = createInterface({ input: proc.stdout });
  events.on("line", (line) => {
    try {
      const { type, ...event } = JSON.parse(line);
      if (type === "ready") ready.resolve(event.pid);
      else if (type === "data") output.write({ data: Buffer.from(event.hex, "hex") });
      else if (type === "exit") exit.resolve(event);
      else if (type === "ack") {
        assert(pending.has(event.id), "unexpected direct PTY write acknowledgement");
        pending.get(event.id).resolve();
        pending.delete(event.id);
      } else if (type === "cleaned") cleaned = true;
      else if (type === "eof") {
        ended = true;
        output.end();
      } else throw new Error(`unknown direct PTY event ${type}`);
    } catch (error) {
      fail(error);
    }
  });
  proc.on("close", (code, signal) => {
    if (code !== 0 || !cleaned || !ended) fail(new Error(`direct PTY adapter ended (${code}, ${signal}): ${stderr}`));
    closed.resolve({ code, signal, cleaned, stderr });
  });
  return {
    output,
    ready: () => ready.promise,
    wait: () => exit.promise,
    write(data) {
      const ack = watched();
      pending.set(++id, ack);
      proc.stdin.write(JSON.stringify({ id, hex: Buffer.from(data).toString("hex") }) + "\n");
      return ack.promise;
    },
    async stop() {
      proc.stdin.end();
      try {
        const status = await bounded(closed.promise, 6000, "direct PTY cleanup");
        log({ type: "adapter-close", ...status });
        assert(status.cleaned && status.code === 0, "direct PTY adapter failed cleanup or ended abnormally");
      } catch (error) {
        if (proc.exitCode === null && proc.signalCode === null) {
          proc.kill("SIGTERM");
          await bounded(closed.promise, 6000, "direct PTY termination");
        }
        throw error;
      }
    },
  };
}

function omniPTY(program, args, env) {
  const omni = createRequire(import.meta.url)(join(root, "bindings/node/index.js"));
  const child = omni.spawn(program, args, { cwd: root, env, pty: { cols: 100, rows: 30 }, text: false });
  return {
    output: child.output,
    ready: () => child.pid,
    wait: () => child.wait(),
    write: (data) => child.write(data),
    stop: () => bounded(child.stop({ graceMs: 1000 }), 6000, "Omni tree cleanup"),
  };
}

async function probe(kind, create, shell, program, env, out, result) {
  const started = performance.now();
  const taskUntil = Date.now() + TASK;
  const eventFile = join(out, `${kind}.jsonl`);
  const transcript = join(out, `${kind}.bin`);
  const log = (event) => writeFileSync(eventFile, JSON.stringify({ ms: Math.round(performance.now() - started), ...event }) + "\n", { flag: "a" });
  writeFileSync(transcript, Buffer.alloc(0), { flag: "wx" });
  let bytes = 0;
  let text = "";
  let offset = 0;
  let operation = "spawn";
  const transport = create(program, shell.args, env, log);
  const output = async function* () {
    for await (const item of transport.output) {
      assert(typeof item.data !== "string", "raw PTY data was decoded before capture");
      const raw = Buffer.from(item.data);
      bytes += raw.byteLength;
      assert(bytes <= LIMIT, "terminal output exceeded the transcript limit");
      writeFileSync(transcript, raw, { flag: "a" });
      log({ type: "output", bytes: raw.byteLength, lostBefore: item.lostBefore ?? 0 });
      yield item;
    }
    log({ type: "eof" });
  };
  const stream = new TerminalStream({ output: output(),
    write(data) {
      log({ type: "input", step: operation, hex: Buffer.from(data).toString("hex") });
      return transport.write(data);
    },
    wait: async () => {
      result.exit = await transport.wait();
      log({ type: "exit", ...result.exit });
      return result.exit;
    },
  }, (part) => { text += part; });
  const conversation = [
    ["prompt", "expect", shell.prompt], ["say", "write", shell.say], ["said", "expect", shell.said],
    ["prompt after say", "expect", shell.prompt], ["long", "write", shell.long], ["longing", "expect", shell.longing],
    ["Ctrl-C", "write", "\x03"],
    ...(shell.interrupted === undefined ? [] : [["interrupted", "expect", shell.interrupted]]),
    ["prompt after Ctrl-C", "expect", shell.prompt], ["exit command", "write", shell.exit],
  ];
  try {
    log({ type: "ready", pid: await bounded(Promise.resolve(transport.ready()), STEP, "spawn") });
    for (const [step, action, value] of conversation) {
      operation = step;
      const until = Math.min(taskUntil, Date.now() + STEP);
      if (action === "write") await bounded(stream.write(value), until - Date.now(), step);
      else {
        let match = stripVTControlCharacters(text).indexOf(value, offset);
        while (match < 0) {
          assert(await stream.more(until), `terminal output ended before ${step}`);
          match = stripVTControlCharacters(text).indexOf(value, offset);
        }
        offset = match + value.length;
      }
      log({ type: "step", step });
    }
    operation = "root exit";
    const until = Math.min(taskUntil, Date.now() + STEP);
    await stream.wait(until);
    operation = "drain after root exit";
    while (await stream.more(until)) { /* Retain the complete raw transcript. */ }
    result.outcome = "conversation-observed";
  } catch (error) {
    result.outcome = "incomplete";
    result.error = { operation, message: error.message };
  } finally {
    try {
      await transport.stop();
      result.cleaned = true;
    } finally {
      result.transcriptBytes = bytes;
    }
  }
}

async function main() {
  assert.equal(process.env.GITHUB_ACTIONS, "true", "PTY diagnosis is GitHub Actions only");
  assert.equal(process.platform, "darwin");
  assert(Number(process.versions.node.split(".")[0]) >= 22, "Node 22+ required");
  assert.equal(process.argv.length, 3, "usage: node audit-controls/macos-python-pty.mjs <fresh-output-directory>");
  const out = resolve(process.argv[2]);
  mkdirSync(out, { recursive: true });
  const receiptPath = join(out, "receipt.json");
  writeFileSync(receiptPath, "{}\n", { flag: "wx" });
  const receipt = { qualifying: false, scope: "Existing QA-C Python workload on two PTY transports", probes: [] };
  try {
    const native = artifactTarget(process.env.HUGR_PROOF_ID ?? `darwin-${process.arch}`);
    receipt.target = native.id;
    receipt.source = source(root);
    receipt.github = { job: process.env.GITHUB_JOB, runId: process.env.GITHUB_RUN_ID, attempt: process.env.GITHUB_RUN_ATTEMPT };
    const { artifactProof, packedProof, ...staged } = stagedArtifact(root, native);
    const workload = join(root, "qa/workloads/shells.json");
    const python = checked("python3", ["-c", "import sys; print(sys.executable)"], root);
    const paths = { ...staged, python, workload, artifactProof, ...(packedProof ? { packedProof } : {}) };
    receipt.files = identities(paths);
    verifyArtifact(json(artifactProof), receipt.source, receipt.files, native.id, packedProof && json(packedProof));
    process.env.HUGR_OMNI_ADDON = staged.addon;
    process.env.HUGR_OMNI_SUPERVISOR = staged.supervisor;
    receipt.python = checked(python, ["--version"], root);
    receipt.node = process.version;
    receipt.system = checked("sw_vers", [], root);
    receipt.environment = { term: process.env.TERM, pythonStartupSet: Boolean(process.env.PYTHONSTARTUP) };
    const shell = json(workload).shells.find(({ name, os }) => name === "python-repl" && os.includes("macos"));
    assert.equal(shell.program, "python3");
    receipt.shell = shell;
    const env = { CI: "true", HUGR_QA_TASK: "macos-python-pty-diagnostic", ...shell.env };
    for (const [kind, create] of [["os-pty", direct], ["omni-pty", omniPTY]]) {
      const result = { transport: kind, cleaned: false };
      receipt.probes.push(result);
      await probe(kind, create, shell, python, env, out, result);
    }
    assert.deepEqual(identities(paths), receipt.files, "diagnostic inputs changed");
    assert.deepEqual(source(root), receipt.source, "checked-out source changed");
    assert(receipt.probes.every(({ outcome }) => outcome === "conversation-observed"), "a PTY conversation was incomplete");
    receipt.outcome = "evidence-collected";
  } catch (error) {
    receipt.outcome = "error";
    receipt.error = error.message;
  } finally {
    writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n");
    console.log("OMNI_MACOS_PYTHON_PTY=" + JSON.stringify({ target: receipt.target, receipt: receiptPath, outcome: receipt.outcome,
      probes: receipt.probes.map(({ transport, exit, outcome, cleaned }) => ({ transport, exit, outcome, cleaned })) }));
    if (receipt.outcome === "error") process.exitCode = 1;
  }
}

await main();
