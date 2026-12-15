// Synthetic data only. Not eligible for any phase of K4.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { judgeAgent } from "../k4-agent-judge.mjs";

const injected = 20_123_456;
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const tasks = JSON.parse(readFileSync(new URL("../../qa/workloads/agent.json", import.meta.url), "utf8"))
  .commands.filter(c => c.program === "git");

export function fixture(phase = "control", change = () => {}, samples = 1000) {
  const mode = "series", language = "rust", name = [phase, language, mode].join("-");
  const git = "/fake/git", list = [...tasks, ...tasks];
  const config = { phase, mode, samples,
    commands: list.map(({ args, cwd }) => ({ program: git, args, cwd: "/fake/" + cwd })),
    expected: list.map(({ args }) => ({ code: 0, stdout: args[0] === "status" ? [] : [65], stderr: [] })) };
  const rows = [];
  for (let pair = 0; pair < samples + 30 + Number(phase === "control"); pair++) {
    for (const arm of pair % 2 ? ["std", "probe"] : ["probe", "std"]) {
      const row = { phase, mode, pair, arm, matched: true, totalNs: 10_000_000, pidNs: Array(10).fill(100_000) };
      if (pair < 30) row.totalNs *= 2;
      else if (pair < samples + 30) change(row);
      else if (arm === "probe") {
        row.injectedNs = injected;
        row.totalNs += injected;
        row.pidNs[4] += injected;
      }
      rows.push(row);
    }
  }
  rows.push({ end: true });
  const result = judgeAgent(rows, phase, mode, samples);
  const time = seconds => new Date(seconds * 1000).toISOString();
  const snap = seconds => ({ time: time(seconds), available: 2, load: [0, 0, 0],
    usage: Array.from({ length: 2 }, () => ({ user: 0, nice: 0, sys: 0, idle: seconds * 1000, irq: 0 })) });
  const run = { name, phase, language, mode, samples, status: 0, git, gitHash: hash(git),
    binaryHash: hash("binary"), command: "/fake/omni-qa", args: ["k4-agent", "/fake/" + name + ".json"],
    commits: { semver: "3e64fdbfce78bfbd2eb97bdbdc50ce4d62c9831b",
      commander: "bd4ae263f6966183f3c9e8b105fb5ae3c568c047" },
    setup: [0, 5000, 10000, 15000].map(ms => ({ ms, idle: [ms, ms] })),
    started: time(0), before: snap(16), after: snap(16 + samples / 10), finished: time(17 + samples / 10),
    result, pass: result.pass && (phase !== "margin" || result.metrics.every(m => m.marginNs > 0)) };
  return { rows, config, run, stderr: "" };
}
