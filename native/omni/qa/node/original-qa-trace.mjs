// Read-only I/O observation for the hosted scratch QA-C runner, with no instrumentation inside PowerShell.
import { writeFileSync } from "node:fs";
import { isAbsolute } from "node:path";

const key = "HUGR_QA_ARM64_TRACE";
const output = process.env[key];
if (output !== undefined) {
  delete process.env[key];
  if (process.env.GITHUB_ACTIONS !== "true" || process.platform !== "win32" || process.arch !== "arm64"
      || process.argv[2] !== "QA-C" || process.argv[3] !== "omni" || !isAbsolute(output)) {
    throw new Error("the original QA I/O trace requires the hosted Windows ARM64 Omni QA-C runner");
  }
}

const MAX_BYTES = 1024 * 1024;
const MAX_EVENTS = 4096;

/** Record the existing child I/O at the single reader and writer, keeping disk I/O outside the dialogue. */
export function originalQaTrace(program) {
  if (output === undefined || program !== "powershell.exe") return undefined;
  const started = performance.now();
  const events = [];
  let total = 0;
  let truncated = false;
  function event(kind, detail) {
    if (events.length === MAX_EVENTS) {
      truncated = true;
      return;
    }
    events.push({ kind, elapsedMs: performance.now() - started, ...detail });
  }
  function bytes(kind, data, lostBefore) {
    const text = typeof data === "string";
    const length = text ? Buffer.byteLength(data) : data.byteLength;
    if (total + length > MAX_BYTES || events.length === MAX_EVENTS) {
      truncated = true;
      return;
    }
    total += length;
    event(kind, { hex: Buffer.from(data).toString("hex"), length, utf8EncodedFromString: text, lostBefore });
  }
  process.once("exit", () => {
    writeFileSync(output, `${JSON.stringify({ qualifying: false, truncated, events }, null, 2)}\n`, { flag: "wx" });
  });
  return { event, bytes };
}
