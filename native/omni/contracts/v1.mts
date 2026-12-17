// Portable metadata only. Never include command lines, environment, stdin or output.
export type Capabilities = Readonly<{
  sessions: "host" | "persistent" | "unsupported" | "unknown"
  memory: "observe" | "enforce" | "unsupported" | "unknown"
  cpu: "observe" | "enforce" | "unsupported" | "unknown"
}>

export type ExecutionTarget = Readonly<{
  id: string
  os: "linux" | "macos" | "windows"
  arch: string
  capabilities: Capabilities
}>

export type Session = Readonly<{ id: string; name: string; owner: "host" | "service" }>
export type Execution = Readonly<{
  version: 1
  id: string
  session: Session
  target: ExecutionTarget
}>

export type ResourceSnapshot = Readonly<
  { rssBytes: number; cpuMs?: number } | { cpuMs: number; rssBytes?: number }
>
export type Artifact = Readonly<{ id: string; bytes: number; sha256: string }>
export type Outcome = Readonly<{
  reason: "exit" | "signal" | "killed" | "timeout" | "aborted" | "memory_exceeded"
  exitCode: number | null
  signal: string | null
}>

export type Detail =
  | { type: "started" }
  | { type: "sample"; resources: ResourceSnapshot }
  | { type: "artifact"; artifact: Artifact }
  | { type: "root-exited"; outcome: Outcome }
  | { type: "tree-stopped" }

export type Event = Readonly<{ executionId: string; seq: number; atMs: number } & Detail>
export type Trace = Readonly<{ execution: Execution; events: readonly Event[] }>

// A trace can be a suffix, or contain holes. Report every missing sequence number
// even when the first event available is already the final one.
export function replay(trace: Trace, after = 0) {
  if (!Number.isSafeInteger(after) || after < 0 || after > (trace.events.at(-1)?.seq ?? 0)) {
    throw new RangeError("Cursor outside this execution. Read from 0 to recover.")
  }
  const events = trace.events.filter(event => event.seq > after)
  const cursor = events.at(-1)?.seq ?? after
  return { events, cursor, missing: cursor - after - events.length }
}
