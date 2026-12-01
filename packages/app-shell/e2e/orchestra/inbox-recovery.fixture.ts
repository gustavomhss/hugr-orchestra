import type { Page } from "@playwright/test"
import type { ServerInboxListOutput } from "@orchestra/client"
import { setupCompactNavigation } from "./compact-navigation.fixture"

export type InboxRecoveryItem = ServerInboxListOutput["data"][number]

export const replyItem: InboxRecoveryItem = {
  id: "in_recovery", source: "slack", externalId: "reply-1", actor: "Ada",
  snippet: "Can you review the plan?", threadId: "thread-recovery", reply: true, waiting: true,
  deepLink: "https://slack.example.test/archives/channel/thread",
}

export async function setupInboxRecovery(page: Page, items: readonly InboxRecoveryItem[] = [replyItem]) {
  await setupCompactNavigation(page, { selected: true })
  const state = {
    items: [...items],
    writes: [] as { path: string; body: { id: string; text: string } }[],
    listGate: undefined as Promise<void> | undefined,
  }
  await page.route("**/api/inbox**", async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const location = { directory: "/work/compact-navigation", project: { id: "compact-project", directory: "/work/compact-navigation" } }
    const json = (data: unknown) => route.fulfill({
      json: { location, data }, headers: { "access-control-allow-origin": "*" },
    })
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: {
      "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,OPTIONS",
      "access-control-allow-headers": "*",
    } })
    if (path === "/api/inbox" && request.method() === "GET") {
      await state.listGate
      return json(state.items)
    }
    if (path === "/api/inbox/accounts") return json([])
    if (["/api/inbox/draft", "/api/inbox/send", "/api/inbox/origin-draft"].includes(path)) {
      const body: { id: string; text: string } = request.postDataJSON()
      state.writes.push({ path, body })
      state.items = state.items.map((item) => item.id !== body.id ? item : {
        ...item, waiting: false, draft: path.endsWith("/send") ? undefined : body.text,
      })
      if (path.endsWith("/send")) return json({ sent: true })
      if (path.endsWith("/origin-draft")) return json({ drafted: true })
      return json(state.items.find((item) => item.id === body.id))
    }
    return route.fallback()
  })
  return state
}
