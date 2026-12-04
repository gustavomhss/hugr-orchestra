// A system ConPTY byte bridge; the terminal parser and marker matcher are the original QA implementations.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, isAbsolute, join } from "node:path";
import { Transform } from "node:stream";

import { emit, prepareConsole, Runner, setup } from "./runner.mjs";
import { Seen } from "./seen.mjs";
import { TerminalStream } from "./terminal-stream.mjs";

const STEP = 20_000;
const CAPTURE = 1024 * 1024;
const SELECTOR = "HUGR_QA_DIRECT_TRANSPORT";
const mode = process.env[SELECTOR] ?? "direct";
const withOracle = mode === "omni-k1";
const [helper, powershell, output] = process.argv.slice(2);
if (process.platform !== "win32" || process.arch !== "arm64" || process.env.GITHUB_ACTIONS !== "true"
    || !["direct", "omni", "omni-k1"].includes(mode)
    || ![helper, powershell, output].every((p) => p && isAbsolute(p))
    || basename(powershell).toLowerCase() !== "powershell.exe" || !setup.root || !setup.run) {
  throw new Error("expected native Windows ARM64 Actions with original QA setup and absolute diagnostic paths");
}

const { shells } = JSON.parse(readFileSync(join(setup.root, "qa/workloads/shells.json"), "utf8"));
const shell = shells.find((s) => s.name === "powershell" && s.os.includes("windows"));
if (!shell || shell.program !== "powershell.exe") throw new Error("missing the original Windows PowerShell case");
function imageIdentity(path) {
  const bytes = readFileSync(path);
  const pe = bytes.readUInt32LE(0x3c);
  if (bytes.toString("ascii", pe, pe + 4) !== "PE\0\0") throw new Error(`invalid PE image: ${path}`);
  return { sha256: createHash("sha256").update(bytes).digest("hex"), machine: bytes.readUInt16LE(pe + 4) };
}
const shellImage = imageIdentity(powershell);
const helperImage = imageIdentity(helper);
if (helperImage.machine !== 0xaa64) throw new Error("the direct ConPTY helper is not native ARM64");
const runner = new Runner("omni");
let taskEnvironmentKeys = [];

function task() {
  // Ordinary QA creates its task context only after the console handshake has returned.
  const ctx = runner.ctx();
  const overlay = { ...ctx.env, ...shell.env };
  taskEnvironmentKeys = Object.keys(overlay).sort();
  // Match the checkout binding's Windows merge and keep the control selector out of both shell environments.
  const folded = new Map();
  const put = (key, value) => folded.set(key.toUpperCase(), [key, value]);
  for (const [key, value] of Object.entries(process.env)) {
    if (key && !key.includes("=") && !key.includes("\0") && key.toUpperCase() !== SELECTOR) put(key, value);
  }
  for (const [key, value] of Object.entries(overlay)) put(key, value);
  const childEnv = Object.fromEntries(folded.values());
  return { name: shell.name, ctx, boundMs: STEP * 8, body: () => exercise(ctx, childEnv) };
}

// The oracle-wrapped mode already has a directory for the authoritative runner log.
if (!withOracle) mkdirSync(output, { recursive: false });
const rawInput = openSync(join(output, "input.bin"), "wx");
const rawOutput = openSync(join(output, "output.bin"), "wx");
const events = openSync(join(output, "events.jsonl"), "wx");
const started = performance.now();
let inputBytes = 0, outputBytes = 0;
const event = (kind, data) => writeFileSync(events, JSON.stringify({
  kind, elapsedMs: Math.round(performance.now() - started), ...data,
}) + "\n");

let captureError;
let stock;
const seen = new Seen();

function captureOutput(item) {
  const bytes = Buffer.from(item.data);
  if (outputBytes + bytes.length > CAPTURE) throw new Error("output capture exceeded 1 MiB");
  writeFileSync(rawOutput, bytes);
  event("output", { offset: outputBytes, bytes: bytes.length, lostBefore: item.lostBefore ?? 0 });
  outputBytes += bytes.length;
  return item;
}

function openDirect(childEnv) {
  const helperError = openSync(join(output, "helper.stderr"), "wx");
  let child;
  try {
    child = spawn(helper, [powershell, powershell, ...shell.args], {
      env: childEnv,
      windowsHide: true,
      stdio: ["pipe", "pipe", helperError],
    });
  } finally {
    closeSync(helperError);
  }
  child.stdin.on("error", () => {}); // The individual write or native exit reports a closed pipe.
  let state;
  const closed = new Promise((resolve) => {
    child.once("error", (error) => resolve(state = { error: error.message }));
    child.once("close", (code, signal) => resolve(state = { code, signal }));
  });
  const chunks = child.stdout.pipe(new Transform({
    transform(data, _encoding, done) {
      try {
        captureOutput({ data });
        done(null, data);
      } catch (error) {
        done(error);
      }
    },
  }));
  chunks.on("error", (error) => { captureError = error.message; });
  async function* items() {
    for await (const data of chunks) yield { data };
  }
  return {
    output: items(),
    write: (data) => new Promise((resolve, reject) => child.stdin.write(data, (error) => error ? reject(error) : resolve())),
    wait: () => closed,
    async cleanup() {
      let forcedCleanup = false;
      let cleanupError;
      if (!state) {
        // EOF asks the native helper to end only its own job and run its separate ConPTY closer.
        child.stdin.destroy();
        chunks.resume();
        try {
          await within(closed, 10_000, "native cleanup did not finish");
        } catch {
          forcedCleanup = true;
          child.kill();
          try {
            await within(closed, 2000, "owned helper did not exit after termination");
          } catch (error) {
            cleanupError = error.message;
            child.stdout.destroy();
            chunks.destroy();
          }
        }
      }
      const log = readFileSync(join(output, "helper.stderr"), "utf8");
      const ownedCleanup = log.includes("job_terminated=1 shell_reaped=1") && log.includes("console_closed=1")
        && log.includes("output_drained=1");
      return { nativeStatus: state, forcedCleanup, cleanupError, ownedCleanup };
    },
  };
}

function openOmni(ctx, childEnv) {
  function artifact(name) {
    const path = process.env[name];
    if (!path || !isAbsolute(path)) throw new Error(`${name} must bind the exact staged stock executable`);
    const identity = imageIdentity(path);
    if (identity.machine !== 0xaa64) throw new Error(`${name} is not native ARM64`);
    return { path, ...identity };
  }
  stock = { addon: artifact("HUGR_OMNI_ADDON"), supervisor: artifact("HUGR_OMNI_SUPERVISOR") };
  const omni = createRequire(import.meta.url)("../../bindings/node/index.js");
  const from = ctx.now();
  const child = omni.spawn(shell.program, shell.args, {
    inheritEnv: false, env: childEnv, text: false, pty: { cols: 100, rows: 30 },
  });
  if (withOracle) ctx.root(child.pid, from);
  event("omni-spawned", { pid: child.pid });
  let state;
  const exited = child.wait().then((exit) => state = { code: exit.exitCode, reason: exit.reason, pid: child.pid });
  exited.catch(() => {});
  async function* items() {
    for await (const item of child.output) yield captureOutput(item);
  }
  return {
    output: items(),
    write: (data) => child.write(data),
    wait: () => exited,
    async cleanup() {
      let ownedCleanup = false;
      let cleanupError;
      try {
        const stop = await within(child.stop({ graceMs: 1000 }), 10_000, "Omni owned stop did not finish");
        const members = await within(child.processes(), 2000, "Omni owned Job observation did not finish");
        ownedCleanup = members.length === 0;
        event("omni-cleanup", { stop, remaining: members.length, dropped: child.droppedBytes });
      } catch (error) {
        cleanupError = error.message;
      }
      return { nativeStatus: state, forcedCleanup: false, cleanupError, ownedCleanup };
    },
  };
}

async function within(promise, ms, message) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

async function expect(terminal, marker) {
  const deadline = Date.now() + STEP;
  while (!seen.take(marker)) {
    if (!(await terminal.more(deadline))) throw new Error(`output ended before ${JSON.stringify(marker)}`);
  }
  event("matched", { marker });
}

let phase = "startup";
let failure;
let startup = false;
let qa42 = false;
let promptReturned = false;
let handshake;
let cleanup;

function dialoguePassed() {
  return startup && qa42 && promptReturned && !failure && !captureError && cleanup?.ownedCleanup === true
    && !cleanup.cleanupError && !cleanup.forcedCleanup && cleanup.nativeStatus?.code === 0;
}

async function exercise(ctx, childEnv) {
  let arm;
  try {
    phase = "startup";
    arm = mode === "direct" ? openDirect(childEnv) : openOmni(ctx, childEnv);
    const transport = {
      output: arm.output,
      wait: arm.wait,
      write(data) {
        const bytes = Buffer.from(data);
        if (inputBytes + bytes.length > CAPTURE) throw new Error("input capture exceeded 1 MiB");
        writeFileSync(rawInput, bytes);
        event("input", { offset: inputBytes, bytes: bytes.length,
          cause: data === shell.say ? "qa42" : data === shell.exit ? "exit" : "terminal-reply" });
        inputBytes += bytes.length;
        return arm.write(bytes);
      },
    };
    const terminal = new TerminalStream(transport, (text) => seen.push(text));
    await expect(terminal, shell.prompt);
    startup = true;
    phase = "qa42-write";
    await within(terminal.write(shell.say), STEP, "QA42 command write timed out");
    phase = "qa42";
    await expect(terminal, shell.said);
    qa42 = true;
    phase = "prompt-return";
    await expect(terminal, shell.prompt);
    promptReturned = true;
    phase = "cleanup-exit";
    await within(terminal.write(shell.exit), STEP, "exit write timed out");
    const deadline = Date.now() + STEP;
    const status = await terminal.wait(deadline);
    while (await terminal.more(deadline));
    if (status.code !== 0) throw new Error(`PowerShell transport exited ${JSON.stringify(status)}`);
  } catch (error) {
    failure = { phase, message: error.message, tail: seen.tail() };
    throw error;
  } finally {
    try {
      cleanup = await arm?.cleanup();
    } catch (error) {
      cleanup = { ownedCleanup: false, cleanupError: error.message };
    }
  }
  if (!dialoguePassed()) {
    phase = "cleanup-observation";
    throw new Error(cleanup?.cleanupError ?? captureError ?? "the owned cleanup was not established");
  }
  // As in the regular QA-C runner, hold the stopped child through its K1 observation.
  return { keep: arm };
}

try {
  if (withOracle) {
    phase = "console-handshake";
    event("console-handshake-begin", {});
    try {
      await prepareConsole();
      handshake = { verified: true };
      event("console-handshake-finished", handshake);
    } catch (error) {
      handshake = { verified: false, error: error.message };
      event("console-handshake-finished", handshake);
      throw error;
    }
    event("oracle-task-begin", {});
    await runner.task("QA-C", task());
    event("oracle-task-finished", {});
  } else {
    await task().body();
  }
} catch (error) {
  failure ??= { phase, message: error.message, tail: seen.tail() };
} finally {
  closeSync(events);
  closeSync(rawInput);
  closeSync(rawOutput);
}

const passed = dialoguePassed();
const result = {
  qualifying: false, transport: `${mode}-system-conpty`, arch: process.arch, node: process.version,
  passed, startup, qa42, promptReturned, failure, captureError, ...cleanup, stock,
  oracleAttached: withOracle, consoleHandshake: handshake,
  stepMs: STEP, cols: 100, rows: 30,
  program: powershell, argv0: mode === "direct" ? powershell : shell.program, programSha256: shellImage.sha256, programMachine: shellImage.machine,
  helper, helperSha256: helperImage.sha256, helperMachine: helperImage.machine, args: shell.args, cwd: process.cwd(),
  taskEnvironmentKeys, inputBytes, outputBytes,
};
writeFileSync(join(output, "receipt.json"), JSON.stringify(result, null, 2) + "\n", { flag: "wx" });
// Finish the receipt before Node exits, including on a bounded Omni stop failure. Host death then
// closes only this invocation's supervisor connection and its owned jobs.
if (withOracle) {
  if (handshake?.verified) {
    emit({ kind: "end" });
    process.stdout.write("", () => process.exit(0));
  } else {
    process.stderr.write(`qa runner QA-C: ${failure?.message ?? "console handshake was not observed"}\n`);
    process.stdout.write("", () => process.exit(3));
  }
} else {
  process.stdout.write(`OMNI_ARM64_DIRECT_CONPTY=${JSON.stringify(result)}\n`, () => process.exit(passed ? 0 : 1));
}
