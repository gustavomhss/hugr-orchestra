import { describe, expect, mock, test } from "bun:test"
import type { SessionMessageInfo } from "@/session-types"


import type { AssistantMessage, Part, UserMessage } from "@/v2-wire"


import { normalizeSessionMessages } from "@/utils/session-message"

mock.module("@orchestra/session-ui/message-part", () => ({
  renderable: () => true,
  groupParts: (refs: Array<{ messageID: string; part: { id: string } }>) =>
    refs.map((ref) => ({
      type: "part" as const,
      key: ref.part.id,
      ref: { messageID: ref.messageID, partID: ref.part.id },
    })),
}))

const { Timeline, TimelineRow } = await import("./rows")

describe("current session timeline rows", () => {
  test("derives turns and tagged rows from chronological current messages", () => {
    const source = [
      { id: "msg_1", type: "user", text: "first", time: { created: 1 } },
      {
        id: "msg_2",
        type: "assistant",
        agent: "build",
        model: { id: "model", providerID: "provider" },
        content: [{ type: "text", text: "answer" }],
        time: { created: 2, completed: 3 },
      },
      { id: "msg_3", type: "user", text: "second", time: { created: 4 } },
      {
        id: "msg_4",
        type: "assistant",
        agent: "build",
        model: { id: "model", providerID: "provider" },
        content: [{ type: "reasoning", text: "working" }],
        time: { created: 5 },
      },
    ] satisfies SessionMessageInfo[]
    const normalized = normalizeSessionMessages("ses_1", source)
    const messages = new Map(normalized.messages.map((message) => [message.id, message]))

    const result = Timeline.constructSessionMessageRows(
      source,
      (messageID) => messages.get(messageID),
      (messageID) => normalized.parts.get(messageID) ?? [],
      true,
      "busy",
      normalized.messages.filter((message) => message.role === "user"),
      () => undefined,
    )

    expect(result.activeMessageID).toBe("msg_3")
    expect(result.rows.map(TimelineRow.key)).toEqual([
      "user-message:msg_1",
      "assistant-part:msg_1:msg_2:text:0",
      "turn-gap:msg_3",
      "user-message:msg_3",
      "assistant-part:msg_3:msg_4:reasoning:0",
    ])
  })

  test("orders assistant parts by content, not by the id order the part store keeps", () => {
    const source = [
      { id: "msg_1", type: "user", text: "inspect", time: { created: 1 } },
      {
        id: "msg_2",
        type: "assistant",
        agent: "build",
        model: { id: "model", providerID: "provider" },
        content: [
          { type: "text", text: "Reading the file." },
          {
            id: "prt_tool",
            type: "tool",
            name: "read",
            time: { created: 2, ran: 2, completed: 3 },
            state: { status: "completed", input: {}, metadata: {}, content: [{ type: "text", text: "contents" }] },
          },
          { type: "text", text: "The file is fine." },
        ],
        time: { created: 2, completed: 4 },
      },
    ] satisfies SessionMessageInfo[]
    const normalized = normalizeSessionMessages("ses_1", source)
    const messages = new Map(normalized.messages.map((message) => [message.id, message]))

    const result = Timeline.constructSessionMessageRows(
      source,
      (messageID) => messages.get(messageID),
      // The server-session store sorts each message's parts by id.
      (messageID) => (normalized.parts.get(messageID) ?? []).toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
      true,
      "idle",
      normalized.messages.filter((message) => message.role === "user"),
      () => undefined,
    )

    expect(result.rows.map(TimelineRow.key)).toEqual([
      "user-message:msg_1",
      "assistant-part:msg_1:msg_2:text:0",
      "assistant-part:msg_1:prt_tool",
      "assistant-part:msg_1:msg_2:text:1",
    ])
  })

  test("renders a current shell message as a standalone turn", () => {
    const source = [
      {
        id: "msg_shell",
        type: "shell",
        shellID: "shell_1",
        command: "pwd",
        status: "exited",
        exit: 0,
        output: { output: "/repo", cursor: 5, size: 5, truncated: false },
        time: { created: 1, completed: 2 },
      },
    ] satisfies SessionMessageInfo[]
    const normalized = normalizeSessionMessages("ses_1", source)
    const messages = new Map(normalized.messages.map((message) => [message.id, message]))

    const result = Timeline.constructSessionMessageRows(
      source,
      (messageID) => messages.get(messageID),
      (messageID) => normalized.parts.get(messageID) ?? [],
      true,
      "idle",
      normalized.messages.filter((message) => message.role === "user"),
      () => undefined,
    )

    expect(result.activeMessageID).toBe("msg_shell")
    expect(result.rows.map(TimelineRow.key)).toEqual([
      "user-message:msg_shell",
      "assistant-part:msg_shell:msg_shell:tool",
    ])
  })

  test("keeps a projected parent missing from the source page before newer turns", () => {
    const source = [
      { id: "msg_user_1", type: "user", text: "first question", time: { created: 1 } },
      {
        id: "msg_assistant_1",
        type: "assistant",
        agent: "build",
        model: { id: "model", providerID: "provider" },
        content: [{ type: "text", text: "first answer" }],
        time: { created: 2, completed: 3 },
      },
      { id: "msg_user_2", type: "user", text: "second question", time: { created: 4 } },
      {
        id: "msg_assistant_2",
        type: "assistant",
        agent: "build",
        model: { id: "model", providerID: "provider" },
        content: [{ type: "text", text: "second answer" }],
        time: { created: 5, completed: 6 },
      },
    ] satisfies SessionMessageInfo[]
    const normalized = normalizeSessionMessages("ses_1", source)
    const messages = new Map(normalized.messages.map((message) => [message.id, message]))

    const result = Timeline.constructSessionMessageRows(
      source.slice(1),
      (messageID) => messages.get(messageID),
      (messageID) => normalized.parts.get(messageID) ?? [],
      true,
      "idle",
      normalized.messages.filter((message) => message.role === "user"),
      () => undefined,
    )

    expect(result.rows.map(TimelineRow.key)).toEqual([
      "user-message:msg_user_1",
      "assistant-part:msg_user_1:msg_assistant_1:text:0",
      "turn-gap:msg_user_2",
      "user-message:msg_user_2",
      "assistant-part:msg_user_2:msg_assistant_2:text:0",
    ])
  })

  test("renders an optimistic user turn and thinking before the protocol message arrives", () => {
    const source = [
      { id: "msg_z", type: "user", text: "existing", time: { created: 1 } },
    ] satisfies SessionMessageInfo[]
    const normalized = normalizeSessionMessages("ses_1", source)
    const optimistic = {
      id: "msg_a",
      sessionID: "ses_1",
      role: "user" as const,
      time: { created: 2 },
      agent: "build",
      model: { modelID: "model", providerID: "provider" },
    }
    const result = Timeline.constructSessionMessageRows(
      source,
      (messageID) =>
        messageID === optimistic.id ? optimistic : normalized.messages.find((message) => message.id === messageID),
      () => [],
      true,
      "busy",
      [...normalized.messages.filter((message) => message.role === "user"), optimistic],
      () => undefined,
    )

    expect(result.activeMessageID).toBe(optimistic.id)
    expect(result.rows.map(TimelineRow.key)).toEqual([
      "user-message:msg_z",
      "turn-gap:msg_a",
      "user-message:msg_a",
      "thinking:msg_a",
    ])
  })

  test("removes a failed assistant error when the turn continues streaming", () => {
    const source = [
      { id: "msg_user", type: "user", text: "recover", time: { created: 1 } },
      {
        id: "msg_failed",
        type: "assistant",
        agent: "build",
        model: { id: "model", providerID: "provider" },
        content: [],
        error: { type: "ProviderError", message: "temporary failure" },
        time: { created: 2, completed: 3 },
      },
      {
        id: "msg_recovery",
        type: "assistant",
        agent: "build",
        model: { id: "model", providerID: "provider" },
        content: [{ type: "text", text: "streaming again" }],
        time: { created: 4 },
      },
    ] satisfies SessionMessageInfo[]
    const normalized = normalizeSessionMessages("ses_1", source)
    const messages = new Map(normalized.messages.map((message) => [message.id, message]))

    const result = Timeline.constructSessionMessageRows(
      source,
      (messageID) => messages.get(messageID),
      (messageID) => normalized.parts.get(messageID) ?? [],
      true,
      "busy",
      normalized.messages.filter((message) => message.role === "user"),
      () => undefined,
    )

    expect(result.rows.map((row) => row._tag)).toEqual(["UserMessage", "AssistantPart"])
  })

  test("an error row names the provider only when its API key can be fixed", () => {
    const user = { id: "msg_user" } as UserMessage
    const failed = (error: AssistantMessage["error"]) =>
      Timeline.constructMessageRows(
        user,
        () => [],
        [{ id: "msg_failed", providerID: "anthropic#work", error } as AssistantMessage],
        0,
        true,
        "idle",
        false,
        undefined,
      ).flatMap((row) => (row._tag === "Error" ? [row.providerID] : []))

    expect(failed({ name: "ProviderAuthError", data: { providerID: "openai", message: "No API key" } })).toEqual([
      "openai",
    ])
    expect(failed({ name: "APIError", data: { message: "Bad key", statusCode: 401, isRetryable: false } })).toEqual([
      "anthropic#work",
    ])
    expect(failed({ name: "APIError", data: { message: "Busy", statusCode: 429, isRetryable: true } })).toEqual([
      undefined,
    ])
    expect(failed({ name: "UnknownError", data: { message: "Boom" } })).toEqual([undefined])
  })
  test("each historical compaction divider keeps its own typed snapshot across newer turns", () => {
    const snapshot = (quote: string) => ({ ownerKind: "human" as const, items: [{ id: "m1", section: "rules" as const, quote }] })
    const records = [
      { id: "msg_old", type: "compaction", reason: "manual", status: "completed", summary: "old summary", recent: "", time: { created: 1 }, protectedSnapshot: snapshot("Old quote.") },
      { id: "msg_new", type: "compaction", reason: "auto", status: "completed", summary: "new summary", recent: "", time: { created: 2 }, protectedSnapshot: snapshot("New quote.") },
      { id: "msg_legacy", type: "compaction", reason: "auto", status: "completed", summary: "legacy", recent: "", time: { created: 3 } },
      { id: "msg_current", type: "user", text: "Current", time: { created: 4 } },
    ] satisfies SessionMessageInfo[]
    const normalized = normalizeSessionMessages("ses_1", records)
    const result = Timeline.constructSessionMessageRows(
      records, (id) => normalized.messages.find((message) => message.id === id),
      (id) => normalized.parts.get(id) ?? [], true, "idle",
      normalized.messages.filter((message) => message.role === "user"), () => undefined,
    )
    expect(result.activeMessageID).toBe("msg_current")
    const dividers = result.rows.filter((row) => row._tag === "TurnDivider")
    expect(dividers.map((row) => row.userMessageID)).toEqual(["msg_old", "msg_new", "msg_legacy"])
    expect(dividers.map((row) => normalized.parts.get(row.userMessageID)?.find((part) => part.type === "compaction")?.protectedSnapshot))
      .toEqual([snapshot("Old quote."), snapshot("New quote."), undefined])
  })

  test("renders a compaction turn as its divider without an empty user bubble", () => {
    const rows = Timeline.constructMessageRows(
      { id: "msg_compaction" } as UserMessage,
      (id) => (id === "msg_compaction" ? [{ id: "part_compaction", type: "compaction" } as Part] : []),
      [],
      1,
      false,
      "idle",
      false,
      undefined,
    )

    expect(rows.some((row) => row._tag === "UserMessage")).toBe(false)
  })
})
