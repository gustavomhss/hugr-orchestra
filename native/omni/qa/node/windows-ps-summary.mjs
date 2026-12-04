// Report whether the original command's marker appears in contiguous captured bytes.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const dir = "qa/out/windows-powershell-raw" + (process.env.HUGR_QA_SUPERVISOR ? "/stock" : "");
const prefix = "OMNI_QA_POWERSHELL_TRACE ";
const workload = JSON.parse(readFileSync("qa/workloads/shells.json", "utf8")).shells
  .find(({ name }) => name === "powershell");
const say = Buffer.from(workload.say).toString("hex");
const marker = Buffer.from(workload.said);
const summary = {};
let available = true;

function readlineBoundary(lang) {
  const raw = readFileSync(dir + "/" + lang + ".readline", "utf8");
  if (raw === "") return { phase: "unobserved" };
  if (raw === "OMNI_QA_PSREADLINE unavailable\n") return { phase: "unavailable" };
  const armed = "OMNI_QA_PSREADLINE armed\n";
  if (raw === armed) return { phase: "armed" };
  const entered = armed + "OMNI_QA_PSREADLINE entered\n";
  if (raw === entered) return { phase: "entered" };
  const value = raw.startsWith(entered)
    && /^OMNI_QA_PSREADLINE returned length=(-1|\d+) equal=(True|False)\n$/.exec(raw.slice(entered.length));
  if (!value) return { phase: "invalid" };
  return { phase: "returned", length: Number(value[1]), matchesExpected: value[2] === "True" };
}

function commandBoundary(lang, suffix = "") {
  const path = dir + "/" + lang + ".readline.command" + suffix;
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8").trim().split(/\r?\n/);
}

for (const lang of ["rust", "ts"]) {
  let events;
  try {
    events = readFileSync(dir + "/" + lang + ".log", "utf8").split(/\r?\n/)
      .filter((line) => line.startsWith(prefix)).map((line) => JSON.parse(line.slice(prefix.length)));
  } catch (error) {
    summary[lang] = { error: error.message };
    available = false;
    continue;
  }
  const input = events.findIndex((event) => event.kind === "input" && event.hex === say);
  const after = input === -1 ? [] : events.slice(input + 1);
  let tail = Buffer.alloc(0);
  let firstMarkerMs = null;
  let outputChunks = 0;
  let outputBytes = 0;
  let lostBytes = 0;
  for (const event of after.filter(({ kind }) => kind === "output")) {
    const bytes = Buffer.from(event.hex, "hex");
    if (event.lostBefore) tail = Buffer.alloc(0);
    const span = Buffer.concat([tail, bytes]);
    if (firstMarkerMs === null && span.includes(marker)) firstMarkerMs = event.ms;
    tail = span.subarray(Math.max(0, span.length - marker.length + 1));
    outputChunks += 1;
    outputBytes += bytes.length;
    lostBytes += event.lostBefore;
  }
  summary[lang] = {
    sayMs: input === -1 ? null : events[input].ms,
    cprMs: events.filter(({ kind }) => kind === "cpr").map(({ ms }) => ms),
    firstMarkerMs,
    outputChunks,
    outputBytes,
    lostBytes,
    truncated: events.some(({ truncated }) => truncated),
    eofObserved: events.some(({ kind }) => kind === "eof"),
    readline: readlineBoundary(lang),
    commandBoundary: commandBoundary(lang),
    commandTiming: commandBoundary(lang, ".timing"),
  };
  if (events.length === 0) available = false;
}

writeFileSync(dir + "/raw-summary.json", JSON.stringify(summary, null, 2) + "\n");
console.log("OMNI_WINDOWS_POWERSHELL_RAW=" + JSON.stringify(summary));
if (!available) process.exitCode = 1;
