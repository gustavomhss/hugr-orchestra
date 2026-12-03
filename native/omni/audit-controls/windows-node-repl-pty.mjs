#!/usr/bin/env node
// Compare Windows' ConPTY and staged Omni with the original Node QA-C workload.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { release } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";
import { TerminalStream } from "../qa/node/terminal-stream.mjs";
import { artifactTarget, stagedArtifact, verifyArtifact } from "../scripts/k4-ci.mjs";
import { checked, identities, source } from "../scripts/qa-ci/identity.mjs";
import { ConPtyScreen } from "./windows-conpty-screen.mjs";

const STEP = 20_000;
const TASK = STEP * 8;
const LIMIT = 1024 * 1024;
// Node workload object at ef927b0d, encoded by JSON.stringify and hashed with SHA-256.
const ORIGINAL_SHELL = "2df4f4e628d9c25d92a4046abe94dd114c58b470cf11a3924273b245a1813810";
const root = fileURLToPath(new URL("../", import.meta.url));
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const vmInterrupt = "Script execution was interrupted by `SIGINT`";

function verifyScreenControls() {
  const render = (data) => {
    const screen = new ConPtyScreen();
    for (const byte of data) screen.feed(byte);
    return screen;
  };
  assert(!render("ban> ner\r\n").prompt(0));
  assert(!render(">\x1b[1;2H").prompt(0));
  assert(!render(">\x1b[2;3H").prompt(0));
  assert(!render("\x1b]0;> \x07\x1b[1;3H").prompt(0));
  const screen = render(">\r\n\r\n\x1b[1;3H");
  assert.equal(screen.prompt(0)?.cells, "> ");
  assert(!screen.prompt(screen.checkpoint()));
}

function watched() {
  const deferred = Promise.withResolvers();
  deferred.promise.catch(() => {});
  return deferred;
}

async function bounded(promise, until, action) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${action} exceeded its deadline`)), Math.max(0, until - Date.now()));
    })]);
  } finally { clearTimeout(timer); }
}

function direct(python, shell, log) {
  const adapter = fileURLToPath(new URL("./windows-direct-conpty.py", import.meta.url));
  const proc = spawn(python, [adapter, process.execPath, ...shell.args], { cwd: root,
    env: { ...process.env, ...shell.env }, windowsHide: true });
  const ready = watched();
  const exit = watched();
  const close = watched();
  let cleaned;
  let lifecycleLines = 0;
  const fail = (error) => { ready.reject(error); exit.reject(error); };
  proc.on("error", fail);
  proc.stdin.on("error", fail);
  createInterface({ input: proc.stderr }).on("line", (line) => {
    if (++lifecycleLines > 80) return;
    try {
      const { type, ...event } = JSON.parse(line);
      if (type === "ready") ready.resolve(event.pid);
      else if (type === "exit") exit.resolve(event);
      else if (type === "cleaned") cleaned = event.ok;
      else throw new Error("unknown direct ConPTY event");
      log({ type: `adapter-${type}`, ...event });
    } catch { log({ type: "adapter-stderr", text: line.slice(0, 4096) }); }
  });
  proc.on("close", (code, signal) => {
    fail(new Error(`direct adapter ended (${code}, ${signal}) before emitting a required event`));
    close.resolve({ code, signal, cleaned });
  });
  return {
    ready: ready.promise,
    output: proc.stdout,
    wait: () => exit.promise,
    write: (data) => new Promise((resolveWrite, reject) => proc.stdin.write(data, (error) => error ? reject(error) : resolveWrite())),
    async stop() {
      proc.stdin.end();
      const result = await bounded(close.promise, Date.now() + 11_000, "direct ConPTY cleanup");
      assert(result.cleaned && result.code === 0 && !result.signal, "direct ConPTY cleanup could not be confirmed");
    },
  };
}

function omni(shell) {
  const lib = createRequire(import.meta.url)(join(root, "bindings/node/index.js"));
  const child = lib.spawn(process.execPath, shell.args, { cwd: root, env: shell.env, pty: { cols: 100, rows: 30 }, text: false });
  return { ready: Promise.resolve(child.pid), output: child.output,
    wait: () => child.wait(), write: (data) => child.write(data),
    stop: () => bounded(child.stop({ graceMs: 1000 }), Date.now() + 6000, "Omni job cleanup") };
}

async function probe(create, shell, result, out) {
  const start = performance.now();
  const taskDeadline = Date.now() + TASK;
  const transcript = join(out, result.transport + ".bin");
  const trace = join(out, result.transport + ".jsonl");
  const log = (event) => appendFileSync(trace, JSON.stringify({ ms: Math.round(performance.now() - start), ...event }) + "\n");
  writeFileSync(transcript, "", { flag: "wx" });
  const peer = create(log);
  const screen = new ConPtyScreen();
  const deadline = () => Math.min(taskDeadline, Date.now() + STEP);
  let bytes = 0;
  let chunks = 0;
  let text = "";
  let offset = 0;
  const visible = () => stripVTControlCharacters(text);
  let step = "startup";
  const output = async function* () {
    for await (const item of peer.output) {
      const data = item.data ?? item;
      assert(typeof data !== "string", "PTY output was decoded before capture");
      bytes += data.length;
      assert(bytes <= LIMIT, "ConPTY output exceeded 1 MiB");
      assert(++chunks <= 4096, "ConPTY output exceeded 4096 chunks");
      appendFileSync(transcript, data);
      log({ type: "output", bytes: data.length, lostBefore: item.lostBefore ?? 0 });
      yield { data, lostBefore: item.lostBefore ?? 0 };
    }
    log({ type: "eof" });
  };
  const terminal = new TerminalStream({ output: output(),
    write(data) {
      log({ type: "input", step, hex: Buffer.from(data).toString("hex") });
      return peer.write(data);
    },
    wait: async () => {
      result.exit = await peer.wait();
      log({ type: "exit", ...result.exit });
      return result.exit;
    },
  }, (part) => { text += part; screen.feed(part); });

  async function more(until) {
    assert(await terminal.more(until), `ConPTY ended while observing ${step}`);
  }

  async function observe(marker, until) {
    let begin = visible().indexOf(marker, offset);
    while (begin < 0) {
      await more(until);
      begin = visible().indexOf(marker, offset);
    }
    offset = begin + marker.length;
    log({ type: "observed", step, marker });
  }

  async function prompt(after, until, shadowLiteral = false) {
    let rendered;
    let literal;
    for (;;) {
      if (screen.unknown) throw new Error(`cannot establish rendered prompt: ${screen.unknown}`);
      rendered = screen.prompt(after);
      literal = visible().includes(shell.prompt, offset);
      if (rendered && (!shadowLiteral || literal)) break;
      try { await more(until); }
      catch (error) {
        if (shadowLiteral && rendered && !literal && error.message === "timed out") break;
        throw error;
      }
    }
    log({ type: "prompt", step, literal, rendered });
    if (shadowLiteral) {
      result.originalLiteralStartup = literal ? "matched" : "timed-out";
      log({ type: "original-literal-startup", outcome: result.originalLiteralStartup,
        expected: shell.prompt, strippedTail: visible().slice(-200) });
    }
  }

  try {
    const initial = deadline();
    log({ type: "ready", pid: await bounded(peer.ready, initial, step) });
    await observe(`Welcome to Node.js ${process.version}.`, initial);
    await prompt(0, initial, true);
    step = "say";
    let after = screen.checkpoint();
    await bounded(terminal.write(shell.say), deadline(), step);
    await observe(shell.said, deadline());
    step = "prompt after say";
    await prompt(after, deadline());
    step = "long";
    await bounded(terminal.write(shell.long), deadline(), step);
    await observe(shell.longing, deadline());
    step = "Ctrl-C";
    after = screen.checkpoint();
    await bounded(terminal.write("\x03"), deadline(), step);
    const interrupted = deadline();
    await observe(vmInterrupt, interrupted);
    step = "prompt after Ctrl-C";
    await prompt(after, interrupted);
    step = "exit";
    await bounded(terminal.write(shell.exit), deadline(), step);
    const exiting = deadline();
    const status = await terminal.wait(exiting);
    assert(status.exitCode === 0 && !status.signal && !status.forced && (status.reason === undefined || status.reason === "exit"), "REPL did not exit naturally with zero");
    while (await terminal.more(exiting)) { /* Capture the final ConPTY frame. */ }
    result.outcome = "conversation-observed";
  } catch (error) {
    result.outcome = "incomplete";
    result.error = { step, message: error.message, unknownLayout: screen.unknown, strippedTail: visible().slice(-200) };
  } finally {
    result.transcriptBytes = bytes;
    await peer.stop();
    result.cleaned = true;
  }
}

async function main() {
  assert.equal(process.env.GITHUB_ACTIONS, "true", "Windows GitHub Actions required");
  const native = artifactTarget("win32-x64-msvc");
  assert.equal(process.version, "v22.23.5", "use the original Windows x64 QA Node build");
  assert.equal(process.argv.length, 3, "usage: node audit-controls/windows-node-repl-pty.mjs <fresh-output-directory>");
  const out = resolve(process.argv[2]);
  mkdirSync(out, { recursive: true });
  const path = join(out, "receipt.json");
  writeFileSync(path, "{}\n", { flag: "wx" });
  const receipt = { qualifying: false, runId: process.env.GITHUB_RUN_ID, attempt: process.env.GITHUB_RUN_ATTEMPT,
    target: native.id, node: process.version, kernel: release(), probes: [] };
  try {
    verifyScreenControls();
    receipt.renderedPromptControls = "passed";
    receipt.source = source(root);
    const { artifactProof, packedProof, ...staged } = stagedArtifact(root, native);
    const workload = join(root, "qa/workloads/shells.json");
    const adapter = fileURLToPath(new URL("./windows-direct-conpty.py", import.meta.url));
    const renderer = fileURLToPath(new URL("./windows-conpty-screen.mjs", import.meta.url));
    const python = checked("python", ["-c", "import sys; print(sys.executable)"], root);
    const paths = { ...staged, node: process.execPath, python, workload, adapter, renderer, artifactProof,
      ...(packedProof ? { packedProof } : {}) };
    receipt.files = identities(paths);
    verifyArtifact(json(artifactProof), receipt.source, receipt.files, native.id, packedProof && json(packedProof));
    process.env.HUGR_OMNI_ADDON = staged.addon;
    process.env.HUGR_OMNI_SUPERVISOR = staged.supervisor;
    const shell = json(workload).shells.find(({ name, os }) => name === "node-repl" && os.includes("windows"));
    assert.equal(shell.program, "node");
    assert.equal(createHash("sha256").update(JSON.stringify(shell)).digest("hex"), ORIGINAL_SHELL, "Windows Node QA-C inputs changed");
    receipt.shell = shell;
    for (const [transport, create] of [["os-conpty", (log) => direct(python, shell, log)], ["omni-conpty", () => omni(shell)]]) {
      const result = { transport, cleaned: false };
      receipt.probes.push(result);
      await probe(create, shell, result, out);
    }
    assert.deepEqual(identities(paths), receipt.files, "diagnostic inputs changed");
    assert.deepEqual(source(root), receipt.source, "Omni source changed during diagnosis");
    assert(receipt.probes.every(({ outcome, cleaned }) => outcome === "conversation-observed" && cleaned), "a ConPTY conversation or cleanup was incomplete");
    receipt.outcome = "evidence-collected";
  } catch (error) {
    receipt.outcome = "error";
    receipt.error = error.message;
  } finally {
    writeFileSync(path, JSON.stringify(receipt, null, 2) + "\n");
    console.log("OMNI_WINDOWS_NODE_REPL=" + JSON.stringify({ outcome: receipt.outcome, path, probes: receipt.probes }));
    if (receipt.outcome === "error") process.exitCode = 1;
  }
}

await main();
