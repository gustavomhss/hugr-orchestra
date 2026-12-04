// A system ConPTY byte bridge; the terminal parser and marker matcher are the original QA implementations.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { basename, isAbsolute, join } from "node:path";
import { Transform } from "node:stream";

import { Runner, setup } from "./runner.mjs";
import { Seen } from "./seen.mjs";
import { TerminalStream } from "./terminal-stream.mjs";

const STEP = 20_000;
const CAPTURE = 1024 * 1024;
const [helper, powershell, output] = process.argv.slice(2);
if (process.platform !== "win32" || process.arch !== "arm64" || process.env.GITHUB_ACTIONS !== "true"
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
const ctx = new Runner("omni").ctx();
const overlay = { ...ctx.env, ...shell.env };
// The inherited spelling of an overridden Windows name must not compete with the override in Node's spawn.
const changed = new Set(Object.keys(overlay).map((key) => key.toUpperCase()));
const childEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !changed.has(key.toUpperCase())));
Object.assign(childEnv, overlay);

mkdirSync(output, { recursive: false });
const rawInput = openSync(join(output, "input.bin"), "wx");
const rawOutput = openSync(join(output, "output.bin"), "wx");
const events = openSync(join(output, "events.jsonl"), "wx");
const helperError = openSync(join(output, "helper.stderr"), "wx");
const started = performance.now();
let inputBytes = 0, outputBytes = 0;
const event = (kind, data) => writeFileSync(events, JSON.stringify({
  kind, elapsedMs: Math.round(performance.now() - started), ...data,
}) + "\n");

const child = spawn(helper, [powershell, shell.program, ...shell.args], {
  env: childEnv,
  windowsHide: true,
  stdio: ["pipe", "pipe", helperError],
});
closeSync(helperError);
child.stdin.on("error", () => {}); // The individual write or native exit reports a closed pipe.
let state;
const closed = new Promise((resolve) => {
  child.once("error", (error) => resolve(state = { error: error.message }));
  child.once("close", (code, signal) => resolve(state = { code, signal }));
});
const chunks = child.stdout.pipe(new Transform({
  transform(bytes, _encoding, done) {
    try {
      if (outputBytes + bytes.length > CAPTURE) throw new Error("output capture exceeded 1 MiB");
      writeFileSync(rawOutput, bytes);
      event("output", { offset: outputBytes, bytes: bytes.length });
      outputBytes += bytes.length;
      done(null, bytes);
    } catch (error) {
      done(error);
    }
  },
}));
let captureError;
chunks.on("error", (error) => { captureError = error.message; });
async function* outputItems() {
  for await (const bytes of chunks) yield { data: bytes, lostBefore: 0 };
}
const transport = {
  output: outputItems(),
  write(data) {
    const bytes = Buffer.from(data);
    if (inputBytes + bytes.length > CAPTURE) throw new Error("input capture exceeded 1 MiB");
    writeFileSync(rawInput, bytes);
    event("input", { offset: inputBytes, bytes: bytes.length,
      cause: data === shell.say ? "qa42" : data === shell.exit ? "exit" : "terminal-reply" });
    inputBytes += bytes.length;
    return new Promise((resolve, reject) => child.stdin.write(bytes, (error) => error ? reject(error) : resolve()));
  },
  wait: () => closed,
};
const seen = new Seen();
const terminal = new TerminalStream(transport, (text) => seen.push(text));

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

async function expect(marker) {
  const deadline = Date.now() + STEP;
  while (!seen.take(marker)) {
    if (!(await terminal.more(deadline))) throw new Error(`output ended before ${JSON.stringify(marker)}`);
  }
  event("matched", { marker });
}

let phase = "startup";
let failure;
let forcedCleanup = false;
let startup = false;
let qa42 = false;
let promptReturned = false;
try {
  await expect(shell.prompt);
  startup = true;
  phase = "qa42-write";
  await within(terminal.write(shell.say), STEP, "QA42 command write timed out");
  phase = "qa42";
  await expect(shell.said);
  qa42 = true;
  phase = "prompt-return";
  await expect(shell.prompt);
  promptReturned = true;
  phase = "cleanup-exit";
  await within(terminal.write(shell.exit), STEP, "exit write timed out");
  const deadline = Date.now() + STEP;
  const status = await terminal.wait(deadline);
  while (await terminal.more(deadline));
  if (status.code !== 0) throw new Error(`native helper exited ${JSON.stringify(status)}`);
} catch (error) {
  failure = { phase, message: error.message, tail: seen.tail() };
} finally {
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
        failure ??= { phase: "cleanup", message: error.message };
        child.stdout.destroy();
        chunks.destroy();
      }
    }
  }
  closeSync(events);
  closeSync(rawInput);
  closeSync(rawOutput);
}

const cleanup = readFileSync(join(output, "helper.stderr"), "utf8");
const passed = startup && qa42 && promptReturned && !failure && !captureError && !forcedCleanup && state?.code === 0
  && cleanup.includes("job_terminated=1 shell_reaped=1") && cleanup.includes("console_closed=1")
  && cleanup.includes("output_drained=1");
const result = {
  qualifying: false, transport: "direct-system-conpty", arch: process.arch, node: process.version,
  passed, startup, qa42, promptReturned, failure, captureError, forcedCleanup, nativeStatus: state,
  stepMs: STEP, cols: 100, rows: 30,
  program: powershell, programSha256: shellImage.sha256, programMachine: shellImage.machine,
  helper, helperSha256: helperImage.sha256, helperMachine: helperImage.machine, args: shell.args, cwd: process.cwd(),
  taskEnvironmentKeys: Object.keys(overlay).sort(), inputBytes, outputBytes,
};
writeFileSync(join(output, "receipt.json"), JSON.stringify(result, null, 2) + "\n", { flag: "wx" });
console.log(`OMNI_ARM64_DIRECT_CONPTY=${JSON.stringify(result)}`);
process.exitCode = passed ? 0 : 1;
