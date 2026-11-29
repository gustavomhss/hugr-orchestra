import assert from "node:assert/strict"
import { chmod, chown, lstat, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { fakeLLM, provider } from "@orchestra/omni-campaign/lib"
import type { ActivityMonitor } from "@orchestra/schema/activity-monitor"

const workloads = [
  { executable: "sleep", argv: ["/usr/bin/sleep", "180"] },
  { executable: "tail", argv: ["/usr/bin/tail", "-f", "/dev/null"] },
] as const

export async function preparePackagedStop(home: string, uid: number, gid: number) {
  const project = await mkdtemp("/tmp/activity-stop-")
  const config = join(home, "stop-config")
  const report = join(home, "sidecar-report.json")
  const llm = await fakeLLM(workloads.map((workload) => ({
    name: "process_control", args: { action: "start", argv: workload.argv, mode: "pipe" },
  })))
  const closeProviders = () => llm.stop()
  try {
    // The separate workload UID needs to traverse the disposable working directory.
    await chmod(project, 0o755)
    await chown(project, uid, gid)
    await mkdir(config, { mode: 0o755 })
    await chown(config, uid, gid)
    await writeFile(join(config, "orchestra.json"), JSON.stringify({
      provider: { test: { ...provider(llm.url).test, id: "test" } },
      model: "test/test-model", default_agent: "campaign",
      agent: { campaign: { mode: "primary", permission: { "*": "allow" } } },
      permission: { "*": "allow" }, plugin: [], formatter: false, share: "disabled",
    }))
  } catch (error) {
    closeProviders()
    await rm(project, { recursive: true, force: true })
    throw error
  }
  return {
    query: "sleep",
    env: { ORCHESTRA_CONFIG_DIR: config, ORCHESTRA_ACTIVITY_ISOLATED_EXECUTABLES: JSON.stringify(workloads.map(({ argv }) => argv[0])),
      ORCHESTRA_DESKTOP_OMNI_SMOKE: report },
    async launch(desktopPID: number) {
      const served = await waitFor("owned packaged sidecar report", async () => {
        const file = await lstat(report).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== "ENOENT") throw error
          return undefined
        })
        if (!file) return undefined
        assert.ok(file.isFile() && file.uid === uid && (file.mode & 0o077) === 0)
        return JSON.parse(await readFile(report, "utf8")) as {
          url: string; username: string; password: string; pid: number; utilityPID?: number; packaged: boolean
        }
      })
      assert.equal(served.pid, desktopPID)
      assert.equal(served.packaged, true)
      assert.ok(served.utilityPID)
      const url = new URL(served.url)
      assert.equal(url.protocol, "http:")
      assert.equal(url.hostname, "127.0.0.1")
      const authorization = "Basic " + Buffer.from(served.username + ":" + served.password).toString("base64")
      async function api<T>(path: string, body?: unknown) {
        const response = await fetch(new URL(path, url), {
          method: body === undefined ? "GET" : "POST",
          headers: { authorization, "content-type": "application/json" },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          redirect: "error", signal: AbortSignal.timeout(15_000),
        })
        assert.ok(response.ok, "Packaged sidecar " + path + " returned HTTP " + response.status)
        return response.json() as Promise<T>
      }
      async function start() {
        const session = await api<{ data: { id: string } }>("/api/session", {
          agent: "campaign", model: { providerID: "test", id: "test-model" }, location: { directory: project },
        })
        const sessionURL = "/api/session/" + session.data.id
        await api(sessionURL + "/prompt", {
          prompt: { text: "Start the isolated Activity Monitor demonstration workload." }, resume: true,
        })
        const completed = await waitFor("both concurrent process_control completions", async () => {
          const messages = await api<{ data: { content?: { type: string; id?: string; name?: string; state?: { status?: string } }[] }[] }>(
            sessionURL + "/message?order=asc&limit=100",
          )
          const tools = messages.data.flatMap((message) => message.content ?? []).filter((part) =>
            part.type === "tool" && part.name === "process_control")
        assert.ok(tools.length <= 2, "the fixture must issue exactly two process_control calls")
        if (tools.length < 2) return undefined
          assert.ok(tools.every((tool) => tool.state?.status !== "error"), "Installed sidecar failed to start a workload")
          return tools.every((tool) => tool.state?.status === "completed") ? tools : undefined
        })
        const snapshot = await api<ActivityMonitor.Snapshot>("/api/activity")
        const records = workloads.map((workload) => {
          const record = snapshot.records.find((entry) => entry.sessionID === session.data.id && entry.executable === workload.executable)
          assert.ok(record?.supervisorID?.startsWith("isolated:"), "Workload must belong to the isolated Omni cohort")
          assert.equal(record.tool, "process_control")
          assert.equal(record.state, "alive")
          return record
        })
        assert.deepEqual(new Set(records.map((record) => record.callID)).size, 2, "Concurrent calls must have distinct call IDs")
        assert.deepEqual(new Set(completed.map((tool) => tool.id)).size, 2, "Completed tools must have distinct call IDs")
        assert.deepEqual(new Set(records.map((record) => record.callID)), new Set(completed.map((tool) => tool.id)))
        return records
      }
      const [selectedRecord, keptRecord] = await start()
      assert.notEqual(selectedRecord.pid, keptRecord.pid)
      assert.notEqual(selectedRecord.supervisorID, keptRecord.supervisorID)
      const snapshot = await api<ActivityMonitor.Snapshot>("/api/activity")
      assert.equal(snapshot.records.filter((record) => record.supervisorID?.startsWith("isolated:")).length, 2)
      const selected = await processWitness(selectedRecord)
      const kept = await processWitness(keptRecord)
      const live = async (target: typeof selected) => {
        const stat = await procStat(target.pid)
        return stat?.birth === target.birth && stat.state !== "Z" && stat.state !== "X"
      }
      const before = async () => {
        assert.equal(await live(selected), true, "the selected workload must be alive before native approval")
        assert.equal(await live(kept), true, "the kept workload must be alive before native approval")
      }
      return {
        before,
        async after(mode: "cancel" | "confirm") {
          if (mode === "cancel") {
            await before()
            return { selected: "alive", kept: "alive" } as const
          }
          await waitFor("the selected isolated workload to exit", async () => await live(selected) ? undefined : true)
          assert.equal(await live(kept), true, "the unmatched workload must survive Stop")
          return { selected: "exited", kept: "alive" } as const
        },
        evidence: { sidecarPID: served.utilityPID, selected, kept },
      }
    },
    async close() {
      closeProviders()
      await rm(project, { recursive: true, force: true })
    },
  }
}

async function procStat(pid: number) {
  const stat = await readFile("/proc/" + pid + "/stat", "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error
    return undefined
  })
  if (!stat) return undefined
  const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ")
  return { state: fields[0], birth: fields[19] }
}

async function processWitness(record: ActivityMonitor.Record) {
  const stat = await procStat(record.pid)
  assert.ok(stat?.birth && stat.state !== "Z" && stat.state !== "X")
  const status = await readFile("/proc/" + record.pid + "/status", "utf8")
  const uid = Number(/^Uid:\s+(\d+)/m.exec(status)?.[1])
  assert.equal(uid, 62000, "the workload must be in Omni's dedicated unprivileged UID")
  return { executable: record.executable, recordID: record.recordID, supervisorID: record.supervisorID,
    pid: record.pid, birth: stat.birth, uid, sessionID: record.sessionID, tool: record.tool, callID: record.callID }
}

async function waitFor<T>(description: string, read: () => Promise<T | undefined>) {
  const deadline = Date.now() + 45_000
  do {
    const value = await read()
    if (value !== undefined) return value
    await delay(150)
  } while (Date.now() < deadline)
  throw new Error("Timed out waiting for " + description)
}
