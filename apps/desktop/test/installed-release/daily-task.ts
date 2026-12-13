import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { command, systemEnvironment } from "../atlas-delivery/launch.command"
import { expect, type Page } from "../atlas-delivery/playwright"
import { freeModel } from "./live-contract"
import { blockedFile, blockedPrompt, filename, taskPeer } from "./task-peer"

type Message = {
  id: string
  type: string
  agent?: string
  text?: string
  model?: { id: string; providerID: string }
  error?: unknown
  finish?: string
  content?: { type: string; name?: string; text?: string; state?: { status: string; input: object; content: unknown[] } }[]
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

  const connect = (page: Page, origin: string) => <T>(path: string, post = false) => page.evaluate(async (args) => {
    const main = (window as unknown as { api: { awaitInitialization(): Promise<{
      username: string; password: string; url: string
    }> } }).api
    const connection = await main.awaitInitialization()
    const target = new URL(args.path, connection.url)
    if (target.origin !== args.origin) throw new Error("Installed task left the observed backend")
    const response = await fetch(target, {
      method: args.post ? "POST" : "GET",
      headers: { authorization: `Basic ${btoa(`${connection.username}:${connection.password}`)}`, "content-type": "application/json" },
      body: args.post ? JSON.stringify({ directory: args.project }) : undefined,
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) throw new Error(`Installed task ${args.path} returned HTTP ${response.status}`)
    return response.status === 204 ? null : response.json()
  }, { path, post, project, origin }) as Promise<T>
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
    await request("/api/trust/approve", true)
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
        const after = await history()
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
      assert.equal(peer.state.refused, 0)
      assert.equal(peer.state.calls, 1)
      assert.equal(peer.state.turns, 3)
      assert.equal((await git(["rev-parse", "HEAD"])).stdout.trim(), revision)
      assert.equal((await git(["diff", "--name-only", "HEAD"])).stdout, "")
      const path = join(project, filename)
      assert.equal(await realpath(path), path)
      const content = await readFile(path, "utf8")
      assert.equal(content, peer.state.result)
      const settled = await history()
      const receipt = {
        project, revision, sessionID: admission.sessionID, messageID: admission.id, agent: "maestro",
        model: "fixture/delivery", providerTurns: peer.state.turns, provider: relay ? "openrouter-free-relay" : "scripted-loopback",
        upstream: relay ? { ...peer.live, context: "synthetic-only" } : undefined,
        mcp: { name: "issue_receipt", transport: "streamable-http-loopback", id: peer.state.tool, calls: peer.state.calls },
        output: { file: filename, sha256: createHash("sha256").update(content).digest("hex") },
        denial: peer.state.denialTurns ? { file: blockedFile, providerTurns: peer.state.denialTurns, outcome: "policy-denied-file-absent" } : undefined,
        rendererReload: "same-backend-same-history", backendPID: input.backendPID,
      }
      return {
        receipt,
        async recover(page: Page, origin: string) {
          const reopened = connect(page, origin)
          assert.deepEqual(await reopened<string[]>("/api/trust"), trusted)
          const recovered = (await reopened<{ data: Message[] }>(route + "/context")).data
          assert.deepEqual(recovered, settled)
          assert.equal(await realpath(path), path)
          assert.equal(await readFile(path, "utf8"), content)
          assert.ok(!(await readdir(project)).includes(blockedFile))
          assert.equal((await git(["rev-parse", "HEAD"])).stdout.trim(), revision)
          assert.equal((await git(["diff", "--name-only", "HEAD"])).stdout, "")
          return { sessionID: admission.sessionID, messages: recovered.length, trust: "still-revoked",
            outputSha256: receipt.output.sha256, denial: "file-still-absent" }
        },
      }
    } finally {
      await request("/api/trust/revoke", true)
      assert.deepEqual(await request<string[]>("/api/trust"), trusted)
    }
  } finally {
    await peer.close()
    await writeFile(join(input.evidence, "task-peer.json"), JSON.stringify({
      turns: peer.state.turns, denialTurns: peer.state.denialTurns, mcpLists: peer.state.listed, mcpCalls: peer.state.calls,
      refused: peer.state.refused, tool: peer.state.tool, live: relay ? peer.live : undefined,
    }), { flag: "wx" })
  }
}
