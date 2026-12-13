// Freeze the QA-E Git workload before starting either timed arm. Only setup uses the network.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync } from "node:fs";
import { delimiter, isAbsolute, join, resolve } from "node:path";

const pins = [
  { name: "semver", url: "https://github.com/dtolnay/semver", commit: "3e64fdbfce78bfbd2eb97bdbdc50ce4d62c9831b" },
  { name: "commander", url: "https://github.com/tj/commander.js", commit: "bd4ae263f6966183f3c9e8b105fb5ae3c568c047" },
];
const sequence = [
  ["git-status", "semver", ["status", "--short"]],
  ["git-log", "semver", ["log", "-n", "3", "--oneline"]],
  ["git-grep", "semver", ["grep", "-n", "pub fn", "--", "src"]],
  ["git-ls-files", "commander", ["ls-files"]],
  ["git-show", "commander", ["show", "--stat", "HEAD"]],
];

function gitExecutable(env) {
  const path = env.PATH ?? env.Path;
  const name = process.platform === "win32" ? "git.exe" : "git";
  const file = path.split(delimiter).filter(isAbsolute).map((dir) => join(dir, name))
    .find((candidate) => statSync(candidate, { throwIfNoEntry: false })?.isFile());
  assert(file, "K4 requires a native Git executable on PATH");
  return realpathSync(file);
}

export function prepareInputs(root, cache, env) {
  assert.equal(env.GIT_OPTIONAL_LOCKS, "0");
  assert.equal(env.GIT_TERMINAL_PROMPT, "0");
  for (const key of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"]) {
    assert.equal(env[key], undefined, `K4 requires isolated checkouts without ${key}`);
  }
  const git = gitExecutable(env);
  const fetch = readFileSync(join(root, "qa/src/fetch.rs"), "utf8").replace(/\s+/g, " ");
  const workload = JSON.parse(readFileSync(join(root, "qa/workloads/agent.json"), "utf8"));
  assert.equal(workload.concurrency, 10);
  const tasks = workload.commands.filter((task) => task.program === "git");
  assert.deepEqual(tasks.map(({ name, cwd, args }) => [name, cwd, args]), sequence, "QA-E Git commands changed");
  const run = (cwd, args) => {
    const result = spawnSync(git, args, {
      cwd, env, timeout: 120_000, killSignal: "SIGKILL", maxBuffer: 4 * 1024 * 1024,
      windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
    });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, `git ${args[0]} failed in ${cwd}: ${result.signal ?? result.stderr}`);
    return result;
  };

  mkdirSync(cache, { recursive: true });
  const base = mkdtempSync(join(resolve(cache), "agent-"));
  const commits = {};
  for (const { name, url, commit } of pins) {
    assert(fetch.includes(`name: "${name}", url: "${url}", commit: "${commit}",`), `QA-E pin changed for ${name}`);
    const cwd = join(base, name);
    mkdirSync(cwd);
    run(cwd, ["init", "-q"]);
    // A background auto-maintenance process can overlap later batches. Keep fetch synchronous.
    run(cwd, ["fetch", "--no-auto-maintenance", "--no-write-commit-graph", "-q", "--depth", "1", url, commit]);
    run(cwd, ["checkout", "-q", "--detach", "FETCH_HEAD"]);
    commits[name] = run(cwd, ["rev-parse", "HEAD"]).stdout.toString().trim();
    assert.equal(commits[name], commit, `unexpected ${name} checkout`);
    assert.equal(run(cwd, ["status", "--porcelain"]).stdout.length, 0, `dirty ${name} checkout`);
  }

  const commands = [...tasks, ...tasks].map(({ args, cwd }) => ({ program: git, args, cwd: join(base, cwd) }));
  const expected = commands.map(({ cwd, args }) => {
    const result = run(cwd, args);
    assert.equal(result.stderr.length, 0, `unexpected Git diagnostic for ${args[0]}: ${result.stderr}`);
    assert.equal(result.stdout.length === 0, args[0] === "status", `unexpected output for git ${args[0]}`);
    return { code: result.status, stdout: [...result.stdout], stderr: [...result.stderr] };
  });
  assert.deepEqual(expected.slice(0, 5), expected.slice(5), "unstable QA-E Git reference bytes");
  return { commands, expected, git, commits };
}
