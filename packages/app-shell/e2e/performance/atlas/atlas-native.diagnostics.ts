import { readFileSync } from "node:fs"
import { basename, posix, resolve } from "node:path"
import { Effect } from "effect"
import { ActivityMonitor } from "@orchestra/core/activity-monitor"

/** Opt-in observations only: no process control, command lines, environments or privileged reads. */
export function createAtlasDiagnostics(emit: (phase: string, detail: Record<string, unknown>) => void) {
  const status = { enabled: true, observations: 0, emittedObservations: 0, captureErrors: 0, outputFailures: 0,
    indexCalls: 0, indexSettled: 0, baselineUnavailable: false, ledgerUnavailableReadings: 0,
    racyProcessReadings: 0, unavailableResourceFields: 0 }
  const output = { source: "stdout-and-stderr-unattributed", observedBytes: 0, observedChunks: 0, captureFailures: 0,
    tailLimitBytes: 16_384, retainedTailBytes: 0, tailTruncated: false, matchScope: "retained-tail-only",
    heapFatalMatchCount: 0, heapFatalLines: [] as string[] }
  let outputTail = Buffer.alloc(0)
  let failure: ReturnType<typeof signalObservation> | null = null
  const report = (phase: string, detail: Record<string, unknown>) => {
    try {
      emit(phase, { qualification: "DIAGNOSTIC_ONLY_NOT_CERTIFIED", ...detail })
      return true
    } catch {
      // A lost stdout channel cannot be repaired by an observer or change the native operation's result.
      status.outputFailures++
      return false
    }
  }
  return {
    summary: () => ({ ...status, output: { ...output, heapFatalLines: [...output.heapFatalLines] }, failure,
      qualification: "DIAGNOSTIC_ONLY_NOT_CERTIFIED" }),
    inspect(chunk: Uint8Array) {
      try {
        output.observedBytes += chunk.byteLength
        output.observedChunks++
        // Never retain or decode an unbounded chunk. Only approved literal fatal lines leave this private tail.
        outputTail = Buffer.concat([outputTail, chunk.subarray(-output.tailLimitBytes)]).subarray(-output.tailLimitBytes)
        output.retainedTailBytes = outputTail.byteLength
        output.tailTruncated = output.observedBytes > output.retainedTailBytes
      } catch {
        output.captureFailures++
        outputTail = Buffer.alloc(0)
        output.retainedTailBytes = 0
        output.tailTruncated = true
      }
    },
    shutdown(reason: "stdin-eof" | "SIGTERM" | "SIGINT") {
      report("diagnostic-shutdown", { reason, pid: process.pid })
    },
    observeIndex<A, E, R>(operation: Effect.Effect<A, E, R>) {
      return Effect.suspend(() => {
        status.indexCalls++
        const started = performance.now()
        const baseline = ledger()
        status.baselineUnavailable ||= baseline.value === null
        const previous = new Set(baseline.value?.records.map((record) => record.recordID) ?? [])
        let observations = 0
        let timer: ReturnType<typeof setInterval> | undefined
        const capture = (point: "start" | "interval" | "complete") => {
          try {
            const current = ledger()
            const records = current.value?.records.filter((record) => !previous.has(record.recordID)) ?? []
            const selected = records.slice(0, 32)
            const mounts = text("/proc/self/mountinfo")
            const processes = [...new Set([process.pid, ...selected.map((record) => record.pid)])].map((pid) => ({
              ...processReading(pid),
              cgroup: cgroupDirectory(pid, mounts),
            }))
            const directories = [...new Set(processes.flatMap((row) => row.cgroup.directory ? [row.cgroup.directory] : []))]
            const host = {
              source: "procfs host counters; not a per-process cause",
              memAvailableBytes: counter(text("/proc/meminfo"), /^MemAvailable:\s+(\d+) kB$/m, 1024),
              oomKill: counter(text("/proc/vmstat"), /^oom_kill\s+(\d+)$/m),
            }
            const cgroups = directories.map((directory) => memoryReading(directory,
              processes.find((row) => row.cgroup.directory === directory)?.cgroup.localEventsByMount ?? null))
            status.observations++
            status.ledgerUnavailableReadings += current.value === null ? 1 : 0
            status.racyProcessReadings += processes.filter((row) => row.identity === "changed-or-unavailable").length
            status.unavailableResourceFields += unavailableFields({ host, cgroups, processes })
            const emitted = report("diagnostic-index-observation", {
              point,
              observation: ++observations,
              elapsedMs: performance.now() - started,
              samplingIntervalMs: 2000,
              ledger: {
                source: current.value?.source ?? "orchestra.omni.ledger",
                coverage: current.value?.coverage ?? "server-pipe-spawns",
                unavailable: current.unavailable,
                baselineUnavailable: baseline.unavailable,
                baselineRecords: baseline.value?.records.length ?? null,
                readAt: current.value?.readAt ?? null,
                newRecordCount: baseline.value ? records.length : null,
                recordsLimited: records.length > selected.length,
                records: selected.map((record) => ({
                  recordID: record.recordID,
                  supervisorID: record.supervisorID ?? null,
                  pid: record.pid,
                  state: record.state,
                  startedAt: record.startedAt,
                  executable: basename(record.executable).replace(/[^\w.-]/g, "_").slice(0, 128),
                  inspectionFailed: record.inspectionFailed,
                  observedAfterBaseline: baseline.value ? true : null,
                })),
                limitation: "Ledger records created during this call; temporal attribution, not complete tree membership or PID identity attestation.",
              },
              processes,
              host,
              cgroups,
              limitation: "Non-atomic, time-scoped reads may race with exit, migration or PID reuse; no complete process-tree or shutdown-cause claim.",
            })
            status.emittedObservations += emitted ? 1 : 0
            // The Actions live viewer truncates long lines. Keep the full observation above and emit bounded
            // scalar summaries from the same reads; indexes refer to that observation's cgroups array.
            report("diagnostic-index-host", {
              point,
              observation: observations,
              hostAvailableBytes: host.memAvailableBytes.value,
              hostOomKill: host.oomKill.value,
              unavailableCount: Number(host.memAvailableBytes.unavailable !== null) + Number(host.oomKill.unavailable !== null),
              ledgerUnavailable: current.value === null,
              observedProcesses: processes.length,
              observedCgroups: cgroups.length,
            })
            processes.forEach((row) => report("diagnostic-index-process", {
              point,
              observation: observations,
              pid: row.pid,
              parentPid: row.parentPid.value,
              startTicks: row.startTicks,
              identity: row.identity,
              processState: row.state,
              processRssBytes: row.rssBytes.value,
              unavailableCount: Number(row.parentPid.unavailable !== null) + Number(row.rssBytes.unavailable !== null),
              cgroupIndex: row.cgroup.directory === null ? null : directories.indexOf(row.cgroup.directory),
              cgroupUnavailable: row.cgroup.unavailable !== null,
            }))
            cgroups.forEach((group, cgroupIndex) => {
              report("diagnostic-index-cgroup", {
                point,
                observation: observations,
                cgroupIndex,
                currentBytes: group.currentBytes.value,
                maxBytes: group.maxBytes.value,
                unavailableCount: Number(group.currentBytes.unavailable !== null) + Number(group.maxBytes.unavailable !== null),
              })
              Array.of(group.events, group.localEvents).forEach((events) => report("diagnostic-index-cgroup-events", {
                point,
                observation: observations,
                cgroupIndex,
                scope: events.scope,
                sourceUnavailable: events.unavailable !== null,
                counters: Object.fromEntries(Object.entries(events.counters).map(([name, reading]) => [name, reading.value])),
                unavailableCount: Object.values(events.counters).filter((reading) => reading.unavailable !== null).length,
              }))
            })
          } catch (error) {
            status.captureErrors++
            report("diagnostic-unavailable", { source: "index-observation", reason: errorCode(error) })
          }
        }
        const release = () => {
          clearInterval(timer)
          timer = undefined
          process.removeListener("exit", release)
        }
        capture("start")
        try {
          // Observation cadence only; never a readiness wait, retry or lifetime bound.
          timer = setInterval(() => capture("interval"), 2000)
          timer.unref()
          process.once("exit", release)
        } catch (error) {
          release()
          report("diagnostic-unavailable", { source: "observation-timer", reason: errorCode(error) })
        }
        return operation.pipe(Effect.onExit((exit) => Effect.sync(() => {
          release()
          capture("complete")
          status.indexSettled++
          if (exit._tag === "Failure") {
            failure = signalObservation(exit.cause)
            report("diagnostic-index-failure", { ...failure })
          }
          try {
            const lines = outputTail.toString("utf8").split("\n")
            // A dropped prefix cannot establish the start of a literal line. The two streams have no identity here.
            const complete = output.tailTruncated ? lines.slice(1) : lines
            const matched = complete.map((line) => line.replace(/\r$/, "")).filter((line) => line.length <= 256 &&
              /^FATAL ERROR: (?:Reached heap limit|Ineffective mark-compacts near heap limit) Allocation failed - JavaScript heap out of memory$/.test(line))
            output.heapFatalMatchCount = matched.length
            output.heapFatalLines = matched.slice(0, 4)
          } catch {
            output.captureFailures++
          }
          report("diagnostic-index-output", { ...output, heapFatalLines: undefined,
            retainedHeapFatalLines: output.heapFatalLines.length })
          output.heapFatalLines.forEach((line, matchIndex) => report("diagnostic-index-fatal", {
            source: output.source, matchScope: output.matchScope, matchIndex, line,
          }))
          report("diagnostic-index-end", { outcome: exit._tag, observations, elapsedMs: performance.now() - started })
        }).pipe(Effect.ignoreCause)))
      })
    },
  }
}

/** Inspect only known cause links and the exact signal message produced by OmniSpawner; never serialize an error. */
function signalObservation(cause: unknown) {
  const result = { signals: [] as string[], signalMatchCount: 0, visitedNodes: 0, unavailableReads: 0, traversalLimited: false }
  const pending = [{ value: cause, depth: 0 }]
  const seen = new Set<object>()
  while (pending.length && result.visitedNodes < 64) {
    const entry = pending.shift()!
    if (entry.value === null || typeof entry.value !== "object" || seen.has(entry.value)) continue
    seen.add(entry.value)
    result.visitedNodes++
    try {
      const message: unknown = Reflect.get(entry.value, "message")
      const signal = typeof message === "string"
        ? /^Process interrupted due to receipt of signal: '(SIG[A-Z0-9]{1,16})'$/.exec(message)?.[1] : undefined
      if (signal) {
        result.signalMatchCount++
        if (!result.signals.includes(signal) && result.signals.length < 8) result.signals.push(signal)
        else if (!result.signals.includes(signal)) result.traversalLimited = true
      }
      if (entry.depth >= 8) { result.traversalLimited = true; continue }
      const links: unknown[] = ["cause", "reason", "error", "defect"].map((key) => Reflect.get(entry.value, key))
      const reasons: unknown = Reflect.get(entry.value, "reasons")
      if (Array.isArray(reasons)) {
        links.push(...reasons.slice(0, 8))
        result.traversalLimited ||= reasons.length > 8
      }
      links.filter((value) => value !== null && typeof value === "object").forEach((value) => {
        if (pending.length < 64) pending.push({ value, depth: entry.depth + 1 })
        else result.traversalLimited = true
      })
    } catch {
      result.unavailableReads++
    }
  }
  result.traversalLimited ||= pending.length > 0
  return result
}

function unavailableFields(value: unknown): number {
  if (value === null || typeof value !== "object") return 0
  return Object.entries(value).reduce((count, [key, field]) => count +
    (key === "unavailable" && typeof field === "string" ? 1 : unavailableFields(field)), 0)
}

function ledger() {
  try {
    return { value: ActivityMonitor.snapshot(), unavailable: null }
  } catch (error) {
    return { value: null, unavailable: errorCode(error) }
  }
}

function text(path: string) {
  try {
    return { value: readFileSync(path, "utf8"), unavailable: null }
  } catch (error) {
    return { value: null, unavailable: errorCode(error) }
  }
}

function errorCode(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error &&
    typeof error.code === "string" && /^[A-Z0-9_]+$/.test(error.code) ? error.code : "OBSERVATION_FAILED"
}

function counter(reading: ReturnType<typeof text>, pattern: RegExp, scale = 1) {
  const matched = reading.value === null ? undefined : pattern.exec(reading.value)?.[1]
  const value = matched === undefined ? NaN : Number(matched) * scale
  return Number.isSafeInteger(value) && value >= 0
    ? { value, unavailable: null }
    : { value: null, unavailable: reading.unavailable ?? "MISSING_OR_INVALID_FIELD" }
}

function processStat(pid: number) {
  const reading = text(`/proc/${pid}/stat`)
  const fields = reading.value?.slice(reading.value.lastIndexOf(")") + 2).trim().split(/\s+/)
  const startTicks = fields?.[19] && /^\d+$/.test(fields[19]) ? fields[19] : null
  return {
    startTicks,
    unavailable: reading.unavailable ?? (startTicks ? null : "INVALID_STAT"),
  }
}

function processReading(pid: number) {
  const before = processStat(pid)
  const status = text(`/proc/${pid}/status`)
  const after = processStat(pid)
  const observedPid = counter(status, /^Pid:\s+(\d+)$/m)
  const stable = before.startTicks !== null && before.startTicks === after.startTicks && observedPid.value === pid
  return {
    pid,
    source: "procfs status bracketed by stat starttime reads",
    startTicks: stable ? before.startTicks : null,
    identity: stable ? "stable-during-read-not-bound-to-ledger-start" : "changed-or-unavailable",
    parentPid: counter(status, /^PPid:\s+(\d+)$/m),
    state: status.value === null ? null : /^State:\s+(\S+)/m.exec(status.value)?.[1] ?? null,
    rssBytes: counter(status, /^VmRSS:\s+(\d+) kB$/m, 1024),
    unavailable: { before: before.unavailable, status: status.unavailable, after: after.unavailable },
  }
}

function cgroupDirectory(pid: number, mounts: ReturnType<typeof text>) {
  const membership = text(`/proc/${pid}/cgroup`)
  const location = membership.value === null ? undefined : /^0::(\/.*)$/m.exec(membership.value)?.[1]
  const mounted = mounts.value?.split("\n").map((line) => line.split(" - "))
    .find((parts) => parts[1]?.split(" ")[0] === "cgroup2")
  const mount = mounted?.[0]?.split(" ")
  if (!location || !mount?.[3] || !mount[4])
    return { directory: null, localEventsByMount: null, unavailable: membership.unavailable ?? mounts.unavailable ?? "CGROUP_V2_NOT_RESOLVED" }
  const decode = (value: string) => value.replace(/\\([0-7]{3})/g, (_, octal: string) => String.fromCharCode(parseInt(octal, 8)))
  const relative = posix.relative(decode(mount[3]), location)
  const directory = resolve(decode(mount[4]), relative)
  if (relative === ".." || relative.startsWith("../") || posix.isAbsolute(relative) ||
    (directory !== "/sys/fs/cgroup" && !directory.startsWith("/sys/fs/cgroup/")))
    return { directory: null, localEventsByMount: null, unavailable: "CGROUP_PATH_OUTSIDE_KNOWN_MOUNT" }
  const options = `${mount[5] ?? ""},${mounted?.[1]?.split(" ")[2] ?? ""}`.split(",")
  return { directory, localEventsByMount: options.includes("memory_localevents"), unavailable: null }
}

function memoryReading(directory: string, localEventsByMount: boolean | null) {
  const current = text(`${directory}/memory.current`)
  const maximum = text(`${directory}/memory.max`)
  const events = (name: "memory.events" | "memory.events.local") => {
    const reading = text(`${directory}/${name}`)
    return {
      scope: name === "memory.events.local" ? "local-cgroup-only" : localEventsByMount === null
        ? "unknown-mount-event-scope" : localEventsByMount ? "local-by-memory_localevents-mount" : "hierarchical-including-descendants",
      unavailable: reading.unavailable,
      counters: Object.fromEntries(["low", "high", "max", "oom", "oom_kill", "oom_group_kill"].map((key) =>
        [key, counter(reading, new RegExp(`^${key}\\s+(\\d+)$`, "m"))])),
    }
  }
  return {
    directory,
    source: "cgroup-v2 memory controller",
    localEventsByMount,
    currentBytes: counter(current, /^(\d+)\s*$/),
    maxBytes: maximum.value?.trim() === "max" ? { value: "max", unavailable: null } : counter(maximum, /^(\d+)\s*$/),
    events: events("memory.events"),
    localEvents: events("memory.events.local"),
    limitation: "Counters cover this cgroup, not an individual PID; oom_kill alone cannot identify a victim or explain a SIGTERM.",
  }
}
