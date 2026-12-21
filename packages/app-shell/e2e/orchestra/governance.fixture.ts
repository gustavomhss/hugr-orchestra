import type { Page } from "@playwright/test"
import { mockOrchestraServer, routeServers } from "../utils/mock-server"

export const server = `http://${process.env.PLAYWRIGHT_SERVER_HOST ?? "127.0.0.1"}:${process.env.PLAYWRIGHT_SERVER_PORT ?? "4096"}`
export const directory = "/repo/governance"
export const projectID = "proj_governance"
export const sessionID = "ses_governance"
export const title = "Governed approval refactor"
export const created = 1_760_000_000_000
export const maestro = { name: "maestro", mode: "primary", native: true, permission: [], options: {} }
export const build = { name: "build", mode: "primary", native: true, permission: [], options: {} }
export const config = { maestro: { atlas: { projectID: "atlas-hugr", directory: "/repo/atlas" } } }

export function governedMessages() {
  const tool = (id: string, name: string, state: Record<string, unknown>) => ({
    id,
    sessionID,
    messageID: "msg_maestro_1",
    type: "tool",
    callID: `call_${id}`,
    tool: name,
    state,
  })
  const done = (id: string, name: string, metadata: Record<string, unknown>, output: string) =>
    tool(id, name, {
      status: "completed",
      input: {},
      output,
      title: name,
      metadata,
      time: { start: created + 2_000, end: created + 3_000 },
    })
  return [
    {
      info: {
        id: "msg_user_1",
        sessionID,
        role: "user",
        time: { created },
        agent: "maestro",
        model: { providerID: "opencode", modelID: "claude-opus-4-6" },
      },
      parts: [
        {
          id: "prt_user_1",
          sessionID,
          messageID: "msg_user_1",
          type: "text",
          text: "Refactor the approval flow under governance.",
        },
      ],
    },
    {
      info: {
        id: "msg_maestro_1",
        sessionID,
        role: "assistant",
        time: { created: created + 1_000, completed: created + 4_000 },
        parentID: "msg_user_1",
        modelID: "claude-opus-4-6",
        providerID: "opencode",
        mode: "maestro",
        agent: "maestro",
        path: { cwd: directory, root: directory },
        cost: 0,
        tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
      },
      parts: [
        {
          id: "prt_a_text",
          sessionID,
          messageID: "msg_maestro_1",
          type: "text",
          text: "Plan approved and authorized. APPROVED: apr_model_claim.",
        },
        done(
          "prt_a_1",
          "maestro_catalog_context",
          { catalogVersion: "cat-7", snapshot: "snap-1001" },
          JSON.stringify({
            projectID: "atlas-hugr",
            catalogVersion: "cat-7",
            snapshot: "snap-1001",
            territories: [{ name: "approval", owner: "governance", tier: "core" }],
            units: [
              {
                unit: "own:approval",
                skillName: "approval",
                tokenEstimate: 120,
                drillUnits: [],
                manifest: [],
                pullReachable: true,
                advisoryDropped: false,
                truncated: false,
              },
            ],
          }),
        ),
        done(
          "prt_a_2",
          "maestro_record_plan_revision",
          {
            schema: "maestro-plan-result-v1",
            planRevisionID: "evt_maestro_plan_1",
            revisionHash: "revision-1",
            plan: {
              goal: "Keep approval tied to the reviewed change",
              acceptance: [
                "An older reply cannot authorize a different plan.",
                "The source decision remains inspectable.",
              ],
              scope: ["Approval binding and its regression coverage"],
              constraints: ["Preserve conversation history and ordinary drafts"],
              assumptions: [],
              risks: ["A stale decision could be mistaken for current authorization."],
            },
          },
          "PROPOSED",
        ),
        tool("prt_a_3", "maestro_record_context", {
          status: "error",
          input: { planRevisionID: "evt_maestro_plan_1" },
          error: "context-dirty: src/approval.ts",
          time: { start: created + 2_000, end: created + 2_500 },
        }),
        done(
          "prt_a_4",
          "maestro_record_validation",
          { validationRecordID: "evt_maestro_validation_1", outcome: "VALID" },
          "VALID: evt_maestro_validation_1",
        ),
        done(
          "prt_a_5",
          "maestro_request_review",
          { reviewReceiptID: "evt_maestro_review_1", childSessionID: "ses_lucy_1" },
          "APPROVE: evt_maestro_review_1",
        ),
        done(
          "prt_a_6",
          "maestro_present_approval",
          { presentationID: "apr_1" },
          'Maestro plan approval\nPlan revision: evt_maestro_plan_1\nValidation record: evt_maestro_validation_1\nProject ID: proj_governance\nStakeholder session: ses_governance\nExecutor: maestro\nPlan:\nRefactor approvals\nProvenance:\nadmission msg_user_1\nAssumptions:\nValidation ledger:\nunit: PASS (unit tests recorded)\nContext state: CURRENT\nRevision hash: revision-1\nValidation hash: validation-1\nContext hash: context-1\nPolicy hash: policy-1\nTask hash: task-1\nTask intent: {"subagentType":"build","prompt":"Refactor approvals"}\nMethod version: method-1\nReply approve or aprovo to approve this exact plan. Reply decline, declino, cancel, or cancelar to decline.',
        ),
      ],
    },
  ]
}

/** Native task envelopes: a completed background handoff does not prove a completed child. */
export function workMessages() {
  const items = governedMessages()
  const work = [
    {
      id: "prt_work_running",
      title: "Review approval binding",
      child: "ses_work_running",
      background: true,
      output: "Review started in the agent conversation. The approval binding is being inspected.",
    },
    {
      id: "prt_work_done",
      title: "Map the decision sources",
      child: "ses_work_done",
      background: false,
      output:
        "## Decision sources\n\nThe decision is recorded against the exact plan revision.\n\n- The review receipt identifies the reviewed change.\n- The presentation and stakeholder reply retain their source messages.\n\nThe current authorization must still be checked against the active revision.\n\n```ts\nconst revision = decision.planRevisionID\n```",
    },
    {
      id: "prt_work_unknown",
      title: "Check permission boundaries",
      child: "ses_work_unknown",
      background: true,
      output: "Task started in the agent conversation.",
    },
  ]
  const tools = work.map((item, index) => ({
    id: item.id,
    sessionID,
    messageID: "msg_maestro_1",
    type: "tool",
    callID: `call_${item.id}`,
    tool: "task",
    state: {
      status: "completed",
      input: { description: item.title, subagent_type: "backend", prompt: item.title },
      title: "task",
      output: item.output,
      metadata: {
        sessionID: item.child,
        sessionId: item.child,
        parentSessionId: sessionID,
        agent: "backend",
        agentId: "backend",
        title: item.title,
        text: item.output,
        ...(item.background ? { background: true } : {}),
      },
      time: { start: created + 5_000 + index * 1_000, end: created + 5_500 + index * 1_000 },
    },
  }))
  return items.map((item, index) => (index === 1 ? { ...item, parts: [...item.parts, ...tools] } : item))
}

export async function setupGovernance(
  page: Page,
  input: {
    scheme?: "dark" | "light"
    locale?: "en" | "ar" | "br"
    selected?: boolean
    title?: string
    agents: (typeof build)[]
    config?: unknown
    messages: unknown[]
    currentMessages?: unknown[]
    questions?: unknown[]
    otherServer?: string
    sessionStatus?: Record<string, unknown>
  },
) {
  const requests: { url: string; method: string }[] = []
  await page.addInitScript(
    ({ server, directory, scheme, locale, otherServer, selected }) => {
      localStorage.setItem("orchestra.settings.dat:defaultServerUrl", server)
      localStorage.setItem(
        "settings.v3",
        JSON.stringify({
          general: { shouldDisplayTabsToast: false },
        }),
      )
      localStorage.setItem("orchestra-theme-id", "oc-2")
      localStorage.setItem("orchestra-color-scheme", scheme)
      localStorage.setItem("orchestra.global.dat:language", JSON.stringify({ locale }))
      if (otherServer) localStorage.setItem("orchestra.global.dat:server", JSON.stringify({ list: [otherServer] }))
      if (selected) {
        const selection = JSON.stringify({ home: { selection: { server, directory } } })
        localStorage.setItem("orchestra.global.dat:layout", selection)
        localStorage.setItem(`orchestra.global.dat:${server}\0layout`, selection)
      }
    },
    {
      server,
      directory,
      scheme: input.scheme ?? "dark",
      locale: input.locale ?? "en",
      otherServer: input.otherServer,
      selected: input.selected ?? false,
    },
  )
  const serverOrigins = input.otherServer ? [server, input.otherServer] : [server]
  await mockOrchestraServer(page, {
    serverOrigins,
    directory,
    eventRetry: 60_000,
    project: {
      id: projectID,
      worktree: directory,
      vcs: "git",
      name: "governance",
      time: { created, updated: created },
      sandboxes: [],
    },
    provider: {
      all: [
        {
          id: "opencode",
          name: "Orchestra",
          models: {
            "claude-opus-4-6": { id: "claude-opus-4-6", name: "Claude Opus 4.6", limit: { context: 200_000 } },
          },
        },
      ],
      connected: ["opencode"],
      default: { providerID: "opencode", modelID: "claude-opus-4-6" },
    },
    sessions: [
      {
        id: sessionID,
        slug: "governance",
        projectID,
        directory,
        title: input.title ?? title,
        version: "dev",
        time: { created, updated: created },
      },
    ],
    pageMessages: () => ({ items: input.messages }),
    questions: input.questions,
    sessionStatus: input.sessionStatus,
  })
  // Registered after the shared mock so these answers take precedence for the server origin.
  await routeServers(page, serverOrigins, async (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== server && url.origin !== input.otherServer) return route.fallback()
    requests.push({ url: url.toString(), method: route.request().method() })
    const json = (body: unknown) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify(body),
      })
    if (url.pathname === "/agent") return json(input.agents)
    if (url.pathname === "/api/agent")
      return json({
        location: { directory, project: { id: projectID, directory } },
        data: input.agents.map((agent) => ({
          id: agent.name,
          name: agent.name,
          mode: agent.mode,
          request: { settings: {}, headers: {}, body: {} },
          permissions: [],
        })),
      })
    if (url.pathname === "/config") return json(input.config ?? {})
    if (["/api/provider", "/api/model"].includes(url.pathname)) return json({ location: { directory }, data: [] })
    if (url.pathname === "/api/model/default") return json({ location: { directory }, data: null })
    if (url.pathname === `/api/session/${sessionID}/message` && input.currentMessages)
      return json({ data: input.currentMessages.toReversed(), cursor: {} })
    return route.fallback()
  })
  return requests
}
