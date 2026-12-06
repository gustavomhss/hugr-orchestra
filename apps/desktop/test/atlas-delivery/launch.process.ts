import { readFile, readlink } from "node:fs/promises"
import timers from "node:timers/promises"

export type Identity = { pid: number; ppid: number; startTicks: string; state: string; executable: string }

export async function identity(pid: number): Promise<Identity | undefined> {
  const stat = await readFile(`/proc/${pid}/stat`, "utf8").catch((error: unknown) => {
    if (error && typeof error === "object" && "code" in error && ["ENOENT", "ESRCH"].includes(String(error.code))) return undefined
    throw error
  })
  if (!stat) return undefined
  const fields = stat.slice(stat.lastIndexOf(")") + 2).trim().split(/\s+/)
  const executable = await readlink(`/proc/${pid}/exe`).catch(() => "")
  if (!fields[19] || !/^\d+$/.test(fields[19])) throw new Error("PROCESS_BIRTH_UNREADABLE")
  return { pid, ppid: Number(fields[1]), startTicks: fields[19], state: fields[0]!, executable }
}

export async function observe(known: Map<string, Identity>, root: Identity) {
  const queue = [root, ...known.values()]
  const visited = new Set<string>()
  while (queue.length) {
    const expected = queue.shift()!
    const key = `${expected.pid}:${expected.startTicks}`
    if (visited.has(key)) continue
    visited.add(key)
    const current = await identity(expected.pid)
    if (!current || current.startTicks !== expected.startTicks) continue
    known.set(key, current.executable ? current : { ...current, executable: expected.executable })
    const children = await readFile(`/proc/${current.pid}/task/${current.pid}/children`, "utf8").catch((error: unknown) => {
      if (error && typeof error === "object" && "code" in error && ["ENOENT", "ESRCH"].includes(String(error.code))) return ""
      throw error
    })
    for (const child of children.trim().split(/\s+/).filter(Boolean)) {
      const found = await identity(Number(child))
      if (found) queue.push(found)
    }
  }
}

export async function remaining(known: Map<string, Identity>) {
  const rows = await Promise.all([...known.values()].map(async (expected) => {
    const current = await identity(expected.pid)
    return { ...expected, observedState: current?.startTicks === expected.startTicks ? current.state : "absent-or-replaced",
      terminated: !current || current.startTicks !== expected.startTicks || ["Z", "X"].includes(current.state) }
  }))
  return rows
}

export async function emergency(known: Map<string, Identity>) {
  const actions: { pid: number; startTicks: string; signal: string }[] = []
  for (const signal of ["SIGTERM", "SIGKILL"] as const) {
    for (const item of (await remaining(known)).filter((row) => !row.terminated).reverse()) {
      const current = await identity(item.pid)
      if (current?.startTicks !== item.startTicks) continue
      try {
        process.kill(item.pid, signal)
        actions.push({ pid: item.pid, startTicks: item.startTicks, signal })
      } catch (error) {
        if (!(error && typeof error === "object" && "code" in error && error.code === "ESRCH")) throw error
      }
    }
    await timers.setTimeout(1_000)
  }
  return { qualification: "failure-cleanup-only", actions, remaining: await remaining(known) }
}
