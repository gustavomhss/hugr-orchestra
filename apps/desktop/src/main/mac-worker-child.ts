import { EventEmitter } from "node:events"
import { PassThrough, Writable } from "node:stream"
import type { MessagePort } from "node:worker_threads"
import type { DesktopOmni } from "./omni-process"

type Stream = "stdout" | "stderr"
type Event =
  | { type: "spawn"; pid: number | undefined }
  | { type: "error"; message: string; name: string; code?: unknown; syscall?: unknown; path?: unknown }
  | { type: "exit"; code: number | null; signal: NodeJS.Signals | null }
  | { type: "close"; code: number | null; signal: NodeJS.Signals | null }
  | { type: "data"; stream: Stream; data: Uint8Array }
  | { type: "end"; stream: Stream }
  | { type: "stdin"; id: number }
type Control =
  | { type: "ack"; stream: Stream }
  | { type: "write"; id: number; data: Uint8Array }
  | { type: "end"; id: number }
  | { type: "kill"; signal: NodeJS.Signals }
  | { type: "stop-root" }

/** Install listeners before returning; the caller activates after adopting the child and attaching its listeners. */
export function makeMacWorkerChild(port: MessagePort): DesktopOmni.Spawned & { activate(): void; stopRoot(): void } {
  const emitter = new EventEmitter()
  const stdout = new PassThrough()
  const stderr = new PassThrough()
  const pending = new Map<number, () => void>()
  const queued: Array<() => void> = []
  const state = { active: false, closed: false, disconnected: false, exited: false, pid: undefined as number | undefined, id: 0 }
  const send = (control: Control) => { if (!state.disconnected) port.postMessage(control) }
  const stdin = new Writable({
    write(chunk: Buffer, _encoding, done) {
      if (state.closed) return done()
      const id = ++state.id
      pending.set(id, done)
      const data = Uint8Array.from(chunk)
      send({ type: "write", id, data })
      data.fill(0)
    },
    final(done) {
      if (state.closed) return done()
      const id = ++state.id
      pending.set(id, done)
      send({ type: "end", id })
    },
  })
  const dispatch = (fn: () => void) => { if (state.active) fn(); else queued.push(fn) }
  const finish = () => {
    pending.forEach((done) => done())
    pending.clear()
  }
  port.on("message", (frame: Event) => dispatch(() => {
    if (frame.type === "spawn") { state.pid = frame.pid; emitter.emit("spawn"); return }
    if (frame.type === "error") {
      const error = Object.assign(new Error(frame.message), { name: frame.name, code: frame.code, syscall: frame.syscall, path: frame.path })
      emitter.emit("error", error)
      return
    }
    if (frame.type === "exit") { state.exited = true; emitter.emit("exit", frame.code, frame.signal); return }
    if (frame.type === "close") {
      state.exited = true
      state.closed = true
      finish()
      emitter.emit("close", frame.code, frame.signal)
      return
    }
    if (frame.type === "stdin") { const done = pending.get(frame.id); pending.delete(frame.id); done?.(); return }
    const stream = frame.stream === "stdout" ? stdout : stderr
    if (frame.type === "end") { stream.end(); return }
    const ack = () => send({ type: "ack", stream: frame.stream })
    if (stream.write(Buffer.from(frame.data))) ack()
    else stream.once("drain", ack)
  }))
  const disconnected = () => dispatch(() => {
    if (state.disconnected) return
    state.disconnected = true
    port.close()
    if (state.closed) { stdout.end(); stderr.end(); return }
    state.closed = true
    state.exited = true
    finish()
    stdout.end()
    stderr.end()
    emitter.emit("error", new Error("Owned CLI worker transport closed"))
    emitter.emit("close", null, null)
  })
  port.on("messageerror", disconnected)
  port.on("close", disconnected)
  port.start()
  const adapter = Object.assign(emitter, {
    stdin, stdout, stderr,
    kill(signal: NodeJS.Signals = "SIGTERM") {
      if (state.exited || state.closed) return false
      send({ type: "kill", signal })
      return true
    },
    stopRoot() {
      if (!state.exited && !state.closed) send({ type: "stop-root" })
    },
    activate() {
      if (state.active) return
      state.active = true
      queued.splice(0).forEach((fn) => fn())
    },
  })
  Object.defineProperty(adapter, "pid", { get: () => state.pid })
  return adapter as DesktopOmni.Spawned & { activate(): void; stopRoot(): void }
}

/** Relay the actual child, retaining at most one unacknowledged frame per output stream. */
export function relayMacWorkerChild(port: MessagePort, child: DesktopOmni.Spawned): Promise<void> {
  return new Promise((resolve) => {
    const state = { connected: true, closed: false, exited: false, stdout: false, stderr: false }
    const send = (event: Event) => { if (state.connected) port.postMessage(event) }
    const finish = () => {
      if (!state.closed || !state.stdout || !state.stderr) return
      if (state.connected) port.close()
      resolve()
    }
    const output = (name: Stream) => {
      const stream = child[name]
      stream.on("data", (chunk: Buffer) => {
        if (!state.connected) return
        stream.pause()
        send({ type: "data", stream: name, data: Uint8Array.from(chunk) })
      })
      stream.once("end", () => { state[name] = true; send({ type: "end", stream: name }); finish() })
    }
    output("stdout")
    output("stderr")
    // The real adapter drops writes after termination; a late control must not raise an unhandled stream error.
    child.stdin.on("error", () => {})
    child.once("spawn", () => send({ type: "spawn", pid: child.pid }))
    child.once("error", (error) => send({ type: "error", message: error.message, name: error.name,
      code: "code" in error ? error.code : undefined, syscall: "syscall" in error ? error.syscall : undefined,
      path: "path" in error ? error.path : undefined }))
    child.once("exit", (code, signal) => { state.exited = true; send({ type: "exit", code, signal }) })
    child.once("close", (code, signal) => { state.closed = true; state.exited = true; send({ type: "close", code, signal }); finish() })
    port.on("message", (frame: Control) => {
      if (frame.type === "ack") { child[frame.stream].resume(); return }
      if (frame.type === "kill") { child.kill(frame.signal); return }
      if (frame.type === "stop-root") {
        if (state.exited) return
        if (!child.pid) { child.kill("SIGTERM"); return }
        try { process.kill(child.pid, "SIGTERM") } catch { /* The caller's stop watchdog handles a failed signal. */ }
        return
      }
      if (child.stdin.destroyed || child.stdin.writableEnded) {
        if (frame.type === "write") frame.data.fill(0)
        send({ type: "stdin", id: frame.id })
        return
      }
      if (frame.type === "write") {
        const data = Buffer.from(frame.data)
        frame.data.fill(0)
        child.stdin.write(data, () => { data.fill(0); send({ type: "stdin", id: frame.id }) })
        return
      }
      child.stdin.end(() => send({ type: "stdin", id: frame.id }))
    })
    const disconnected = () => {
      if (!state.connected) return
      state.connected = false
      port.close()
      if (!state.closed) child.kill()
      child.stdout.resume()
      child.stderr.resume()
      finish()
    }
    port.on("messageerror", disconnected)
    port.on("close", disconnected)
    port.start()
  })
}
