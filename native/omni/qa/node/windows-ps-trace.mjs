// Scratch-only raw capture for the single native Windows ARM64 PowerShell task.
export const windowsPowerShellDiagnostic = process.platform === "win32" && process.arch === "arm64"
  && process.env.GITHUB_ACTIONS === "true" && process.env.RUNNER_ARCH === "ARM64"
  && process.env.HUGR_QA_POWERSHELL_DIAGNOSTIC === "1";

const BYTE_LIMIT = 16 * 1024;
const EVENT_LIMIT = 128;
const start = performance.now();
let retained = 0;
let events = 0;
let truncated = false;

export function trace(kind, data, lostBefore = 0) {
  if (!windowsPowerShellDiagnostic || truncated) return;
  const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const keep = events < EVENT_LIMIT ? Math.min(bytes.length, BYTE_LIMIT - retained) : 0;
  truncated = keep < bytes.length || events === EVENT_LIMIT;
  const event = {
    kind, ms: Math.floor(performance.now() - start), hex: bytes.subarray(0, keep).toString("hex"),
    size: bytes.length, lostBefore, truncated,
  };
  process.stderr.write(`OMNI_QA_POWERSHELL_TRACE ${JSON.stringify(event)}\n`);
  retained += keep;
  events += 1;
}
