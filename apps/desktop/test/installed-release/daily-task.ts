import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { command, systemEnvironment } from "../atlas-delivery/launch.command"
import { expect, type Page } from "../atlas-delivery/playwright"
import { freeModel } from "./live-contract"
import { blockedFile, blockedPrompt, filename, isolationAnswer, isolationPrompt, probeAnswer, probePrompts, probes, resources, taskPeer } from "./task-peer"

type Request = <T>(path: string, body?: object) => Promise<T>

type Message = {
  id: string
  type: string
  agent?: string
  text?: string
  model?: { id: string; providerID: string }
  error?: unknown
  finish?: string
  content?: { type: string; name?: string; text?: string; state?: {
    status: string; input: object; content: unknown[]; error?: { message: string }; structured?: { exit?: number }
  } }[]
}

export async function dailyTask(input: {
  page: Page
  temp: string
  origin: string
  backendPID: number
  evidence: string
  open: (directory: string) => Promise<void>
}) {
  const project = join(input.temp, "installed-daily-task")
  await mkdir(project, { mode: 0o700 })
  assert.equal(await realpath(project), project)
  const git = (args: string[]) => command("git", [
    "-c", "core.hooksPath=/dev/null", "-c", "user.name=Installed task",
    "-c", "user.email=task@example.invalid", "-c", "commit.gpgsign=false", ...args,
  ], { cwd: project, env: { ...systemEnvironment(), GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" } })

  const connect = (page: Page, origin: string): Request => <T>(path: string, body?: object) => page.evaluate(async (args) => {
    const main = (window as unknown as { api: { awaitInitialization(): Promise<{
      username: string; password: string; url: string
    }> } }).api
    const connection = await main.awaitInitialization()
    const target = new URL(args.path, connection.url)
    if (target.origin !== args.origin) throw new Error("Installed task left the observed backend")
    const response = await fetch(target, {
      method: args.body ? "POST" : "GET",
      headers: { authorization: `Basic ${btoa(`${connection.username}:${connection.password}`)}`, "content-type": "application/json" },
      body: args.body ? JSON.stringify(args.body) : undefined,
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) throw new Error(`Installed task ${args.path} returned HTTP ${response.status}`)
    return response.status === 204 ? null : response.json()
  }, { path, body, origin }) as Promise<T>
  const request = connect(input.page, input.origin)

  const relay = process.env.ORCHESTRA_INSTALLED_RELAY
  if (relay) {
    assert.equal(process.env.GITHUB_WORKFLOW, "installed-linux-rehearsal")
    assert.equal(process.env.GITHUB_EVENT_NAME, "workflow_dispatch")
    assert.equal(process.env.GITHUB_RUN_ATTEMPT, "1")
    assert.equal(process.env.OPENROUTER_API_KEY, undefined)
  }
  const rehearsal = process.env.GITHUB_WORKFLOW === "installed-linux-rehearsal"
  const peer = await taskPeer(relay, rehearsal)
  const prompt = peer.task
  try {
    await writeFile(join(project, "orchestra.json"), JSON.stringify(peer.config), { flag: "wx", mode: 0o600 })
    await git(["init"])
    await git(["add", "orchestra.json"])
    await git(["commit", "-m", "Configure a disposable loopback task"])
    const revision = (await git(["rev-parse", "HEAD"])).stdout.trim()
    const trusted = await request<string[]>("/api/trust")
    assert.ok(!trusted.includes(project))
    await request("/api/trust/approve", { directory: project })
    try {
      assert.ok((await request<string[]>("/api/trust")).includes(project))
      await input.open(project)
      const page = input.page
      await expect(page.locator(".orchestra-profile small")).toHaveAttribute("title", project)
      await page.locator('[data-component="orchestra-sidebar"]').getByRole("button", { name: "Chat", exact: true }).click()
      const composer = page.locator('[data-component="prompt-input-v2"]')
      await expect(composer).toContainText(peer.label)
      await composer.locator('[data-component="prompt-input"][contenteditable="true"]').fill(prompt)
      const [response] = await Promise.all([
        page.waitForResponse((response) => {
          const url = new URL(response.url())
          return url.origin === input.origin && response.request().method() === "POST" &&
            /^\/api\/session\/ses_[\w-]+\/prompt$/.test(url.pathname)
        }, { timeout: 45_000 }),
        composer.locator('[data-action="prompt-submit"]').click(),
      ])
      assert.equal(response.status(), 200)
      const admission = (await response.json() as { data: { sessionID: string; id: string; prompt: { text: string } } }).data
      assert.equal(admission.prompt.text, prompt)
      assert.match(admission.sessionID, /^ses_[\w-]+$/)
      const route = "/api/session/" + admission.sessionID
      assert.equal(new URL(response.url()).pathname, route + "/prompt")
      const session = (await request<{ data: { location: { directory: string } } }>(route)).data
      assert.equal(session.location.directory, project)
      if (relay) {
        await expect.poll(() => peer.state.refused > 0 || peer.state.turns === 3, { timeout: 390_000 }).toBe(true)
        assert.equal(peer.state.refused, 0)
        assert.equal(peer.live.requests, 3)
        assert.equal(peer.live.turns.length, 3)
        assert.equal(new Set(peer.live.turns.map((turn) => turn.responseIdSha256)).size, 3)
        for (const turn of peer.live.turns) {
          assert.equal(turn.model, freeModel)
          assert.equal(turn.cost, 0)
          assert.ok(Number.isSafeInteger(turn.totalTokens) && turn.totalTokens > 0)
          assert.match(turn.responseIdSha256, /^[a-f0-9]{64}$/)
        }
      } else {
        await expect.poll(() => peer.state.turns, { timeout: 90_000 }).toBe(3)
      }
      const delivered = "Delivered " + peer.state.result
      await expect(page.getByText(delivered, { exact: true })).toBeVisible()
      const history = async () => (await request<{ data: Message[] }>(route + "/context")).data
      await expect.poll(async () => (await history()).filter((message) => message.type === "assistant").at(-1)?.finish).toBe("stop")
      const messages = await history()
      const users = messages.filter((message) => message.type === "user")
      assert.deepEqual(users.map((message) => [message.id, message.text]), [[admission.id, prompt]])
      const answers = messages.filter((message) => message.type === "assistant")
      for (const answer of answers) {
        assert.equal(answer.error, undefined)
        assert.equal(answer.agent, "maestro")
        assert.equal(answer.model?.providerID, "fixture")
        assert.equal(answer.model.id, "delivery")
      }
      assert.equal(answers.at(-1)?.finish, "stop")
      const parts = answers.flatMap((answer) => answer.content ?? [])
      assert.ok(parts.some((part) => part.type === "text" && part.text === delivered))
      const tools = parts.filter((part) => part.type === "tool")
      assert.deepEqual(tools.map((part) => [part.name, part.state?.status]), [
        [peer.state.tool, "completed"], ["write", "completed"],
      ])
      assert.ok(JSON.stringify(tools[0]!.state?.content).includes(peer.state.result))
      assert.deepEqual(tools[1]!.state?.input, { path: filename, content: peer.state.result })
      await page.screenshot({ path: join(input.evidence, "maestro-delivery.png"), animations: "disabled" })

      // Reload only the renderer. A full process restart is a separate recovery gate.
      await page.reload()
      await expect(page.getByText(delivered, { exact: true })).toBeVisible()
      assert.equal((await request<{ pid: number }>("/api/health")).pid, input.backendPID)
      assert.deepEqual(await history(), messages)
      if (!relay && rehearsal) {
        const before = await readdir(project)
        assert.ok(!before.includes(blockedFile))
        await composer.locator('[data-component="prompt-input"][contenteditable="true"]').fill(blockedPrompt)
        await composer.locator('[data-action="prompt-submit"]').click()
        await expect(page.getByText("Denied by project permissions.", { exact: true })).toBeVisible()
        await request(route + "/wait", {})
        const after = await history()
        assert.equal(after.filter((message) => message.type === "assistant").at(-1)?.finish, "stop")
        assert.deepEqual(after.filter((message) => message.type === "user").map((message) => message.text), [prompt, blockedPrompt])
        const actions = after.flatMap((message) => message.content ?? []).filter((part) => part.type === "tool")
        assert.equal(actions.length, 3)
        const denied = actions[2]!
        assert.equal(denied.name, "write")
        assert.equal(denied.state?.status, "error")
        assert.deepEqual(denied.state.input, { path: blockedFile, content: "blocked" })
        assert.ok(JSON.stringify(denied.state).includes("Orchestra's permission rules deny this call"))
        assert.equal(peer.state.denialTurns, 2)
        assert.deepEqual((await readdir(project)).sort(), before.sort())
        await page.screenshot({ path: join(input.evidence, "maestro-denial.png"), animations: "disabled" })
      }
      const settled = await history()
      const ipcBoundary = !relay && rehearsal
        ? await verifyInstalledBoundary(page, request, input.origin, route, peer.browserProbe) : undefined
      const isolation = !relay && rehearsal ? await verifySessions(request, project, route, peer.state.result, peer.sample) : undefined
      if (isolation) {
        assert.equal(peer.state.isolationTurns, 2)
        assert.equal(peer.state.probeTurns, 4)
        assert.deepEqual(await history(), settled)
      }
      assert.equal(peer.state.refused, 0)
      assert.equal(peer.state.calls, 1)
      assert.equal(peer.state.turns, 3)
      assert.equal((await git(["rev-parse", "HEAD"])).stdout.trim(), revision)
      assert.equal((await git(["diff", "--name-only", "HEAD"])).stdout, "")
      const path = join(project, filename)
      assert.equal(await realpath(path), path)
      const content = await readFile(path, "utf8")
      assert.equal(content, peer.state.result)
      const receipt = {
        project, revision, sessionID: admission.sessionID, messageID: admission.id, agent: "maestro",
        model: "fixture/delivery", providerTurns: peer.state.turns, provider: relay ? "openrouter-free-relay" : "scripted-loopback",
        upstream: relay ? { ...peer.live, context: "synthetic-only" } : undefined,
        mcp: { name: "issue_receipt", transport: "streamable-http-loopback", id: peer.state.tool, calls: peer.state.calls },
        output: { file: filename, sha256: createHash("sha256").update(content).digest("hex") },
        denial: peer.state.denialTurns ? { file: blockedFile, providerTurns: peer.state.denialTurns, outcome: "policy-denied-file-absent" } : undefined,
        isolation: isolation?.receipt,
        ipcBoundary,
        rendererReload: "same-backend-same-history", backendPID: input.backendPID,
      }
      return {
        receipt,
        async prepareInterruption(page: Page, origin: string) {
          assert.ok(!relay && rehearsal, "Interruption witness is restricted to the scripted rehearsal")
          const read = connect(page, origin)
          const created = await read<{ data: { id: string; location: { directory: string } } }>("/api/session", {
            location: { directory: project }, agent: "maestro", model: { providerID: "fixture", id: "delivery" },
          })
          const sessionID = created.data.id
          assert.match(sessionID, /^ses_[\w-]+$/)
          assert.equal(created.data.location.directory, project)
          const route = "/api/session/" + sessionID
          const permission = [{ permission: "edit", pattern: "*", action: "deny" }]
          assert.deepEqual(await read(route + "/permission-rules", { permission }), { data: permission })
          const synthetic = "Synthetic durable context for installed interruption qualification."
          const contextID = (await read<{ data: { id: string } }>(route + "/synthetic", { text: synthetic, resume: false })).data.id
          const payload = { prompt: { text: "Unscheduled durable input for installed interruption qualification." },
            delivery: "steer", resume: false }
          type Admission = { data: { id: string; sessionID: string; prompt: { text: string }; admittedSeq: number; promotedSeq?: number } }
          const admission = await read<Admission>(route + "/prompt", payload)
          assert.equal(admission.data.sessionID, sessionID)
          assert.equal(admission.data.prompt.text, payload.prompt.text)
          assert.ok(Number.isSafeInteger(admission.data.admittedSeq) && admission.data.admittedSeq > 0)
          assert.equal(admission.data.promotedSeq, undefined)
          const snapshot = async (read: Request) => {
            const context = await read<{ data: Message[] }>(route + "/context")
            const history = await read<{ data: unknown[]; hasMore: boolean }>(route + "/history")
            const recovery = await read<{ data: { state: string; wakePending: boolean } }>(route + "/recovery")
            const rules = await read(route + "/permission-rules")
            assert.equal(history.hasMore, false)
            assert.ok(history.data.length >= 3)
            assert.equal(context.data.length, 1)
            assert.deepEqual(context.data.map((message) => [message.id, message.type, message.text]), [[contextID, "synthetic", synthetic]])
            assert.deepEqual(rules, { data: permission })
            assert.equal(recovery.data.state, "idle")
            assert.equal(recovery.data.wakePending, false)
            return { context, history, recovery, rules }
          }
          const before = await snapshot(read)
          return {
            sessionID, messageID: admission.data.id, admittedSeq: admission.data.admittedSeq,
            async verify(page: Page, origin: string) {
              const reopened = connect(page, origin)
              // Compare the durable state before an exact idempotent re-admission can change anything.
              assert.deepEqual(await snapshot(reopened), before)
              const duplicate = await reopened<Admission>(route + "/prompt", { ...payload, id: admission.data.id })
              assert.deepEqual(duplicate, admission)
              assert.deepEqual(await snapshot(reopened), before)
              return { sessionID, messageID: admission.data.id, admittedSeq: admission.data.admittedSeq,
                contextMessages: before.context.data.length, historyEvents: before.history.data.length,
                pendingInput: "unchanged-unpromoted", repeatedAdmission: "same-receipt-no-new-event", sessionRules: "unchanged" }
            },
          }
        },
        async recover(page: Page, origin: string) {
          const reopened = connect(page, origin)
          assert.deepEqual(await reopened<string[]>("/api/trust"), trusted)
          const recovered = (await reopened<{ data: Message[] }>(route + "/context")).data
          assert.deepEqual(recovered, settled)
          assert.ok(isolation)
          await isolation.verify(reopened)
          const backendBoundary = await verifyBackendBoundary(reopened, origin, route)
          assert.equal(await realpath(path), path)
          assert.equal(await readFile(path, "utf8"), content)
          assert.ok(!(await readdir(project)).includes(blockedFile))
          assert.equal((await git(["rev-parse", "HEAD"])).stdout.trim(), revision)
          assert.equal((await git(["diff", "--name-only", "HEAD"])).stdout, "")
          return { sessionID: admission.sessionID, messages: recovered.length, trust: "still-revoked",
            isolatedSessionID: isolation.receipt.sessionID, sessionRules: "unchanged", isolatedHistory: "unchanged",
            probeSessions: isolation.receipt.probes.map((item) => item.sessionID), markerLines: 1, backendBoundary,
            outputSha256: receipt.output.sha256, denial: "file-still-absent" }
        },
      }
    } finally {
      await request("/api/trust/revoke", { directory: project })
      assert.deepEqual(await request<string[]>("/api/trust"), trusted)
    }
  } finally {
    await peer.close()
    await writeFile(join(input.evidence, "task-peer.json"), JSON.stringify({
      turns: peer.state.turns, denialTurns: peer.state.denialTurns, isolationTurns: peer.state.isolationTurns,
      probeTurns: peer.state.probeTurns, mcpLists: peer.state.listed, mcpCalls: peer.state.calls,
      refused: peer.state.refused, tool: peer.state.tool, live: relay ? peer.live : undefined,
    }), { flag: "wx" })
  }
}

// Use the packaged renderer's real frame preferences and the actual authenticated backend.
// The probe serves only static synthetic content from a disposable loopback peer.
async function verifyInstalledBoundary(page: Page, request: Request, origin: string, route: string, probeURL: string | undefined) {
  assert.ok(probeURL)
  const id = "installed-ipc-boundary-probe"
  await page.evaluate(({ id, url }) => {
    const frame = document.createElement("iframe")
    frame.id = id
    frame.title = "Synthetic isolated frame"
    frame.src = url
    frame.style.cssText = "position:fixed;top:0;left:0;width:300px;height:100px;z-index:2147483647"
    document.body.append(frame)
  }, { id, url: probeURL })
  try {
    await expect(page.frameLocator("#" + id).getByText("Synthetic isolated frame", { exact: true })).toBeVisible()
    const frame = page.frames().find((frame) => frame.url() === probeURL)
    assert.ok(frame)
    const isolated = await frame.evaluate(() => ({
      bridge: "api" in window, nodeRequire: "require" in window, nodeProcess: "process" in window,
    }))
    assert.deepEqual(isolated, { bridge: false, nodeRequire: false, nodeProcess: false })
    // The trusted main renderer still obtains its backend through the preload API inside request().
    const backend = await verifyBackendBoundary(request, origin, route)
    return { foreignFrame: isolated, trustedRenderer: "authenticated", backend }
  } finally {
    await page.evaluate((id) => document.getElementById(id)?.remove(), id)
  }
}

async function verifyBackendBoundary(request: Request, origin: string, route: string) {
  const path = route + "/permission-rules"
  const initial = await request(path)
  const url = new URL(path, origin)
  const read = await fetch(url, { redirect: "error", credentials: "omit", signal: AbortSignal.timeout(10_000) })
  assert.equal(read.status, 401)
  await read.arrayBuffer()
  const write = await fetch(url, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ permission: [{ permission: "bash", pattern: "*", action: "deny" }] }),
    redirect: "error", credentials: "omit", signal: AbortSignal.timeout(10_000),
  })
  assert.equal(write.status, 401)
  await write.arrayBuffer()
  assert.deepEqual(await request(path), initial)
  return { unauthenticatedRead: 401, unauthenticatedWrite: 401, rules: "unchanged" }
}

// The renderer obtains its installed backend through preload IPC. Session operations use the public HTTP API.
async function runSession(
  request: Request, project: string, routes: Set<string>, receipt: string, text: string,
  permission: { permission: string; pattern: string; action: string }[],
) {
  const created = await request<{ data: { id: string; location: { directory: string } } }>("/api/session", {
    location: { directory: project }, agent: "maestro", model: { providerID: "fixture", id: "delivery" },
  })
  const sessionID = created.data.id
  assert.match(sessionID, /^ses_[\w-]+$/)
  assert.equal(created.data.location.directory, project)
  const route = "/api/session/" + sessionID
  assert.ok(!routes.has(route))
  routes.add(route)
  assert.deepEqual(await request(route + "/permission-rules"), { data: [] })
  if (permission.length) assert.deepEqual(await request(route + "/permission-rules", { permission }), { data: permission })
  const admitted = await request<{ data: { sessionID: string; id: string } }>(route + "/prompt", {
    prompt: { text },
  })
  assert.equal(admitted.data.sessionID, sessionID)
  const history = async (read: Request) => (await read<{ data: Message[] }>(route + "/context")).data
  // Admission can precede execution. Observe the terminal message before waiting for the runner to drain.
  await expect.poll(async () => (await history(request)).filter((m) => m.type === "assistant").at(-1)?.finish).toBe("stop")
  await request(route + "/wait", {})
  const messages = await history(request)
  assert.deepEqual(messages.filter((m) => m.type === "user").map((m) => [m.id, m.text]), [[admitted.data.id, text]])
  assert.ok(!JSON.stringify(messages).includes(receipt))
  const answers = messages.filter((m) => m.type === "assistant")
  for (const answer of answers) {
    assert.equal(answer.agent, "maestro")
    assert.equal(answer.model?.providerID, "fixture")
    assert.equal(answer.model.id, "delivery")
    assert.equal(answer.error, undefined)
  }
  const parts = answers.flatMap((m) => m.content ?? [])
  const verify = async (read: Request) => {
    assert.deepEqual(await read(route + "/permission-rules"), { data: permission })
    assert.deepEqual(await history(read), messages)
  }
  return {
    verify, parts, messages,
    record: { sessionID, messageID: admitted.data.id, messages: messages.length, permission },
  }
}

async function verifySessions(
  request: Request, project: string, original: string, receipt: string, sample: { file: string; text: string },
) {
  const initial = await request(original + "/permission-rules")
  const routes = new Set([original])
  const write = await runSession(request, project, routes, receipt, isolationPrompt, [
    { permission: "edit", pattern: filename, action: "deny" },
  ])
  const tools = write.parts.filter((part) => part.type === "tool")
  assert.equal(tools.length, 1)
  assert.equal(tools[0]!.name, "write")
  assert.equal(tools[0]!.state?.status, "error")
  assert.deepEqual(tools[0]!.state.input, { path: filename, content: "replaced" })
  assert.ok(JSON.stringify(tools[0]!.state).includes("edit " + filename))
  assert.ok(write.parts.some((part) => part.type === "text" && part.text === isolationAnswer))

  assert.equal(await readFile(join(project, filename), "utf8"), receipt)
  const source = join(project, "sample", sample.file)
  await mkdir(join(project, "sample"), { mode: 0o700 })
  await writeFile(source, sample.text, { flag: "wx", mode: 0o600 })
  const marker = join(project, "marker.txt")
  assert.ok(!(await readdir(project)).includes("marker.txt"))
  const sessions: {
    verify: Awaited<ReturnType<typeof runSession>>["verify"]
    record: Awaited<ReturnType<typeof runSession>>["record"] & {
      markerLines: number
      tools: { name?: string; status: string; input: object; exit?: number; error?: string }[]
      search: string
    }
  }[] = []
  for (const [index, prompt] of probePrompts.entries()) {
    const denied = index === 1
    const rules = denied ? resources.map((rule) => ({ ...rule, action: "deny" })) : []
    const session = await runSession(request, project, routes, receipt, prompt, rules)
    const calls = session.parts.filter((part) => part.type === "tool")
    assert.equal(calls.length, probes.length)
    assert.ok(session.parts.some((part) => part.type === "text" && part.text === probeAnswer))
    for (const probe of probes) {
      const state = calls.find((call) => call.name === probe.name)?.state
      assert.ok(state)
      assert.deepEqual(state.input, probe.args)
      assert.equal(state.status, denied ? "error" : "completed")
      const output = JSON.stringify(state.content)
      if (!denied && probe.name === "bash") assert.equal(state.structured?.exit, 0)
      if (!denied && probe.name === "grep") assert.ok(output.includes(sample.text))
      if (!denied && probe.name === "glob") assert.ok(output.includes(sample.file))
      if (denied && probe.name === "bash") assert.ok(state.error?.message.includes("bash " + probe.args.command))
      if (denied && probe.name === "grep") assert.equal(state.error?.message, "Unable to grep for PROBE")
      if (denied && probe.name === "glob") assert.equal(state.error?.message, "Unable to find files matching source-*.txt")
    }
    if (denied) {
      assert.ok(!JSON.stringify(session.messages).includes(sample.file))
      assert.ok(!JSON.stringify(session.messages).includes(sample.text))
    }
    // The exact same append command would leave a second line if the Session deny were ignored.
    assert.equal(await readFile(marker, "utf8"), "observed\n")
    assert.equal(await readFile(source, "utf8"), sample.text)
    sessions.push({ verify: session.verify, record: { ...session.record, markerLines: 1,
      tools: calls.map((call) => ({ name: call.name, status: call.state!.status, input: call.state!.input,
        exit: call.state!.structured?.exit, error: call.state!.error?.message })),
      search: denied ? "no-sample-returned" : "matched-fresh-content-and-name" } })
  }

  const verify = async (read: Request) => {
    assert.deepEqual(await read(original + "/permission-rules"), initial)
    await write.verify(read)
    for (const session of sessions) await session.verify(read)
    assert.equal(await readFile(join(project, filename), "utf8"), receipt)
    assert.equal(await readFile(marker, "utf8"), "observed\n")
    assert.equal(await readFile(source, "utf8"), sample.text)
  }
  await verify(request)
  return {
    verify,
    receipt: { ...write.record, outcome: "session-denied-original-delivery-intact",
      probes: sessions.map((session) => session.record) },
  }
}
