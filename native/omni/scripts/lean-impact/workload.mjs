// Disposable public consumer only. No activation, process interception or changes to Lean.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";

const require = createRequire(import.meta.url);
const cwd = resolve("lean");
const windows = process.platform === "win32";
const linux = process.platform === "linux";
const exe = windows ? ".exe" : "";
export const supervisor = "hugr-omni-supervisor" + exe;
export const inputs = linux ? null : JSON.parse(readFileSync("inputs.json", "utf8"));
export const gitPath = inputs?.gitPath ?? "git";
export const rgPath = linux ? "rg" : resolve("bin/rg" + exe);
const executable = (cmd) => cmd === "git" ? gitPath : cmd === "rg" ? rgPath : cmd;
const env = { PATH: process.env.PATH, LANG: "C", LC_ALL: "C", GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1", GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" };
if (windows) {
  env.GIT_CONFIG_GLOBAL = resolve("empty.gitconfig");
  for (const name of ["SystemRoot", "SystemDrive", "WINDIR", "TEMP", "TMP", "COMSPEC", "PATHEXT", "USERPROFILE", "PROCESSOR_ARCHITECTURE"]) {
    if (process.env[name]) env[name] = process.env[name];
  }
}
const timeout = 15000;
export const sha = (data) => createHash("sha256").update(data).digest("hex");
export const tasks = [
  ["git", "status"],
  ["git", "diff", "--", "README.md"],
  ["rg", "-n", "-j", "1", "--no-heading", "--color=never", "readonly", "src"],
  ["git", "log", "-1", "--oneline"],
];
export const failure = ["git", "show", "missing-HuGR-real-host-ref"];

function standard([cmd, ...args], input, directory = cwd) {
  return new Promise((done, reject) => {
    const child = spawn(executable(cmd), args, { cwd: directory, env, timeout, killSignal: "SIGKILL", stdio: "pipe" });
    const out = [], err = [];
    child.on("error", reject);
    child.stdout.on("error", reject).on("data", (buf) => out.push(buf));
    child.stderr.on("error", reject).on("data", (buf) => err.push(buf));
    child.stdin.on("error", reject);
    child.on("close", (code, signal) => {
      if (signal || code === null) return reject(new Error("Failed child " + signal));
      done({ code, stdout: Buffer.concat(out), stderr: Buffer.concat(err) });
    });
    child.stdin.end(input);
  });
}

export function backend(arm) {
  if (arm === "node") return standard;
  assert.equal(arm, "omni");
  const omni = require("../../bindings/node/index.js");
  omni.configure({ addon: resolve("bin/hugr-omni.node"), supervisor: resolve("bin", supervisor) });
  return async ([cmd, ...args], input) => {
    const child = await omni.run(executable(cmd), args, { cwd, env, inheritEnv: false, text: false, timeoutMs: timeout,
      ...(input === undefined ? {} : { input }) });
    assert.equal(child.reason, "exit");
    return { code: child.exitCode, stdout: Buffer.from(child.stdout), stderr: Buffer.from(child.stderr) };
  };
}

export function describe({ code, stdout, stderr, shown }) {
  return { code, stdout: sha(stdout), stderr: sha(stderr), shown: sha(shown),
    bytes: stdout.length, errorBytes: stderr.length, shownBytes: shown.length };
}

export async function cli(execute, argv) {
  const raw = await execute(argv);
  const command = [process.execPath, "dist/cli/index.js", "filter", "--command", argv.join(" "),
    "--complete", "--exit-code", String(raw.code)];
  const reduced = await execute(command, raw.stdout);
  assert.equal(reduced.code, 0);
  assert.equal(reduced.stderr.length, 0);
  return { ...raw, shown: reduced.stdout };
}
